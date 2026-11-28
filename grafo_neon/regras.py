"""Regras de arquitetura do Grafo neon (as mesmas do G.regras no grafo.js).

O arquivo grafo-neon.json, na pasta do projeto, dá nome às camadas e diz quem pode importar quem:

    {
      "camadas": {
        "rotas": ["routes/**"],
        "controllers": ["app/Http/Controllers/**"],
        "services": ["app/Services/**"],
        "models": ["app/Models/**"]
      },
      "ordem": ["rotas", "controllers", "services", "models"],
      "regras": [
        {"de": "controllers", "nao_pode_importar": ["models"]},
        {"de": "services", "so_pode_importar": ["models"]}
      ],
      "ignorar_leves": false,
      "ciclos": "proibidos"
    }

- camadas: nome → padrões de caminho, relativos à pasta do projeto. ** é qualquer pasta, * é
  qualquer nome. Um caminho sem * vale para o arquivo ou para a pasta inteira. Se um arquivo
  casar com mais de uma camada, vale a primeira.
- ordem: de cima para baixo. Uma camada pode importar a própria e as de baixo, nunca as de cima.
- regras: "nao_pode_importar" proíbe camadas; "so_pode_importar" libera só as listadas (e a própria).
  Arquivos fora de qualquer camada não entram nas regras.
- ignorar_leves: true deixa de fora imports só de tipo, dentro de função ou implícitos.
- ciclos: "proibidos" faz o grafo-neon verificar falhar com qualquer ciclo de imports.
"""

from __future__ import annotations

import json
import re
from pathlib import Path

NOMES_ARQUIVO = ("grafo-neon.json", ".grafo-neon.json")


def achar_config(pasta: Path):
    for nome in NOMES_ARQUIVO:
        if (pasta / nome).is_file():
            return pasta / nome
    return None


def carregar(caminho: Path) -> dict:
    try:
        dados = json.loads(Path(caminho).read_text(encoding="utf-8"))
    except json.JSONDecodeError as e:
        raise SystemExit(f"{caminho}: JSON inválido na linha {e.lineno}, coluna {e.colno} ({e.msg}).")
    if not isinstance(dados, dict):
        raise SystemExit(f"{caminho}: o arquivo precisa ser um objeto JSON {{ ... }}.")
    return dados


def glob_para_regex(padrao: str) -> re.Pattern:
    p = padrao.strip()
    if p.startswith("./"):
        p = p[2:]
    if p.endswith("/"):
        p += "**"
    if not re.search(r"[*?]", p):  # arquivo ou pasta exatos
        return re.compile("^" + re.escape(p) + "(?:/.*)?$")
    r, i = "", 0
    while i < len(p):
        if p.startswith("**/", i):
            r, i = r + "(?:.*/)?", i + 3
        elif p.startswith("**", i):
            r, i = r + ".*", i + 2
        elif p[i] == "*":
            r, i = r + "[^/]*", i + 1
        elif p[i] == "?":
            r, i = r + "[^/]", i + 1
        else:
            r, i = r + re.escape(p[i]), i + 1
    return re.compile("^" + r + "$")


def compilar(config: dict) -> dict:
    """Valida a configuração. Devolve camadas compiladas, regras, ordem e a lista de erros (partes inválidas são ignoradas)."""
    erros, camadas = [], []
    brutas = config.get("camadas", {})
    if not isinstance(brutas, dict):
        erros.append('"camadas" precisa ser um objeto: {"nome": ["padrão", ...]}')
        brutas = {}
    for nome, pads in brutas.items():
        pads = [pads] if isinstance(pads, str) else pads
        if not isinstance(pads, list) or not all(isinstance(x, str) for x in pads):
            erros.append(f'camada "{nome}": use uma lista de padrões de caminho')
            continue
        camadas.append((nome, [glob_para_regex(x) for x in pads]))
    nomes = {n for n, _ in camadas}

    ordem = config.get("ordem", [])
    if not isinstance(ordem, list):
        erros.append('"ordem" precisa ser uma lista de camadas, de cima para baixo')
        ordem = []
    for n in ordem:
        if n not in nomes:
            erros.append(f'"ordem" cita a camada "{n}", que não existe')
    ordem = [n for n in ordem if n in nomes]

    regras = []
    brutas_r = config.get("regras", [])
    if not isinstance(brutas_r, list):
        erros.append('"regras" precisa ser uma lista')
        brutas_r = []
    for k, r in enumerate(brutas_r, 1):
        if not isinstance(r, dict) or r.get("de") not in nomes:
            erros.append(f'regra {k}: "de" precisa ser uma camada existente')
            continue
        regra = {"de": r["de"]}
        for chave in ("nao_pode_importar", "so_pode_importar"):
            if chave in r:
                lista = r[chave] if isinstance(r[chave], list) else [r[chave]]
                for n in lista:
                    if n not in nomes:
                        erros.append(f'regra {k}: a camada "{n}" não existe')
                regra[chave] = [n for n in lista if n in nomes]
        if len(regra) == 1:
            erros.append(f'regra {k}: use "nao_pode_importar" ou "so_pode_importar"')
            continue
        regras.append(regra)
    return {"camadas": camadas, "ordem": ordem, "regras": regras, "erros": erros,
            "ignorar_leves": bool(config.get("ignorar_leves", False)),
            "ciclos_proibidos": config.get("ciclos") == "proibidos"}


def camada_de(caminho: str, camadas) -> str | None:
    for nome, regexes in camadas:
        if any(rx.match(caminho) for rx in regexes):
            return nome
    return None


def avaliar(config: dict, caminhos: list[str], arestas) -> dict:
    """Aplica as regras. caminhos: relativos à pasta do projeto; arestas: (a, b, leve) com índices.
    Devolve {"camada": [nome ou None por arquivo], "violacoes": [{"de", "para", "regra"}], "erros", ...}."""
    c = compilar(config)
    camada = [camada_de(x, c["camadas"]) for x in caminhos]
    pos = {n: k for k, n in enumerate(c["ordem"])}
    violacoes = []
    for a, b, leve in arestas:
        if leve and c["ignorar_leves"]:
            continue
        la, lb = camada[a], camada[b]
        if la is None or lb is None or la == lb:
            continue
        motivo = None
        for r in c["regras"]:
            if r["de"] != la:
                continue
            if lb in r.get("nao_pode_importar", []) or ("so_pode_importar" in r and lb not in r["so_pode_importar"]):
                motivo = f"{la} não pode importar {lb}"
                break
        if motivo is None and la in pos and lb in pos and pos[lb] < pos[la]:
            motivo = f"{la} não pode importar {lb} (ordem das camadas)"
        if motivo:
            violacoes.append({"de": caminhos[a], "para": caminhos[b], "regra": motivo})
    violacoes.sort(key=lambda v: (v["de"], v["para"]))
    contagem = {}
    for x in camada:
        if x is not None:
            contagem[x] = contagem.get(x, 0) + 1
    return {"camada": camada, "violacoes": violacoes, "erros": c["erros"],
            "camadas": [n for n, _ in c["camadas"]], "por_camada": contagem,
            "ciclos_proibidos": c["ciclos_proibidos"]}
