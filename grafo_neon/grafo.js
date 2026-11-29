/* Grafo neon — algoritmos de grafo puros (sem DOM), usados pelo desenho e pelos testes.
   Arestas no formato [a, b] ou [a, b, 1]: "a importa b"; o 1 marca um import leve
   (só de tipo, ou dentro de função / import dinâmico), que não roda no carregamento. */
(function (raiz) {
'use strict';
const G = raiz.GrafoNeon = raiz.GrafoNeon || {};

/**
 * Componentes fortemente conexos (Tarjan, iterativo) considerando só os imports de carregamento.
 * Retorna { comp: Int32Array (componente de cada nó), grupos: [{ nos, caminho }] } com grupos de 2+ arquivos,
 * do maior para o menor. `caminho` é um ciclo curto de exemplo que começa e termina no mesmo nó.
 */
G.ciclos = function (N, arestas) {
  const adj = Array.from({ length: N }, () => []);
  for (const [a, b, leve] of arestas) if (!leve && a !== b) adj[a].push(b);
  const indice = new Int32Array(N).fill(-1), baixo = new Int32Array(N), comp = new Int32Array(N).fill(-1);
  const naPilha = new Uint8Array(N), pilha = [];
  let contador = 0, nComp = 0;
  for (let s = 0; s < N; s++) {
    if (indice[s] >= 0) continue;
    const chamadas = [[s, 0]];
    indice[s] = baixo[s] = contador++; pilha.push(s); naPilha[s] = 1;
    while (chamadas.length) {
      const topo = chamadas[chamadas.length - 1], u = topo[0];
      if (topo[1] < adj[u].length) {
        const v = adj[u][topo[1]++];
        if (indice[v] < 0) {
          indice[v] = baixo[v] = contador++; pilha.push(v); naPilha[v] = 1;
          chamadas.push([v, 0]);
        } else if (naPilha[v]) baixo[u] = Math.min(baixo[u], indice[v]);
      } else {
        chamadas.pop();
        if (chamadas.length) { const p = chamadas[chamadas.length - 1][0]; baixo[p] = Math.min(baixo[p], baixo[u]); }
        if (baixo[u] === indice[u]) {
          let v;
          do { v = pilha.pop(); naPilha[v] = 0; comp[v] = nComp; } while (v !== u);
          nComp++;
        }
      }
    }
  }
  const membros = Array.from({ length: nComp }, () => []);
  for (let i = 0; i < N; i++) membros[comp[i]].push(i);
  const grupos = [];
  for (const nos of membros) {
    if (nos.length < 2) continue;
    const c = comp[nos[0]];
    // começa pelo arquivo mais ligado dentro do grupo e acha o menor ciclo que volta a ele (BFS)
    let ini = nos[0], melhor = -1;
    for (const i of nos) {
      let g = 0;
      for (const v of adj[i]) if (comp[v] === c) g++;
      if (g > melhor) { melhor = g; ini = i; }
    }
    const pai = new Map(), fila = [];
    for (const v of adj[ini]) if (comp[v] === c && !pai.has(v)) { pai.set(v, ini); fila.push(v); }
    let fim = pai.has(ini) ? ini : -1;
    for (let k = 0; k < fila.length && fim < 0; k++) {
      const u = fila[k];
      for (const v of adj[u]) {
        if (comp[v] !== c || pai.has(v)) continue;
        pai.set(v, u);
        if (v === ini) { fim = v; break; }
        fila.push(v);
      }
    }
    const caminho = [ini];
    for (let u = pai.get(ini); u !== undefined && u !== ini && caminho.length <= nos.length; u = pai.get(u)) caminho.push(u);
    caminho.push(ini);
    caminho.reverse();
    grupos.push({ nos, caminho });
  }
  grupos.sort((x, y) => y.nos.length - x.nos.length || x.nos[0] - y.nos[0]);
  return { comp, grupos };
};
/**
 * Alcance de cada arquivo, contando todos os imports (leves também):
 * puxa[i] = quantos arquivos i usa, direta ou indiretamente;
 * afeta[i] = quantos arquivos dependem de i, direta ou indiretamente (o que pode quebrar se i mudar).
 */
G.raioX = function (N, arestas) {
  const ida = Array.from({ length: N }, () => []), volta = Array.from({ length: N }, () => []);
  for (const [a, b] of arestas) if (a !== b) { ida[a].push(b); volta[b].push(a); }
  const visto = new Int32Array(N).fill(-1), fila = new Int32Array(N);
  const alcance = (adj, s) => {
    let ini = 0, fim = 0, n = 0;
    visto[s] = s; fila[fim++] = s;
    while (ini < fim) {
      const u = fila[ini++];
      for (const v of adj[u]) if (visto[v] !== s) { visto[v] = s; fila[fim++] = v; n++; }
    }
    return n;
  };
  const puxa = new Int32Array(N), afeta = new Int32Array(N);
  for (let i = 0; i < N; i++) puxa[i] = alcance(ida, i);
  visto.fill(-1);
  for (let i = 0; i < N; i++) afeta[i] = alcance(volta, i);
  return { puxa, afeta };
};
/** Quem depende (direta ou indiretamente) de algum arquivo de `origem`: Map nó → distância (1 = importa direto). */
G.dependentes = function (N, arestas, origem) {
  const volta = Array.from({ length: N }, () => []);
  for (const [a, b] of arestas) if (a !== b) volta[b].push(a);
  const dist = new Map(), fila = [...origem];
  for (const i of origem) dist.set(i, 0);
  for (let k = 0; k < fila.length; k++) {
    const u = fila[k];
    for (const v of volta[u]) if (!dist.has(v)) { dist.set(v, dist.get(u) + 1); fila.push(v); }
  }
  for (const i of origem) dist.delete(i);
  return dist;
};

/* ------------------------------------------------------------ regras de arquitetura
   As mesmas do grafo_neon/regras.py: camadas por padrão de caminho, "ordem" de cima para baixo,
   regras "nao_pode_importar" / "so_pode_importar". Veja o README para o formato do grafo-neon.json. */
const escRe = s => s.replace(/[.*+?^${}()|[\]\\\/-]/g, '\\$&');
G.globParaRegex = function (padrao) {
  let p = String(padrao).trim();
  if (p.startsWith('./')) p = p.slice(2);
  if (p.endsWith('/')) p += '**';
  if (!/[*?]/.test(p)) return new RegExp('^' + escRe(p) + '(?:/.*)?$');   // arquivo ou pasta exatos
  let r = '';
  for (let i = 0; i < p.length;) {
    if (p.startsWith('**/', i)) { r += '(?:.*/)?'; i += 3; }
    else if (p.startsWith('**', i)) { r += '.*'; i += 2; }
    else if (p[i] === '*') { r += '[^/]*'; i++; }
    else if (p[i] === '?') { r += '[^/]'; i++; }
    else { r += escRe(p[i]); i++; }
  }
  return new RegExp('^' + r + '$');
};

G.compilarRegras = function (config) {
  const erros = [], camadas = [];
  let brutas = config.camadas || {};
  if (typeof brutas !== 'object' || Array.isArray(brutas)) { erros.push('"camadas" precisa ser um objeto: {"nome": ["padrão", ...]}'); brutas = {}; }
  for (const [nome, v] of Object.entries(brutas)) {
    const pads = typeof v === 'string' ? [v] : v;
    if (!Array.isArray(pads) || !pads.every(x => typeof x === 'string')) { erros.push('camada "' + nome + '": use uma lista de padrões de caminho'); continue; }
    camadas.push([nome, pads.map(G.globParaRegex)]);
  }
  const nomes = new Set(camadas.map(c => c[0]));
  let ordem = config.ordem || [];
  if (!Array.isArray(ordem)) { erros.push('"ordem" precisa ser uma lista de camadas, de cima para baixo'); ordem = []; }
  for (const n of ordem) if (!nomes.has(n)) erros.push('"ordem" cita a camada "' + n + '", que não existe');
  ordem = ordem.filter(n => nomes.has(n));
  const regras = [];
  let brutasR = config.regras || [];
  if (!Array.isArray(brutasR)) { erros.push('"regras" precisa ser uma lista'); brutasR = []; }
  brutasR.forEach((r, k) => {
    if (!r || typeof r !== 'object' || !nomes.has(r.de)) { erros.push('regra ' + (k + 1) + ': "de" precisa ser uma camada existente'); return; }
    const regra = { de: r.de };
    for (const chave of ['nao_pode_importar', 'so_pode_importar']) {
      if (!(chave in r)) continue;
      const lista = Array.isArray(r[chave]) ? r[chave] : [r[chave]];
      for (const n of lista) if (!nomes.has(n)) erros.push('regra ' + (k + 1) + ': a camada "' + n + '" não existe');
      regra[chave] = lista.filter(n => nomes.has(n));
    }
    if (Object.keys(regra).length === 1) { erros.push('regra ' + (k + 1) + ': use "nao_pode_importar" ou "so_pode_importar"'); return; }
    regras.push(regra);
  });
  return { camadas, ordem, regras, erros, ignorarLeves: !!config.ignorar_leves, ciclosProibidos: config.ciclos === 'proibidos' };
};

/** caminhos: relativos à pasta do projeto; arestas [a, b, leve?]. violacoes traz o índice da aresta (e). */
G.regras = function (config, caminhos, arestas) {
  const c = G.compilarRegras(config);
  const camadaDe = caminhos.map(x => { for (let k = 0; k < c.camadas.length; k++) if (c.camadas[k][1].some(rx => rx.test(x))) return k; return -1; });
  const nome = k => (k < 0 ? null : c.camadas[k][0]);
  const pos = new Map(c.ordem.map((n, k) => [n, k]));
  const violacoes = [];
  arestas.forEach(([a, b, leve], e) => {
    if (leve && c.ignorarLeves) return;
    const la = nome(camadaDe[a]), lb = nome(camadaDe[b]);
    if (la === null || lb === null || la === lb) return;
    let motivo = null;
    for (const r of c.regras) {
      if (r.de !== la) continue;
      if ((r.nao_pode_importar || []).includes(lb) || (r.so_pode_importar && !r.so_pode_importar.includes(lb))) { motivo = la + ' não pode importar ' + lb; break; }
    }
    if (motivo === null && pos.has(la) && pos.has(lb) && pos.get(lb) < pos.get(la)) motivo = la + ' não pode importar ' + lb + ' (ordem das camadas)';
    if (motivo) violacoes.push({ e, de: caminhos[a], para: caminhos[b], regra: motivo });
  });
  violacoes.sort((x, y) => (x.de < y.de ? -1 : x.de > y.de ? 1 : x.para < y.para ? -1 : x.para > y.para ? 1 : 0));
  const porCamada = {};
  for (const k of camadaDe) if (k >= 0) porCamada[c.camadas[k][0]] = (porCamada[c.camadas[k][0]] || 0) + 1;
  return { camadas: c.camadas.map(x => x[0]), camadaDe, violacoes, erros: c.erros, porCamada, ciclosProibidos: c.ciclosProibidos };
};
/**
 * Ciclo "de pacote" do Python: o __init__.py importa módulos do próprio pacote (muitas vezes no fim, de propósito,
 * como num app Flask pequeno) e esses módulos importam o pacote de volta. É um idioma conhecido, não um engano.
 * caminhos: caminho de cada arquivo; membros: índices do grupo; arestas: [[a, b, leve?]].
 * É de pacote quando há um só __init__.py no grupo, os outros membros estão dentro da pasta dele e,
 * tirando o __init__.py, não sobra nenhum ciclo. Igual ao ciclo_de_pacote() do grafo.py.
 */
G.cicloDePacote = function (caminhos, membros, arestas) {
  const inits = membros.filter(i => /(^|\/)__init__\.py$/.test(caminhos[i]));
  if (inits.length !== 1) return false;
  const ini = inits[0], pasta = caminhos[ini].slice(0, -'__init__.py'.length);
  if (!membros.every(i => i === ini || caminhos[i].startsWith(pasta))) return false;
  const resto = membros.filter(i => i !== ini), idx = new Map(resto.map((v, k) => [v, k]));
  const sub = arestas.filter(e => idx.has(e[0]) && idx.has(e[1])).map(e => [idx.get(e[0]), idx.get(e[1])].concat(e.slice(2)));
  return G.ciclos(resto.length, sub).grupos.length === 0;
};

/**
 * Roteiro de leitura: uma ordem para ler o projeto de baixo para cima. Cada arquivo vem depois do que ele
 * importa (só os imports que rodam no carregamento, como nos ciclos; com `leves`, também os só de tipo e os
 * de dentro de funções); arquivos que se importam em círculo ficam juntos. Camada 1 = não
 * importa nenhum arquivo do projeto; a camada de um arquivo é 1 + a maior camada do que ele importa. Dentro da
 * camada, primeiro o que mais coisa usa. Com `alvo`, só o que ele precisa, terminando nele.
 * Retorna [{ i, camada, ciclo }], igual ao roteiro() do grafo.py.
 */
G.roteiro = function (N, arestas, caminhos, alvo, leves) {
  if (!leves) arestas = arestas.filter(e => !e[2]);
  const comp = G.ciclos(N, arestas.map(e => [e[0], e[1]])).comp;
  let nc = 0;
  for (let i = 0; i < N; i++) nc = Math.max(nc, comp[i] + 1);
  const membros = Array.from({ length: nc }, () => []);
  for (let i = 0; i < N; i++) membros[comp[i]].push(i);
  const deps = Array.from({ length: nc }, () => new Set()), usadoPor = Array.from({ length: nc }, () => []);
  for (const e of arestas) {
    const ca = comp[e[0]], cb = comp[e[1]];
    if (ca !== cb && !deps[ca].has(cb)) { deps[ca].add(cb); usadoPor[cb].push(ca); }
  }
  const falta = deps.map(d => d.size), camada = new Int32Array(nc).fill(1);
  const fila = [];
  for (let c = 0; c < nc; c++) if (!falta[c]) fila.push(c);
  for (let k = 0; k < fila.length; k++) {   // ordem topológica (Kahn)
    const c = fila[k];
    for (const p of usadoPor[c]) {
      camada[p] = Math.max(camada[p], camada[c] + 1);
      if (--falta[p] === 0) fila.push(p);
    }
  }
  const afeta = G.raioX(N, arestas).afeta;
  const afetaComp = membros.map(m => Math.max(...m.map(i => afeta[i])));
  const menor = membros.map(m => m.map(i => caminhos[i]).reduce((x, y) => (y < x ? y : x)));
  let nos = [...Array(N).keys()];
  if (alvo !== undefined && alvo !== null && alvo >= 0) {
    const ida = Array.from({ length: N }, () => []);
    for (const e of arestas) ida[e[0]].push(e[1]);
    const precisa = new Set([alvo]), pilha = [alvo];
    while (pilha.length) for (const v of ida[pilha.pop()]) if (!precisa.has(v)) { precisa.add(v); pilha.push(v); }
    nos = [...precisa];
  }
  const cmp = (x, y) => (x < y ? -1 : x > y ? 1 : 0);
  nos.sort((a, b) => {
    const ca = comp[a], cb = comp[b];
    return camada[ca] - camada[cb] || afetaComp[cb] - afetaComp[ca] || cmp(menor[ca], menor[cb]) ||
      afeta[b] - afeta[a] || cmp(caminhos[a], caminhos[b]);
  });
  if (alvo !== undefined && alvo !== null && alvo >= 0) { nos.splice(nos.indexOf(alvo), 1); nos.push(alvo); }
  return nos.map(i => ({ i, camada: camada[comp[i]], ciclo: membros[comp[i]].length > 1 }));
};

/**
 * Junta duas versões do mesmo projeto num desenho só (comparação de ramos, commits ou pull request).
 * antes/depois: saídas do analisador ({ nos:[{n,c,l}], arestas }), de preferência sem corte.
 * opcoes: { base, alvo, arquivosAntes, arquivosDepois (caminhos de código de cada versão), maxNos }.
 * Retorna o `depois` com os arquivos das ligações removidas e D.dif para o desenho.
 */
G.diferenca = function (antes, depois, opcoes = {}) {
  const maxNos = opcoes.maxNos || 600;
  const chave = (D, e) => D.nos[e[0]].c + '\n' + D.nos[e[1]].c;
  const ka = new Set(antes.arestas.map(e => chave(antes, e))), kd = new Set(depois.arestas.map(e => chave(depois, e)));
  const temAntes = opcoes.arquivosAntes ? new Set(opcoes.arquivosAntes) : new Set(antes.nos.map(n => n.c));
  const temDepois = opcoes.arquivosDepois ? new Set(opcoes.arquivosDepois) : new Set(depois.nos.map(n => n.c));
  // nós: os da versão nova + os que só aparecem nas ligações removidas
  const nos = depois.nos.map(n => ({ ...n })), idx = new Map(nos.map((n, i) => [n.c, i])), nomes = new Set(nos.map(n => n.n));
  const no = n => {
    if (!idx.has(n.c)) { const nome = nomes.has(n.n) ? n.c : n.n; idx.set(n.c, nos.length); nos.push({ ...n, n: nome }); nomes.add(nome); }
    return idx.get(n.c);
  };
  const removidas = antes.arestas.filter(e => !kd.has(chave(antes, e)))
    .map(e => [no(antes.nos[e[0]]), no(antes.nos[e[1]])]);
  const novas = depois.arestas.filter(e => !ka.has(chave(depois, e))).map(e => [e[0], e[1]]);
  let arestas = depois.arestas.slice();
  const mudou = new Uint8Array(nos.length);
  for (const [a, b] of novas.concat(removidas)) { mudou[a] = 1; mudou[b] = 1; }
  nos.forEach((n, i) => { if (!temAntes.has(n.c) || !temDepois.has(n.c)) mudou[i] = 1; });
  let manter = null;
  if (nos.length > maxNos) {   // projeto grande: ficam os arquivos que mudaram e os mais ligados
    const grau = new Int32Array(nos.length);
    for (const [a, b] of arestas) { grau[a]++; grau[b]++; }
    manter = [...nos.keys()].sort((a, b) => mudou[b] - mudou[a] || grau[b] - grau[a] || a - b).slice(0, maxNos).sort((a, b) => a - b);
  }
  let mapa = null, nosF = nos;
  if (manter) {
    mapa = new Map(manter.map((v, j) => [v, j]));
    nosF = manter.map(i => nos[i]);
  }
  const m = e => (mapa ? (mapa.has(e[0]) && mapa.has(e[1]) ? [mapa.get(e[0]), mapa.get(e[1])].concat(e.slice(2)) : null) : e);
  arestas = arestas.map(m).filter(Boolean);
  const dif = {
    base: opcoes.base || 'base', alvo: opcoes.alvo || 'versão nova',
    novas: novas.map(m).filter(Boolean), removidas: removidas.map(m).filter(Boolean),
    nosNovos: [], nosRemovidos: [], nNovas: novas.length, nRemovidas: removidas.length,
  };
  nosF.forEach((n, i) => {
    if (!temAntes.has(n.c)) dif.nosNovos.push(i);
    if (!temDepois.has(n.c)) dif.nosRemovidos.push(i);
  });
  return { ...depois, nos: nosF, arestas, dif };
};

})(typeof window !== 'undefined' ? window : globalThis);
