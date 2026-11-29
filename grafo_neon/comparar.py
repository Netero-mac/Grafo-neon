"""grafo-neon comparar: o que mudou nas dependências entre duas versões do projeto.

Pensado para pull requests: compara a base do PR com a versão atual e gera um relatório em
Markdown (com um diagrama Mermaid, que o GitHub desenha dentro do comentário), um JSON e,
se pedido, a página do grafo da versão atual.
"""

from __future__ import annotations

import argparse
import json
import subprocess
import sys
import tarfile
import tempfile
from pathlib import Path, PurePosixPath

from . import analisar_pasta, gerar_html, montar_grafo, nomes_curtos, sem_uso
from .grafo import ciclos
from .regras import achar_config, avaliar, carregar
from .impacto import calcular as calcular_impacto

MARCADOR = "<!-- grafo-neon -->"
LIMITE_LISTA = 25
LIMITE_MERMAID = 40


# ---------------------------------------------------------------- git

def git(*args, cwd) -> str:
    r = subprocess.run(["git", *args], cwd=cwd, capture_output=True, text=True)
    if r.returncode != 0:
        raise SystemExit(f"git {' '.join(args)} falhou: {r.stderr.strip()}")
    return r.stdout


def raiz_git(pasta: Path) -> Path:
    return Path(git("rev-parse", "--show-toplevel", cwd=pasta).strip()).resolve()


def arquivos_do_git(topo: Path) -> set[str]:
    """Arquivos rastreados e os novos ainda não ignorados: o que entraria num commit."""
    saida = git("ls-files", "-z", "--cached", "--others", "--exclude-standard", cwd=topo)
    return {c for c in saida.split("\0") if c}


def exportar(topo: Path, ref: str, destino: Path) -> None:
    """Extrai a árvore de `ref` (commit, ramo ou tag) para `destino`, sem mexer na pasta de trabalho."""
    destino.mkdir(parents=True, exist_ok=True)
    proc = subprocess.Popen(["git", "archive", "--format=tar", ref], cwd=topo,
                            stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    try:
        with tarfile.open(fileobj=proc.stdout, mode="r|") as tar:
            if hasattr(tarfile, "data_filter"):
                tar.extractall(destino, filter="data")
            else:  # Python sem o filtro: o git archive não gera caminhos fora da pasta
                tar.extractall(destino)
    except tarfile.TarError:
        pass
    erro = proc.stderr.read().decode(errors="replace")
    if proc.wait() != 0:
        raise SystemExit(f"Não consegui ler a versão {ref!r} do git: {erro.strip()}")


# ---------------------------------------------------------------- comparação

def por_caminho(analise: dict) -> dict:
    """O grafo com caminhos no lugar de índices, para comparar versões diferentes."""
    nos = analise["nos"]
    arestas = {(nos[a]["caminho"], nos[b]["caminho"]): leve for (a, b), leve in analise["arestas"].items()}
    return {
        "arestas": arestas,
        "ligados": {c for par in arestas for c in par},
        "partes": {n["caminho"]: (n["partes"], n["sep"]) for n in nos},
        "lidos": analise["lidos"],
    }


def grupos_de_ciclo(g: dict) -> list[dict]:
    caminhos = sorted(g["ligados"])
    idx = {c: i for i, c in enumerate(caminhos)}
    r = ciclos(len(caminhos), [(idx[a], idx[b], leve) for (a, b), leve in g["arestas"].items()])
    return [{"arquivos": sorted(caminhos[i] for i in gr["nos"]), "caminho": [caminhos[i] for i in gr["caminho"]]}
            for gr in r["grupos"]]


def violacoes(g: dict, config: dict | None):
    if not config:
        return None
    caminhos = sorted(g["ligados"])
    idx = {c: i for i, c in enumerate(caminhos)}
    return avaliar(config, caminhos, [(idx[a], idx[b], leve) for (a, b), leve in g["arestas"].items()])


def comparar(antes: dict, depois: dict, config: dict | None = None) -> dict:
    ea, ed = antes["arestas"], depois["arestas"]
    ca, cd = grupos_de_ciclo(antes), grupos_de_ciclo(depois)
    # um ciclo é novo se o grupo dele não cabe em nenhum grupo da base (inclui ciclos que cresceram)
    novos = [c for c in cd if not any(set(c["arquivos"]) <= set(x["arquivos"]) for x in ca)]
    resolvidos = [c for c in ca if not any(set(c["arquivos"]) <= set(x["arquivos"]) for x in cd)]
    grupo_de = {f: k for k, c in enumerate(cd) for f in c["arquivos"]}
    novas = sorted(k for k in ed if k not in ea)
    # regras: as mesmas (as da versão atual) aplicadas às duas versões; novas = as que a base não tinha
    va, vd = violacoes(antes, config), violacoes(depois, config)
    chave = lambda v: (v["de"], v["para"], v["regra"])  # noqa: E731
    vistas = {chave(v) for v in va["violacoes"]} if va else set()
    return {
        "regras": None if vd is None else {
            "antes": len(va["violacoes"]), "depois": len(vd["violacoes"]), "erros": vd["erros"]},
        "violacoes_novas": [v for v in vd["violacoes"] if chave(v) not in vistas] if vd else [],
        "violacoes_resolvidas": [v for v in va["violacoes"] if chave(v) not in {chave(x) for x in vd["violacoes"]}] if va else [],
        "antes": {"arquivos": len(antes["ligados"]), "imports": len(ea), "ciclos": len(ca), "lidos": antes["lidos"]},
        "depois": {"arquivos": len(depois["ligados"]), "imports": len(ed), "ciclos": len(cd), "lidos": depois["lidos"]},
        "novas": [[a, b, 1] if ed[(a, b)] else [a, b] for a, b in novas],
        "removidas": [[a, b, 1] if ea[(a, b)] else [a, b] for a, b in sorted(k for k in ea if k not in ed)],
        "ciclos_novos": novos,
        "ciclos_resolvidos": resolvidos,
        # imports novos que ligam dois arquivos do mesmo ciclo novo: os que fecharam o ciclo
        "fecham_ciclo": [[a, b] for a, b in novas
                         if not ed[(a, b)] and a in grupo_de and grupo_de[a] == grupo_de.get(b)
                         and any(cd[grupo_de[a]] is c for c in novos)],
    }


def com_diferenca(dados: dict, r: dict, antes: dict, depois: dict, base: str, alvo: str) -> dict:
    """Acrescenta ao grafo da versão nova o que a página precisa para desenhar a comparação (D.dif, como o
    G.diferenca do site): imports novos em verde, removidos e arquivos apagados como fantasmas."""
    nos = dados["nos"]
    idx = {n["c"]: i for i, n in enumerate(nos)}
    nomes = {n["n"] for n in nos}
    ling_antes = {n["caminho"]: n["ling"] for n in antes["nos"]}

    def no(c):
        if c not in idx:
            nome = PurePosixPath(c).stem
            nome = c if nome in nomes else nome
            idx[c] = len(nos)
            nos.append({"n": nome, "c": c, "l": ling_antes.get(c, "")})
            nomes.add(nome)
        return idx[c]

    removidas = [[no(e[0]), no(e[1])] for e in r["removidas"]]
    tinha, tem = {n["caminho"] for n in antes["nos"]}, {n["caminho"] for n in depois["nos"]}
    dados["dif"] = {
        "base": base, "alvo": alvo,
        "novas": [[idx[e[0]], idx[e[1]]] for e in r["novas"] if e[0] in idx and e[1] in idx],
        "removidas": removidas,
        "nosNovos": [i for i, n in enumerate(nos) if n["c"] not in tinha],
        "nosRemovidos": [i for i, n in enumerate(nos) if n["c"] not in tem],
        "nNovas": len(r["novas"]), "nRemovidas": len(r["removidas"]),
    }
    return dados


# ---------------------------------------------------------------- relatório

def _rotulos(caminhos, *grafos):
    caminhos = sorted(caminhos)
    nos = []
    for c in caminhos:
        partes, sep = next((g["partes"][c] for g in grafos if c in g["partes"]), (Path(c).with_suffix("").parts, "/"))
        nos.append({"caminho": c, "partes": list(partes), "sep": sep})
    return dict(zip(caminhos, nomes_curtos(nos)))


def mermaid(r: dict, rotulo: dict) -> str | None:
    """Diagrama só com o que mudou: imports que fecham ciclo (vermelho), novos (verde) e removidos (tracejado)."""
    fecham = {tuple(x) for x in r["fecham_ciclo"]}
    regra = {(v["de"], v["para"]) for v in r["violacoes_novas"]} - fecham
    itens = [(a, b, "ciclo") for a, b in sorted(fecham)] + [(a, b, "regra") for a, b in sorted(regra)]
    itens += [(e[0], e[1], "nova") for e in r["novas"] if (e[0], e[1]) not in fecham | regra]
    itens += [(e[0], e[1], "removida") for e in r["removidas"]]
    if not itens:
        return None
    ids: dict[str, str] = {}

    def no(c):
        if c not in ids:
            ids[c] = f"n{len(ids)}"
        nome = rotulo.get(c, c).replace('"', "#quot;").replace("<", "#lt;").replace(">", "#gt;")
        return f'{ids[c]}["{nome}"]'

    seta = {"ciclo": "==>", "regra": "-->", "nova": "-->", "removida": "-.->"}
    estilo = {"ciclo": "stroke:#cf222e,stroke-width:3px", "regra": "stroke:#bf8700,stroke-width:3px,stroke-dasharray:6 4",
              "nova": "stroke:#2da44e,stroke-width:2px", "removida": "stroke:#8c959f,stroke-width:1px"}
    linhas = ["```mermaid", "graph LR"]
    usados = itens[:LIMITE_MERMAID]
    for a, b, tipo in usados:
        linhas.append(f"  {no(a)} {seta[tipo]} {no(b)}")
    for k, (_, _, tipo) in enumerate(usados):
        linhas.append(f"  linkStyle {k} {estilo[tipo]}")
    linhas.append("```")
    if len(itens) > LIMITE_MERMAID:
        linhas.append(f"<sub>O diagrama mostra {LIMITE_MERMAID} de {len(itens)} mudanças.</sub>")
    return "\n".join(linhas)


def _lista(arestas, maximo=LIMITE_LISTA) -> str:
    linhas = [f"- `{e[0]}` → `{e[1]}`" + (" <sub>(leve)</sub>" if len(e) > 2 else "") for e in arestas[:maximo]]
    if len(arestas) > maximo:
        linhas.append(f"- … e mais {len(arestas) - maximo}")
    return "\n".join(linhas)


def _plural(n, um, varios):
    return f"{n} {um if n == 1 else varios}"


def relatorio_markdown(r: dict, rotulo: dict, link: str | None = None, titulo: str | None = None) -> str:
    a, d = r["antes"], r["depois"]
    nn, nr, cn = len(r["novas"]), len(r["removidas"]), len(r["ciclos_novos"])
    vn = len(r["violacoes_novas"])
    partes = [MARCADOR, f"## ⚡ Grafo neon{' · ' + titulo if titulo else ''}", ""]
    mortos = r.get("sem_uso_novos") or []
    if vn:
        partes.append(f"🟠 **Esta mudança quebra {_plural(vn, 'regra', 'regras')} de arquitetura** do `grafo-neon.json`.\n")
    if cn:
        partes.append(f"🔴 **Esta mudança cria {_plural(cn, 'ciclo', 'ciclos')} de imports.** "
                      "Em Python e JS isso pode quebrar a importação; em qualquer linguagem, aumenta o acoplamento.")
    elif vn:
        partes.append("Nenhum ciclo novo.")
    elif nn or nr:
        partes.append(f"✅ **Nenhum ciclo novo.** {_plural(nn, 'import novo', 'imports novos')} e "
                      f"{_plural(nr, 'removido', 'removidos')} entre arquivos do projeto.")
    else:
        partes.append("✅ **Nenhuma mudança nos imports entre arquivos do projeto.**")
    if r["ciclos_resolvidos"]:
        partes.append(f"\n🎉 Desfaz {_plural(len(r['ciclos_resolvidos']), 'ciclo', 'ciclos')} que existia{'m' if len(r['ciclos_resolvidos']) > 1 else ''} na base.")
    partes += ["", "| | antes | depois |", "|---|---:|---:|",
               f"| Arquivos com ligações | {a['arquivos']} | {d['arquivos']} |",
               f"| Imports entre arquivos | {a['imports']} | {d['imports']} |",
               f"| Grupos de imports circulares | {a['ciclos']} | {d['ciclos']} |"]
    if r["regras"] is not None:
        partes.append(f"| Imports que quebram as regras | {r['regras']['antes']} | {r['regras']['depois']} |")
    imp = r.get("impacto")
    if imp and imp["mudados"]:
        nt = len(imp["testes"])
        partes += ["", f"**Alcance:** {_plural(imp['mudados'], 'arquivo de código mudou', 'arquivos de código mudaram')}, e "
                   f"{_plural(imp['afetados'], 'outro depende', 'outros dependem')} deles"
                   + (f", incluindo {_plural(nt, 'teste', 'testes')}." if nt else ". Nenhum teste depende deles.")]
        if nt:
            lista_t = "\n".join(f"- `{c}`" for c in imp["testes"][:LIMITE_LISTA])
            if nt > LIMITE_LISTA:
                lista_t += f"\n- … e mais {nt - LIMITE_LISTA}"
            partes += ["", f"<details><summary><b>Testes que dependem do que mudou</b></summary>", "", lista_t, "", "</details>"]
    if mortos:
        partes += ["", f"**Possível código morto:** {_plural(len(mortos), 'arquivo ficou', 'arquivos ficaram')} sem ninguém que "
                   f"{'o' if len(mortos) == 1 else 'os'} importe (e não {'parece' if len(mortos) == 1 else 'parecem'} ponto de entrada):"]
        partes += [f"- `{c}`" for c in mortos[:LIMITE_LISTA]]
        if len(mortos) > LIMITE_LISTA:
            partes.append(f"- … e mais {len(mortos) - LIMITE_LISTA}")
    if vn:
        partes += ["", "### Regras quebradas"]
        partes += [f"- `{v['de']}` → `{v['para']}`: {v['regra']}" for v in r["violacoes_novas"][:LIMITE_LISTA]]
        if vn > LIMITE_LISTA:
            partes.append(f"- … e mais {vn - LIMITE_LISTA}")
    if r["regras"] and r["regras"]["erros"]:
        partes += ["", "⚠️ Problemas no `grafo-neon.json`:"] + [f"- {e}" for e in r["regras"]["erros"]]
    if cn:
        partes += ["", "### Ciclos novos"]
        for c in r["ciclos_novos"]:
            partes.append(f"- **{len(c['arquivos'])} arquivos:** " + " → ".join(f"`{x}`" for x in c["caminho"]))
        if r["fecham_ciclo"]:
            partes += ["", "Imports novos que fecham o ciclo:", _lista(r["fecham_ciclo"])]
    diagrama = mermaid(r, rotulo)
    if diagrama:
        partes += ["", "<details open><summary><b>Mapa da mudança</b> (verde: novo · tracejado: removido · vermelho: fecha ciclo · âmbar: quebra regra)</summary>",
                   "", diagrama, "", "</details>"]
    if nn:
        partes += ["", f"<details><summary><b>{_plural(nn, 'import novo', 'imports novos')}</b></summary>", "", _lista(r["novas"]), "", "</details>"]
    if nr:
        partes += ["", f"<details><summary><b>{_plural(nr, 'import removido', 'imports removidos')}</b></summary>", "", _lista(r["removidas"]), "", "</details>"]
    rodape = "<sub>Gerado pelo [Grafo neon](https://github.com/Netero-mac/Grafo-neon)"
    if link:
        rodape += f" · [ver o grafo completo]({link})"
    partes += ["", rodape + ". Imports leves (só de tipo, dentro de função ou implícitos) não contam como ciclo.</sub>", ""]
    return "\n".join(partes)


# ---------------------------------------------------------------- comando

def principal(argv=None) -> int:
    p = argparse.ArgumentParser(
        prog="grafo-neon comparar",
        description="Compara as dependências da versão atual com outra versão do git, como a base de um pull request.")
    p.add_argument("pasta", nargs="?", default=".", help="pasta do projeto dentro de um repositório git (padrão: a atual)")
    p.add_argument("--base", required=True, help="commit, ramo ou tag de comparação, como origin/main")
    p.add_argument("--head", help="compara com outra versão do git em vez da pasta atual")
    p.add_argument("--sem-testes", action="store_true", help="ignora pastas e arquivos de teste")
    p.add_argument("--sem-exemplos", action="store_true", help="ignora exemplos e documentação (examples/, docs/, demo/…)")
    p.add_argument("--markdown", metavar="ARQUIVO", help="salva o relatório em Markdown (o texto do comentário no PR)")
    p.add_argument("--json", metavar="ARQUIVO", help="salva o resultado em JSON")
    p.add_argument("--html", metavar="ARQUIVO", help="salva a página do grafo da versão atual, com o que mudou desenhado")
    p.add_argument("--link", help='endereço para o link "ver o grafo completo" do relatório')
    p.add_argument("--titulo", help="nome do projeto no relatório")
    p.add_argument("--falhar-com-ciclo-novo", action="store_true", help="sai com código 1 se a mudança criar um ciclo de imports")
    p.add_argument("--regras", metavar="ARQUIVO", help="arquivo de regras (padrão: grafo-neon.json da versão atual)")
    p.add_argument("--falhar-com-regra", action="store_true", help="sai com código 1 se a mudança quebrar uma regra de arquitetura")
    a = p.parse_args(argv)

    pasta = Path(a.pasta).resolve()
    if not pasta.is_dir():
        raise SystemExit(f"Pasta não encontrada: {pasta}")
    topo = raiz_git(pasta)
    sub = pasta.relative_to(topo).as_posix()
    sub = "" if sub == "." else sub
    vazio = {"nos": [], "arestas": {}, "lidos": 0}

    with tempfile.TemporaryDirectory(prefix="grafo-neon-") as tmp:
        base_dir = Path(tmp) / "base"
        exportar(topo, a.base, base_dir)
        alvo = base_dir / sub if sub else base_dir
        analise_antes = analisar_pasta(alvo, a.sem_testes, sem_exemplos=a.sem_exemplos) if alvo.is_dir() else vazio
        if a.head:
            head_dir = Path(tmp) / "head"
            exportar(topo, a.head, head_dir)
            raiz_depois = head_dir / sub if sub else head_dir
            analise_depois = analisar_pasta(raiz_depois, a.sem_testes, sem_exemplos=a.sem_exemplos) if raiz_depois.is_dir() else vazio
        else:
            prefixo = sub + "/" if sub else ""
            permitidos = {c[len(prefixo):] for c in arquivos_do_git(topo) if c.startswith(prefixo)}
            raiz_depois = pasta
            analise_depois = analisar_pasta(pasta, a.sem_testes, permitidos, a.sem_exemplos)
        prefixo = sub + "/" if sub else ""

        antes, depois = por_caminho(analise_antes), por_caminho(analise_depois)
        arquivo = Path(a.regras) if a.regras else achar_config(raiz_depois)
        r = comparar(antes, depois, carregar(arquivo) if arquivo else None)
        # alcance: quem depende dos arquivos que mudaram, com os testes incluídos (mesmo que o grafo os ignore)
        if a.head:
            mudou = git("diff", "--name-only", "-z", a.base, a.head, cwd=topo)
        else:
            mudou = git("diff", "--name-only", "-z", a.base, cwd=topo) + git("ls-files", "--others", "--exclude-standard", "-z", cwd=topo)
        mudados = {c[len(prefixo):] for c in mudou.split("\0") if c and c.startswith(prefixo)}
        analise_imp = analise_depois
        if a.sem_testes and raiz_depois.is_dir():
            analise_imp = analisar_pasta(raiz_depois, False, None if a.head else permitidos)
        cam_imp = [n["caminho"] for n in analise_imp["nos"]]
        imp = calcular_impacto(cam_imp, [(x, y, leve) for (x, y), leve in analise_imp["arestas"].items()], mudados & set(cam_imp))
        r["impacto"] = {"mudados": len(imp["mudados"]), "afetados": len(imp["afetados"]), "testes": imp["testes"]}
        # arquivos que passaram a não ser importados por ninguém (novos ou que perderam o último import)
        r["sem_uso_novos"] = sorted(set(sem_uso(analise_depois)) - set(sem_uso(analise_antes)))
        titulo = a.titulo or topo.name + (f"/{sub}" if sub else "")
        envolvidos = {c for e in r["novas"] + r["removidas"] for c in e[:2]} | {v[k] for v in r["violacoes_novas"] for k in ("de", "para")}
        rotulo = _rotulos(envolvidos, depois, antes)
        if a.markdown:
            Path(a.markdown).write_text(relatorio_markdown(r, rotulo, a.link, titulo), encoding="utf-8")
        if a.json:
            Path(a.json).write_text(json.dumps(r, ensure_ascii=False, indent=1), encoding="utf-8")
        if a.html:
            dados = montar_grafo(raiz_depois, a.sem_testes, 600, titulo, analise=analise_depois)
            com_diferenca(dados, r, analise_antes, analise_depois, a.base, a.head or "versão atual")
            Path(a.html).parent.mkdir(parents=True, exist_ok=True)
            Path(a.html).write_text(gerar_html(dados), encoding="utf-8")

    cn = len(r["ciclos_novos"])
    nn, nr = len(r["novas"]), len(r["removidas"])
    print(f"{nn} {'import novo' if nn == 1 else 'imports novos'}, {nr} {'removido' if nr == 1 else 'removidos'}, "
          f"{cn} {'ciclo novo' if cn == 1 else 'ciclos novos'} (base: {a.base})")
    for c in r["ciclos_novos"]:
        print("  ciclo: " + " -> ".join(c["caminho"]))
    for c in r.get("sem_uso_novos", []):
        print(f"  ficou sem uso: {c}")
    vn = len(r["violacoes_novas"])
    if r["regras"] is not None:
        print(f"{vn} {'import novo quebra' if vn == 1 else 'imports novos quebram'} as regras de arquitetura")
        for v in r["violacoes_novas"]:
            print(f"  {v['de']} -> {v['para']}: {v['regra']}")
    return 1 if (a.falhar_com_ciclo_novo and cn) or (a.falhar_com_regra and vn) else 0


if __name__ == "__main__":
    sys.exit(principal())
