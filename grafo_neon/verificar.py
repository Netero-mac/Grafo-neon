"""grafo-neon verificar: confere as regras de arquitetura (grafo-neon.json) e os ciclos de imports.

Sai com código 1 quando algo está errado, então serve para CI e para hooks de pre-commit.
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

from . import analisar_pasta, sem_uso
from .grafo import ciclo_de_pacote, ciclos
from .regras import achar_config, avaliar, carregar


def principal(argv=None) -> int:
    p = argparse.ArgumentParser(
        prog="grafo-neon verificar",
        description="Confere as regras de arquitetura do grafo-neon.json e os ciclos de imports. "
                    "Sai com código 1 se algo estiver errado (bom para CI e pre-commit).")
    p.add_argument("pasta", nargs="?", default=".", help="pasta do projeto (padrão: a atual)")
    p.add_argument("--regras", metavar="ARQUIVO", help="arquivo de regras (padrão: grafo-neon.json na pasta)")
    p.add_argument("--sem-testes", action="store_true", help="ignora pastas e arquivos de teste")
    p.add_argument("--sem-exemplos", action="store_true", help="ignora exemplos e documentação (examples/, docs/, demo/…)")
    p.add_argument("--falhar-com-ciclo", action="store_true",
                   help='falha com qualquer ciclo de imports, mesmo sem "ciclos": "proibidos" no arquivo')
    p.add_argument("--json", metavar="ARQUIVO", help="salva o resultado em JSON")
    a = p.parse_args(argv)

    pasta = Path(a.pasta)
    if not pasta.is_dir():
        raise SystemExit(f"Pasta não encontrada: {pasta}")
    analise = analisar_pasta(pasta, a.sem_testes, sem_exemplos=a.sem_exemplos)
    caminhos = [n["caminho"] for n in analise["nos"]]
    arestas = [(x, y, leve) for (x, y), leve in analise["arestas"].items()]
    arquivo = Path(a.regras) if a.regras else achar_config(pasta)
    if a.regras and not arquivo.is_file():
        raise SystemExit(f"Arquivo de regras não encontrado: {arquivo}")
    res = avaliar(carregar(arquivo), caminhos, arestas) if arquivo else None
    grupos_ciclo = ciclos(len(caminhos), arestas)["grupos"]
    grupos = [[caminhos[i] for i in g["caminho"]] for g in grupos_ciclo]
    de_pacote = [ciclo_de_pacote(caminhos, g["nos"], arestas) for g in grupos_ciclo]
    proibidos = a.falhar_com_ciclo or bool(res and res["ciclos_proibidos"])

    falhou = False
    if res is None:
        print("Sem arquivo de regras (grafo-neon.json): conferindo só os ciclos.")
    else:
        resumo = ", ".join(f"{n} {res['por_camada'].get(n, 0)}" for n in res["camadas"])
        print(f"{arquivo.name}: {len(res['camadas'])} camadas ({resumo})")
        for erro in res["erros"]:
            print(f"[erro] {arquivo.name}: {erro}")
            falhou = True
        v = res["violacoes"]
        if v:
            falhou = True
            print(f"[erro] {len(v)} {'import quebra' if len(v) == 1 else 'imports quebram'} as regras:")
            for x in v:
                print(f"  {x['de']} -> {x['para']}\n      {x['regra']}")
        else:
            print("[ok] Nenhum import quebra as regras.")
    if grupos:
        marca = "[erro]" if proibidos else "[aviso]"
        falhou = falhou or proibidos
        print(f"{marca} {len(grupos)} {'grupo' if len(grupos) == 1 else 'grupos'} de imports circulares:")
        for g, pac in zip(grupos, de_pacote):
            print("  " + " -> ".join(g) + ("  (idioma de pacote do Python: o __init__.py importa os módulos de propósito)" if pac else ""))
    else:
        print("[ok] Nenhum ciclo de imports.")
    mortos = sem_uso(analise)
    if mortos:  # só informa: pode ser carregado pelo framework sem import
        print(f"[aviso] possível código morto: {len(mortos)} {'arquivo que ninguém importa' if len(mortos) == 1 else 'arquivos que ninguém importa'}"
              " e que não parece ponto de entrada:")
        for c in mortos[:20]:
            print("  " + c)
        if len(mortos) > 20:
            print(f"  … e mais {len(mortos) - 20}")

    if a.json:
        Path(a.json).write_text(json.dumps({
            "regras": arquivo.name if arquivo else None,
            "violacoes": res["violacoes"] if res else [],
            "erros": res["erros"] if res else [],
            "camadas": res["por_camada"] if res else {},
            "ciclos": grupos,
            "sem_uso": mortos,
            "falhou": falhou,
        }, ensure_ascii=False, indent=1), encoding="utf-8")
    return 1 if falhou else 0


if __name__ == "__main__":
    sys.exit(principal())
