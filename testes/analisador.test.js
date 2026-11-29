/* Testes do analisador do site e dos algoritmos de grafo. Rode com: node --test testes/analisador.test.js */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { lerPasta, G } = require('./ferramentas/analisar.js');

const ESPERADO = require('./esperado.json');
const FIXTURES = path.join(__dirname, 'fixtures');
const texto = D => D.arestas.map(([a, b, l]) => D.nos[a].c + ' -> ' + D.nos[b].c + (l ? ' (leve)' : '')).sort();
const analisar = (nome, opcoes = {}) => {
  const { arquivos, existe } = lerPasta(path.join(FIXTURES, nome), false);
  return G.analisar(arquivos, { titulo: nome, raiz: '', existe, ...opcoes });
};

for (const nome of Object.keys(ESPERADO).filter(k => !k.startsWith('_'))) {
  test(`imports de ${nome}`, () => {
    assert.deepEqual(texto(analisar(nome)), ESPERADO[nome].arestas);
  });
  test(`ciclos de ${nome}`, () => {
    const D = analisar(nome);
    const grupos = G.ciclos(D.nos.length, D.arestas).grupos.map(g => g.nos.map(i => D.nos[i].c).sort());
    assert.deepEqual(grupos, ESPERADO[nome].ciclos);
  });
  test(`arquivos soltos em ${nome}`, () => {
    const D = analisar(nome);
    assert.deepEqual(D.soltos, ESPERADO[nome].soltos);
    assert.equal(D.nSoltos, ESPERADO[nome].soltos.length);
  });
  test(`possível código morto em ${nome}`, () => {
    const D = analisar(nome);
    assert.deepEqual(D.semUso, ESPERADO[nome].semUso);
    assert.equal(D.nSemUso, ESPERADO[nome].semUso.length);
    assert.deepEqual(D.semUsoPublico, ESPERADO[nome].semUsoPublico || []);
  });
  test(`nomes curtos únicos em ${nome}`, () => {
    const nomes = analisar(nome).nos.map(n => n.n);
    assert.equal(new Set(nomes).size, nomes.length);
  });
}

test('biblioteca sem exemplos: módulo público separado do código morto', () => {
  const { arquivos, existe } = lerPasta(path.join(FIXTURES, 'pybib'), false, true);
  const D = G.analisar(arquivos, { titulo: 'pybib', raiz: '', existe });
  const esp = ESPERADO.pybib.semExemplos;
  assert.deepEqual([D.semUso, D.semUsoPublico, D.nos.length], [esp.semUso, esp.semUsoPublico, esp.nos]);
  assert.ok(D.nos.every(n => !n.c.startsWith('examples/')));
  assert.equal(G.linguagem('docs/conf.py', false, true), null);
  assert.equal(G.linguagem('src/docs_util.py', false, true), 'python');
});

test('ciclo de pacote (o __init__ importa as rotas no fim)', () => {
  const D = analisar('pybib'), c = D.nos.map(n => n.c);
  const [gr] = G.ciclos(D.nos.length, D.arestas).grupos;
  assert.ok(G.cicloDePacote(c, gr.nos, D.arestas));
  const P = analisar('python'), cp = P.nos.map(n => n.c);
  assert.ok(G.ciclos(P.nos.length, P.arestas).grupos.every(g => !G.cicloDePacote(cp, g.nos, P.arestas)));
});

test('pontos de entrada (mesmos casos do script)', () => {
  for (const [caminho, ling, conteudo, esperado] of ESPERADO._entradas)
    assert.equal(G.ehEntrada(caminho, ling, conteudo), esperado, caminho);
  for (const [conteudo, ling, esperado] of ESPERADO._citados)
    assert.deepEqual([...G.nomesCitados(conteudo, ling)].sort(), esperado, conteudo);
  // o corte do desenho não muda a lista de possível código morto
  assert.deepEqual(analisar('js', { maxNos: 2 }).semUso, ESPERADO.js.semUso);
});

test('regras de arquitetura do projeto PHP (grafo-neon.json)', () => {
  const fs = require('fs');
  const config = JSON.parse(fs.readFileSync(path.join(FIXTURES, 'php', 'grafo-neon.json'), 'utf8'));
  const D = analisar('php');
  const r = G.regras(config, D.nos.map(n => n.c), D.arestas);
  assert.deepEqual(r.violacoes.map(v => ({ de: v.de, para: v.para, regra: v.regra })), ESPERADO.php.violacoes);
  for (const v of r.violacoes) assert.deepEqual([D.nos[D.arestas[v.e][0]].c, D.nos[D.arestas[v.e][1]].c], [v.de, v.para]);
  assert.deepEqual(r.erros, []);
  assert.deepEqual(r.porCamada, { rotas: 1, controllers: 2, services: 1, models: 4 });
});

test('regras: padrões de caminho e erros de configuração', () => {
  const casa = (p, c) => G.globParaRegex(p).test(c);
  assert.ok(casa('app/**', 'app/a/b.py'));
  assert.ok(casa('app/**/*.py', 'app/x.py'));
  assert.ok(!casa('app/*.py', 'app/a/b.py'));
  assert.ok(casa('app/Models', 'app/Models/User.php'));
  assert.ok(!casa('app/Models', 'app/ModelsX/User.php'));
  assert.ok(casa('src/', 'src/main.rs'));
  assert.ok(casa('lib/?.dart', 'lib/a.dart'));
  const r = G.regras({ camadas: { a: ['a/**'], b: 'b/**' }, ordem: ['a', 'x'], regras: [{ de: 'b', nao_pode_importar: ['y'] }, { de: 'z' }, { de: 'a' }] },
    ['a/1.py', 'b/1.py'], [[1, 0]]);
  assert.deepEqual(r.erros, ['"ordem" cita a camada "x", que não existe', 'regra 1: a camada "y" não existe',
    'regra 2: "de" precisa ser uma camada existente', 'regra 3: use "nao_pode_importar" ou "so_pode_importar"']);
  const so = G.regras({ camadas: { a: 'a', b: 'b', c: 'c' }, regras: [{ de: 'a', so_pode_importar: ['b'] }] },
    ['a/1', 'b/1', 'c/1', 'fora/1'], [[0, 1], [0, 2], [0, 3], [0, 0]]);
  assert.deepEqual(so.violacoes.map(v => v.para), ['c/1']);
  const leve = G.regras({ camadas: { a: 'a', b: 'b' }, ordem: ['a', 'b'], ignorar_leves: true }, ['a/1', 'b/1'], [[1, 0, 1]]);
  assert.equal(leve.violacoes.length, 0);
});

test('limite de arquivos mantém só os mais ligados e suas arestas', () => {
  const D = analisar('python', { maxNos: 3 });
  assert.ok(D.nos.length <= 3);
  for (const [a, b] of D.arestas) assert.ok(a < D.nos.length && b < D.nos.length);
});

test('ciclos: acha o grupo, ignora imports leves e devolve um ciclo válido', () => {
  // 0→1→2→0 é ciclo; 2→3 e 3→2 leve não formam ciclo; 4 sozinho
  const arestas = [[0, 1], [1, 2], [2, 0], [2, 3], [3, 2, 1], [4, 4]];
  const { grupos, comp } = G.ciclos(5, arestas);
  assert.equal(grupos.length, 1);
  assert.deepEqual([...grupos[0].nos].sort(), [0, 1, 2]);
  assert.notEqual(comp[3], comp[2]);
  const c = grupos[0].caminho;
  assert.equal(c[0], c[c.length - 1]);
  const existe = new Set(arestas.filter(e => !e[2]).map(([a, b]) => a + '>' + b));
  for (let k = 1; k < c.length; k++) assert.ok(existe.has(c[k - 1] + '>' + c[k]), 'passo ' + c[k - 1] + '→' + c[k]);
});

test('ciclos: o exemplo é o menor ciclo pelo arquivo mais ligado', () => {
  // 0↔1 direto, e também 0→2→3→0
  const { grupos } = G.ciclos(4, [[0, 1], [1, 0], [0, 2], [2, 3], [3, 0]]);
  assert.deepEqual(grupos[0].caminho, [0, 1, 0]);
});

test('raio-X: quanto cada arquivo puxa e quantos dependem dele', () => {
  // 0→1→2 e 3→1; o leve 2→0 também conta para o alcance
  const { puxa, afeta } = G.raioX(5, [[0, 1], [1, 2], [3, 1]]);
  assert.deepEqual([...puxa], [2, 1, 0, 2, 0]);
  assert.deepEqual([...afeta], [0, 2, 3, 0, 0]);
  const comLeve = G.raioX(3, [[0, 1], [1, 2], [2, 0, 1]]);
  assert.deepEqual([...comLeve.puxa], [2, 2, 2]);
});

test('dependentes: quem é afetado por uma mudança, com a distância', () => {
  // igual ao teste do grafo.py: 0→1→2 e 3→1; mudar o 2 afeta 1 (direto), 0 e 3 (2 passos)
  const d = G.dependentes(5, [[0, 1], [1, 2], [3, 1]], [2]);
  assert.deepEqual([...d].sort((x, y) => x[0] - y[0]), [[0, 2], [1, 1], [3, 2]]);
  assert.equal(G.dependentes(3, [[0, 1, 1]], [1]).get(0), 1);   // leves também contam
});

test('linguagem: ignora pastas de dependências, gerados e testes', () => {
  assert.equal(G.linguagem('src/app.py', false), 'python');
  assert.equal(G.linguagem('node_modules/x/index.js', false), null);
  assert.equal(G.linguagem('src/tipos.d.ts', false), null);
  assert.equal(G.linguagem('resources/views/home.blade.php', false), null);
  assert.equal(G.linguagem('tests/test_app.py', true), null);
  assert.equal(G.linguagem('testes/caso.py', true), null);
  assert.equal(G.linguagem('src/AppTest.kt', true), null);
  assert.equal(G.linguagem('src/AppTest.kt', false), 'jvm');
  assert.equal(G.linguagem('README.md', false), null);
});

test('roteiro de leitura do projeto Python', () => {
  const D = analisar('python'), c = D.nos.map(n => n.c);
  assert.deepEqual(G.roteiro(D.nos.length, D.arestas, c).map(x => [x.camada, c[x.i]]), ESPERADO._roteiro_python);
  // por padrão, como nos ciclos, só contam os imports que rodam no carregamento
  const ciclo = G.roteiro(D.nos.length, D.arestas, c).filter(x => x.ciclo).map(x => c[x.i]);
  assert.deepEqual(ciclo, ['app/modelos.py', 'app/nucleo.py']);
  assert.deepEqual(G.roteiro(D.nos.length, D.arestas, c, undefined, true).map(x => [x.camada, c[x.i]]), ESPERADO._roteiro_python_com_leves);
  // para um arquivo: só o que ele precisa, terminando nele
  const r = G.roteiro(D.nos.length, D.arestas, c, c.indexOf('app/util.py')).map(x => c[x.i]);
  assert.deepEqual(r, ['app/json.py', 'app/util.py']);
});

test('comparação de versões: imports novos, removidos e arquivos apagados', () => {
  const D = (arquivos, arestas) => ({ nos: arquivos.map(c => ({ n: c.split('/').pop().split('.')[0], c, l: 'python' })), arestas });
  // antes: a → b → c, d → b;  depois: a → b, a → e (novo), d apagado, c ficou solto
  const antes = D(['a.py', 'b.py', 'c.py', 'd.py'], [[0, 1], [1, 2], [3, 1]]);
  const depois = D(['a.py', 'b.py', 'e.py'], [[0, 1], [0, 2]]);
  const r = G.diferenca(antes, depois, { base: 'main', alvo: 'PR #1',
    arquivosAntes: ['a.py', 'b.py', 'c.py', 'd.py'], arquivosDepois: ['a.py', 'b.py', 'c.py', 'e.py'] });
  const c = i => r.nos[i].c;
  assert.deepEqual(r.arestas.map(([a, b]) => c(a) + '>' + c(b)), ['a.py>b.py', 'a.py>e.py']);
  assert.deepEqual(r.dif.novas.map(([a, b]) => c(a) + '>' + c(b)), ['a.py>e.py']);
  assert.deepEqual(r.dif.removidas.map(([a, b]) => c(a) + '>' + c(b)).sort(), ['b.py>c.py', 'd.py>b.py']);
  assert.deepEqual(r.dif.nosNovos.map(c), ['e.py']);
  assert.deepEqual(r.dif.nosRemovidos.map(c), ['d.py']);   // c.py ainda existe: só perdeu os imports
  assert.equal(r.dif.base, 'main');
  // projeto grande: o corte guarda primeiro o que mudou
  const corte = G.diferenca(antes, depois, { maxNos: 3, arquivosAntes: ['a.py', 'b.py', 'c.py', 'd.py'], arquivosDepois: ['a.py', 'b.py', 'c.py', 'e.py'] });
  assert.equal(corte.nos.length, 3);
  assert.equal(corte.dif.nNovas, 1);
  assert.ok(corte.dif.removidas.every(([a, b]) => a < 3 && b < 3));
});

test('comparação: o analisador aceita uma versão vazia', () => {
  const vazio = G.analisar([], { titulo: 'x', raiz: '', existe: () => false });
  const depois = analisar('python');
  const r = G.diferenca(vazio, depois, { arquivosAntes: [] });
  assert.equal(r.dif.novas.length, depois.arestas.length);
  assert.equal(r.dif.nosNovos.length, depois.nos.length);
});
