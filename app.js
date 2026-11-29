/* Grafo neon — site: lê um repositório do GitHub direto do navegador.
   1) lista os arquivos pela API do GitHub (2 consultas); se o limite estourar, usa o jsDelivr;
   2) baixa os arquivos de código do raw.githubusercontent.com (ou do jsDelivr);
      com um token, tudo vai pela API (repositórios privados e 5.000 consultas por hora);
   3) liga os imports com analisador.js e desenha com render.js.
   Com um link de pull request (…/pull/12) ou de comparação (…/compare/main...ramo), lê as duas versões
   e desenha a nova com os imports novos em verde e os removidos como fantasmas. */
(function () {
'use strict';
const G = window.GrafoNeon;
const $ = id => document.getElementById(id);
const LIMITE_ARQUIVOS = 1500, TAMANHO_MAX = 1500000, PARALELO = 10;
let atual = null, ocupado = false;

class Aviso extends Error {}   // erro com mensagem pronta para a pessoa
class Limite extends Error {}  // a API do GitHub recusou (normalmente limite por hora)

const enc = c => c.split('/').map(encodeURIComponent).join('/');
function status(txt, tipo) { const s = $('status'); s.textContent = txt; s.className = 'status' + (tipo ? ' ' + tipo : ''); }
function barra(frac) {
  const b = $('barra');
  if (frac == null) { b.hidden = true; return; }
  b.hidden = false; $('barraFill').style.width = Math.round(frac * 100) + '%';
}

/** Aceita github.com/dono/repo, https://…, …/tree/ramo/pasta, git@github.com:dono/repo.git ou dono/repo,
    e também …/pull/12 (pull request) e …/compare/base...ramo (comparação). */
function lerLink(txt) {
  const t = String(txt).trim().replace(/^git@github\.com:/i, 'github.com/').replace(/[?#].*$/, '')
    .replace(/\.git(?=$|\/)/, '').replace(/\/+$/, '');
  const dec = x => { try { return decodeURIComponent(x); } catch (e) { return x; } };
  const pr = t.match(/^(?:https?:\/\/)?(?:www\.)?github\.com\/([\w.-]+)\/([\w.-]+)\/pull\/(\d+)(?:\/.*)?$/i);
  if (pr) return { dono: pr[1], repo: pr[2], ramo: '', pasta: '', pr: +pr[3] };
  const cmp = t.match(/^(?:https?:\/\/)?(?:www\.)?github\.com\/([\w.-]+)\/([\w.-]+)\/compare\/(.+?)\.{2,3}(.+)$/i);
  if (cmp) return { dono: cmp[1], repo: cmp[2], ramo: dec(cmp[4]), pasta: '', base: dec(cmp[3]) };
  const m = t.match(/^(?:https?:\/\/)?(?:www\.)?github\.com\/([\w.-]+)\/([\w.-]+)(?:\/tree\/([^/]+)(?:\/(.+))?)?$/i)
    || t.match(/^(?:https?:\/\/)?(?:www\.)?github\.com\/([\w.-]+)\/([\w.-]+)(?:\/.*)?$/i)
    || t.match(/^([\w.-]+)\/([\w.-]+)$/);
  if (!m) return null;
  return { dono: m[1], repo: m[2], ramo: m[3] ? dec(m[3]) : '', pasta: m[4] ? dec(m[4]).replace(/^\/+|\/+$/g, '') : '' };
}

/* ---------- token opcional (repositórios privados) ----------
   Fica só neste navegador: na sessão, ou guardado se a pessoa pedir. Só vai para api.github.com. */
const CHAVE_TOKEN = 'grafo-neon-token';
const token = () => ($('token') ? $('token').value.trim() : '');
function guardarToken() {
  const t = token(), lembrar = $('lembrarToken') && $('lembrarToken').checked;
  try {
    if (t) sessionStorage.setItem(CHAVE_TOKEN, t); else sessionStorage.removeItem(CHAVE_TOKEN);
    if (t && lembrar) localStorage.setItem(CHAVE_TOKEN, t); else localStorage.removeItem(CHAVE_TOKEN);
  } catch (e) { /* sem armazenamento: o token vale só enquanto a página estiver aberta */ }
}
// Enter no campo do token desenha o repositório do link, sem precisar fechar o menu
document.addEventListener('keydown', ev => {
  if (ev.key !== 'Enter' || !ev.target || ev.target.id !== 'token') return;
  ev.preventDefault();
  const menu = $('ajustes');
  if (menu) menu.open = false;
  if ($('link').value.trim()) $('formRepo').requestSubmit();
});
function carregarToken() {
  let t = '', lembrado = false;
  try { lembrado = !!localStorage.getItem(CHAVE_TOKEN); t = sessionStorage.getItem(CHAVE_TOKEN) || localStorage.getItem(CHAVE_TOKEN) || ''; } catch (e) { /* sem armazenamento */ }
  if (!t || !$('token')) return;
  $('token').value = t;
  $('lembrarToken').checked = lembrado;
  $('caixaToken').open = true;
}
const cabecalhosApi = () => (token() ? { Authorization: 'Bearer ' + token(), Accept: 'application/vnd.github+json' } : {});

async function pedir(url, comoJson, cabecalhos) {
  const ctl = new AbortController(), tm = setTimeout(() => ctl.abort(), 25000);
  try {
    const r = await fetch(url, { signal: ctl.signal, headers: cabecalhos || {} });
    return { r, dados: r.ok ? (comoJson ? await r.json() : await r.text()) : null };
  } finally { clearTimeout(tm); }
}

/* ---------- 1) lista de arquivos ---------- */
async function listarPelaApi(ref) {
  const api = 'https://api.github.com/repos/' + ref.dono + '/' + ref.repo;
  let ramo = ref.ramo;
  const comToken = !!token();
  const naoAchei = comToken ? 'Não achei esse repositório, ou o token não tem acesso a ele.' : 'Não achei esse repositório. Confira o nome e se ele é público (para privados, use um token).';
  if (!ramo) {
    const { r, dados } = await pedir(api, true, cabecalhosApi());
    if (r.status === 401) throw new Aviso('O GitHub recusou o token: ele está errado ou expirou.');
    if (r.status === 404) throw new Aviso(naoAchei);
    if (!r.ok) throw new Limite(String(r.status));
    ramo = dados.default_branch; ref.dono = dados.owner.login; ref.repo = dados.name;
  }
  const { r, dados } = await pedir(api + '/git/trees/' + encodeURIComponent(ramo) + '?recursive=1', true, cabecalhosApi());
  if (r.status === 401) throw new Aviso('O GitHub recusou o token: ele está errado ou expirou.');
  if (r.status === 404 || r.status === 422) {
    throw new Aviso(ref.ramo ? 'Não achei o ramo "' + ramo + '" nesse repositório.' : naoAchei);
  }
  if (r.status === 409) throw new Aviso('Esse repositório ainda está vazio.');
  if (!r.ok) throw new Limite(String(r.status));
  return {
    ramo, truncado: !!dados.truncated,
    arquivos: dados.tree.filter(x => x.type === 'blob').map(x => ({ caminho: x.path, tamanho: x.size || 0, sha: x.sha })),
  };
}

async function listarPeloJsdelivr(ref) {
  for (const ramo of ref.ramo ? [ref.ramo] : ['main', 'master']) {
    try {
      const url = 'https://data.jsdelivr.com/v1/packages/gh/' + ref.dono + '/' + ref.repo + '@' + encodeURIComponent(ramo) + '?structure=flat';
      const { r, dados } = await pedir(url, true);
      if (r.ok && dados && Array.isArray(dados.files)) {
        return { ramo, arquivos: dados.files.map(f => ({ caminho: f.name.replace(/^\//, ''), tamanho: f.size || 0 })) };
      }
    } catch (e) { /* tenta o próximo ramo */ }
  }
  return null;
}

async function listar(ref) {
  try { return await listarPelaApi(ref); } catch (e) {
    if (e instanceof Aviso) throw e;
    if (token()) throw new Aviso('A API do GitHub não respondeu (' + ((e && e.message) || e) + '). Com token, o limite é de 5.000 consultas por hora; tente de novo daqui a pouco.');
    status('A API do GitHub não respondeu (talvez o limite de 60 consultas por hora). Tentando pelo jsDelivr…');
    const via = await listarPeloJsdelivr(ref);
    if (via) return via;
    throw new Aviso('O GitHub limitou as consultas por agora (60 por hora sem login) e o jsDelivr também não respondeu. Tente de novo daqui a pouco.');
  }
}

/* ---------- 2) conteúdo dos arquivos ---------- */
async function baixar(ref, ramo, lista, aoAvancar) {
  const urlRaw = c => 'https://raw.githubusercontent.com/' + ref.dono + '/' + ref.repo + '/' + enc(ramo) + '/' + enc(c);
  const urlCdn = c => 'https://cdn.jsdelivr.net/gh/' + ref.dono + '/' + ref.repo + '@' + enc(ramo) + '/' + enc(c);
  // com token, o conteúdo vem da própria API (funciona em repositório privado); sem token, do raw e do jsDelivr
  const urlApi = c => 'https://api.github.com/repos/' + ref.dono + '/' + ref.repo + '/contents/' + enc(c) + '?ref=' + encodeURIComponent(ramo);
  const comToken = !!token(), cabRaw = { Authorization: 'Bearer ' + token(), Accept: 'application/vnd.github.raw+json' };
  const fila = lista.slice(), res = [];
  let preferirCdn = false, feitos = 0, falhas = 0;
  async function trabalhador() {
    while (fila.length) {
      const a = fila.shift();
      let texto = null;
      if (comToken) {
        try { const { r, dados } = await pedir(urlApi(a.caminho), false, cabRaw); if (r.ok) texto = dados; } catch (e) { /* conta como falha */ }
        if (texto === null) falhas++; else res.push({ caminho: a.caminho, texto });
        aoAvancar(++feitos, lista.length);
        continue;
      }
      for (const cdn of preferirCdn ? [true] : [false, true]) {
        try {
          const { r, dados } = await pedir(cdn ? urlCdn(a.caminho) : urlRaw(a.caminho), false);
          if (r.ok) { texto = dados; break; }
          if (r.status === 404) break;
        } catch (e) { /* falha de rede: tenta o espelho */ }
        if (!cdn) preferirCdn = true;
      }
      if (texto === null) falhas++; else res.push({ caminho: a.caminho, texto });
      aoAvancar(++feitos, lista.length);
    }
  }
  await Promise.all(Array.from({ length: PARALELO }, trabalhador));
  return { arquivos: res, falhas };
}

/* ---------- 3) tudo junto ---------- */
const LINGS = 'Python, PHP, Kotlin, Java, JS/TS, Dart, Go, C/C++, C# ou Rust';

/** Lê uma versão do repositório: escolhe os arquivos de código, baixa (ou reaproveita) e liga os imports.
    opcoes: { semTestes, semExemplos, maxNos, reusar: Map sha → texto, podeVazio, progresso(k, n) } */
async function lerVersao(ref, ramo, lista, opcoes) {
  const raiz = ref.pasta, todos = new Set(lista.arquivos.map(a => a.caminho));
  const escolher = semExemplos => lista.arquivos.filter(a => (!raiz || a.caminho.startsWith(raiz + '/')) && a.tamanho <= TAMANHO_MAX &&
    G.linguagem(raiz ? a.caminho.slice(raiz.length + 1) : a.caminho, opcoes.semTestes, semExemplos));
  let codigo = escolher(opcoes.semExemplos), foraExemplos = 0;
  if (opcoes.semExemplos) {
    const tudo = escolher(false);
    if (!codigo.length) codigo = tudo;   // o repositório é só de exemplos: lê tudo
    else foraExemplos = tudo.length - codigo.length;
  }
  if (!codigo.length && !opcoes.podeVazio) {
    throw new Aviso('Não achei arquivos de ' + LINGS + ' ' + (raiz ? 'em "' + raiz + '".' : 'nesse repositório.'));
  }
  const avisos = [];
  if (foraExemplos) avisos.push(foraExemplos + (foraExemplos > 1 ? ' arquivos de exemplos e documentação ficaram de fora' : ' arquivo de exemplos e documentação ficou de fora') + ' (dá para incluir em Ajustes)');
  if (lista.truncado) avisos.push('o GitHub cortou a lista de arquivos por ser grande demais');
  if (codigo.length > LIMITE_ARQUIVOS) {
    avisos.push('li ' + LIMITE_ARQUIVOS + ' de ' + codigo.length + ' arquivos; aponte para uma pasta, como …/tree/main/src');
    codigo = codigo.slice(0, LIMITE_ARQUIVOS);
  }
  // go.mod, pubspec.yaml e Cargo.toml dizem o nome do módulo/pacote/crate (Go, Dart, Rust)
  const configs = lista.arquivos.filter(a => G.ehConfig(a.caminho) && a.tamanho <= 200000 &&
    !/(^|\/)(node_modules|vendor|target|build|\.dart_tool)\//.test(a.caminho)).slice(0, 60);
  // regras de arquitetura: grafo-neon.json na pasta analisada (ou na raiz do repositório)
  const nomesRegras = ['grafo-neon.json', '.grafo-neon.json'];
  const arqRegras = [raiz, ''].flatMap(d => nomesRegras.map(n => (d ? d + '/' + n : n))).find(c => todos.has(c));
  if (arqRegras) configs.push({ caminho: arqRegras, tamanho: 0, sha: lista.arquivos.find(a => a.caminho === arqRegras).sha });
  // na comparação, o que não mudou (mesmo sha) vem da outra versão, sem baixar de novo
  const prontos = [], faltam = [];
  for (const a of codigo.concat(configs)) {
    const texto = a.sha && opcoes.reusar ? opcoes.reusar.get(a.sha) : undefined;
    if (texto !== undefined) prontos.push({ caminho: a.caminho, texto }); else faltam.push(a);
  }
  const { arquivos, falhas } = await baixar(ref, ramo, faltam, opcoes.progresso);
  if (falhas) avisos.push(falhas + ' arquivo(s) não baixaram');
  const textos = prontos.concat(arquivos), shaDe = new Map(lista.arquivos.map(a => [a.caminho, a.sha]));
  const porSha = new Map(textos.filter(a => shaDe.get(a.caminho)).map(a => [shaDe.get(a.caminho), a.texto]));
  status('Ligando os imports…');
  await new Promise(r => setTimeout(r, 0));
  const titulo = ref.dono + '/' + ref.repo + (raiz ? '/' + raiz : '');
  const D = G.analisar(textos, { titulo, raiz, existe: c => todos.has(c), maxNos: opcoes.maxNos || 600 });
  D.raiz = raiz;
  if (arqRegras) {
    const bruto = textos.find(a => a.caminho === arqRegras);
    try { if (bruto) D.config = JSON.parse(bruto.texto); } catch (e) { avisos.push('o ' + arqRegras + ' tem erro de JSON (' + e.message + ')'); }
  }
  return { D, avisos, porSha, lidos: textos.length, codigo: codigo.map(a => a.caminho) };
}

function guardarEndereco(params, link) {
  const q = new URLSearchParams(params);
  if (!$('semTestes').checked) q.set('testes', '1');
  if ($('semExemplos') && !$('semExemplos').checked) q.set('exemplos', '1');
  const cor = new URLSearchParams(location.search).get('cor');
  if (cor) q.set('cor', cor);
  try { history.replaceState(null, '', '?' + q.toString().replace(/%2F/gi, '/')); } catch (e) { /* página aberta como arquivo */ }
  $('link').value = link;
}

async function trabalhar(fn) {
  if (ocupado) return;
  ocupado = true; $('ir').disabled = true; barra(0);
  guardarToken();
  try { await fn(); } catch (e) {
    barra(null);
    status(e instanceof Aviso ? e.message : 'Algo deu errado ao ler o repositório (' + ((e && e.message) || e) + ').', 'erro');
    if (!atual) exemplo(false);  // nada desenhado ainda: mostra o exemplo embaixo do erro
  } finally {
    ocupado = false; $('ir').disabled = false;
  }
}

function desenhar(ref) {
  if (ref.pr || ref.base) return desenharComparacao(ref);
  return trabalhar(async () => {
    status('Lendo a lista de arquivos de ' + ref.dono + '/' + ref.repo + '…');
    const lista = await listar(ref);
    const raiz = ref.pasta;
    const v = await lerVersao(ref, lista.ramo, lista, {
      semTestes: $('semTestes').checked, semExemplos: $('semExemplos').checked, maxNos: 600,
      progresso: (k, n) => { barra(k / n); status('Baixando arquivos… ' + k + ' de ' + n); },
    });
    const D = v.D;
    const site = 'https://github.com/' + ref.dono + '/' + ref.repo;
    D.url = ref.ramo || raiz ? site + '/tree/' + enc(lista.ramo) + (raiz ? '/' + enc(raiz) : '') : site;
    D.blob = site + '/blob/' + enc(lista.ramo) + '/';
    if (atual) atual.destruir();
    atual = G.montar(D);
    barra(null);
    status((D.arestas.length ? 'Pronto: ' + D.nos.length + ' arquivos ligados por ' + D.arestas.length + ' imports.'
      : 'Li ' + v.lidos + ' arquivos, mas não achei imports entre eles.') + (v.avisos.length ? ' Obs.: ' + v.avisos.join('; ') + '.' : ''), 'ok');
    const q = { repo: ref.dono + '/' + ref.repo };
    if (ref.ramo) q.ramo = ref.ramo;
    if (raiz) q.pasta = raiz;
    guardarEndereco(q, 'github.com/' + ref.dono + '/' + ref.repo + (ref.ramo ? '/tree/' + ref.ramo + (raiz ? '/' + raiz : '') : ''));
  });
}

/* ---------- comparação: pull request ou dois ramos/commits ---------- */
const refUrl = x => encodeURIComponent(x).replace(/%2F/gi, '/').replace(/%3A/gi, ':');
async function api(caminho, ref) {
  const { r, dados } = await pedir('https://api.github.com/repos/' + ref.dono + '/' + ref.repo + caminho, true, cabecalhosApi());
  if (r.status === 401) throw new Aviso('O GitHub recusou o token: ele está errado ou expirou.');
  if (r.status === 403 || r.status === 429) {
    throw new Aviso('Comparar versões usa a API do GitHub (3 ou 4 consultas) e o limite de 60 por hora acabou. Tente daqui a pouco ou use um token.');
  }
  return { r, dados };
}

async function desenharComparacao(ref) {
  return trabalhar(async () => {
    const nome = ref.dono + '/' + ref.repo;
    let base, alvo, rotBase, rotAlvo, repoAlvo = ref, url, titulo;
    if (ref.pr) {
      status('Lendo o pull request #' + ref.pr + ' de ' + nome + '…');
      const { r, dados } = await api('/pulls/' + ref.pr, ref);
      if (!r.ok) throw new Aviso('Não achei o pull request #' + ref.pr + ' em ' + nome + (token() ? '.' : ' (se o repositório for privado, use um token).'));
      base = dados.base.sha; alvo = dados.head.sha;
      rotBase = dados.base.ref; rotAlvo = 'PR #' + ref.pr;
      if (dados.head.repo) repoAlvo = { ...ref, dono: dados.head.repo.owner.login, repo: dados.head.repo.name };
      url = dados.html_url || 'https://github.com/' + nome + '/pull/' + ref.pr;
      titulo = nome + ' · PR #' + ref.pr + (dados.title ? ': ' + dados.title : '');
    } else {
      base = rotBase = ref.base; alvo = rotAlvo = ref.ramo;
      const fork = alvo.match(/^([\w.-]+):(.+)$/);   // dono:ramo, de um fork
      if (fork) { repoAlvo = { ...ref, dono: fork[1] }; alvo = fork[2]; }
      url = 'https://github.com/' + nome + '/compare/' + refUrl(ref.base) + '...' + refUrl(ref.ramo);
      titulo = nome + ' · ' + rotBase + ' → ' + rotAlvo;
    }
    // como no GitHub, a comparação parte do ancestral comum (o que mudou no ramo base depois não conta)
    status('Achando o ponto de partida da comparação…');
    const cab = repoAlvo.dono !== ref.dono ? repoAlvo.dono + ':' + alvo : alvo;
    const cmp = await api('/compare/' + refUrl(base) + '...' + refUrl(cab) + '?per_page=1', ref);
    if (cmp.r.status === 404) throw new Aviso('Não achei "' + rotBase + '" ou "' + rotAlvo + '" em ' + nome + '.');
    if (cmp.r.ok && cmp.dados.merge_base_commit) base = cmp.dados.merge_base_commit.sha;

    status('Lendo a lista de arquivos das duas versões…');
    let listaAlvo, listaBase;
    try {
      listaAlvo = await listarPelaApi({ ...repoAlvo, ramo: alvo });
      listaBase = await listarPelaApi({ ...ref, ramo: base });
    } catch (e) {
      if (e instanceof Limite) throw new Aviso('Comparar versões usa a API do GitHub e o limite de 60 consultas por hora acabou. Tente daqui a pouco ou use um token.');
      throw e;
    }
    const semTestes = $('semTestes').checked, semExemplos = $('semExemplos').checked;
    const novo = await lerVersao(repoAlvo, alvo, listaAlvo, {
      semTestes, semExemplos, maxNos: 1e9,
      progresso: (k, n) => { barra(0.6 * k / n); status('Baixando ' + rotAlvo + '… ' + k + ' de ' + n); },
    });
    const velho = await lerVersao(ref, base, listaBase, {
      semTestes, semExemplos, maxNos: 1e9, reusar: novo.porSha, podeVazio: true,
      progresso: (k, n) => { barra(0.6 + 0.4 * k / n); status('Baixando o que mudou em ' + rotBase + '… ' + k + ' de ' + n); },
    });
    status('Comparando os imports…');
    const D = G.diferenca(velho.D, novo.D, {
      base: rotBase, alvo: rotAlvo, arquivosAntes: velho.codigo, arquivosDepois: novo.codigo, maxNos: 600,
    });
    D.titulo = titulo + (ref.pasta ? ' (' + ref.pasta + ')' : '');
    D.url = url;
    D.blob = 'https://github.com/' + repoAlvo.dono + '/' + repoAlvo.repo + '/blob/' + enc(alvo) + '/';
    if (atual) atual.destruir();
    atual = G.montar(D);
    barra(null);
    const dif = D.dif, avisos = novo.avisos.concat(velho.avisos.filter(x => !x.includes('exemplos')));
    status('Pronto: ' + dif.nNovas + (dif.nNovas === 1 ? ' import novo' : ' imports novos') + ' e ' + dif.nRemovidas +
      (dif.nRemovidas === 1 ? ' removido' : ' removidos') + ' entre ' + rotBase + ' e ' + rotAlvo + '.' +
      (avisos.length ? ' Obs.: ' + avisos.join('; ') + '.' : ''), 'ok');
    const q = { repo: nome };
    if (ref.pr) q.pr = ref.pr; else { q.base = ref.base; q.ramo = ref.ramo; }
    if (ref.pasta) q.pasta = ref.pasta;
    guardarEndereco(q, ref.pr ? 'github.com/' + nome + '/pull/' + ref.pr : 'github.com/' + nome + '/compare/' + ref.base + '...' + ref.ramo);
  });
}

function vazio(msg) {
  const m = document.createElement('div');
  m.className = 'vazio-fig'; m.textContent = msg;
  $('fig').appendChild(m);
  $('cv').hidden = true;
}

async function exemplo(avisar) {
  try {
    const r = await fetch('exemplo.json');
    if (!r.ok) throw new Error(String(r.status));
    const D = await r.json();
    if (atual) return;
    atual = G.montar(D);
    if (avisar !== false) status('Exemplo: o núcleo do pytest. Cole o link de um repositório ou de um pull request para desenhar outro.');
  } catch (e) {
    vazio('Cole o link de um repositório público para começar.');
  }
}

$('formRepo').addEventListener('submit', ev => {
  ev.preventDefault();
  const ref = lerLink($('link').value);
  if (!ref) { status('Cole um link como github.com/dono/repositorio, ou só dono/repositorio.', 'erro'); return; }
  desenhar(ref);
});
document.querySelectorAll('.ex').forEach(b => b.addEventListener('click', () => {
  $('link').value = 'github.com/' + b.dataset.r;
  desenhar(lerLink(b.dataset.r));
}));

carregarToken();
if ($('esquecerToken')) $('esquecerToken').addEventListener('click', () => {
  $('token').value = ''; $('lembrarToken').checked = false; guardarToken();
  status('Token apagado deste navegador.');
});
const q = new URLSearchParams(location.search), ref = q.get('repo') && lerLink(q.get('repo'));
if (ref) {
  if (q.get('ramo')) ref.ramo = q.get('ramo');
  if (q.get('base')) ref.base = q.get('base');
  if (/^\d+$/.test(q.get('pr') || '')) ref.pr = +q.get('pr');
  if (q.get('pasta')) ref.pasta = q.get('pasta').replace(/^\/+|\/+$/g, '');
  if (q.get('testes') === '1') $('semTestes').checked = false;
  if (q.get('exemplos') === '1' && $('semExemplos')) $('semExemplos').checked = false;
  $('link').value = 'github.com/' + ref.dono + '/' + ref.repo + (ref.pr ? '/pull/' + ref.pr : ref.base ? '/compare/' + ref.base + '...' + ref.ramo : '');
  desenhar(ref);
} else exemplo();
})();
