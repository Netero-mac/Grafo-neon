"""grafo-neon roteiro: uma ordem para ler um projeto e entender como ele se encaixa.

Começa pela base (arquivos que não importam nada do projeto) e sobe até os pontos de entrada.
Cada arquivo vem depois do que ele importa; arquivos que se importam em círculo aparecem juntos.
Com --arquivo, mostra só o que é preciso ler antes de um arquivo:

    grafo-neon roteiro                         # o projeto todo
    grafo-neon roteiro --arquivo app/views.py  # o que ler antes de app/views.py
    grafo-neon roteiro --markdown ROTEIRO.md   # lista de tarefas para ir marcando
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path

from . import analisar_pasta
from .grafo import roteiro


def calcular(analise: dict, arquivo: str | None = None, leves: bool = False) -> dict:
    """Roteiro com os caminhos: {"itens": [{"caminho", "camada", "ciclo"}], "camadas", "fora"}.
    Arquivos sem nenhuma ligação ficam de fora (não ajudam a entender o resto)."""
    ligados = sorted({x for par in analise["arestas"] for x in par})
    novo = {v: k for k, v in enumerate(ligados)}
    caminhos = [analise["nos"][i]["caminho"] for i in ligados]
    arestas = [(novo[a], novo[b], leve) for (a, b), leve in analise["arestas"].items()]
    alvo = None
    if arquivo is not None:
        arquivo = arquivo.replace("\\", "/").strip("/")
        if arquivo not in caminhos:
            todos = {n["caminho"] for n in analise["nos"]}
            if arquivo in todos:
                return {"itens": [{"caminho": arquivo, "camada": 1, "ciclo": False}], "camadas": 1, "fora": 0}
            raise SystemExit(f"Não achei {arquivo} entre os arquivos de código do projeto.")
        alvo = caminhos.index(arquivo)
    itens = [{"caminho": caminhos[x["i"]], "camada": x["camada"], "ciclo": x["ciclo"]}
             for x in roteiro(len(caminhos), arestas, caminhos, alvo, leves)]
    return {"itens": itens, "camadas": max((x["camada"] for x in itens), default=0),
            "fora": len(analise["nos"]) - len(ligados) if arquivo is None else 0}


def _rotulo(camada: int) -> str:
    return f"Camada {camada}" + (" · base (não importa nada do projeto)" if camada == 1 else "")


def texto(r: dict, arquivo: str | None) -> str:
    n = len(r["itens"])
    if arquivo:
        linhas = [f"Para entender {arquivo}, leia nesta ordem ({n} {'arquivo' if n == 1 else 'arquivos'}):"]
    else:
        linhas = [f"Roteiro de leitura: {n} arquivos em {r['camadas']} {'camada' if r['camadas'] == 1 else 'camadas'}, de baixo para cima."]
    camada = None
    largura = len(str(n))
    for k, x in enumerate(r["itens"], 1):
        if x["camada"] != camada and not arquivo:
            camada = x["camada"]
            linhas += ["", _rotulo(camada)]
        linhas.append(f"  {k:>{largura}}. {x['caminho']}" + ("  (ciclo: leia junto com os vizinhos)" if x["ciclo"] else ""))
    if r["fora"]:
        linhas += ["", f"{r['fora']} {'arquivo sem nenhuma ligação ficou' if r['fora'] == 1 else 'arquivos sem nenhuma ligação ficaram'} de fora."]
    return "\n".join(linhas)


def markdown(r: dict, titulo: str, arquivo: str | None) -> str:
    partes = [f"# Roteiro de leitura · {titulo}", ""]
    if arquivo:
        partes += [f"O que ler para entender `{arquivo}`, do mais básico até ele.", ""]
    else:
        partes += ["Comece pela base (arquivos que não importam nada do projeto) e suba até os pontos de entrada. "
                   "Cada arquivo vem depois do que ele importa.", ""]
    camada = None
    for x in r["itens"]:
        if x["camada"] != camada and not arquivo:
            camada = x["camada"]
            partes += ["", f"## {_rotulo(camada)}", ""]
        partes.append(f"- [ ] `{x['caminho']}`" + (" ↻ ciclo" if x["ciclo"] else ""))
    partes += ["", "<sub>Gerado pelo [Grafo neon](https://github.com/Netero-mac/Grafo-neon).</sub>", ""]
    return re.sub(r"\n{3,}", "\n\n", "\n".join(partes))


def principal(argv=None) -> int:
    p = argparse.ArgumentParser(
        prog="grafo-neon roteiro",
        description="Mostra uma ordem para ler o projeto: da base, que não depende de nada, até os pontos de entrada.")
    p.add_argument("pasta", nargs="?", default=".", help="pasta do projeto (padrão: a atual)")
    p.add_argument("--arquivo", help="mostra só o que ler antes deste arquivo (caminho relativo à pasta)")
    p.add_argument("--sem-testes", action="store_true", help="ignora pastas e arquivos de teste")
    p.add_argument("--sem-exemplos", action="store_true", help="ignora exemplos e documentação (examples/, docs/, demo/…)")
    p.add_argument("--com-leves", action="store_true",
                   help="conta também imports só de tipo (if TYPE_CHECKING) e de dentro de funções")
    p.add_argument("--markdown", metavar="ARQUIVO", help="salva o roteiro como lista de tarefas em Markdown")
    p.add_argument("--json", metavar="ARQUIVO", help="salva o roteiro em JSON")
    a = p.parse_args(argv)
    pasta = Path(a.pasta).resolve()
    if not pasta.is_dir():
        raise SystemExit(f"Pasta não encontrada: {pasta}")
    r = calcular(analisar_pasta(pasta, a.sem_testes, sem_exemplos=a.sem_exemplos), a.arquivo, a.com_leves)
    print(texto(r, a.arquivo))
    if a.markdown:
        Path(a.markdown).write_text(markdown(r, pasta.name, a.arquivo), encoding="utf-8")
    if a.json:
        Path(a.json).write_text(json.dumps(r, ensure_ascii=False, indent=1), encoding="utf-8")
    return 0


if __name__ == "__main__":
    sys.exit(principal())
