/* Grafo neon — desenho do grafo de dependências em Canvas, no estilo raio neon.
   Usado pelo site (index.html) e pelas páginas geradas pelo grafo_neon.py.
   API: GrafoNeon.montar(D) → { destruir() }, com D = { titulo, nos:[{n,c,l}], arestas:[[a,b]], ling, url?, blob? }
   (a → b quer dizer "a importa b"). A página precisa ter os elementos com os ids usados abaixo.
   Comparação de versões (opcional): D.dif = { base, alvo, novas:[[a,b]], removidas:[[a,b]], nosNovos:[i], nosRemovidos:[i] }.
   D.arestas é a versão nova; as removidas e os arquivos apagados entram só no desenho, como fantasmas. */
(function () {
'use strict';
const G = window.GrafoNeon = window.GrafoNeon || {};
const $ = id => document.getElementById(id);
const esc = t => String(t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
G.esc = esc;

/* Paletas: cores em [r, g, b] para compor com transparência; `css` vira as cores de destaque da página. */
const PALETAS = {
  neon: { nome: 'Neon', poeira: [120, 90, 155], tubo: [140, 92, 200], gancho: [150, 104, 212], raiz: [205, 160, 255], brilho: [175, 105, 230],
    fio: [226, 112, 255], acumulo: [255, 150, 255], pelo: [210, 165, 245], sombra: '#ff5cf4', glow: [255, 110, 245], tranca: [255, 150, 250],
    meio: [255, 215, 255], destaque: [255, 175, 255], dep: '#c9a6ff', rotuloSel: '#ff8cf7',
    ciclo: '#ff3b5c', cicloClaro: '#ff9db0', cicloNome: 'vermelhos', regra: '#ffb020', regraClaro: '#ffd27a', novo: '#3dff8f', novoClaro: '#a8ffcb', css: { mag: '#ff5cf4', lav: '#a77bd6' } },
  ouro: { nome: 'Ouro', poeira: [125, 105, 62], tubo: [150, 110, 40], gancho: [170, 125, 45], raiz: [255, 215, 140], brilho: [200, 150, 60],
    fio: [238, 192, 96], acumulo: [255, 222, 145], pelo: [228, 192, 122], sombra: '#ffb000', glow: [255, 190, 70], tranca: [255, 210, 120],
    meio: [255, 242, 205], destaque: [255, 226, 152], dep: '#e8c88a', rotuloSel: '#ffcf5c',
    ciclo: '#ff4040', cicloClaro: '#ff9c9c', cicloNome: 'vermelhos', regra: '#35d0ff', regraClaro: '#a5ecff', novo: '#3dff8f', novoClaro: '#a8ffcb', css: { mag: '#ffc94d', lav: '#c9a25a' } },
  gelo: { nome: 'Gelo', poeira: [72, 100, 140], tubo: [60, 110, 190], gancho: [70, 125, 205], raiz: [160, 220, 255], brilho: [80, 150, 230],
    fio: [110, 200, 255], acumulo: [165, 232, 255], pelo: [150, 200, 240], sombra: '#3ad1ff', glow: [90, 200, 255], tranca: [140, 220, 255],
    meio: [218, 246, 255], destaque: [172, 236, 255], dep: '#9fc3ff', rotuloSel: '#7fe3ff',
    ciclo: '#ff4d6d', cicloClaro: '#ffa3b4', cicloNome: 'vermelhos', regra: '#ffb020', regraClaro: '#ffd27a', novo: '#3dff8f', novoClaro: '#a8ffcb', css: { mag: '#5ce1ff', lav: '#7aa7d6' } },
  brasa: { nome: 'Brasa', poeira: [130, 72, 50], tubo: [170, 70, 30], gancho: [185, 80, 35], raiz: [255, 180, 110], brilho: [220, 100, 40],
    fio: [255, 142, 62], acumulo: [255, 192, 122], pelo: [240, 162, 102], sombra: '#ff6a00', glow: [255, 130, 50], tranca: [255, 172, 92],
    meio: [255, 232, 192], destaque: [255, 202, 142], dep: '#ffc48a', rotuloSel: '#ffb070',
    ciclo: '#2fd5ff', cicloClaro: '#9eeaff', cicloNome: 'azuis', regra: '#b07bff', regraClaro: '#d8c2ff', novo: '#3dff8f', novoClaro: '#a8ffcb', css: { mag: '#ff8a3d', lav: '#d08a5a' } },
};
G.paletas = PALETAS;
const rgba = (c, a) => 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + a + ')';
let paletaNome = 'neon';
try {
  const daUrl = new URLSearchParams(location.search).get('cor');
  const salva = localStorage.getItem('grafo-neon-cor');
  paletaNome = PALETAS[daUrl] ? daUrl : PALETAS[salva] ? salva : 'neon';
} catch (e) { /* sem acesso ao armazenamento */ }
function aplicarCss(P) {
  const nome = Object.keys(PALETAS).find(k => PALETAS[k] === P) || 'neon';
  document.documentElement.dataset.paleta = nome;
  if (G.ambiente) G.ambiente(nome);
  const r = document.documentElement.style;
  r.setProperty('--mag', P.css.mag); r.setProperty('--lav', P.css.lav); r.setProperty('--alerta', P.ciclo); r.setProperty('--regra', P.regra); r.setProperty('--novo', P.novo);
  document.querySelectorAll('.nome-cor-ciclo').forEach(el => { el.textContent = P.cicloNome; });
}

const rng = seed => () => {
  seed = (seed + 0x6D2B79F5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

// imports leves (só de tipo, dentro de função, implícitos) contam na estrutura? Por padrão, não:
// a ordem de leitura, a maior cadeia e o raio-X usam só os imports que rodam no carregamento, como os ciclos.
let contarLeves = false;
try { contarLeves = localStorage.getItem('grafo-neon-leves') === '1'; } catch (e) { /* sem armazenamento */ }
let instancia = null;   // só um desenho vivo por página (trocar uma opção remonta o mesmo projeto)

G.montar = function (D) {
  if (instancia) instancia.destruir();
  const fig = $('fig'), cv = $('cv'), ctx = cv.getContext('2d');
  const reduz = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const ac = new AbortController();
  const on = (el, ev, fn) => el.addEventListener(ev, fn, { signal: ac.signal });
  let vivo = true, rafId = 0, ro = null, P = PALETAS[paletaNome];
  aplicarCss(P);
  const destruir = () => { vivo = false; ac.abort(); if (ro) ro.disconnect(); cancelAnimationFrame(rafId); if (instancia && instancia.destruir === destruir) instancia = null; };
  instancia = { destruir };
  const N = D.nos.length, A = D.arestas, E = A.length;
  // AC: os imports que contam na estrutura (todos, ou só os que rodam no carregamento)
  const leveE = A.map(e => !!e[2]), nLeves = leveE.filter(Boolean).length;
  const AC = contarLeves ? A : A.filter(e => !e[2]);
  const caixaLeves = $('comLeves');
  if (caixaLeves) caixaLeves.checked = contarLeves;
  // comparação entre versões: imports novos em verde; removidos e arquivos apagados como fantasmas
  const DF = D.dif && typeof D.dif === 'object' ? D.dif : null;
  const RM = DF ? DF.removidas || [] : [], ER = RM.length;
  const fantasma = new Uint8Array(N), noNovo = new Uint8Array(N);
  if (DF) { for (const i of DF.nosRemovidos || []) fantasma[i] = 1; for (const i of DF.nosNovos || []) noNovo[i] = 1; }
  const nReais = N - fantasma.reduce((s, x) => s + x, 0);

  // estado da página
  fig.querySelectorAll('.vazio-fig').forEach(n => n.remove());
  $('ficha').hidden = true; $('limpar').hidden = true; $('busca').value = '';
  $('titulo').textContent = D.titulo;
  document.title = D.titulo + ' · Grafo neon';
  const lings = Object.entries(D.ling || {}).sort((a, b) => b[1] - a[1]).map(([k, v]) => k + ' (' + v + ')');
  $('meta').textContent = nReais + (nReais === 1 ? ' arquivo ligado' : ' arquivos ligados') + ' por ' + E + (E === 1 ? ' import' : ' imports') +
    (lings.length ? ', em ' + (lings.length > 1 ? lings.slice(0, -1).join(', ') + ' e ' + lings[lings.length - 1] : lings[0]) : '') +
    (DF ? '. Comparando com ' + DF.base : '') + '.';
  const origem = $('origem');
  if (origem) { origem.hidden = !D.url; if (D.url) origem.href = D.url; }

  if (!E && !ER) {
    const m = document.createElement('div');
    m.className = 'vazio-fig';
    m.textContent = 'Não encontrei imports entre os arquivos deste projeto.';
    fig.appendChild(m);
    fig.style.height = '';
    cv.hidden = true;
    $('formBusca').hidden = true;
    if ($('acoes')) $('acoes').hidden = true;
    $('cadeia').textContent = '';
    return { destruir };
  }
  cv.hidden = false;
  $('formBusca').hidden = false;
  if ($('acoes')) $('acoes').hidden = false;
  if ($('avisoImagem')) $('avisoImagem').textContent = '';

  /* ---------- estrutura do grafo (não depende da semente) ---------- */
  const out = [], inn = [], outE = [];
  for (let i = 0; i < N; i++) { out.push([]); inn.push([]); outE.push([]); }
  const inE = Array.from({ length: N }, () => []);
  A.forEach(([a, b], e) => { out[a].push(b); inn[b].push(a); outE[a].push(e); inE[b].push(e); });
  const grau = i => out[i].length + inn[i].length;

  // quebra ciclos com DFS: arestas de volta ficam fora do "dag"
  const dag = new Uint8Array(E).fill(1), cor = new Uint8Array(N);
  if (!contarLeves) for (let e = 0; e < E; e++) if (leveE[e]) dag[e] = 0;
  const ordem = [...Array(N).keys()].sort((a, b) => inn[a].length - inn[b].length || out[b].length - out[a].length);
  for (const s of ordem) {
    if (cor[s]) continue;
    cor[s] = 1;
    const pilha = [[s, 0]];
    while (pilha.length) {
      const t = pilha[pilha.length - 1], u = t[0];
      if (t[1] < outE[u].length) {
        const e = outE[u][t[1]++], v = A[e][1];
        if (!dag[e]) continue;
        if (cor[v] === 1) dag[e] = 0;
        else if (!cor[v]) { cor[v] = 1; pilha.push([v, 0]); }
      } else { cor[u] = 2; pilha.pop(); }
    }
  }
  // ordem topológica, camada (de cima) e altura (até a base)
  const gIn = new Int32Array(N);
  for (let e = 0; e < E; e++) if (dag[e]) gIn[A[e][1]]++;
  const topo = [];
  for (let i = 0; i < N; i++) if (!gIn[i]) topo.push(i);
  for (let k = 0; k < topo.length; k++)
    for (const e of outE[topo[k]]) if (dag[e] && --gIn[A[e][1]] === 0) topo.push(A[e][1]);
  const L = new Int32Array(N), h = new Int32Array(N);
  for (const u of topo) for (const e of outE[u]) if (dag[e]) { const v = A[e][1]; if (L[u] + 1 > L[v]) L[v] = L[u] + 1; }
  for (let k = topo.length - 1; k >= 0; k--) {
    const u = topo[k];
    for (const e of outE[u]) if (dag[e]) { const v = A[e][1]; if (h[v] + 1 > h[u]) h[u] = h[v] + 1; }
  }
  // tronco = maior cadeia de imports
  let raiz = 0;
  for (let i = 1; i < N; i++) if (h[i] > h[raiz] || (h[i] === h[raiz] && grau(i) > grau(raiz))) raiz = i;
  const tronco = [raiz], tpos = new Int32Array(N).fill(-1);
  tpos[raiz] = 0;
  for (let u = raiz; h[u] > 0;) {
    let m = -1;
    for (const e of outE[u]) if (dag[e]) { const v = A[e][1]; if (h[v] === h[u] - 1 && (m < 0 || grau(v) > grau(m))) m = v; }
    if (m < 0) break;
    tpos[m] = tronco.length; tronco.push(m); u = m;
  }
  // arquivos que ninguém importa descem para perto do que importam
  const temPai = new Uint8Array(N);
  for (let e = 0; e < E; e++) if (dag[e]) temPai[A[e][1]] = 1;
  for (let i = 0; i < N; i++) if (!temPai[i] && tpos[i] < 0) {
    let m = Infinity;
    for (const e of outE[i]) if (dag[e]) m = Math.min(m, L[A[e][1]]);
    if (m < Infinity) L[i] = Math.max(0, m - 1);
  }
  const nL = Math.max(2, tronco.length);
  // vizinhos pelos imports removidos: arquivos sem import na versão nova ficam perto de onde estavam
  const outR = [], innR = [];
  for (let i = 0; i < N; i++) { outR.push([]); innR.push([]); }
  for (const [a, b] of RM) { outR[a].push(b); innR[b].push(a); }
  for (let i = 0; i < N; i++) if (!grau(i) && (outR[i].length || innR[i].length)) {
    let soma = 0, c = 0;
    for (const v of outR[i]) { soma += L[v] - 1; c++; }
    for (const u of innR[i]) { soma += L[u] + 1; c++; }
    L[i] = Math.max(0, Math.round(soma / c));
  }
  // imports novos (índices em A)
  const chaveA = new Map(A.map(([a, b], e) => [a * 1e6 + b, e]));
  const novasE = DF ? (DF.novas || []).map(([a, b]) => chaveA.get(a * 1e6 + b)).filter(e => e !== undefined) : [];
  const novaE = new Uint8Array(E);
  for (const e of novasE) novaE[e] = 1;
  const mudados = new Set();
  for (const e of novasE) { mudados.add(A[e][0]); mudados.add(A[e][1]); }
  for (const [a, b] of RM) { mudados.add(a); mudados.add(b); }
  for (let i = 0; i < N; i++) if (fantasma[i] || noNovo[i]) mudados.add(i);

  // imports circulares (só os que rodam no carregamento)
  const cic = G.ciclos(N, A), tamComp = new Int32Array(N);
  for (let i = 0; i < N; i++) tamComp[cic.comp[i]]++;
  const cicloE = new Uint8Array(E);
  for (let e = 0; e < E; e++) { const [a, b, leve] = A[e]; if (!leve && cic.comp[a] === cic.comp[b] && tamComp[cic.comp[a]] > 1) cicloE[e] = 1; }
  const grupoDe = new Map();
  cic.grupos.forEach(gr => { for (const i of gr.nos) grupoDe.set(i, gr); });
  // ciclo "de pacote" (o __init__.py importa os módulos do pacote e eles importam o pacote): idioma conhecido do Python
  const caminhosNos = D.nos.map(n => n.c);
  for (const gr of cic.grupos) gr.pacote = !!(G.cicloDePacote && G.cicloDePacote(caminhosNos, gr.nos, A));
  const TXT_PACOTE = ' o idioma de pacote do Python, comum em apps Flask: o <code>__init__.py</code> cria o app e importa os módulos no fim, de propósito, e os módulos importam o pacote de volta. É intencional e não conta como alerta, mas deixa os arquivos presos um ao outro.';
  let modo = '';   // '' | 'ciclos' | 'regras' | 'mudancas': o que fica aceso enquanto o resto apaga
  const indice = new Map(D.nos.map((n, i) => [n.c, i]));
  const mortos = new Set((D.semUso || []).map(c => indice.get(c)).filter(i => i !== undefined));
  // no computador o palco inteiro cabe na tela: volta para o topo dele; no celular, para o desenho
  const irAoDesenho = () => {
    const r = fig.getBoundingClientRect(), h = window.innerHeight;
    if (r.top > -h * 0.25 && r.top < h * 0.5) return;   // o desenho já está à vista (no computador ele fica parado ao lado)
    fig.scrollIntoView({ behavior: reduz ? 'auto' : 'smooth', block: 'start' });
  };
  const nomeBtn = i => '<button type="button" class="chip mini" data-i="' + i + '">' + esc(D.nos[i].n) + '</button>';
  const secC = $('ciclos');
  if (secC) {
    const tot = cic.grupos.reduce((s, gr) => s + gr.nos.length, 0), nPac = cic.grupos.filter(gr => gr.pacote).length;
    const nReal = cic.grupos.length - nPac;
    $('ciclosResumo').innerHTML = cic.grupos.length
      ? cic.grupos.length + (cic.grupos.length > 1 ? ' grupos de arquivos se importam' : ' grupo de arquivos se importa') + ' em círculo (' + tot + ' arquivos, fios <span class="nome-cor-ciclo">' + P.cicloNome + '</span>).' +
        (nReal ? ' Em Python e JS isso pode quebrar a importação conforme a ordem; em qualquer linguagem, indica acoplamento forte.' : '') +
        (nPac ? '<span class="nota-pacote"> ' + (nPac === cic.grupos.length ? (nPac > 1 ? 'Todos seguem' : 'Ele segue') : nPac + (nPac > 1 ? ' deles seguem' : ' deles segue')) +
          TXT_PACOTE + '</span>' : '')
      : 'Nenhum import circular: nenhum grupo de arquivos se importa em círculo no carregamento.';
    secC.dataset.pacote = nPac;
    $('ciclosLista').innerHTML = cic.grupos.slice(0, 6).map(gr =>
      '<li' + (gr.pacote ? ' class="de-pacote"' : '') + '><b>' + gr.nos.length + ' arquivos' + (gr.pacote ? ', idioma de pacote' : '') + ':</b> ' +
      gr.caminho.map(nomeBtn).join(' <span class="seta">→</span> ') + '</li>').join('') +
      (cic.grupos.length > 6 ? '<li class="vazio">e mais ' + (cic.grupos.length - 6) + ' grupos</li>' : '');
    secC.dataset.n = nReal;
    const bc = $('btnCiclos');
    bc.hidden = !cic.grupos.length; bc.setAttribute('aria-pressed', 'false'); bc.textContent = 'Destacar ciclos';
  }

  // regras de arquitetura (grafo-neon.json): caminhos relativos à pasta analisada
  const relativoRaiz = c => (D.raiz && c.startsWith(D.raiz + '/') ? c.slice(D.raiz.length + 1) : c);
  const rg = D.config && typeof D.config === 'object' ? G.regras(D.config, D.nos.map(n => relativoRaiz(n.c)), A) : null;
  const violE = new Uint8Array(E), nosViol = new Set();
  if (rg) for (const v of rg.violacoes) { violE[v.e] = 1; nosViol.add(A[v.e][0]); nosViol.add(A[v.e][1]); }
  const secG = $('regrasArq');
  if (secG) {
    secG.hidden = !rg;
    if ($('legRegras')) $('legRegras').hidden = !(rg && rg.violacoes.length);
    if (rg) {
      const nv = rg.violacoes.length;
      secG.dataset.n = nv;
      $('regrasResumo').textContent = nv
        ? nv + (nv > 1 ? ' imports quebram' : ' import quebra') + ' as regras do grafo-neon.json (fios tracejados).'
        : 'Nenhum import quebra as regras do grafo-neon.json.';
      $('regrasCamadas').textContent = rg.camadas.length ? 'Camadas: ' + rg.camadas.map(n => n + ' (' + (rg.porCamada[n] || 0) + ')').join(' · ') : '';
      const porRegra = new Map();
      for (const v of rg.violacoes) { if (!porRegra.has(v.regra)) porRegra.set(v.regra, []); porRegra.get(v.regra).push(v); }
      $('regrasLista').innerHTML = [...porRegra].map(([regra, vs]) => '<li><b>' + esc(regra) + '</b> (' + vs.length + '): ' +
        vs.slice(0, 5).map(v => nomeBtn(A[v.e][0]) + ' <span class="seta-regra">→</span> ' + nomeBtn(A[v.e][1])).join(' · ') +
        (vs.length > 5 ? ' <span class="vazio">e mais ' + (vs.length - 5) + '</span>' : '') + '</li>').join('');
      const er = $('regrasErros');
      er.hidden = !rg.erros.length;
      er.textContent = rg.erros.length ? 'Problemas no grafo-neon.json: ' + rg.erros.join('; ') + '.' : '';
      const br = $('btnRegras');
      br.hidden = !nv; br.setAttribute('aria-pressed', 'false'); br.textContent = 'Destacar violações';
    }
  }

  // comparação de versões: resumo e lista do que mudou
  const secM = $('mudancas');
  if (secM) {
    secM.hidden = !DF;
    if ($('legDif')) $('legDif').hidden = !DF;
    if (DF) {
      const nn = DF.nNovas != null ? DF.nNovas : novasE.length, nr = DF.nRemovidas != null ? DF.nRemovidas : ER;
      const an = (DF.nosNovos || []).length, aa = (DF.nosRemovidos || []).length;
      const emCiclo = novasE.filter(e => cicloE[e]).length;
      secM.dataset.n = nn + nr;
      const pl = (n, um, varios) => n + ' ' + (n === 1 ? um : varios);
      $('mudancasResumo').innerHTML = 'Comparando <b>' + esc(DF.alvo || 'a versão nova') + '</b> com <b>' + esc(DF.base || 'a base') + '</b>: ' +
        (nn || nr ? pl(nn, 'import novo', 'imports novos') + ' (fios verdes) e ' + pl(nr, 'removido', 'removidos') + ' (fios pontilhados)'
          : 'nenhuma mudança nos imports entre arquivos') +
        (an || aa ? '; ' + pl(an, 'arquivo novo', 'arquivos novos') + ' e ' + pl(aa, 'apagado', 'apagados') : '') + '.' +
        (emCiclo ? ' <span class="alerta">' + pl(emCiclo, 'import novo faz', 'imports novos fazem') + ' parte de um ciclo.</span>' : '');
      const item = (a, b, cls, seta) => '<li class="' + cls + '">' + nomeBtn(a) + ' <span class="seta-dif">' + seta + '</span> ' + nomeBtn(b) + '</li>';
      $('mudancasLista').innerHTML =
        novasE.slice(0, 8).map(e => item(A[e][0], A[e][1], 'nova' + (cicloE[e] ? ' em-ciclo' : ''), '→')).join('') +
        (novasE.length > 8 ? '<li class="vazio">e mais ' + (novasE.length - 8) + ' imports novos</li>' : '') +
        RM.slice(0, 8).map(([a, b]) => item(a, b, 'removida', '⇢')).join('') +
        (ER > 8 ? '<li class="vazio">e mais ' + (ER - 8) + ' removidos</li>' : '');
      const bm = $('btnMudancas');
      bm.hidden = !mudados.size; bm.setAttribute('aria-pressed', 'false'); bm.textContent = 'Destacar mudanças';
    }
  }

  // raio-X: quanto cada arquivo puxa e quanto depende dele
  const rx = G.raioX(N, AC), secR = $('raiox');
  const notaLeves = !nLeves ? '' : !contarLeves ? ' Conta só os imports que rodam no carregamento, como em Alertas: ' + nLeves +
    (nLeves > 1 ? ' imports só de tipo ou dentro de funções ficaram de fora' : ' import só de tipo ou dentro de função ficou de fora') + ' (dá para incluir em Ajustes).'
    : ' Conta também ' + nLeves + (nLeves > 1 ? ' imports só de tipo ou de dentro de funções' : ' import só de tipo ou de dentro de função') +
      ', por isso pode juntar em ciclo arquivos que não aparecem em Alertas (dá para tirar em Ajustes).';
  if (secR) {
    const pct = v => Math.round(100 * v / Math.max(1, N - 1));
    const linhas = val => [...Array(N).keys()].filter(i => val[i] > 0)
      .sort((a, b) => val[b] - val[a] || grau(b) - grau(a)).slice(0, 6)
      .map(i => '<div class="rx-linha">' + nomeBtn(i) + '<span class="rx-barra"><i style="width:' + Math.max(3, pct(val[i])) +
        '%"></i></span><span class="rx-num">' + val[i] + '</span></div>').join('') || '<span class="vazio">nenhum</span>';
    $('rxCriticos').innerHTML = linhas(rx.afeta);
    $('rxPesados').innerHTML = linhas(rx.puxa);
    let maisCritico = 0;
    for (let i = 1; i < N; i++) if (rx.afeta[i] > rx.afeta[maisCritico]) maisCritico = i;
    let txt = 'Maior cadeia: ' + tronco.length + ' arquivos. Cada arquivo importa em média ' + (AC.length / N).toFixed(1).replace('.', ',') +
      ' outros do projeto. Uma mudança em ' + D.nos[maisCritico].n + ' pode chegar a ' + pct(rx.afeta[maisCritico]) + '% dos arquivos.';
    if (D.lidos && !DF) {
      const cortados = D.lidos - N - (D.nSoltos || 0);
      txt += ' Dos ' + D.lidos + ' arquivos de código lidos, ' + N + ' estão no desenho' + (cortados > 0 ? ' (' + cortados + ' ficaram de fora pelo limite de tamanho)' : '') + '.';
    }
    $('rxResumo').textContent = txt + notaLeves;
    const dm = $('rxMortos'), nm = D.nSemUso || 0, np = D.nSemUsoPublico || 0;
    if (dm) {
      dm.hidden = !nm && !np;
      dm.dataset.n = nm;
      const dp = $('rxPublicos');
      if (dp) {
        dp.hidden = !np;
        if (np) {
          dp.querySelector('summary').textContent = np + (np > 1 ? ' módulos públicos sem uso interno' : ' módulo público sem uso interno');
          $('rxPublicosLista').innerHTML = (D.semUsoPublico || []).map(c => indice.has(c)
            ? nomeBtn(indice.get(c)).replace('class="chip mini"', 'class="chip mini" title="' + esc(c) + '"')
            : '<span class="chip mini fora">' + esc(c) + '</span>').join('');
        }
      }
      if ($('rxMortosExpl')) $('rxMortosExpl').hidden = !nm;
      if (!nm) {
        if ($('rxMortosResumo')) $('rxMortosResumo').textContent = 'Nenhum arquivo parece código morto.';
        $('rxMortosLista').innerHTML = ''; $('rxMortosFora').hidden = true;
      }
      if (nm) {
        const lista = D.semUso || [], dentro = [], fora = [];
        for (const c of lista) (indice.has(c) ? dentro : fora).push(c);
        const resumo = nm + (nm > 1 ? ' arquivos que ninguém importa.' : ' arquivo que ninguém importa.');
        if ($('rxMortosResumo')) $('rxMortosResumo').textContent = resumo;
        else if (dm.querySelector('summary')) dm.querySelector('summary').textContent = 'Possível código morto: ' + resumo;
        $('rxMortosLista').innerHTML = dentro.map(c => nomeBtn(indice.get(c)).replace('class="chip mini"', 'class="chip mini" title="' + esc(c) + '"')).join('');
        const pf = $('rxMortosFora'), resto = nm - lista.length;
        pf.hidden = !fora.length && resto <= 0;
        pf.textContent = (fora.length ? 'Fora do desenho: ' + fora.join(' · ') : '') + (resto > 0 ? (fora.length ? ' … ' : '') + 'e mais ' + resto : '');
      }
    }
    const ds = $('rxSoltos');
    ds.hidden = !D.nSoltos;
    if (D.nSoltos) {
      ds.querySelector('summary').textContent = D.nSoltos + (D.nSoltos > 1 ? ' arquivos sem nenhuma ligação' : ' arquivo sem nenhuma ligação') + ' (fora do desenho)';
      ds.querySelector('p').textContent = D.soltos.join(' · ') + (D.nSoltos > D.soltos.length ? ' …' : '');
    }
  }
  // roteiro de leitura: da base (não importa nada) até os pontos de entrada; ciclos juntos
  const caminhosRel = D.nos.map(n => relativoRaiz(n.c));
  const rot = G.roteiro(N, AC, caminhosRel, undefined, contarLeves).filter(x => grau(x.i) > 0);
  const posRot = new Map(rot.map((x, k) => [x.i, k]));
  const secRot = $('roteiro');
  let rotTodos = false;
  const desenharRoteiro = () => {
    if (!secRot) return;
    const nCam = rot.length ? rot[rot.length - 1].camada : 0, mostrar = rotTodos ? rot.length : Math.min(rot.length, 12);
    $('roteiroResumo').textContent = rot.length
      ? 'Uma ordem para ler o projeto e entender como ele se encaixa: ' + rot.length + ' arquivos em ' + nCam + (nCam === 1 ? ' camada' : ' camadas') +
        ', da base (que não importa nada do projeto) até os pontos de entrada. Cada arquivo vem depois do que ele importa; quem se importa em círculo aparece junto.' + notaLeves
      : '';
    let html = '', camada = 0;
    for (let k = 0; k < mostrar; k++) {
      const x = rot[k];
      if (x.camada !== camada) {
        if (camada) html += '</ol>';
        camada = x.camada;
        html += '<h4>Camada ' + camada + (camada === 1 ? ' · base' : '') + '</h4><ol start="' + (k + 1) + '">';
      }
      html += '<li>' + nomeBtn(x.i) + (x.ciclo ? ' <span class="rot-ciclo">' + (contarLeves ? '↻ ciclo com imports leves' : '↻ ciclo') + '</span>' : '') +
        ' <span class="rot-cam">' + esc(caminhosRel[x.i]) + '</span></li>';
    }
    $('roteiroLista').innerHTML = html + (camada ? '</ol>' : '');
    const bm = $('roteiroMais');
    bm.hidden = rot.length <= 12;
    bm.textContent = rotTodos ? 'Mostrar menos' : 'Mostrar todos (' + rot.length + ')';
    secRot.hidden = !rot.length;
    secRot.dataset.n = rot.length;
  };
  desenharRoteiro();
  const roteiroMarkdown = () => {
    const linhas = ['# Roteiro de leitura · ' + D.titulo, '',
      'Comece pela base (arquivos que não importam nada do projeto) e suba até os pontos de entrada. Cada arquivo vem depois do que ele importa.'];
    let camada = 0;
    for (const x of rot) {
      if (x.camada !== camada) { camada = x.camada; linhas.push('', '## Camada ' + camada + (camada === 1 ? ' · base (não importa nada do projeto)' : ''), ''); }
      linhas.push('- [ ] `' + caminhosRel[x.i] + '`' + (x.ciclo ? ' ↻ ciclo' : ''));
    }
    linhas.push('', '<sub>Gerado pelo [Grafo neon](https://github.com/Netero-mac/Grafo-neon).</sub>', '');
    return linhas.join('\n');
  };
  async function copiar(txt) {
    try { await navigator.clipboard.writeText(txt); return true; } catch (e) { /* sem acesso: tenta o jeito antigo */ }
    const ta = document.createElement('textarea');
    ta.value = txt; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
    ta.remove();
    return ok;
  }

  $('cadeia').innerHTML = '<b>Maior cadeia (' + tronco.length + ' arquivos):</b> ' + tronco.map(i => esc(D.nos[i].n)).join(' → ');
  $('lista').innerHTML = D.nos.map(n => '<option value="' + esc(n.n) + '">').join('');

  /* ---------- posições (dependem da semente) ---------- */
  let semente = 1 + Math.floor(Math.random() * 1e6);
  const X = new Float64Array(N), Y = new Float64Array(N);

  function posicionar() {
    const R = rng(semente);
    const gauss = () => { let u = 0; while (!u) u = R(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(6.2832 * R()); };
    const fase = R() * 6.28, fase2 = R() * 6.28, inclina = (R() - 0.5) * 0.14, tl = tronco.length;
    const jit = 0.42 / (nL - 1);
    for (let i = 0; i < N; i++) {
      if (tpos[i] >= 0) {
        const t = tl > 1 ? tpos[i] / (tl - 1) : 0;
        Y[i] = t;
        X[i] = 0.5 + inclina * (t - 0.35) + 0.04 * Math.sin(t * 4.5 + fase) + 0.018 * Math.sin(t * 11 + fase2);
      } else {
        Y[i] = Math.min(0.99, Math.max(0.03, L[i] / (nL - 1) + (R() * 2 - 1) * jit));
        X[i] = 0.5 + gauss() * 0.2;
      }
    }
    for (let it = 0; it < 30; it++) {
      for (let i = 0; i < N; i++) {
        if (tpos[i] >= 0) continue;
        let s = 0, c = 0;
        for (const v of out[i]) { s += X[v]; c++; }
        for (const v of inn[i]) { s += X[v]; c++; }
        for (const v of outR[i]) { s += X[v]; c++; }
        for (const v of innR[i]) { s += X[v]; c++; }
        if (c) X[i] = X[i] * 0.65 + (s / c) * 0.35 + gauss() * 0.02;
      }
      let m = 0, c = 0, q = 0;
      for (let i = 0; i < N; i++) if (tpos[i] < 0) { m += X[i]; c++; }
      if (!c) break;
      m /= c;
      for (let i = 0; i < N; i++) if (tpos[i] < 0) q += (X[i] - m) ** 2;
      const k = q > 1e-9 ? 0.24 / Math.sqrt(q / c) : 1;
      for (let i = 0; i < N; i++) if (tpos[i] < 0) X[i] = 0.5 + (X[i] - m) * k;
    }
    for (let i = 0; i < N; i++) {
      if (tpos[i] >= 0) continue;
      const y = Math.min(1, Y[i] / 0.3), cone = 0.3 + 0.7 * y * y * (3 - 2 * y);
      X[i] = 0.5 + 0.4 * Math.tanh((X[i] - 0.5) * cone / 0.4);
    }
  }

  /* ---------- desenho ---------- */
  const base = document.createElement('canvas'), brilho = document.createElement('canvas');
  let W = 0, H = 0, dpr = 1, s = 1, PX = null, PY = null, sel = -1, foco = null, rotulos = [];

  function tamanho() {
    W = fig.clientWidth;
    H = Math.round(Math.max(480, W * 1.3));
    fig.style.height = H + 'px';
    dpr = Math.min(2, window.devicePixelRatio || 1);
    for (const c of [cv, base, brilho]) { c.width = Math.round(W * dpr); c.height = Math.round(H * dpr); }
    s = Math.max(0.5, W / 850);
  }

  function calcFoco(i) {
    const desc = new Set([i]), q = [i];
    while (q.length) { const u = q.pop(); for (const v of out[u]) if (!desc.has(v)) { desc.add(v); q.push(v); } }
    const ar = new Uint8Array(E);
    for (let e = 0; e < E; e++) { const [a, b] = A[e]; if ((desc.has(a) && desc.has(b)) || b === i) ar[e] = 1; }
    return { desc, ar };
  }

  function linha(g, pts) {
    g.beginPath(); g.moveTo(pts[0][0], pts[0][1]);
    for (let k = 1; k < pts.length; k++) g.lineTo(pts[k][0], pts[k][1]);
    g.stroke();
  }

  // alvo/alvoBrilho: canvases de destino (a tela por padrão); opcoes.maxRotulos limita os nomes
  // passar o mouse: acende só as ligações diretas do arquivo (o que ele importa e quem o importa) e apaga o resto
  let hov = -1, pedidoHov = 0, hoverOk = true;
  function focoDireto(i) {
    const desc = new Set([i]), ar = new Uint8Array(E);
    for (const e of outE[i]) { ar[e] = 1; desc.add(A[e][1]); }
    for (const e of inE[i]) { ar[e] = 1; desc.add(A[e][0]); }
    return { desc, ar, direto: true };
  }
  function desenhar(alvo = base, alvoBrilho = brilho, opcoes = {}) {
    if (hov < 0 || alvo !== base) return desenharCom(alvo, alvoBrilho, opcoes);
    const s0 = sel, f0 = foco;
    sel = hov; foco = focoDireto(hov);
    try { return desenharCom(alvo, alvoBrilho, opcoes); } finally { sel = s0; foco = f0; }
  }
  function desenharCom(alvo, alvoBrilho, opcoes) {
    const t = H * 0.045, b = H * 0.04;
    PX = new Float64Array(N); PY = new Float64Array(N);
    for (let i = 0; i < N; i++) { PX[i] = X[i] * W; PY[i] = t + Y[i] * (H - t - b); }
    const R = rng(semente * 7 + 13);
    const g = alvo.getContext('2d'), gb = alvoBrilho.getContext('2d');
    for (const c of [g, gb]) {
      c.setTransform(dpr, 0, 0, dpr, 0, 0); c.globalAlpha = 1; c.shadowBlur = 0;
      c.globalCompositeOperation = 'source-over'; c.lineCap = 'round'; c.lineJoin = 'round';
    }
    g.fillStyle = '#000'; g.fillRect(0, 0, W, H);
    gb.clearRect(0, 0, W, H);
    const alfa = e => (foco ? (foco.ar[e] ? 1 : foco.direto ? 0.06 : 0.22) : modo === 'ciclos' ? (cicloE[e] ? 1 : 0.12) : modo === 'regras' ? (violE[e] ? 1 : 0.12)
      : modo === 'mudancas' ? (novaE[e] ? 1 : 0.12) : 1);

    // poeira de fundo
    const nb = Math.round(170 * W * H / (850 * 1100));
    g.lineWidth = 1; g.strokeStyle = rgba(P.poeira, 0.24);
    for (let i = 0; i < nb; i++) {
      const x = R() * W, y = R() * H, a = R() * 6.28, l = (8 + R() * 22) * Math.max(s, 0.7);
      g.beginPath(); g.moveTo(x, y);
      g.quadraticCurveTo(x + Math.cos(a + 1) * l * 0.6, y + Math.sin(a + 1) * l * 0.6, x + Math.cos(a) * l, y + Math.sin(a) * l);
      g.stroke();
    }

    // geometria dos fios (vários filamentos por import quando o projeto é pequeno)
    const F = Math.max(1, Math.min(4, Math.round(900 / E)));
    const geo = new Float32Array(E * F * 8), j = 3 * s;
    for (let e = 0; e < E; e++) {
      const [a, bb] = A[e], x0 = PX[a], y0 = PY[a], x3 = PX[bb], y3 = PY[bb];
      const dy = y3 - y0, ady = Math.abs(dy), raso = ady < 12 ? 28 * s : 0;
      const amp = W * (0.06 + 0.3 * Math.min(1, ady / (H * 0.45))) * (dag[e] ? 1 : 1.4);
      for (let f = 0; f < F; f++) {
        const k = (e * F + f) * 8;
        geo[k] = x0 + (R() - 0.5) * j; geo[k + 1] = y0 + (R() - 0.5) * j;
        geo[k + 2] = x0 + (R() * 2 - 1) * amp; geo[k + 3] = y0 + dy * (0.25 + R() * 0.2) - raso;
        geo[k + 4] = x3 + (R() * 2 - 1) * amp; geo[k + 5] = y3 - dy * (0.25 + R() * 0.2) - raso;
        geo[k + 6] = x3 + (R() - 0.5) * j; geo[k + 7] = y3 + (R() - 0.5) * j;
      }
    }
    const curva = k => {
      g.beginPath(); g.moveTo(geo[k], geo[k + 1]);
      g.bezierCurveTo(geo[k + 2], geo[k + 3], geo[k + 4], geo[k + 5], geo[k + 6], geo[k + 7]); g.stroke();
    };
    // Uma passada desenha todos os fios com o mesmo estilo. Em projetos grandes, junta 48 fios por traço:
    // com milhares de imports, um traço por fio deixa o desenho lento e a diferença não aparece.
    const LOTE = E > 2000 ? 48 : 1;
    const passada = (fibras, extra) => {
      let a = -1, n = 0;
      for (let e = 0; e < E; e++) {
        const ae = alfa(e) * (extra ? extra(e) : 1);
        if (ae !== a || n >= LOTE) { if (n) g.stroke(); g.beginPath(); g.globalAlpha = a = ae; n = 0; }
        for (let f = 0; f < fibras; f++) {
          const k = (e * F + f) * 8;
          g.moveTo(geo[k], geo[k + 1]); g.bezierCurveTo(geo[k + 2], geo[k + 3], geo[k + 4], geo[k + 5], geo[k + 6], geo[k + 7]);
        }
        n++;
      }
      if (n) g.stroke();
    };
    const ponto = (k, tt) => {
      const u = 1 - tt;
      return [u * u * u * geo[k] + 3 * u * u * tt * geo[k + 2] + 3 * u * tt * tt * geo[k + 4] + tt * tt * tt * geo[k + 6],
              u * u * u * geo[k + 1] + 3 * u * u * tt * geo[k + 3] + 3 * u * tt * tt * geo[k + 5] + tt * tt * tt * geo[k + 7]];
    };

    // ganchos grossos e pelos finos na borda da nuvem
    const ganchos = [], pelos = [];
    for (let i = 0; i < N; i++) {
      const dx = X[i] - 0.5, r1 = R(), r2 = R(), r3 = R();
      if (Math.abs(dx) > 0.08 && r1 < 0.7) {
        const sx = Math.sign(dx) || 1, l = (20 + r2 * 50) * s * 1.3, vy = r3 < 0.5 ? -1 : 1, x0 = PX[i], y0 = PY[i];
        ganchos.push([i, x0, y0, x0 + sx * l * 0.9, y0 + vy * l * 0.1, x0 + sx * l * 1.15, y0 + vy * l * 0.7, x0 + sx * l * 0.6, y0 + vy * l * 0.95]);
      }
    }
    function galho(x, y, ang, len, prof, dono) {
      const pts = [[x, y]];
      let a = ang;
      for (let k = 0; k < 4; k++) { a += (R() - 0.5) * 0.7; x += Math.cos(a) * len / 4; y += Math.sin(a) * len / 4; pts.push([x, y]); }
      pelos.push([dono, pts]);
      if (prof > 0) { const n = R() < 0.6 ? 2 : 1; for (let f = 0; f < n; f++) galho(x, y, a + (R() - 0.5) * 1.8, len * (0.45 + R() * 0.3), prof - 1, dono); }
    }
    for (const gc of ganchos) {
      const sx = Math.sign(gc[7] - gc[1]) || 1;
      galho(gc[7], gc[8], sx > 0 ? (R() - 0.5) : Math.PI + (R() - 0.5), (14 + R() * 26) * s * 1.4, 2, gc[0]);
    }
    const chancePelo = Math.min(0.6, 500 / E);   // no máximo ~500 pelos, por maior que seja o projeto
    for (let e = 0; e < E; e++) {
      const r = R(), tt = 0.35 + R() * 0.3, ang = R();
      if (r < chancePelo) {
        const [x, y] = ponto(e * F * 8, tt);
        const dx = x - W / 2;
        if (Math.abs(dx) > W * 0.16) galho(x, y, (dx > 0 ? 0 : Math.PI) + (ang - 0.5) * 1.4, (12 + R() * 28) * s * 1.4, 2, -1 - e);
      }
    }

    // 1) tubos largos
    g.strokeStyle = rgba(P.tubo, 0.15); g.lineWidth = Math.max(5, 11 * s);
    passada(1);
    g.strokeStyle = rgba(P.gancho, 0.34); g.lineWidth = Math.max(4, 9 * s);
    for (const gc of ganchos) {
      g.globalAlpha = foco ? (foco.desc.has(gc[0]) ? 1 : 0.22) : modo ? 0.15 : 1;
      g.beginPath(); g.moveTo(gc[1], gc[2]); g.bezierCurveTo(gc[3], gc[4], gc[5], gc[6], gc[7], gc[8]); g.stroke();
    }
    g.globalAlpha = 1;
    const luzRaiz = g.createRadialGradient(PX[raiz], PY[raiz], 0, PX[raiz], PY[raiz], 26 * s + 8);
    luzRaiz.addColorStop(0, rgba(P.raiz, 0.75)); luzRaiz.addColorStop(1, rgba(P.raiz, 0));
    g.fillStyle = luzRaiz; g.beginPath(); g.arc(PX[raiz], PY[raiz], 26 * s + 8, 0, 6.2832); g.fill();

    // 2) brilho médio, 3) filamentos finos e um leve acúmulo de luz
    g.strokeStyle = rgba(P.brilho, 0.07); g.lineWidth = Math.max(2, 4 * s);
    passada(F);
    g.strokeStyle = rgba(P.fio, 0.5); g.lineWidth = Math.max(0.6, 1.0 * s);
    passada(F, e => (A[e][2] ? 0.55 : 1));
    g.globalCompositeOperation = 'lighter';
    g.strokeStyle = rgba(P.acumulo, 0.035); g.lineWidth = Math.max(0.6, 1.0 * s);
    passada(F);
    g.globalCompositeOperation = 'source-over';
    g.strokeStyle = rgba(P.pelo, 0.6); g.lineWidth = 0.7;
    for (const [dono, pts] of pelos) {
      g.globalAlpha = foco ? (dono >= 0 ? (foco.desc.has(dono) ? 1 : 0.2) : (foco.ar[-1 - dono] ? 1 : 0.2)) : modo ? 0.15 : 1;
      linha(g, pts);
    }
    g.globalAlpha = 1;

    // imports circulares em vermelho
    if (cic.grupos.length) {
      // traço escuro embaixo e vermelho por cima, sem soma de luz, para não virar rosa no meio do roxo
      for (const [cor, larg, sombra] of [['rgba(20,0,8,0.55)', 3.2, 0], [P.ciclo, modo === 'ciclos' ? 1.8 : 1.3, modo === 'ciclos' ? 10 : 6]]) {
        g.strokeStyle = cor; g.lineWidth = Math.max(0.9, larg * s);
        g.shadowColor = P.ciclo; g.shadowBlur = sombra;
        for (let e = 0; e < E; e++) if (cicloE[e]) { g.globalAlpha = foco && !foco.ar[e] ? 0.25 : modo && modo !== 'ciclos' ? 0.2 : 1; curva(e * F * 8); }
      }
      g.shadowBlur = 0; g.globalAlpha = 1;
    }

    // imports que quebram as regras de arquitetura: tracejados na cor de alerta da paleta
    if (rg && rg.violacoes.length) {
      const k = Math.max(s, 0.7);
      g.setLineDash([7 * k, 5 * k]);
      for (const [cor, larg, sombra] of [['rgba(20,10,0,0.55)', 3.2, 0], [P.regra, modo === 'regras' ? 1.9 : 1.4, modo === 'regras' ? 10 : 6]]) {
        g.strokeStyle = cor; g.lineWidth = Math.max(0.9, larg * s);
        g.shadowColor = P.regra; g.shadowBlur = sombra;
        for (const v of rg.violacoes) { g.globalAlpha = foco && !foco.ar[v.e] ? 0.25 : modo && modo !== 'regras' ? 0.2 : 1; curva(v.e * F * 8); }
      }
      g.setLineDash([]); g.shadowBlur = 0; g.globalAlpha = 1;
    }

    // comparação: removidos como fantasmas pontilhados, novos em verde, e os arquivos novos e apagados
    if (DF && (ER || novasE.length || mudados.size)) {
      const vis = (a, b) => (foco ? (a === sel || b === sel ? 1 : 0.18) : modo && modo !== 'mudancas' ? 0.15 : 1);
      const k = Math.max(s, 0.7);
      g.setLineDash([2 * k, 4 * k]);
      const doSel = r => foco && (RM[r][0] === sel || RM[r][1] === sel);
      for (const [cor, larg, so] of [['rgba(0,0,0,0.6)', 2.6, false], ['rgba(214,204,228,0.62)', 1.1, false],
        ['rgba(0,0,0,0.7)', 3.4, true], ['rgba(240,234,250,0.95)', 1.7, true]]) {
        g.strokeStyle = cor; g.lineWidth = Math.max(0.8, larg * s);
        for (let r = 0; r < ER; r++) {
          if (so && !doSel(r)) continue;
          const [a, bb] = RM[r], x0 = PX[a], y0 = PY[a], x3 = PX[bb], y3 = PY[bb], dy = y3 - y0;
          const amp = W * (0.05 + 0.22 * Math.min(1, Math.abs(dy) / (H * 0.45))) * (((a * 31 + bb * 17) % 2) ? 1 : -1);
          g.globalAlpha = vis(a, bb);
          g.beginPath(); g.moveTo(x0, y0);
          g.bezierCurveTo(x0 + amp, y0 + dy * 0.3, x3 + amp, y3 - dy * 0.3, x3, y3); g.stroke();
        }
      }
      g.setLineDash([]);
      for (const [cor, larg, sombra] of [['rgba(0,20,8,0.55)', 3.2, 0], [P.novo, modo === 'mudancas' ? 1.8 : 1.3, modo === 'mudancas' ? 10 : 6]]) {
        g.strokeStyle = cor; g.lineWidth = Math.max(0.9, larg * s);
        g.shadowColor = P.novo; g.shadowBlur = sombra;
        for (const e of novasE) { g.globalAlpha = foco && !foco.ar[e] ? 0.25 : modo && modo !== 'mudancas' ? 0.2 : 1; curva(e * F * 8); }
      }
      g.shadowBlur = 0;
      for (let i = 0; i < N; i++) {
        if (!fantasma[i] && !noNovo[i]) continue;
        g.globalAlpha = foco ? (i === sel || foco.desc.has(i) || outR[sel].includes(i) || innR[sel].includes(i) ? 1 : 0.3) : modo && modo !== 'mudancas' ? 0.2 : 1;
        g.beginPath(); g.arc(PX[i], PY[i], 3.2 * k, 0, 6.2832);
        if (noNovo[i]) { g.fillStyle = P.novo; g.shadowColor = P.novo; g.shadowBlur = 8; g.fill(); g.shadowBlur = 0; }
        else { g.fillStyle = '#000'; g.fill(); g.strokeStyle = 'rgba(214,204,228,0.8)'; g.lineWidth = 1.2; g.stroke(); }
      }
      g.globalAlpha = 1;
    }

    // 4) tronco em raio
    const base0 = tronco.map(i => [PX[i], PY[i]]);
    if (base0.length < 2) base0.push([base0[0][0], base0[0][1] + H * 0.25]);
    const suave = [base0[0]];
    for (let k = 0; k < base0.length - 1; k++) {
      const p0 = base0[Math.max(0, k - 1)], p1 = base0[k], p2 = base0[k + 1], p3 = base0[Math.min(base0.length - 1, k + 2)];
      for (let q = 1; q <= 6; q++) {
        const t2 = q / 6, t3 = t2 * t2, t4 = t3 * t2;
        suave.push([0, 1].map(c => 0.5 * ((2 * p1[c]) + (-p0[c] + p2[c]) * t2 + (2 * p0[c] - 5 * p1[c] + 4 * p2[c] - p3[c]) * t3 + (-p0[c] + 3 * p1[c] - 3 * p2[c] + p3[c]) * t4)));
      }
    }
    // reamostra a curva em passos largos para o raio ter zigue-zague visível
    const passo = Math.max(22, H / 34), grosso = [suave[0]];
    let acum = 0;
    for (let k = 1; k < suave.length; k++) {
      acum += Math.hypot(suave[k][0] - suave[k - 1][0], suave[k][1] - suave[k - 1][1]);
      if (acum >= passo || k === suave.length - 1) { grosso.push(suave[k]); acum = 0; }
    }
    const raio = (pts, d, min) => {
      const res = [pts[0]];
      const sub = (a, c, n) => {
        const dx = c[0] - a[0], dy = c[1] - a[1], l = Math.hypot(dx, dy);
        if (l < min || n > 12) { res.push(c); return; }
        const off = (R() - 0.5) * l * d;
        const m = [(a[0] + c[0]) / 2 - dy / l * off, (a[1] + c[1]) / 2 + dx / l * off];
        sub(a, m, n + 1); sub(m, c, n + 1);
      };
      for (let k = 1; k < pts.length; k++) sub(pts[k - 1], pts[k], 0);
      return res;
    };
    const principal = raio(grosso, 0.5, 2.5 * Math.max(s, 0.6));
    const trancas = [0, 1, 2].map(() => raio(grosso, 0.75, 3));
    const forks = [];
    for (let k = 6; k < principal.length - 4; k += 9) {
      if (R() < 0.45) {
        const p = principal[k], ang = Math.PI / 2 + (R() < 0.5 ? -1 : 1) * (0.5 + R() * 0.8), l = (12 + R() * 40) * s * 1.3;
        forks.push(raio([p, [p[0] + Math.cos(ang) * l, p[1] + Math.sin(ang) * l]], 0.6, 2));
      }
    }
    const aT = foco ? (tronco.some(i => foco.desc.has(i)) ? 1 : 0.35) : modo ? 0.12 : 1;
    for (const c of [g, gb]) {
      c.globalCompositeOperation = 'lighter';
      c.globalAlpha = c === g ? aT : 1;
      c.shadowColor = P.sombra; c.shadowBlur = 16 * s + 4;
      c.strokeStyle = rgba(P.glow, 0.5); c.lineWidth = 2.6 * s + 1; linha(c, principal);
      c.shadowBlur = 6 * s + 2;
      c.strokeStyle = rgba(P.tranca, 0.55); c.lineWidth = 0.9;
      for (const tp of trancas) linha(c, tp);
      for (const fk of forks) linha(c, fk);
      c.strokeStyle = rgba(P.meio, 0.95); c.lineWidth = 1.5 * s + 0.6; linha(c, principal);
      c.shadowBlur = 0; c.strokeStyle = '#fff'; c.lineWidth = 0.8; linha(c, principal);
      c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
    }

    // 5) destaque do arquivo escolhido
    if (foco) {
      g.globalCompositeOperation = 'lighter';
      g.shadowColor = P.sombra; g.shadowBlur = 8;
      g.strokeStyle = rgba(P.destaque, 0.85); g.lineWidth = Math.max(1, 1.5 * s);
      for (let e = 0; e < E; e++) if (foco.ar[e]) curva(e * F * 8);
      g.shadowBlur = 0; g.globalCompositeOperation = 'source-over';
      for (const i of foco.desc) {
        g.fillStyle = i === sel ? P.sombra : '#fff';
        g.beginPath(); g.arc(PX[i], PY[i], (i === sel ? 4 : 2.2) * Math.max(s, 0.8), 0, 6.2832); g.fill();
      }
      g.fillStyle = P.dep;
      for (const i of inn[sel]) { g.beginPath(); g.arc(PX[i], PY[i], 2.2 * Math.max(s, 0.8), 0, 6.2832); g.fill(); }
    }

    rotular(g, opcoes.maxRotulos);
  }

  function rotular(g, limite) {
    const fs = Math.max(10, Math.min(12, W / 70)), gap = fs * 1.8, mg = 8;   // folga entre rótulos vizinhos
    const max = Math.min(limite || 99, Math.max(6, Math.min(26, Math.floor(H / (gap * 1.15)))));
    let lista;
    if (foco) {
      const viz = [...out[sel], ...inn[sel], ...outR[sel], ...innR[sel]].sort((a, b) => grau(b) - grau(a));
      lista = [sel, ...viz.filter((v, k) => viz.indexOf(v) === k && v !== sel)].slice(0, max);
    } else if (modo === 'ciclos') {
      lista = [...grupoDe.keys()].sort((a, b) => grau(b) - grau(a)).slice(0, max);
    } else if (modo === 'regras') {
      lista = [...nosViol].sort((a, b) => grau(b) - grau(a)).slice(0, max);
    } else if (modo === 'mudancas') {
      const peso = i => (fantasma[i] || noNovo[i] ? 1000 : 0) + outR[i].length + innR[i].length + grau(i);
      lista = [...mudados].sort((a, b) => peso(b) - peso(a)).slice(0, max);
    } else {
      const fixos = [...new Set([raiz, tronco[tronco.length - 1]])];
      const resto = [...Array(N).keys()].filter(i => !fixos.includes(i)).sort((a, b) => grau(b) - grau(a));
      lista = fixos.concat(resto).slice(0, max);
    }
    g.font = fs + 'px "JetBrains Mono", ui-monospace, Menlo, Consolas, monospace';
    g.textBaseline = 'middle';
    const maxc = Math.max(10, Math.floor(W * 0.36 / (fs * 0.62)));
    const lados = [[], []];
    for (const i of lista) {
      const dx = X[i] - 0.5;
      const lado = Math.abs(dx) < 0.05 ? (lados[0].length <= lados[1].length ? 0 : 1) : (dx < 0 ? 0 : 1);
      lados[lado].push({ i, y: PY[i] });
    }
    rotulos = [];
    lados.forEach((ls, lado) => {
      ls.sort((a, b) => a.y - b.y);
      for (let k = 0; k < ls.length; k++) ls[k].ly = Math.max(ls[k].y, k ? ls[k - 1].ly + gap : fs);
      let lim = H - fs;
      for (let k = ls.length - 1; k >= 0; k--) { if (ls[k].ly > lim) ls[k].ly = lim; lim = ls[k].ly - gap; }
      for (const r of ls) {
        const marca = fantasma[r.i] ? ' (apagado)' : noNovo[r.i] && modo === 'mudancas' ? ' (novo)' : '';
        let t = D.nos[r.i].n;
        if (t.length + marca.length > maxc) t = t.slice(0, Math.max(4, maxc - marca.length - 1)) + '…';
        t += marca;
        const tw = g.measureText(t).width, tx = lado ? W - mg - tw : mg, lx = lado ? tx - 5 : tx + tw + 5;
        g.strokeStyle = 'rgba(225,215,240,0.32)'; g.lineWidth = 0.6;
        g.beginPath(); g.moveTo(lx, r.ly); g.lineTo(PX[r.i], PY[r.i]); g.stroke();
        g.fillStyle = 'rgba(255,255,255,0.85)';
        g.beginPath(); g.arc(PX[r.i], PY[r.i], 1.6, 0, 6.2832); g.fill();
        g.lineWidth = 3.5; g.strokeStyle = 'rgba(0,0,0,0.85)'; g.strokeText(t, tx, r.ly);
        g.fillStyle = r.i === sel ? P.rotuloSel : fantasma[r.i] ? 'rgba(214,204,228,0.7)' : modo === 'ciclos' ? P.cicloClaro
          : modo === 'regras' ? P.regraClaro : modo === 'mudancas' && noNovo[r.i] ? P.novoClaro : '#efe8f6';
        g.fillText(t, tx, r.ly);
        rotulos.push({ i: r.i, x0: tx - 8, x1: tx + tw + 8, y0: r.ly - gap / 2, y1: r.ly + gap / 2 });
      }
    });
  }

  /* ---------- animação: revelação de cima para baixo e tremor do raio ---------- */
  let revela = 1, t0 = 0, ultimo = 0;
  function estatico() {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(base, 0, 0);
    ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.3; ctx.drawImage(brilho, 0, 0);
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  }
  function quadro(t) {
    if (!vivo) return;
    rafId = requestAnimationFrame(quadro);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (revela < 1) {
      if (!t0) t0 = t;
      revela = Math.min(1, (t - t0) / 1500);
      const e = 1 - (1 - revela) ** 3, hh = Math.max(1, Math.round(cv.height * e)), faixa = 46 * dpr;
      ctx.fillStyle = '#000'; ctx.fillRect(0, 0, cv.width, cv.height);
      ctx.drawImage(base, 0, 0, cv.width, hh, 0, 0, cv.width, hh);
      const gr = ctx.createLinearGradient(0, hh - faixa, 0, hh);
      gr.addColorStop(0, rgba(P.acumulo, 0)); gr.addColorStop(1, rgba(P.acumulo, 0.3));
      ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = gr; ctx.fillRect(0, hh - faixa, cv.width, faixa);
      ctx.globalCompositeOperation = 'source-over';
      return;
    }
    if (t - ultimo < 70) return;
    ultimo = t;
    ctx.drawImage(base, 0, 0);
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = Math.random() < 0.04 ? 0.95 : 0.08 + Math.random() * 0.3;
    ctx.drawImage(brilho, 0, 0);
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  }
  function mostrar(animado) {
    if (reduz) { estatico(); return; }
    if (animado) { revela = 0; t0 = 0; }
    ultimo = 0;
  }

  /* ---------- imagem para baixar ---------- */
  // Desenha o grafo num canvas novo de w×h (px de CSS) com a escala dada, sem mexer na tela.
  function renderizarEm(w, h, escala, opcoes) {
    const salvo = [W, H, dpr, s, PX, PY, rotulos];
    W = w; H = h; dpr = escala; s = Math.max(0.5, W / 850);
    const c1 = document.createElement('canvas'), c2 = document.createElement('canvas');
    c1.width = c2.width = Math.round(w * escala); c1.height = c2.height = Math.round(h * escala);
    try { desenhar(c1, c2, opcoes); } finally { [W, H, dpr, s, PX, PY, rotulos] = salvo; }
    const c = c1.getContext('2d');
    c.setTransform(1, 0, 0, 1, 0, 0); c.globalCompositeOperation = 'lighter'; c.globalAlpha = 0.3;
    c.drawImage(c2, 0, 0); c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
    return c1;
  }
  const FONTE = '"JetBrains Mono", ui-monospace, Menlo, Consolas, monospace';
  function texto(c, t, x, y, tam, cor, peso, maxL) {
    c.font = (peso || 400) + ' ' + tam + 'px ' + FONTE; c.fillStyle = cor; c.textBaseline = 'alphabetic';
    if (maxL) { while (t.length > 3 && c.measureText(t).width > maxL) t = t.slice(0, -2) + '…'; }
    c.fillText(t, x, y);
  }
  // Quebra o título em até 3 linhas que caibam na largura.
  function linhasTitulo(c, t, tam, larg) {
    c.font = '600 ' + tam + 'px ' + FONTE;
    const partes = t.split(/(?<=[/\s._-])/), linhas = [''];
    for (const p of partes) {
      const k = linhas.length - 1;
      if (linhas[k] && c.measureText(linhas[k] + p).width > larg) linhas.push(p); else linhas[k] += p;
    }
    return linhas.slice(0, 3);
  }
  const resumo = () => N + ' arquivos · ' + E + ' imports' + (cic.grupos.length ? ' · ' + cic.grupos.length + (cic.grupos.length > 1 ? ' ciclos' : ' ciclo') : '');
  function montarImagem(tipo) {
    const cnv = document.createElement('canvas'), c = cnv.getContext('2d');
    if (tipo === 'tela') {
      cnv.width = cv.width; cnv.height = cv.height;
      c.drawImage(base, 0, 0);
      c.globalCompositeOperation = 'lighter'; c.globalAlpha = 0.3; c.drawImage(brilho, 0, 0);
      return cnv;
    }
    const tam = { parede: [1080, 2340], post: [1080, 1350], social: [1280, 640] }[tipo];
    cnv.width = tam[0]; cnv.height = tam[1];
    c.fillStyle = '#000'; c.fillRect(0, 0, tam[0], tam[1]);
    if (tipo === 'parede') {   // espaço livre em cima (relógio) e embaixo (ícones)
      c.drawImage(renderizarEm(540, 900, 2), 0, 330);
      texto(c, D.titulo, 60, 2200, 26, 'rgba(239,232,246,0.55)', 400, 960);
    } else if (tipo === 'post') {
      c.drawImage(renderizarEm(540, 560, 2), 0, 0);
      const linhas = linhasTitulo(c, D.titulo, 52, 960);
      let y = 1350 - 70 - 44 - (linhas.length - 1) * 60;
      for (const l of linhas) { texto(c, l, 60, y, 52, '#efe8f6', 600); y += 60; }
      texto(c, resumo() + ' · grafo neon', 60, y - 4, 26, P.css.mag, 400, 960);
    } else {                    // prévia social do GitHub: texto à esquerda, grafo à direita
      c.drawImage(renderizarEm(360, 320, 2, { maxRotulos: 10 }), 560, 0);
      texto(c, 'grafo neon', 64, 110, 26, P.css.mag, 600);
      const linhas = linhasTitulo(c, D.titulo, 50, 470);
      let y = 250 - (linhas.length - 1) * 30;
      for (const l of linhas) { texto(c, l, 64, y, 50, '#efe8f6', 600); y += 60; }
      texto(c, N + ' arquivos · ' + E + ' imports', 64, y + 20, 26, 'rgba(239,232,246,0.7)', 400, 470);
      texto(c, 'maior cadeia: ' + tronco.length + ' arquivos', 64, y + 62, 26, 'rgba(239,232,246,0.7)', 400, 470);
      if (cic.grupos.length) texto(c, cic.grupos.length + (cic.grupos.length > 1 ? ' grupos' : ' grupo') + ' de imports circulares', 64, y + 104, 26, P.ciclo, 400, 470);
    }
    return cnv;
  }
  async function baixar(tipo) {
    if (document.fonts) { try { await document.fonts.ready; } catch (e) { /* segue com a fonte reserva */ } }
    const cnv = montarImagem(tipo);
    const nome = 'grafo-neon-' + (D.titulo.toLowerCase().normalize('NFD').replace(/[^\w]+/g, '-').replace(/^-|-$/g, '') || 'projeto') + '-' + tipo + '.png';
    await new Promise(ok => cnv.toBlob(blob => {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob); a.download = nome;
      document.body.appendChild(a); a.click();
      setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); ok(); }, 1500);
    }, 'image/png'));
  }
  G.imagem = tipo => montarImagem(tipo).toDataURL('image/png');   // usado pelos testes e por quem quiser

  function trocarPaleta(nome) {
    if (!PALETAS[nome]) return;
    paletaNome = nome; P = PALETAS[nome]; aplicarCss(P);
    try { localStorage.setItem('grafo-neon-cor', nome); } catch (e) { /* sem armazenamento */ }
    try {
      if (/^https?:$/.test(location.protocol)) {
        const q = new URLSearchParams(location.search);
        if (nome === 'neon') q.delete('cor'); else q.set('cor', nome);
        const qs = q.toString().replace(/%2F/gi, '/');
        history.replaceState(null, '', location.pathname + (qs ? '?' + qs : ''));
      }
    } catch (e) { /* endereço não pôde mudar */ }
    marcarPaleta();
    desenhar(); mostrar(false);
  }
  function marcarPaleta() {
    document.querySelectorAll('[data-cor]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.cor === paletaNome)));
  }

  /* ---------- interação ---------- */
  function selecionar(i) {
    sel = i; foco = i >= 0 ? calcFoco(i) : null;
    if (i >= 0 && modo) definirModo('');
    desenhar(); mostrar(false);
    $('limpar').hidden = i < 0;
    const f = $('ficha');
    if (i < 0) { f.hidden = true; return; }
    f.hidden = false;
    const no = D.nos[i], cam = $('fCam');
    $('fNome').textContent = no.n;
    cam.textContent = '';
    if (D.blob) {
      const a = document.createElement('a');
      a.href = D.blob + no.c.split('/').map(encodeURIComponent).join('/');
      a.target = '_blank'; a.rel = 'noopener'; a.textContent = no.c + ' ↗';
      cam.appendChild(a);
    } else cam.textContent = no.c;
    $('fNum').textContent = fantasma[i] ? 'Arquivo apagado: só existe em ' + (DF.base || 'base') + '.'
      : 'importa ' + out[i].length + ' direto (' + rx.puxa[i] + ' no total) · importado por ' + inn[i].length + ' direto (' + rx.afeta[i] + ' no total)';
    const fd = $('fDif');
    if (fd) {
      const partes = [];
      if (noNovo[i]) partes.push('<b>Arquivo novo:</b> não existe em ' + esc(DF.base || 'base') + '.');
      const lista = (ids, txt) => { if (ids.length) partes.push(txt + ' ' + ids.map(nomeBtn).join(' ')); };
      lista(novasE.filter(e => A[e][0] === i).map(e => A[e][1]), '<span class="mais">+</span> passou a importar');
      lista(RM.filter(r => r[0] === i).map(r => r[1]), '<span class="menos">−</span> deixou de importar');
      lista(novasE.filter(e => A[e][1] === i).map(e => A[e][0]), '<span class="mais">+</span> passou a ser importado por');
      lista(RM.filter(r => r[1] === i).map(r => r[0]), '<span class="menos">−</span> deixou de ser importado por');
      fd.hidden = !DF || !partes.length;
      fd.innerHTML = partes.join('<br>');
    }
    const fr = $('fRegra');
    if (fr) {
      const vs = rg ? rg.violacoes.filter(v => A[v.e][0] === i || A[v.e][1] === i) : [];
      const camada = rg && rg.camadaDe[i] >= 0 ? rg.camadas[rg.camadaDe[i]] : '';
      fr.hidden = !camada && !vs.length;
      fr.innerHTML = (camada ? 'Camada <b>' + esc(camada) + '</b>. ' : '') + (vs.length ? 'Quebra regra: ' + vs.slice(0, 4).map(v =>
        nomeBtn(A[v.e][0]) + ' <span class="seta-regra">→</span> ' + nomeBtn(A[v.e][1]) + ' <span class="vazio">(' + esc(v.regra) + ')</span>').join(' · ') : '');
    }
    const fm = $('fMorto');
    if (fm) fm.hidden = !mortos.has(i);
    const fc = $('fCiclo');
    if (fc) {
      const gr = grupoDe.get(i);
      fc.hidden = !gr;
      if (gr) fc.innerHTML = 'Está num ciclo de ' + gr.nos.length + ' arquivos' + (gr.pacote ? ' (idioma de pacote do Python, intencional)' : '') + ': ' +
        gr.caminho.map(nomeBtn).join(' <span class="seta">→</span> ');
    }
    const chips = ids => ids.slice().sort((a, b) => grau(b) - grau(a))
      .map(k => '<button type="button" class="chip" data-i="' + k + '">' + esc(D.nos[k].n) + '</button>').join('')
      || '<span class="vazio">nenhum</span>';
    $('fDeps').innerHTML = chips(out[i]);
    $('fUsos').innerHTML = chips(inn[i]);
    if ($('fDepsTit')) $('fDepsTit').textContent = 'Importa (' + out[i].length + ')';
    if ($('fUsosTit')) $('fUsosTit').textContent = 'É importado por (' + inn[i].length + ')';
    const fl = $('fLer');
    if (fl) {
      // o que ler antes deste arquivo: tudo o que ele importa, direta ou indiretamente, na ordem do roteiro
      const precisa = new Set([i]), pilha = [i];
      while (pilha.length) for (const e of outE[pilha.pop()]) {
        if (!contarLeves && leveE[e]) continue;
        const v = A[e][1];
        if (!precisa.has(v)) { precisa.add(v); pilha.push(v); }
      }
      precisa.delete(i);
      const antes = [...precisa].sort((a, b) => (posRot.get(a) ?? 1e9) - (posRot.get(b) ?? 1e9));
      $('fLerTit').textContent = 'Para entender, leia antes (' + antes.length + ')';
      fl.innerHTML = antes.slice(0, 20).map((k, n) => '<button type="button" class="chip" data-i="' + k + '"><span class="dist">' + (n + 1) +
        '</span> ' + esc(D.nos[k].n) + '</button>').join('') + (antes.length > 20 ? '<span class="vazio">e mais ' + (antes.length - 20) + '</span>' : '') ||
        '<span class="vazio">nada: ele não importa nenhum arquivo do projeto</span>';
    }
    const fa = $('fAfeta');
    if (fa) {
      // tudo o que depende deste arquivo, dos mais próximos aos mais distantes
      const dist = G.dependentes(N, AC, [i]);
      const ordem = [...dist].sort((x, y) => x[1] - y[1] || grau(y[0]) - grau(x[0])).map(x => x[0]);
      $('fAfetaTit').textContent = 'Se mudar, pode afetar (' + ordem.length + ')';
      fa.innerHTML = ordem.slice(0, 30).map(k => '<button type="button" class="chip" data-i="' + k + '">' + esc(D.nos[k].n) +
        (dist.get(k) > 1 ? ' <span class="dist">' + dist.get(k) + '</span>' : '') + '</button>').join('') +
        (ordem.length > 30 ? '<span class="vazio">e mais ' + (ordem.length - 30) + '</span>' : '') || '<span class="vazio">nenhum</span>';
    }
  }
  // o arquivo no ponto (x, y) do desenho: primeiro os rótulos, depois o ponto mais perto (até 26 px)
  function noPonto(x, y) {
    for (const b of rotulos) if (x >= b.x0 && x <= b.x1 && y >= b.y0 && y <= b.y1) return { i: b.i, rotulo: true };
    let m = -1, md = 26 * 26;
    for (let i = 0; i < N; i++) { const d = (PX[i] - x) ** 2 + (PY[i] - y) ** 2; if (d < md) { md = d; m = i; } }
    return { i: m, rotulo: false };
  }
  on(cv, 'click', ev => {
    const r = cv.getBoundingClientRect(), achado = noPonto(ev.clientX - r.left, ev.clientY - r.top);
    hov = -1;
    if (achado.rotulo) return selecionar(achado.i);
    selecionar(achado.i === sel ? -1 : achado.i);
  });
  const trocarHover = i => {
    if (i === hov) return;
    hov = i;
    cv.style.cursor = i >= 0 ? 'pointer' : '';
    cancelAnimationFrame(pedidoHov);
    pedidoHov = requestAnimationFrame(() => { if (vivo) { desenhar(); mostrar(false); } });
  };
  on(cv, 'pointermove', ev => {
    if (ev.pointerType !== 'mouse' || !hoverOk || !PX) return;
    const r = cv.getBoundingClientRect(), achado = noPonto(ev.clientX - r.left, ev.clientY - r.top);
    trocarHover(achado.i === sel ? -1 : achado.i);   // o arquivo escolhido já está aceso
  });
  on(cv, 'pointerleave', () => trocarHover(-1));
  on($('ficha'), 'click', ev => { const b = ev.target.closest('.chip'); if (b) selecionar(+b.dataset.i); });
  on($('limpar'), 'click', () => selecionar(-1));
  if (caixaLeves) on(caixaLeves, 'change', () => {
    contarLeves = caixaLeves.checked;
    try { localStorage.setItem('grafo-neon-leves', contarLeves ? '1' : '0'); } catch (e) { /* sem armazenamento */ }
    G.montar(D);
  });
  marcarPaleta();
  document.querySelectorAll('[data-cor]').forEach(b => on(b, 'click', () => trocarPaleta(b.dataset.cor)));
  document.querySelectorAll('[data-exp]').forEach(b => on(b, 'click', async () => {
    const menu = b.closest('details'), aviso = $('avisoImagem');
    b.disabled = true;
    try { await baixar(b.dataset.exp); if (aviso) aviso.textContent = 'Imagem baixada.'; }
    catch (e) { if (aviso) aviso.textContent = 'Não consegui gerar a imagem (' + ((e && e.message) || e) + ').'; }
    finally { b.disabled = false; if (menu) menu.open = false; }
  }));
  if (secRot) on(secRot, 'click', async ev => {
    const b = ev.target.closest('.chip');
    if (b) { selecionar(+b.dataset.i); irAoDesenho(); return; }
    if (ev.target.closest('#roteiroMais')) { rotTodos = !rotTodos; desenharRoteiro(); return; }
    if (ev.target.closest('#roteiroCopiar')) {
      const ok = await copiar(roteiroMarkdown());
      $('roteiroAviso').textContent = ok ? 'Roteiro copiado como lista de tarefas em Markdown (' + rot.length + ' arquivos).' : 'Não consegui copiar neste navegador.';
    }
  });
  // chips do raio-X e do código morto (que pode estar fora do raio-X, na categoria Alertas)
  for (const sec of new Set([secR, $('rxMortos')])) if (sec) on(sec, 'click', ev => {
    const b = ev.target.closest('.chip');
    if (b) { selecionar(+b.dataset.i); irAoDesenho(); }
  });
  function definirModo(m) {
    modo = m;
    for (const [id, nome, texto] of [['btnCiclos', 'ciclos', 'Destacar ciclos'], ['btnRegras', 'regras', 'Destacar violações'], ['btnMudancas', 'mudancas', 'Destacar mudanças']]) {
      const b = $(id);
      if (b) { b.setAttribute('aria-pressed', String(modo === nome)); b.textContent = modo === nome ? 'Mostrar tudo' : texto; }
    }
  }
  for (const [sec, nome, botao] of [[secC, 'ciclos', '#btnCiclos'], [secG, 'regras', '#btnRegras'], [secM, 'mudancas', '#btnMudancas']]) {
    if (!sec) continue;
    on(sec, 'click', ev => {
      const b = ev.target.closest('.chip');
      if (b) { selecionar(+b.dataset.i); irAoDesenho(); return; }
      if (ev.target.closest(botao)) {
        definirModo(modo === nome ? '' : nome);
        if (modo) { selecionar(-1); irAoDesenho(); } else { desenhar(); mostrar(false); }
      }
    });
  }
  on($('semente'), 'click', () => { semente = 1 + Math.floor(Math.random() * 1e6); posicionar(); desenhar(); mostrar(true); });
  const buscar = () => {
    const v = $('busca').value.trim().toLowerCase();
    if (!v) return;
    let i = D.nos.findIndex(n => n.n.toLowerCase() === v);
    if (i < 0) i = D.nos.findIndex(n => n.n.toLowerCase().includes(v) || n.c.toLowerCase().includes(v));
    if (i >= 0) { selecionar(i); irAoDesenho(); }
  };
  on($('formBusca'), 'submit', ev => { ev.preventDefault(); buscar(); });
  on($('busca'), 'change', buscar);

  let largura = 0, primeira = true;
  ro = new ResizeObserver(() => {
    if (!vivo) return;
    const w = fig.clientWidth;
    if (Math.abs(w - largura) < 2) return;
    largura = w; tamanho();
    const t0 = performance.now();
    desenhar();
    hoverOk = performance.now() - t0 < 80;   // projeto enorme: redesenhar a cada movimento do mouse pesaria
    mostrar(primeira); primeira = false;
  });
  posicionar();
  ro.observe(fig);
  if (!reduz) rafId = requestAnimationFrame(quadro);
  if (document.fonts) document.fonts.ready.then(() => { if (vivo && W) { desenhar(); mostrar(false); } });

  return { destruir };
};

/* ---------- categorias: uma leitura por vez ----------
   Abas Mudanças, Arquivo, Alertas, Raio-X e Roteiro. As contagens vêm do data-n dos blocos que o montar preenche.
   Escolher um arquivo abre "Arquivo"; uma comparação abre "Mudanças". Setas do teclado trocam de aba. */
G.categorias = function () {
  const barra = document.getElementById('categorias');
  if (!barra || barra.dataset.pronto) return;
  barra.dataset.pronto = '1';
  const abas = [...barra.querySelectorAll('.cat-aba')];
  const paineis = new Map([...document.querySelectorAll('.cat[data-cat]')].map(p => [p.dataset.cat, p]));
  const el = id => document.getElementById(id);
  let atual = null;
  abas.forEach(a => {
    const p = paineis.get(a.dataset.cat);
    if (!p) return;
    a.id = a.id || 'aba-' + a.dataset.cat; p.id = p.id || 'painel-' + a.dataset.cat;
    a.setAttribute('aria-controls', p.id); p.setAttribute('aria-labelledby', a.id);
  });
  function escolher(cat, foco) {
    if (!paineis.has(cat)) return;
    atual = cat;
    for (const a of abas) {
      const sim = a.dataset.cat === cat;
      a.setAttribute('aria-selected', String(sim)); a.tabIndex = sim ? 0 : -1;
      if (sim && foco) a.focus();
    }
    for (const [k, p] of paineis) p.hidden = k !== cat;
  }
  const n = id => { const s = el(id); return s && !s.hidden ? +(s.dataset.n || 0) : 0; };
  function contar() {
    const mud = el('mudancas'), temMud = !!(mud && !mud.hidden);
    for (const a of abas) {
      const span = a.querySelector('.n'), cat = a.dataset.cat;
      if (cat === 'mudancas') { a.hidden = !temMud; if (span) span.textContent = temMud ? n('mudancas') : ''; }
      if (cat === 'alertas' && span) {
        const k = n('ciclos') + n('regrasArq') + n('rxMortos');
        span.textContent = k || ''; a.classList.toggle('com-alerta', k > 0);
      }
      if (cat === 'roteiro' && span) span.textContent = n('roteiro') || '';
    }
    if (temMud && !contar.tinhaMud) escolher('mudancas');
    if (!temMud && atual === 'mudancas') escolher('raiox');
    contar.tinhaMud = temMud;
  }
  barra.addEventListener('click', ev => { const a = ev.target.closest('.cat-aba'); if (a) escolher(a.dataset.cat); });
  barra.addEventListener('keydown', ev => {
    const vis = abas.filter(a => !a.hidden), k = vis.findIndex(a => a.dataset.cat === atual);
    let j = -1;
    if (ev.key === 'ArrowRight') j = (k + 1) % vis.length;
    else if (ev.key === 'ArrowLeft') j = (k - 1 + vis.length) % vis.length;
    else if (ev.key === 'Home') j = 0;
    else if (ev.key === 'End') j = vis.length - 1;
    if (j >= 0) { ev.preventDefault(); escolher(vis[j].dataset.cat, true); }
  });
  const mo = new MutationObserver(contar);
  for (const id of ['mudancas', 'ciclos', 'regrasArq', 'rxMortos', 'roteiro']) if (el(id)) mo.observe(el(id), { attributes: true, attributeFilter: ['hidden', 'data-n'] });
  const ficha = el('ficha');
  if (ficha) new MutationObserver(() => { if (!ficha.hidden) escolher('arquivo'); }).observe(ficha, { attributes: true, attributeFilter: ['hidden'] });
  escolher('raiox');
  contar();
};

/* ---------- ambiente: um efeito discreto para cada cor ----------
   Neon solta faíscas, Ouro brilha como purpurina, Gelo neva e Brasa solta brasas que sobem.
   Fica por cima de tudo, sem pegar toques, e não roda com "reduzir movimento" nem com a aba escondida. */
const AMBIENTE = {
  neon: { cor: [255, 120, 245], n: 9 },
  ouro: { cor: [255, 214, 120], n: 36 },
  gelo: { cor: [214, 238, 255], n: 48 },
  brasa: { cor: [255, 140, 60], n: 38 },
};
let amb = null;
G.ambiente = function (nome) {
  const cv = document.getElementById('ambiente');
  if (!cv || !cv.getContext) return;
  const reduz = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!amb) {
    amb = { cv, g: cv.getContext('2d'), nome: '', parts: [], raf: 0, t0: 0, W: 0, H: 0, dpr: 1, sprite: null };
    const medir = () => {
      amb.dpr = Math.min(1.5, window.devicePixelRatio || 1);
      amb.W = window.innerWidth; amb.H = window.innerHeight;
      cv.width = Math.round(amb.W * amb.dpr); cv.height = Math.round(amb.H * amb.dpr);
      amb.g.setTransform(amb.dpr, 0, 0, amb.dpr, 0, 0);
    };
    medir();
    window.addEventListener('resize', medir);
    document.addEventListener('visibilitychange', () => { if (!document.hidden && amb.nome) iniciar(); });
  }
  if (amb.nome === nome && amb.raf) return;
  amb.nome = nome;
  cancelAnimationFrame(amb.raf); amb.raf = 0;
  amb.g.clearRect(0, 0, amb.W, amb.H);
  if (reduz || !AMBIENTE[nome]) return;
  // um ponto de luz pré-desenhado na cor da paleta
  const c = AMBIENTE[nome].cor, s = document.createElement('canvas');
  s.width = s.height = 32;
  const sg = s.getContext('2d'), gr = sg.createRadialGradient(16, 16, 0, 16, 16, 16);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.18, 'rgba(' + c + ',0.95)'); gr.addColorStop(0.45, 'rgba(' + c + ',0.28)'); gr.addColorStop(1, 'rgba(' + c + ',0)');
  sg.fillStyle = gr; sg.fillRect(0, 0, 32, 32);
  amb.sprite = s;
  amb.parts = [];
  const n = Math.round(AMBIENTE[nome].n * Math.min(1.6, Math.max(0.6, (amb.W * amb.H) / 900000)));
  for (let k = 0; k < n; k++) amb.parts.push(nova(nome, true));
  iniciar();
};
function nova(nome, inicio) {
  const W = amb.W, H = amb.H, r = Math.random;
  if (nome === 'gelo') return { x: r() * W, y: inicio ? r() * H : -10, vy: 14 + r() * 26, fase: r() * 6.28, tam: 6 + r() * 12, a: 0.45 + r() * 0.5 };
  if (nome === 'brasa') return { x: r() * W, y: inicio ? H * (0.3 + r() * 0.7) : H + 10, vy: -(22 + r() * 48), fase: r() * 6.28, tam: 7 + r() * 12, vida: 0, dur: 5 + r() * 6 };
  if (nome === 'ouro') return { x: r() * W, y: r() * H, fase: r() * 6.28, vel: 0.6 + r() * 1.4, tam: 9 + r() * 12 };
  // neon: faísca curta com dois fiapos de eletricidade
  const raios = [0, 1].map(() => { const ang = r() * 6.28, l = 6 + r() * 12; return [Math.cos(ang) * l, Math.sin(ang) * l, (r() - 0.5) * 8]; });
  return { x: r() * W, y: r() * H, vida: inicio ? -r() * 4 : -(0.4 + r() * 3), dur: 0.12 + r() * 0.22, tam: 12 + r() * 12, raios };
}
function iniciar() {
  cancelAnimationFrame(amb.raf);
  amb.t0 = performance.now();
  const passo = agora => {
    if (document.hidden) { amb.raf = 0; return; }
    const dt = Math.min(0.05, (agora - amb.t0) / 1000), t = agora / 1000;
    amb.t0 = agora;
    const { g, W, H, sprite, nome } = amb;
    g.clearRect(0, 0, W, H);
    for (let k = 0; k < amb.parts.length; k++) {
      let p = amb.parts[k], a = 0;
      if (nome === 'gelo') {
        p.y += p.vy * dt; p.x += Math.sin(t * 0.6 + p.fase) * 10 * dt;
        if (p.y > H + 10) p = amb.parts[k] = nova(nome, false);
        a = p.a;
      } else if (nome === 'brasa') {
        p.vida += dt; p.y += p.vy * dt; p.x += Math.sin(t * 1.3 + p.fase) * 14 * dt;
        if (p.vida > p.dur || p.y < -10) { p = amb.parts[k] = nova(nome, false); continue; }
        const f = p.vida / p.dur;
        a = Math.min(1, f * 6) * (1 - f) * (0.7 + 0.3 * Math.sin(t * 9 + p.fase));
      } else if (nome === 'ouro') {
        a = Math.pow(Math.max(0, Math.sin(t * p.vel + p.fase)), 6) * 0.9;
      } else {
        p.vida += dt;
        if (p.vida > p.dur) { p = amb.parts[k] = nova(nome, false); continue; }
        a = p.vida > 0 ? 1 - p.vida / p.dur : 0;
      }
      if (a <= 0.01) continue;
      g.globalAlpha = a;
      g.drawImage(sprite, p.x - p.tam / 2, p.y - p.tam / 2, p.tam, p.tam);
      if (p.raios) {   // neon: os fiapos da faísca
        g.strokeStyle = 'rgba(255,190,250,' + a + ')'; g.lineWidth = 1;
        g.beginPath();
        for (const [dx, dy, dobra] of p.raios) { g.moveTo(p.x, p.y); g.lineTo(p.x + dx / 2 - dy / 10 * dobra / 4, p.y + dy / 2 + dx / 10 * dobra / 4); g.lineTo(p.x + dx, p.y + dy); }
        g.stroke();
      }
      if (nome === 'ouro' && a > 0.5) {   // brilho em cruz nas mais fortes
        g.globalAlpha = (a - 0.5) * 1.4;
        g.drawImage(sprite, p.x - p.tam * 1.4, p.y - 0.6, p.tam * 2.8, 1.2);
        g.drawImage(sprite, p.x - 0.6, p.y - p.tam * 1.4, 1.2, p.tam * 2.8);
      }
    }
    g.globalAlpha = 1;
    amb.raf = requestAnimationFrame(passo);
  };
  amb.raf = requestAnimationFrame(passo);
}

// o menu de ajustes fecha ao tocar fora dele ou com Esc, como qualquer menu
function menusQueFecham() {
  document.addEventListener('click', ev => {
    for (const d of document.querySelectorAll('details.ajustes[open]')) if (!d.contains(ev.target)) d.open = false;
  });
  document.addEventListener('keydown', ev => {
    if (ev.key !== 'Escape') return;
    for (const d of document.querySelectorAll('details.ajustes[open]')) { d.open = false; d.querySelector('summary').focus(); }
  });
}

const aoCarregar = () => {
  menusQueFecham();
  G.categorias();
  G.ambiente(document.documentElement.dataset.paleta || paletaNome);
};
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', aoCarregar); else aoCarregar();
})();
