"""grafo-neon impacto: o que pode ser afetado pelas mudanças desde uma versão do git.

Lista os arquivos que mudaram, todos os que dependem deles (direta ou indiretamente) e os
testes que vale rodar. Com --formato lista --so-testes dá para encaixar direto no pytest:

    pytest $(grafo-neon impacto --desde main --so-testes --formato lista)
"""

from __future__ import annotations

import argparse
import json
import os
import subprocess
import sys
from pathlib import Path

from . import PASTAS_TESTE, RE_ARQ_TESTE, analisar_pasta
from .grafo import dependentes


def eh_teste(caminho: str) -> bool:
    partes = caminho.split("/")
    return any(p in PASTAS_TESTE for p in partes[:-1]) or bool(RE_ARQ_TESTE.match(partes[-1]))


def _git(*args, cwd) -> subprocess.CompletedProcess:
    return subprocess.run(["git", *args], cwd=cwd, capture_output=True, text=True)


def arquivos_mudados(topo: Path, desde: str | None) -> tuple[set[str], str]:
    """Caminhos (relativos à raiz do git) que mudaram desde `desde`, incluindo o que ainda não foi
    commitado e arquivos novos não ignorados. Para um ramo, compara com o ponto em que o ramo atual
    saiu dele (merge-base), como um pull request."""
    base = "HEAD"
    if desde:
        mb = _git("merge-base", desde, "HEAD", cwd=topo)
        base = mb.stdout.strip() if mb.returncode == 0 and mb.stdout.strip() else desde
    r = _git("diff", "--name-only", "-z", base, cwd=topo)
    if r.returncode != 0:
        raise SystemExit(f"Não consegui comparar com {desde or 'HEAD'}: {r.stderr.strip()}")
    novos = _git("ls-files", "--others", "--exclude-standard", "-z", cwd=topo).stdout
    return {c for c in (r.stdout + novos).split("\0") if c}, base


def calcular(caminhos: list[str], arestas, mudados: set[str]) -> dict:
    """caminhos: nós do grafo; arestas: (a, b, leve) com índices; mudados: caminhos do grafo que mudaram."""
    idx = {c: i for i, c in enumerate(caminhos)}
    origem = {idx[c] for c in mudados if c in idx}
    dist = dependentes(len(caminhos), arestas, origem)
    afetados = sorted(({"caminho": caminhos[i], "distancia": d} for i, d in dist.items()),
                      key=lambda x: (x["distancia"], x["caminho"]))
    testes = sorted({c for c in mudados if eh_teste(c)} | {a["caminho"] for a in afetados if eh_teste(a["caminho"])})
    return {"mudados": sorted(mudados), "afetados": afetados, "testes": testes}


def principal(argv=None) -> int:
    p = argparse.ArgumentParser(
        prog="grafo-neon impacto",
        description="Mostra o que pode ser afetado pelas mudanças: os arquivos que dependem dos que mudaram e os testes para rodar.")
    p.add_argument("pasta", nargs="?", default=".", help="pasta do projeto dentro de um repositório git (padrão: a atual)")
    p.add_argument("--desde", metavar="REF",
                   help="ramo, tag ou commit de comparação, como main (padrão: só o que ainda não foi commitado)")
    p.add_argument("--arquivos", nargs="+", metavar="ARQ", help="usa estes arquivos (relativos à pasta) em vez do git")
    p.add_argument("--so-testes", action="store_true", help="mostra só os testes para rodar")
    p.add_argument("--formato", choices=["texto", "lista", "json"], default="texto",
                   help="lista: um caminho por linha, relativo à pasta atual (bom para encaixar em outro comando)")
    a = p.parse_args(argv)

    pasta = Path(a.pasta).resolve()
    if not pasta.is_dir():
        raise SystemExit(f"Pasta não encontrada: {pasta}")
    if a.arquivos:
        mudados_rel = {Path(x).as_posix() for x in a.arquivos}
    else:
        r = _git("rev-parse", "--show-toplevel", cwd=pasta)
        if r.returncode != 0:
            raise SystemExit("Esta pasta não está num repositório git. Use --arquivos para dizer o que mudou.")
        topo = Path(r.stdout.strip()).resolve()
        sub = pasta.relative_to(topo).as_posix()
        prefixo = "" if sub == "." else sub + "/"
        todos, _ = arquivos_mudados(topo, a.desde)
        mudados_rel = {c[len(prefixo):] for c in todos if c.startswith(prefixo)}

    analise = analisar_pasta(pasta, sem_testes=False)   # com os testes: é deles que queremos saber
    caminhos = [n["caminho"] for n in analise["nos"]]
    codigo = set(caminhos)
    mudados = {c for c in mudados_rel if c in codigo}
    removidos = sorted(c for c in mudados_rel if c not in codigo and not (pasta / c).exists())
    res = calcular(caminhos, [(x, y, leve) for (x, y), leve in analise["arestas"].items()], mudados)
    res["removidos"] = removidos

    cwd = Path.cwd()
    rel = lambda c: os.path.relpath(pasta / c, cwd).replace(os.sep, "/")  # noqa: E731
    if a.formato == "json":
        print(json.dumps(res, ensure_ascii=False, indent=1))
    elif a.formato == "lista":
        itens = res["testes"] if a.so_testes else res["mudados"] + [x["caminho"] for x in res["afetados"]]
        for c in itens:
            print(rel(c))
    else:
        desde = f" desde {a.desde}" if a.desde else (" (só o que ainda não foi commitado)" if not a.arquivos else "")
        if not mudados and not removidos:
            print(f"Nenhum arquivo de código mudou{desde}.")
            return 0
        if not a.so_testes:
            print(f"{len(mudados)} {'arquivo mudou' if len(mudados) == 1 else 'arquivos mudaram'}{desde}:")
            for c in res["mudados"]:
                print(f"  {c}")
            for c in removidos:
                print(f"  {c}  (removido)")
            n = len(res["afetados"])
            print(f"\n{n} {'arquivo pode ser afetado' if n == 1 else 'arquivos podem ser afetados'} (dependem dos que mudaram):")
            nivel = None
            for x in res["afetados"]:
                if x["distancia"] != nivel:
                    nivel = x["distancia"]
                    print("  importam direto:" if nivel == 1 else f"  a {nivel} passos:")
                print(f"    {x['caminho']}")
            print()
        t = res["testes"]
        print(f"{len(t)} {'teste para rodar' if len(t) == 1 else 'testes para rodar'}:" if t else "Nenhum teste depende dos arquivos que mudaram.")
        for c in t:
            print(f"  {c}")
    return 0


if __name__ == "__main__":
    sys.exit(principal())
