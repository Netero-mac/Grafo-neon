# Grafo neon

[![testes](https://github.com/Netero-mac/Grafo-neon/actions/workflows/testes.yml/badge.svg)](https://github.com/Netero-mac/Grafo-neon/actions/workflows/testes.yml)

**Português** · [English](README.en.md)

Cole o link de um repositório público do GitHub e veja as dependências entre os arquivos desenhadas como um raio neon.

**Site:** https://netero-mac.github.io/Grafo-neon/

![Animação do Grafo neon desenhando o werkzeug: o raio aparece de cima para baixo, troca de paleta e destaca os imports circulares em vermelho](https://raw.githubusercontent.com/Netero-mac/Grafo-neon/main/docs/demo.gif)

Cada fio é um import entre dois arquivos do projeto: quem importa fica em cima, o que é importado fica embaixo. O raio branco no meio é a **maior cadeia de imports** do projeto. Toque num rótulo para acender tudo o que aquele arquivo puxa e ver a lista do que ele importa e de quem o importa. No computador, basta passar o mouse sobre um nome ou um ponto: só as ligações diretas daquele arquivo ficam acesas e o resto apaga.

## Como usar

### No site

Cole qualquer um destes formatos e toque em **Desenhar**:

| Formato | Exemplo |
|---|---|
| dono/repositório | `pallets/flask` |
| link do repositório | `https://github.com/psf/requests` |
| link de um ramo ou pasta | `https://github.com/pytest-dev/pytest/tree/main/src` |
| link de um pull request | `https://github.com/pallets/flask/pull/5500` |
| link de uma comparação | `https://github.com/dono/repo/compare/main...meu-ramo` |

Depois de desenhar, o endereço da página vira um link que você pode compartilhar, por exemplo `…/Grafo-neon/?repo=pallets/flask`.

Testes, exemplos e documentação (`examples/`, `docs/`, `demo/`, `samples/`) ficam de fora por padrão, para o desenho mostrar o projeto em si. Em **Ajustes**, desmarque **Ignorar testes** ou **Ignorar exemplos e documentação** para incluí-los. Se o repositório só tiver exemplos, eles entram mesmo assim.

**Comparar versões:** com o link de um pull request ou de uma comparação, o site lê as duas versões e desenha a nova com o que mudou:

- imports novos em **verde**;
- imports removidos como fios **pontilhados** cinza;
- arquivos apagados como "fantasmas", no lugar onde estavam, e arquivos novos com um ponto verde.

O painel **O que mudou** lista as mudanças e avisa quando um import novo entra num ciclo. **Destacar mudanças** apaga o resto do desenho. Na ficha de cada arquivo aparece o que ele passou a importar e o que deixou de importar.

Como no GitHub, a comparação parte do ancestral comum dos dois ramos: o que mudou no ramo base depois não aparece como mudança do PR. Arquivos iguais nas duas versões são baixados uma vez só. Comparar gasta 3 ou 4 consultas da API do GitHub.

**Repositório privado:** abra **Repositório privado? Use um token** e cole um token *fine-grained* só de leitura. Para criar, em [github.com/settings/personal-access-tokens](https://github.com/settings/personal-access-tokens/new) escolha os repositórios e dê **Contents: Read-only**. O token fica só no seu navegador (na sessão, ou guardado se você marcar **Lembrar**) e vai apenas para `api.github.com`. Com ele, o limite também sobe para 5.000 consultas por hora.

### Imports que rodam e imports leves

Alguns imports não rodam quando o programa carrega: os que ficam dentro de `if TYPE_CHECKING:` ou `import type` (só para o verificador de tipos), os de dentro de funções e as referências implícitas do mesmo pacote. O Grafo neon chama esses de **leves**. Eles aparecem no desenho, mais fracos, mas por padrão não contam para os ciclos, a maior cadeia, o raio-X e o roteiro de leitura. Assim, Alertas e Roteiro sempre usam o mesmo critério.

Em projetos que usam muito `TYPE_CHECKING`, como o Flask, contar os leves junta quase tudo num só bloco e a ordem de leitura some. Se quiser ver assim mesmo, marque **Contar imports só de tipo e de dentro de funções** em **Ajustes** (no terminal, `grafo-neon roteiro --com-leves`).

### Como a página é organizada

Em cima ficam só o campo do link, as quatro cores e o botão **Ajustes**. Em **Ajustes** estão as opções menos usadas: ignorar testes, desenhar com outra forma, baixar a imagem e o token para repositório privado.

O resto fica dividido em categorias, e só uma aparece por vez:

| Categoria | O que mostra |
|---|---|
| **Mudanças** | o que um pull request ou uma comparação muda (só aparece nesses casos) |
| **Arquivo** | a busca e a ficha do arquivo escolhido; abre sozinha quando você toca num arquivo |
| **Alertas** | imports circulares, regras de arquitetura quebradas e possível código morto, com um contador |
| **Raio-X** | maior cadeia, arquivos mais críticos e mais dependentes |
| **Roteiro** | a ordem de leitura do projeto |

No computador, o desenho fica parado à esquerda enquanto as categorias rolam à direita. No celular, as categorias ficam embaixo do desenho.

### Cores e efeitos

Cada cor tem um efeito discreto na página: **Neon** pisca e solta faíscas, **Ouro** brilha como purpurina, **Gelo** neva e **Brasa** solta brasas que sobem. Os efeitos param se o sistema estiver com "reduzir movimento" ligado.

Em **Ajustes**, dá para baixar um PNG:

| Formato | Tamanho |
|---|---|
| Como está na tela | o tamanho do desenho, com a densidade da sua tela |
| Papel de parede | 1080 × 2340, com espaço para o relógio e os ícones |
| Post | 1080 × 1350, com o nome do projeto e os números embaixo |
| Prévia do GitHub | 1280 × 640: suba em **Settings → Social preview** do repositório, e o link do projeto passa a mostrar o grafo quando for compartilhado |

A cor escolhida fica salva no navegador e vai junto no link (`&cor=ouro`).

### No terminal (pastas locais e projetos privados)

```bash
pip install git+https://github.com/Netero-mac/Grafo-neon   # instala direto do GitHub
grafo-neon caminho/do/projeto
grafo-neon caminho/do/projeto -o meu_grafo.html --titulo "Meu App"
grafo-neon caminho/do/projeto --sem-testes --max-nos 300 --json
grafo-neon caminho/do/projeto --sem-exemplos              # sem examples/, docs/, demo/ e samples/
```

No terminal, testes e exemplos entram por padrão; `--sem-testes` e `--sem-exemplos` tiram cada um. As mesmas opções valem para `comparar`, `verificar` e `roteiro`.

Quando o pacote estiver no PyPI, a instalação vira `pip install grafo-neon`. Sem instalar nada, dá para rodar `python3 -m grafo_neon caminho/do/projeto` na pasta deste repositório.

O comando só usa a biblioteca padrão do Python (3.10+) e gera uma página HTML única que funciona offline.

## GitHub Action: o Grafo neon em cada pull request

A cada pull request, o Grafo neon comenta o que a mudança faz nas dependências:

- imports novos e removidos;
- ciclos criados ou desfeitos;
- o import que fechou cada ciclo novo;
- arquivos que ficaram sem ninguém que os importe (possível código morto);
- um mapa da mudança, que o GitHub desenha dentro do comentário.

O comentário é um só e é atualizado a cada push. O grafo completo fica nos artefatos do job, com a mudança desenhada (verde: novo, pontilhado: removido). Com `falhar-com-ciclo-novo`, o PR não passa se criar um ciclo.

Para usar em qualquer repositório, crie `.github/workflows/grafo-neon.yml`:

```yaml
name: grafo-neon
on: pull_request
permissions:
  contents: read
  pull-requests: write   # para comentar no PR
jobs:
  dependencias:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: Netero-mac/Grafo-neon@main
        with:
          falhar-com-ciclo-novo: "true"   # opcional
```

| Entrada | Padrão | Para que serve |
|---|---|---|
| `pasta` | `.` | pasta do projeto dentro do repositório |
| `base` | base do PR | versão de comparação (commit, ramo ou tag) |
| `ignorar-testes` | `true` | deixa testes de fora |
| `ignorar-exemplos` | `true` | deixa exemplos e documentação de fora |
| `falhar-com-ciclo-novo` | `false` | falha o job quando a mudança cria um ciclo |
| `falhar-com-regra` | `false` | falha o job quando a mudança quebra uma regra do `grafo-neon.json` |
| `comentar` | `true` | comenta no PR; sem permissão (PR de fork), o relatório fica só no resumo do job |

Saídas: `imports-novos`, `imports-removidos`, `ciclos-novos`, `violacoes-novas` e `sem-uso-novos`.

O mesmo relatório sai no terminal, comparando a pasta atual com outra versão do git:

```bash
grafo-neon comparar --base origin/main --markdown relatorio.md --falhar-com-ciclo-novo
grafo-neon comparar --base origin/main --html mudanca.html   # o desenho com a mudança, para abrir no navegador
```

## Regras de arquitetura

Crie um `grafo-neon.json` na pasta do projeto para dizer quem pode importar quem. Neste exemplo de Laravel, as camadas vão de cima para baixo, e os Controllers não podem usar Models direto, só por meio dos Services:

```json
{
  "camadas": {
    "rotas": ["routes/**"],
    "controllers": ["app/Http/Controllers/**"],
    "services": ["app/Services/**"],
    "models": ["app/Models/**"]
  },
  "ordem": ["rotas", "controllers", "services", "models"],
  "regras": [
    {"de": "controllers", "nao_pode_importar": ["models"]}
  ]
}
```

- **camadas:** nome → padrões de caminho. `**` é qualquer pasta, `*` é qualquer nome, e um caminho sem `*` vale para a pasta inteira. Se um arquivo casar com duas camadas, vale a primeira.
- **ordem:** de cima para baixo. Uma camada pode importar a própria e as de baixo, nunca as de cima.
- **regras:** `nao_pode_importar` proíbe camadas, e `so_pode_importar` libera só as listadas (e a própria).
- **ignorar_leves:** `true` deixa de fora imports só de tipo, dentro de função ou implícitos.
- **ciclos:** `"proibidos"` faz qualquer ciclo de imports contar como erro.

Arquivos fora das camadas ficam livres. Onde as regras aparecem:

- **No site e na página gerada:** os imports que quebram regra viram fios tracejados, e o painel **Regras de arquitetura** lista cada violação e quantos arquivos há em cada camada.
- **No terminal:** `grafo-neon verificar` sai com código 1 se algum import quebrar as regras. Serve para CI e para hook de pre-commit.
- **Na Action:** o comentário do PR mostra só as violações **novas**, e `falhar-com-regra: "true"` bloqueia o PR.

```bash
grafo-neon verificar                       # usa o grafo-neon.json da pasta atual
grafo-neon verificar --falhar-com-ciclo    # também falha com qualquer ciclo
```

## Impacto: o que a sua mudança pode quebrar

```bash
grafo-neon impacto --desde main
```

O comando lista os arquivos que mudaram desde que o seu ramo saiu do `main`, incluindo o que ainda não foi commitado. Mostra também todos os que dependem deles, dos que importam direto aos mais distantes, e os testes que vale rodar. Para rodar só esses testes:

```bash
pytest $(grafo-neon impacto --desde main --so-testes --formato lista)
```

Fora de um repositório git, diga o que mudou com `--arquivos app/models.py app/util.py`. `--formato json` devolve tudo para outras ferramentas.

O mesmo cálculo aparece em mais dois lugares:

- no comentário do PR, com quantos arquivos dependem do que mudou e quais testes;
- no site, na ficha de cada arquivo, em **Se mudar, pode afetar**.

## Linguagens

| Linguagem | O que conta como dependência |
|---|---|
| Python | `import` e `from … import`, inclusive relativos (`from . import x`). O script lê com `ast`; o site lê com expressões regulares e os dois batem com o gabarito dos testes. |
| PHP / Laravel | `use App\…`, nomes completos (`\App\Models\User`) e classes do mesmo namespace usadas pelo nome curto |
| Kotlin / Java | `import`, nomes completos no código e classes, funções e `val` de nível superior do mesmo pacote (comum no Jetpack Compose) |
| JavaScript / TypeScript | `import … from './x'`, `export … from`, `require()` e `import()` com caminho relativo ou `@/` |
| Dart / Flutter | `import`, `export` e `part`, inclusive `package:nome/…` resolvido pelo `pubspec.yaml` |
| Go | `import` de pacotes do próprio módulo (pelo `go.mod`) liga a todos os arquivos do pacote, menos os de teste. Também conta o uso de nomes declarados em outro arquivo do mesmo pacote |
| C / C++ | `#include "…"` relativo ao arquivo, ou pelo fim do caminho. `#include <pasta/x.h>` só quando tem pasta, para não confundir com a biblioteca do sistema |
| C# | tipos de namespaces trazidos por `using` e `global using`, do próprio namespace e dos de cima, e nomes completos |
| Rust | `use crate::`, `super::`, `self::` e `nome_do_crate::` (com chaves), `mod x;` e caminhos para módulos filhos |

Para projetos com mais de 2.000 imports, o desenho junta os fios em lotes e limita os enfeites das bordas. Assim, até a biblioteca padrão do Go (cerca de 19 mil ligações) redesenha em menos de um décimo de segundo.

Só entram ligações **entre arquivos do próprio projeto**. Bibliotecas externas ficam de fora, e arquivos sem nenhuma ligação também.

## Imports circulares

Quando um grupo de arquivos se importa em círculo (A importa B, que importa C, que importa A), os fios desse grupo ficam **vermelhos**. Na categoria **Alertas**, a lista mostra cada grupo com um ciclo de exemplo, e o botão **Destacar ciclos** apaga o resto do desenho.

Um caso aparece separado: o **idioma de pacote do Python**, comum em apps Flask, em que o `__init__.py` cria o app e importa os módulos no fim, de propósito, e os módulos importam o pacote de volta (`js_example → js_example.views → js_example`). Ele continua desenhado em vermelho, porque é um ciclo de verdade, mas vem com a explicação e não conta no número de alertas. Conta como idioma de pacote quando há um só `__init__.py` no grupo, os outros arquivos estão dentro do pacote dele e, sem o `__init__.py`, não sobra ciclo nenhum.

Só contam os imports que rodam no carregamento. Ficam de fora:

- em Python, imports dentro de funções e dentro de `if TYPE_CHECKING:`;
- em JS/TS, `import type` e `import()` dinâmico.

Também não contam as referências implícitas, que ligam arquivos sem ser um import de verdade:

- nomes usados dentro do mesmo pacote (Go, Kotlin/Java) ou namespace (C#, PHP);
- as declarações `mod x;` do Rust, que só montam a árvore de módulos.

Essas ligações aparecem mais apagadas no desenho. Em Python e JS, um ciclo pode quebrar a importação conforme a ordem em que os arquivos carregam. Em Kotlin, Java e PHP ele não dá erro, mas indica acoplamento forte.

## Raio-X

O painel **Raio-X** mostra:

- **Mais críticos:** os arquivos dos quais mais arquivos dependem, direta ou indiretamente. São os que mais podem quebrar o projeto se mudarem.
- **Mais dependentes:** os arquivos que puxam mais coisa.
- **Resumo:** a maior cadeia, a média de imports por arquivo e quantos arquivos ficaram de fora do desenho por não ter nenhuma ligação. Toque no resumo para ver a lista desses arquivos.

A ficha de cada arquivo também mostra esses números: quantos ele importa e por quantos é importado, direto e no total.

## Possível código morto

A categoria **Alertas** lista os arquivos que **ninguém importa** e que **não parecem ponto de entrada**. Muitas vezes são sobras de uma refatoração que dá para apagar.

Não entram na lista:

- **pontos de entrada pelo nome ou pela pasta:** `main`, `index`, `app`, `__main__`, `manage.py`, `Program.cs`, `lib.rs`, testes, `scripts/`, `bin/`, `routes/`, `migrations/`, `config/`, páginas do Next.js (`page.tsx`, `layout.tsx`), `*.config.js`, `*.d.ts`;
- **pontos de entrada pelo conteúdo:** `if __name__ == "__main__"`, `func main` em Go (`package main`), `fun main`, `void main`, Activities e Services do Android, `@SpringBootApplication`, `@RestController`, `@Service`, controllers do ASP.NET;
- **arquivos citados pelo nome entre aspas** em outro arquivo, como os plugins do pytest (`"doctest"`) ou um módulo carregado com `"app.plugins.extra"`. Textos dentro de comentários não contam;
- arquivos `.c`/`.cpp`, que são compilados direto (só cabeçalhos `.h` podem aparecer).

**Bibliotecas:** num projeto que é uma biblioteca, um módulo que ninguém importa por dentro ainda pode ser usado por quem instala o pacote (como `from flask.views import MethodView`). Esses módulos aparecem à parte, em **módulos públicos sem uso interno**, e não contam como alerta. Conta como biblioteca:

- em Python, um projeto com `pyproject.toml`, `setup.py` ou `setup.cfg`; arquivos e pastas começando com `_` continuam sendo tratados como privados;
- em Dart, um pacote sem `lib/main.dart`: o que está em `lib/` é público e `lib/src/` é privado;
- em C/C++, os cabeçalhos dentro de `include/`.

É "possível" porque o framework ainda pode carregar um arquivo por reflexão ou configuração. Confira antes de apagar. Toque num arquivo da lista para vê-lo no desenho; a ficha avisa quando ele está nessa situação.

No terminal, `grafo-neon verificar` mostra a mesma lista como aviso, sem falhar. No pull request, o comentário mostra só os arquivos que **passaram** a ficar sem uso com a mudança.

## Roteiro de leitura

Para quem chega num projeto novo: o painel **Roteiro de leitura** sugere uma ordem para ler os arquivos e entender como eles se encaixam.

- Começa pela **base**: arquivos que não importam nada do projeto.
- Cada arquivo vem **depois do que ele importa**. A camada de um arquivo é 1 + a maior camada do que ele importa.
- Arquivos que se importam em círculo aparecem juntos, marcados com ↻.
- Só contam os imports que rodam no carregamento, como em Alertas (veja [Imports que rodam e imports leves](#imports-que-rodam-e-imports-leves)).
- Dentro da camada, primeiro vem o arquivo de que mais coisa depende.

**Copiar roteiro** copia a lista inteira como tarefas em Markdown (`- [ ] arquivo`), para colar numa issue ou no seu caderno e ir marcando. Na ficha de cada arquivo, **Para entender, leia antes** mostra só o que é preciso ler antes daquele arquivo, na mesma ordem.

No terminal:

```bash
grafo-neon roteiro                          # o projeto todo, por camadas
grafo-neon roteiro --arquivo app/views.py   # só o que ler antes de app/views.py
grafo-neon roteiro --markdown ROTEIRO.md    # lista de tarefas para ir marcando
grafo-neon roteiro --com-leves              # conta também imports só de tipo e de dentro de funções
```

## Como funciona

1. **Lista de arquivos:** o site pede a árvore do repositório à API do GitHub (2 consultas). Se o limite estourar, ele usa o espelho do [jsDelivr](https://www.jsdelivr.com/).
2. **Conteúdo:** baixa os arquivos de código do `raw.githubusercontent.com`, 10 de cada vez, e passa para o jsDelivr se o GitHub recusar.
3. **Análise** (`analisador.js`): acha os imports de cada arquivo e os transforma em arestas `a → b` ("a importa b").
4. **Ciclos e raio-X** (`grafo.js`): componentes fortemente conexos (Tarjan), com um ciclo curto de exemplo por grupo achado com busca em largura, e o alcance de cada arquivo para frente e para trás.
5. **Desenho** (`render.js`):
   - quebra os ciclos com uma busca em profundidade;
   - organiza os arquivos em camadas;
   - acha a maior cadeia e a desenha como um raio, com deslocamento de ponto médio;
   - posiciona o resto aproximando cada arquivo dos vizinhos (média dos vizinhos);
   - desenha cada import como uma curva de Bézier em várias passadas de brilho, num Canvas.

Tudo roda no navegador. Não existe servidor, e nada é enviado para lugar nenhum além dos pedidos ao GitHub e ao jsDelivr.

## Limites

- Sem token, a API do GitHub permite **60 consultas por hora** por endereço IP, e cada repositório gasta 2. Com token, são 5.000 por hora, e cada arquivo lido gasta 1.
- O site lê até 1.500 arquivos de código e desenha até 600. Em repositórios enormes, aponte para uma pasta (`…/tree/main/src`).
- Imports montados em tempo de execução (`importlib`, `require(variavel)`, rotas do Laravel em texto) não aparecem. Por isso a lista de possível código morto pode trazer arquivos que, na verdade, são usados.
- Em Go, Kotlin/Java, C# e PHP, nomes do mesmo pacote ou namespace são reconhecidos por texto, então pode haver alguma ligação a mais. Essas ligações são leves e não entram nos ciclos.

## Testes

```bash
node --test testes/analisador.test.js        # analisador do site e algoritmos de grafo
python -m unittest discover -s testes -v     # comando, página gerada e paridade com o site
```

Os projetos em `testes/fixtures` (um por linguagem) cobrem os casos difíceis:

- imports dentro de funções e de `if TYPE_CHECKING:`;
- assinaturas de função em várias linhas;
- subpacotes sem `__init__.py`;
- um `json.py` do projeto com o mesmo nome da biblioteca padrão;
- imports citados em docstrings e strings;
- `import type`, `import()` e `require`;
- `package:` do Dart, `go.mod` e arquivos de teste do Go, include por pasta no C, `global using` no C#, e `use` com chaves e `super::` no Rust.

`testes/esperado.json` tem, escritos à mão, os imports e ciclos certos de cada projeto. Os dois analisadores são conferidos contra esse gabarito e um contra o outro. O GitHub Actions roda tudo a cada envio, com Python 3.10 e 3.13, e também constrói, instala e roda o pacote.

## Estrutura

```
index.html      página do site
app.js          busca o repositório no GitHub e mostra o progresso
analisador.js   acha os imports (Python, JS/TS, PHP, Kotlin/Java, Dart, Go, C/C++, C#, Rust)
exemplo.json    grafo de exemplo mostrado na abertura (núcleo do pytest)
action.yml      a GitHub Action (acao/comentar.sh cria ou atualiza o comentário no PR)
grafo_neon/     pacote Python (comando grafo-neon) e os arquivos que o site também usa:
  __init__.py     analisadores em Python e geração da página
  grafo.py        ciclos, alcance e roteiro em Python, iguais aos do grafo.js
  comparar.py     grafo-neon comparar: diferença entre versões e relatório do PR
  regras.py       regras de arquitetura (grafo-neon.json), iguais às do grafo.js
  verificar.py    grafo-neon verificar: regras e ciclos, para CI e pre-commit
  impacto.py      grafo-neon impacto: o que depende do que mudou e os testes para rodar
  roteiro.py      grafo-neon roteiro: uma ordem para ler o projeto, da base até os pontos de entrada
  grafo.js        algoritmos de grafo sem tela (ciclos, raio-X, regras, roteiro e comparação de versões)
  render.js       desenho neon em Canvas
  estilo.css      estilos
pyproject.toml  configuração do pacote para o PyPI (como publicar: docs/PUBLICAR.md)
testes/         testes, projetos de exemplo e gabarito
```

Para rodar o site no seu computador: `python3 -m http.server` na pasta do projeto, depois abra `http://localhost:8000`.

## Licença

Distribuído sob a licença MIT. Veja [LICENSE](LICENSE).
