"""Algoritmos de grafo do Grafo neon em Python (os mesmos do grafo.js do site).

Arestas como (a, b, leve): "a importa b". Imports leves (só de tipo, dentro de função,
dinâmicos ou referências implícitas) não contam para ciclos.
"""

from __future__ import annotations

from collections import deque


def ciclos(n: int, arestas) -> dict:
    """Componentes fortemente conexos (Tarjan iterativo) só com imports de carregamento.

    Devolve {"comp": [componente de cada nó], "grupos": [{"nos": [...], "caminho": [...]}]},
    com grupos de 2+ arquivos do maior para o menor; `caminho` é um ciclo curto que começa e
    termina no mesmo nó, partindo do arquivo mais ligado dentro do grupo.
    """
    adj = [[] for _ in range(n)]
    for a, b, leve in arestas:
        if not leve and a != b:
            adj[a].append(b)
    indice, baixo, comp = [-1] * n, [0] * n, [-1] * n
    na_pilha, pilha = [False] * n, []
    contador = n_comp = 0
    for s in range(n):
        if indice[s] >= 0:
            continue
        chamadas = [[s, 0]]
        indice[s] = baixo[s] = contador
        contador += 1
        pilha.append(s)
        na_pilha[s] = True
        while chamadas:
            topo = chamadas[-1]
            u = topo[0]
            if topo[1] < len(adj[u]):
                v = adj[u][topo[1]]
                topo[1] += 1
                if indice[v] < 0:
                    indice[v] = baixo[v] = contador
                    contador += 1
                    pilha.append(v)
                    na_pilha[v] = True
                    chamadas.append([v, 0])
                elif na_pilha[v]:
                    baixo[u] = min(baixo[u], indice[v])
            else:
                chamadas.pop()
                if chamadas:
                    p = chamadas[-1][0]
                    baixo[p] = min(baixo[p], baixo[u])
                if baixo[u] == indice[u]:
                    while True:
                        v = pilha.pop()
                        na_pilha[v] = False
                        comp[v] = n_comp
                        if v == u:
                            break
                    n_comp += 1
    membros = [[] for _ in range(n_comp)]
    for i in range(n):
        membros[comp[i]].append(i)
    grupos = []
    for nos in membros:
        if len(nos) < 2:
            continue
        c = comp[nos[0]]
        ini, melhor = nos[0], -1
        for i in nos:
            g = sum(1 for v in adj[i] if comp[v] == c)
            if g > melhor:
                melhor, ini = g, i
        pai, fila = {}, []
        for v in adj[ini]:
            if comp[v] == c and v not in pai:
                pai[v] = ini
                fila.append(v)
        achou = ini in pai
        k = 0
        while k < len(fila) and not achou:
            u = fila[k]
            k += 1
            for v in adj[u]:
                if comp[v] != c or v in pai:
                    continue
                pai[v] = u
                if v == ini:
                    achou = True
                    break
                fila.append(v)
        caminho = [ini]
        u = pai.get(ini)
        while u is not None and u != ini and len(caminho) <= len(nos):
            caminho.append(u)
            u = pai.get(u)
        caminho.append(ini)
        caminho.reverse()
        grupos.append({"nos": nos, "caminho": caminho})
    grupos.sort(key=lambda g: (-len(g["nos"]), g["nos"][0]))
    return {"comp": comp, "grupos": grupos}


def alcance(n: int, arestas) -> tuple[list[int], list[int]]:
    """(puxa, afeta): quantos arquivos cada um usa e quantos dependem dele, direta ou indiretamente."""
    ida = [[] for _ in range(n)]
    volta = [[] for _ in range(n)]
    for a, b, *_ in arestas:
        if a != b:
            ida[a].append(b)
            volta[b].append(a)

    def conta(adj, s):
        visto, fila = {s}, deque([s])
        while fila:
            for v in adj[fila.popleft()]:
                if v not in visto:
                    visto.add(v)
                    fila.append(v)
        return len(visto) - 1

    return [conta(ida, i) for i in range(n)], [conta(volta, i) for i in range(n)]


def dependentes(n: int, arestas, origem) -> dict[int, int]:
    """Arquivos que dependem (direta ou indiretamente) de algum arquivo de `origem`,
    com a distância: 1 = importa direto. Os da origem não entram."""
    volta = [[] for _ in range(n)]
    for a, b, *_ in arestas:
        if a != b:
            volta[b].append(a)
    dist = {i: 0 for i in origem}
    fila = deque(origem)
    while fila:
        u = fila.popleft()
        for v in volta[u]:
            if v not in dist:
                dist[v] = dist[u] + 1
                fila.append(v)
    return {i: d for i, d in dist.items() if d > 0}
