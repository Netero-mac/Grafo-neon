# Grafo neon

[![testes](https://github.com/Netero-mac/Grafo-neon/actions/workflows/testes.yml/badge.svg)](https://github.com/Netero-mac/Grafo-neon/actions/workflows/testes.yml)

[Português](README.md) · **English**

Paste a link to any public GitHub repository and see the dependencies between its files drawn as neon lightning.

**Site:** https://netero-mac.github.io/Grafo-neon/ (the interface is in Portuguese; the buttons are explained below)

![Grafo neon drawing werkzeug: the lightning appears top to bottom, switches palettes and highlights circular imports in red](https://raw.githubusercontent.com/Netero-mac/Grafo-neon/main/docs/demo.gif)

Each strand is an import between two files of the project: the importer sits above, the imported file below. The white lightning bolt in the middle is the project's **longest import chain**. Tap a label to light up everything that file pulls in and see what it imports and who imports it. On a computer, just hover over a name or a point: only that file's direct links stay lit and the rest dims.

## How to use

### On the site

Paste any of these formats and press **Desenhar** (Draw):

| Format | Example |
|---|---|
| owner/repository | `pallets/flask` |
| repository link | `https://github.com/psf/requests` |
| link to a branch or folder | `https://github.com/pytest-dev/pytest/tree/main/src` |
| pull request link | `https://github.com/pallets/flask/pull/5500` |
| comparison link | `https://github.com/owner/repo/compare/main...my-branch` |

After drawing, the page address becomes a shareable link, for example `…/Grafo-neon/?repo=pallets/flask`.

Tests, examples and documentation (`examples/`, `docs/`, `demo/`, `samples/`) are left out by default, so the drawing shows the project itself. In **Ajustes** (settings), uncheck **Ignorar testes** (ignore tests) or **Ignorar exemplos e documentação** (ignore examples and docs) to include them. If the repository only has examples, they are included anyway.

**Compare versions:** with a pull request or comparison link, the site reads both versions and draws the new one with what changed:

- new imports in **green**;
- removed imports as grey **dotted** strands;
- deleted files as "ghosts" where they used to be, and new files with a green dot.

The **O que mudou** (what changed) panel lists the changes and warns when a new import joins a cycle. **Destacar mudanças** (highlight changes) dims the rest of the drawing. Each file's card shows what it started and stopped importing.

As on GitHub, the comparison starts from the common ancestor of both branches: whatever changed on the base branch afterwards doesn't show up as a change of the PR. Files that are the same in both versions are downloaded only once. Comparing uses 3 or 4 GitHub API requests.

**Private repository:** open **Repositório privado? Use um token** (private repository? use a token) and paste a read-only *fine-grained* token. To create one, go to [github.com/settings/personal-access-tokens](https://github.com/settings/personal-access-tokens/new), pick the repositories and grant **Contents: Read-only**. The token stays in your browser only (for the session, or saved if you check **Lembrar**, remember) and is sent only to `api.github.com`. It also raises the limit to 5,000 requests per hour.

### Runtime imports and light imports

Some imports don't run when the program loads: those inside `if TYPE_CHECKING:` or `import type` (for the type checker only), those inside functions and implicit references within the same package. Grafo neon calls them **light**. They show up in the drawing, fainter, but by default they don't count for cycles, the longest chain, the X-ray or the reading guide. That way, Alertas and Roteiro always use the same rule.

In projects that use `TYPE_CHECKING` a lot, like Flask, counting light imports lumps almost everything into one block and the reading order disappears. To see it that way anyway, check **Contar imports só de tipo e de dentro de funções** (count type-only and in-function imports) in **Ajustes** (in the terminal, `grafo-neon roteiro --com-leves`).

### How the page is laid out

The top holds only the link field, the four colors and the **Ajustes** (settings) button. **Ajustes** has the less used options: ignore tests, draw with another shape, download the image and the token for private repositories.

Everything else is split into categories, and only one shows at a time:

| Category | What it shows |
|---|---|
| **Mudanças** (changes) | what a pull request or comparison changes (only in those cases) |
| **Arquivo** (file) | search and the selected file's card; opens by itself when you tap a file |
| **Alertas** (alerts) | circular imports, broken architecture rules and possible dead code, with a counter |
| **Raio-X** (X-ray) | longest chain, most critical and most dependent files |
| **Roteiro** (reading guide) | the order to read the project |

On a computer, the drawing stays put on the left while the categories scroll on the right. On a phone, the categories sit below the drawing.

### Colors and effects

Each color has a subtle effect on the page: **Neon** flickers and throws sparks, **Ouro** (gold) glitters, **Gelo** (ice) snows and **Brasa** (ember) sends embers floating up. The effects stop when the system's "reduce motion" setting is on.

In **Ajustes**, you can download a PNG with **Baixar imagem**:

| Format | Size |
|---|---|
| Como está na tela (as on screen) | the drawing's size, at your screen's pixel density |
| Papel de parede (wallpaper) | 1080 × 2340, with room for the clock and app icons |
| Post | 1080 × 1350, with the project name and numbers at the bottom |
| Prévia do GitHub (GitHub preview) | 1280 × 640: upload it in the repository's **Settings → Social preview**, and links to the project will show the graph when shared |

The chosen color is saved in the browser and travels with the link (`&cor=ouro`).

### In the terminal (local folders and private projects)

```bash
pip install git+https://github.com/Netero-mac/Grafo-neon   # installs straight from GitHub
grafo-neon path/to/project
grafo-neon path/to/project -o my_graph.html --titulo "My App"
grafo-neon path/to/project --sem-testes --max-nos 300 --json
grafo-neon path/to/project --sem-exemplos                 # without examples/, docs/, demo/ and samples/
```

In the terminal, tests and examples are included by default; `--sem-testes` and `--sem-exemplos` leave each out. The same options work for `comparar`, `verificar` and `roteiro`.

Once the package is on PyPI, installing becomes `pip install grafo-neon`. Without installing anything, you can run `python3 -m grafo_neon path/to/project` from this repository's folder.

The command uses only the Python standard library (3.10+) and writes a single HTML page that works offline.

## GitHub Action: Grafo neon on every pull request

On every pull request, Grafo neon comments on what the change does to the dependencies:

- new and removed imports;
- cycles created or broken;
- the import that closed each new cycle;
- files that no longer have anyone importing them (possible dead code);
- a map of the change, which GitHub draws inside the comment.

There is a single comment, updated on every push. The full graph is kept in the job's artifacts, with the change drawn (green: new, dotted: removed). With `falhar-com-ciclo-novo` (fail on new cycle), the PR doesn't pass if it creates a cycle.

To use it in any repository, create `.github/workflows/grafo-neon.yml`:

```yaml
name: grafo-neon
on: pull_request
permissions:
  contents: read
  pull-requests: write   # to comment on the PR
jobs:
  dependencies:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: Netero-mac/Grafo-neon@main
        with:
          falhar-com-ciclo-novo: "true"   # optional
```

| Input | Default | What it does |
|---|---|---|
| `pasta` | `.` | project folder inside the repository |
| `base` | PR base | version to compare with (commit, branch or tag) |
| `ignorar-testes` | `true` | leaves tests out |
| `ignorar-exemplos` | `true` | leaves examples and documentation out |
| `falhar-com-ciclo-novo` | `false` | fails the job when the change creates a cycle |
| `falhar-com-regra` | `false` | fails the job when the change breaks a `grafo-neon.json` rule |
| `comentar` | `true` | comments on the PR; without permission (fork PRs), the report goes only to the job summary |

Outputs: `imports-novos` (new imports), `imports-removidos` (removed imports), `ciclos-novos` (new cycles), `violacoes-novas` (new rule violations) and `sem-uso-novos` (files that became unused).

The same report is available in the terminal, comparing the current folder with another git version:

```bash
grafo-neon comparar --base origin/main --markdown report.md --falhar-com-ciclo-novo
grafo-neon comparar --base origin/main --html change.html    # the drawing with the change, to open in a browser
```

## Architecture rules

Create a `grafo-neon.json` in the project folder to say who may import whom. In this Laravel example, layers go from top to bottom, and Controllers may not use Models directly, only through Services:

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

- **camadas** (layers): name → path patterns. `**` is any folder, `*` is any name, and a path without `*` covers the whole folder. If a file matches two layers, the first one wins.
- **ordem** (order): top to bottom. A layer may import itself and the layers below it, never those above.
- **regras** (rules): `nao_pode_importar` (may not import) forbids layers, and `so_pode_importar` (may only import) allows only the listed ones (plus itself).
- **ignorar_leves:** `true` leaves out type-only, in-function and implicit imports.
- **ciclos:** `"proibidos"` (forbidden) makes any import cycle count as an error.

Files outside every layer are unconstrained. Where the rules show up:

- **On the site and in the generated page:** imports that break a rule become dashed strands, and the **Regras de arquitetura** panel lists each violation and how many files are in each layer.
- **In the terminal:** `grafo-neon verificar` (check) exits with code 1 if any import breaks the rules. It works in CI and as a pre-commit hook.
- **In the Action:** the PR comment shows only **new** violations, and `falhar-com-regra: "true"` (fail on rule) blocks the PR.

```bash
grafo-neon verificar                       # uses grafo-neon.json in the current folder
grafo-neon verificar --falhar-com-ciclo    # also fails on any cycle
```

## Impact: what your change may break

```bash
grafo-neon impacto --desde main
```

The command lists the files that changed since your branch left `main`, including uncommitted work. It also shows every file that depends on them, from direct importers to the most distant ones, and the tests worth running. To run only those tests:

```bash
pytest $(grafo-neon impacto --desde main --so-testes --formato lista)
```

Outside a git repository, say what changed with `--arquivos app/models.py app/util.py`. `--formato json` returns everything for other tools.

The same calculation shows up in two more places:

- in the PR comment, with how many files depend on what changed and which tests;
- on the site, in each file's card, under **Se mudar, pode afetar** (if it changes, it may affect).

## Languages

| Language | What counts as a dependency |
|---|---|
| Python | `import` and `from … import`, including relative ones (`from . import x`). The script parses with `ast`; the site uses regular expressions, and both match the test answer key. |
| PHP / Laravel | `use App\…`, fully qualified names (`\App\Models\User`) and classes from the same namespace used by short name |
| Kotlin / Java | `import`, fully qualified names in code, and top-level classes, functions and `val`s from the same package (common in Jetpack Compose) |
| JavaScript / TypeScript | `import … from './x'`, `export … from`, `require()` and `import()` with a relative path or `@/` |
| Dart / Flutter | `import`, `export` and `part`, including `package:name/…` resolved through `pubspec.yaml` |
| Go | an `import` of a package from the same module (via `go.mod`) links to every file of that package except tests. Names declared in another file of the same package also count |
| C / C++ | `#include "…"` relative to the file, or by path suffix. `#include <dir/x.h>` only when it has a folder, so it isn't confused with system headers |
| C# | types from namespaces brought in by `using` and `global using`, from the file's own namespace and its parents, and fully qualified names |
| Rust | `use crate::`, `super::`, `self::` and `crate_name::` (with braces), `mod x;` and paths to child modules |

For projects with more than 2,000 imports, strands are drawn in batches and the edge decorations are capped. That way, even Go's standard library (about 19 thousand links) redraws in under a tenth of a second.

Only links **between files of the project itself** are included. External libraries are left out, and so are files with no links at all.

## Circular imports

When a group of files imports each other in a circle (A imports B, which imports C, which imports A), that group's strands turn **red**. In the **Alertas** (alerts) category, the list shows each group with an example cycle, and the **Destacar ciclos** (Highlight cycles) button dims the rest of the drawing.

One case is shown apart: the **Python package idiom**, common in Flask apps, where `__init__.py` creates the app and imports its modules at the end on purpose, and the modules import the package back (`js_example → js_example.views → js_example`). It is still drawn in red, because it is a real cycle, but it comes with an explanation and doesn't count toward the alert number. It counts as the package idiom when there is a single `__init__.py` in the group, the other files are inside its package and, without the `__init__.py`, no cycle is left.

Only imports that run at load time count. Left out are:

- in Python, imports inside functions and inside `if TYPE_CHECKING:`;
- in JS/TS, `import type` and dynamic `import()`.

Implicit references, which link files without being real imports, don't count either:

- names used within the same package (Go, Kotlin/Java) or namespace (C#, PHP);
- Rust `mod x;` declarations, which only build the module tree.

These links are drawn fainter. In Python and JS, a cycle can break imports depending on load order. In Kotlin, Java and PHP it causes no error, but it signals tight coupling.

## X-ray

The **Raio-X** (X-ray) panel shows:

- **Mais críticos** (most critical): the files that the most other files depend on, directly or indirectly. These are the ones most likely to break the project when they change.
- **Mais dependentes** (most dependent): the files that pull in the most.
- **Summary:** the longest chain, the average number of imports per file, and how many files were left out of the drawing for having no links. Tap the summary to see the list of those files.

Each file's card shows the same numbers: how many files it imports and how many import it, directly and in total.

## Possible dead code

The **Alertas** (alerts) category lists files that **nobody imports** and that **don't look like an entry point**. They are often leftovers from a refactor that can be deleted.

Not on the list:

- **entry points by name or folder:** `main`, `index`, `app`, `__main__`, `manage.py`, `Program.cs`, `lib.rs`, tests, `scripts/`, `bin/`, `routes/`, `migrations/`, `config/`, Next.js pages (`page.tsx`, `layout.tsx`), `*.config.js`, `*.d.ts`;
- **entry points by content:** `if __name__ == "__main__"`, Go `package main`, `fun main`, `void main`, Android Activities and Services, `@SpringBootApplication`, `@RestController`, `@Service`, ASP.NET controllers;
- **files named in quotes** in another file, like pytest plugins (`"doctest"`) or a module loaded with `"app.plugins.extra"`. Text inside comments doesn't count;
- `.c`/`.cpp` files, which are compiled directly (only `.h` headers can show up).

**Libraries:** in a project that is a library, a module nobody imports internally may still be used by whoever installs the package (like `from flask.views import MethodView`). Those modules are listed apart, as **módulos públicos sem uso interno** (public modules with no internal use), and don't count as alerts. A project counts as a library when:

- in Python, it has `pyproject.toml`, `setup.py` or `setup.cfg`; files and folders starting with `_` are still treated as private;
- in Dart, it is a package without `lib/main.dart`: what's in `lib/` is public and `lib/src/` is private;
- in C/C++, for headers inside `include/`.

It's "possible" because a framework can still load a file through reflection or configuration. Check before deleting. Tap a file in the list to see it in the drawing; its card says when it's in this situation.

In the terminal, `grafo-neon verificar` prints the same list as a warning, without failing. On a pull request, the comment shows only the files that **became** unused with the change.

## Reading guide

For anyone joining a new project: the **Roteiro de leitura** (reading guide) panel suggests an order to read the files and understand how they fit together.

- It starts with the **base**: files that import nothing from the project.
- Each file comes **after what it imports**. A file's layer is 1 + the highest layer of what it imports.
- Files that import each other in a circle appear together, marked with ↻.
- Only imports that run at load time count, as in Alertas (see [Runtime imports and light imports](#runtime-imports-and-light-imports)).
- Within a layer, the file the most things depend on comes first.

**Copiar roteiro** (copy guide) copies the whole list as Markdown tasks (`- [ ] file`), to paste into an issue or your notes and check off as you go. On each file's card, **Para entender, leia antes** (to understand it, read first) shows only what you need to read before that file, in the same order.

In the terminal:

```bash
grafo-neon roteiro                          # the whole project, by layer
grafo-neon roteiro --arquivo app/views.py   # only what to read before app/views.py
grafo-neon roteiro --markdown ROTEIRO.md    # task list to check off
grafo-neon roteiro --com-leves              # also count type-only and in-function imports
```

## How it works

1. **File list:** the site asks the GitHub API for the repository tree (2 requests). If the rate limit is hit, it falls back to the [jsDelivr](https://www.jsdelivr.com/) mirror.
2. **Contents:** it downloads the code files from `raw.githubusercontent.com`, 10 at a time, switching to jsDelivr if GitHub refuses.
3. **Analysis** (`analisador.js`): finds each file's imports and turns them into edges `a → b` ("a imports b").
4. **Cycles and X-ray** (`grafo.js`): strongly connected components (Tarjan), with a short example cycle per group found by breadth-first search, plus each file's forward and backward reach.
5. **Drawing** (`render.js`):
   - breaks cycles with a depth-first search;
   - arranges files in layers;
   - finds the longest chain and draws it as lightning, using midpoint displacement;
   - places the remaining files near their neighbors (neighbor averaging);
   - draws each import as a Bézier curve in several glow passes on a Canvas.

Everything runs in the browser. There is no server, and nothing is sent anywhere except the requests to GitHub and jsDelivr.

## Limits

- Without a token, the GitHub API allows **60 requests per hour** per IP address, and each repository uses 2. With a token, it's 5,000 per hour, and each file read uses 1.
- The site reads up to 1,500 code files and draws up to 600. For huge repositories, point to a folder (`…/tree/main/src`).
- Imports built at runtime (`importlib`, `require(variable)`, Laravel routes written as strings) don't show up. That's why the possible dead code list may include files that are actually used.
- In Go, Kotlin/Java, C# and PHP, names from the same package or namespace are matched as text, so there may be a few extra links. These links are light and don't count toward cycles.

## Tests

```bash
node --test testes/analisador.test.js        # the site's analyzer and graph algorithms
python -m unittest discover -s testes -v     # the command, the generated page and parity with the site
```

The projects in `testes/fixtures` (one per language) cover the tricky cases:

- imports inside functions and inside `if TYPE_CHECKING:`;
- function signatures spanning several lines;
- subpackages without `__init__.py`;
- a project `json.py` with the same name as the standard library module;
- imports mentioned inside docstrings and strings;
- `import type`, `import()` and `require`;
- Dart `package:`, Go's `go.mod` and test files, include by folder in C, `global using` in C#, and `use` with braces and `super::` in Rust.

`testes/esperado.json` holds the correct imports and cycles for each project, written by hand. Both analyzers are checked against that answer key and against each other. GitHub Actions runs everything on every push, with Python 3.10 and 3.13, and also builds, installs and runs the package.

## Structure

```
index.html      the site's page
app.js          fetches the repository from GitHub and shows progress
analisador.js   finds imports (Python, JS/TS, PHP, Kotlin/Java, Dart, Go, C/C++, C#, Rust)
exemplo.json    example graph shown on first load (pytest's core)
action.yml      the GitHub Action (acao/comentar.sh creates or updates the PR comment)
grafo_neon/     Python package (the grafo-neon command) plus the files the site also uses:
  __init__.py     Python analyzers and page generation
  grafo.py        cycles, reach and reading guide in Python, the same as grafo.js
  comparar.py     grafo-neon comparar: differences between versions and the PR report
  regras.py       architecture rules (grafo-neon.json), the same as grafo.js
  verificar.py    grafo-neon verificar: rules and cycles, for CI and pre-commit
  impacto.py      grafo-neon impacto: what depends on what changed, and the tests to run
  roteiro.py      grafo-neon roteiro: an order to read the project, from the base up to the entry points
  grafo.js        graph algorithms with no UI (cycles, X-ray, rules, reading guide and version comparison)
  render.js       neon Canvas drawing
  estilo.css      styles
pyproject.toml  package configuration for PyPI (how to publish: docs/PUBLICAR.md, in Portuguese)
testes/         tests, sample projects and answer key
```

To run the site locally: `python3 -m http.server` in the project folder, then open `http://localhost:8000`.

## License

Released under the MIT License. See [LICENSE](LICENSE).
