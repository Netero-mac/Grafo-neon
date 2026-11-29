"""Testes do pacote grafo_neon (linha de comando). Rode com: python -m unittest discover -s testes -v"""
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(RAIZ))
import grafo_neon  # noqa: E402

FIXTURES = RAIZ / "testes" / "fixtures"
ESPERADO = json.loads((RAIZ / "testes" / "esperado.json").read_text(encoding="utf-8"))
PROJETOS = [k for k in ESPERADO if not k.startswith("_")]


def texto(d):
    return sorted(f"{d['nos'][e[0]]['c']} -> {d['nos'][e[1]]['c']}" + (" (leve)" if len(e) > 2 else "") for e in d["arestas"])


class TestAnalisador(unittest.TestCase):
    def test_imports_esperados(self):
        for nome in PROJETOS:
            with self.subTest(projeto=nome):
                d = grafo_neon.montar_grafo(FIXTURES / nome, False, 600, None)
                self.assertEqual(texto(d), ESPERADO[nome]["arestas"])

    def test_arquivos_soltos(self):
        for nome in PROJETOS:
            with self.subTest(projeto=nome):
                d = grafo_neon.montar_grafo(FIXTURES / nome, False, 600, None)
                self.assertEqual(d["soltos"], ESPERADO[nome]["soltos"])
                self.assertEqual(d["nSoltos"], len(ESPERADO[nome]["soltos"]))

    def test_possivel_codigo_morto(self):
        for nome in PROJETOS:
            with self.subTest(projeto=nome):
                d = grafo_neon.montar_grafo(FIXTURES / nome, False, 600, None)
                self.assertEqual(d["semUso"], ESPERADO[nome]["semUso"])
                self.assertEqual(d["nSemUso"], len(ESPERADO[nome]["semUso"]))
                self.assertEqual(d["semUsoPublico"], ESPERADO[nome].get("semUsoPublico", []))
        # o corte do desenho não muda a lista: ela é calculada com todos os arquivos
        self.assertEqual(grafo_neon.montar_grafo(FIXTURES / "js", False, 2, None)["semUso"], ESPERADO["js"]["semUso"])

    def test_biblioteca_sem_exemplos(self):
        # sem examples/, o módulo público views.py fica sem uso interno, mas não vira código morto
        d = grafo_neon.montar_grafo(FIXTURES / "pybib", False, 600, None, sem_exemplos=True)
        esp = ESPERADO["pybib"]["semExemplos"]
        self.assertEqual((d["semUso"], d["semUsoPublico"], len(d["nos"])), (esp["semUso"], esp["semUsoPublico"], esp["nos"]))
        self.assertFalse(any(n["c"].startswith("examples/") for n in d["nos"]))
        # só exemplos: o filtro não deixa a pasta vazia
        self.assertTrue(grafo_neon.analisar_pasta(FIXTURES / "pybib" / "examples", sem_exemplos=True)["nos"])

    def test_ciclo_de_pacote(self):
        from grafo_neon.grafo import ciclo_de_pacote, ciclos
        def grupos(nome):
            d = grafo_neon.montar_grafo(FIXTURES / nome, False, 600, None)
            ar = [(e[0], e[1], len(e) > 2) for e in d["arestas"]]
            c = [n["c"] for n in d["nos"]]
            return [ciclo_de_pacote(c, gr["nos"], ar) for gr in ciclos(len(c), ar)["grupos"]]
        self.assertEqual(grupos("pybib"), [True])
        self.assertEqual(grupos("python"), [False])   # modelos <-> nucleo: ciclo de verdade

    def test_pontos_de_entrada(self):
        for caminho, ling, conteudo, esperado in ESPERADO["_entradas"]:
            with self.subTest(caminho=caminho):
                self.assertEqual(grafo_neon.eh_entrada(caminho, ling, conteudo), esperado)
        for conteudo, ling, esperado in ESPERADO["_citados"]:
            with self.subTest(texto=conteudo):
                self.assertEqual(sorted(grafo_neon.nomes_citados(conteudo, ling)), esperado)

    def test_ciclos_esperados(self):
        from grafo_neon.grafo import ciclos
        for nome in PROJETOS:
            with self.subTest(projeto=nome):
                d = grafo_neon.montar_grafo(FIXTURES / nome, False, 600, None)
                r = ciclos(len(d["nos"]), [(e[0], e[1], len(e) > 2) for e in d["arestas"]])
                self.assertEqual([sorted(d["nos"][i]["c"] for i in g["nos"]) for g in r["grupos"]], ESPERADO[nome]["ciclos"])

    def test_ciclo_de_exemplo_e_alcance(self):
        from grafo_neon.grafo import alcance, ciclos, dependentes
        # igual ao teste do grafo.js: o exemplo é o menor ciclo pelo arquivo mais ligado
        self.assertEqual(ciclos(4, [(0, 1, 0), (1, 0, 0), (0, 2, 0), (2, 3, 0), (3, 0, 0)])["grupos"][0]["caminho"], [0, 1, 0])
        self.assertEqual(ciclos(3, [(0, 1, 0), (1, 0, 1)])["grupos"], [])  # o leve não fecha ciclo
        self.assertEqual(alcance(5, [(0, 1), (1, 2), (3, 1)]), ([2, 1, 0, 2, 0], [0, 2, 3, 0, 0]))
        self.assertEqual(dependentes(5, [(0, 1), (1, 2), (3, 1)], {2}), {1: 1, 0: 2, 3: 2})

    def test_roteiro_de_leitura(self):
        from grafo_neon.grafo import roteiro
        d = grafo_neon.montar_grafo(FIXTURES / "python", False, 600, None)
        c = [n["c"] for n in d["nos"]]
        self.assertEqual([[x["camada"], c[x["i"]]] for x in roteiro(len(c), d["arestas"], c)], ESPERADO["_roteiro_python"])
        self.assertEqual([[x["camada"], c[x["i"]]] for x in roteiro(len(c), d["arestas"], c, leves=True)], ESPERADO["_roteiro_python_com_leves"])
        self.assertEqual([c[x["i"]] for x in roteiro(len(c), d["arestas"], c, c.index("app/util.py"))], ["app/json.py", "app/util.py"])

    def test_regras_de_arquitetura(self):
        from grafo_neon import regras
        d = grafo_neon.montar_grafo(FIXTURES / "php", False, 600, None)
        config = regras.carregar(regras.achar_config(FIXTURES / "php"))
        r = regras.avaliar(config, [n["c"] for n in d["nos"]], [(e[0], e[1], len(e) > 2) for e in d["arestas"]])
        self.assertEqual(r["violacoes"], ESPERADO["php"]["violacoes"])
        self.assertEqual(r["erros"], [])
        self.assertEqual(r["por_camada"], {"rotas": 1, "controllers": 2, "services": 1, "models": 4})

    def test_regras_padroes_e_erros(self):
        from grafo_neon.regras import avaliar, glob_para_regex
        casa = lambda p, c: bool(glob_para_regex(p).match(c))  # noqa: E731
        self.assertTrue(casa("app/**", "app/a/b.py"))
        self.assertTrue(casa("app/**/*.py", "app/x.py"))
        self.assertFalse(casa("app/*.py", "app/a/b.py"))
        self.assertTrue(casa("app/Models", "app/Models/User.php"))
        self.assertFalse(casa("app/Models", "app/ModelsX/User.php"))
        self.assertTrue(casa("src/", "src/main.rs"))
        self.assertTrue(casa("lib/?.dart", "lib/a.dart"))
        r = avaliar({"camadas": {"a": ["a/**"], "b": "b/**"}, "ordem": ["a", "x"],
                     "regras": [{"de": "b", "nao_pode_importar": ["y"]}, {"de": "z"}, {"de": "a"}]},
                    ["a/1.py", "b/1.py"], [(1, 0, False)])
        self.assertEqual(r["erros"], ['"ordem" cita a camada "x", que não existe', 'regra 1: a camada "y" não existe',
                                      'regra 2: "de" precisa ser uma camada existente', 'regra 3: use "nao_pode_importar" ou "so_pode_importar"'])
        so = avaliar({"camadas": {"a": "a", "b": "b", "c": "c"}, "regras": [{"de": "a", "so_pode_importar": ["b"]}]},
                     ["a/1", "b/1", "c/1", "fora/1"], [(0, 1, False), (0, 2, False), (0, 3, False), (0, 0, False)])
        self.assertEqual([v["para"] for v in so["violacoes"]], ["c/1"])
        leve = avaliar({"camadas": {"a": "a", "b": "b"}, "ordem": ["a", "b"], "ignorar_leves": True}, ["a/1", "b/1"], [(1, 0, True)])
        self.assertEqual(leve["violacoes"], [])

    def test_nomes_unicos(self):
        for nome in PROJETOS:
            with self.subTest(projeto=nome):
                nomes = [n["n"] for n in grafo_neon.montar_grafo(FIXTURES / nome, False, 600, None)["nos"]]
                self.assertEqual(len(set(nomes)), len(nomes))

    def test_sem_testes_ignora_pastas_de_teste(self):
        with tempfile.TemporaryDirectory() as tmp:
            base = Path(tmp)
            (base / "app").mkdir()
            (base / "testes").mkdir()
            (base / "app" / "a.py").write_text("from app import b\n")
            (base / "app" / "b.py").write_text("x = 1\n")
            (base / "testes" / "caso.py").write_text("from app import a\n")
            com = grafo_neon.montar_grafo(base, False, 600, None)
            sem = grafo_neon.montar_grafo(base, True, 600, None)
            self.assertEqual(len(com["arestas"]), 2)
            self.assertEqual(len(sem["arestas"]), 1)


class TestPagina(unittest.TestCase):
    def test_gera_html_completo(self):
        with tempfile.TemporaryDirectory() as tmp:
            saida = Path(tmp) / "g.html"
            r = subprocess.run([sys.executable, "-m", "grafo_neon", str(FIXTURES / "python"),
                                "-o", str(saida), "--json", "--titulo", "Teste </script>"],
                               capture_output=True, text=True, cwd=RAIZ)
            self.assertEqual(r.returncode, 0, r.stderr)
            html = saida.read_text(encoding="utf-8")
            self.assertNotIn("/*__", html, "sobrou marcador do modelo")
            self.assertIn("GrafoNeon.montar(", html)
            self.assertIn("G.ciclos", html)
            self.assertEqual(html.count("</script>"), 3, "o título não pode fechar a tag script")
            dados = json.loads(saida.with_suffix(".json").read_text(encoding="utf-8"))
            self.assertEqual(texto(dados), ESPERADO["python"]["arestas"])


    def test_paginas_tem_os_elementos_do_desenho(self):
        # o site e a página do script usam o mesmo render.js: os dois precisam de todos os ids que ele procura
        usados = set(re.findall(r"\$\('([A-Za-z]+)'\)", (RAIZ / "grafo_neon" / "render.js").read_text(encoding="utf-8")))
        usados |= {"categorias", "ambiente"}
        for nome, pagina in [("index.html", (RAIZ / "index.html").read_text(encoding="utf-8")), ("modelo", grafo_neon.MODELO_HTML)]:
            with self.subTest(pagina=nome):
                self.assertEqual(usados - set(re.findall(r'id="([^"]+)"', pagina)), set())


def _git(pasta, *args):
    subprocess.run(["git", "-c", "user.name=teste", "-c", "user.email=teste@exemplo", *args], cwd=pasta,
                   check=True, capture_output=True)


@unittest.skipUnless(shutil.which("git"), "precisa do git")
class TestComparar(unittest.TestCase):
    """grafo-neon comparar num repositório git de verdade, simulando um pull request."""

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.repo = Path(self.tmp.name) / "repo"
        shutil.copytree(FIXTURES / "python", self.repo)
        _git(self.repo, "init", "-q", "-b", "main")
        _git(self.repo, "add", "-A")
        _git(self.repo, "commit", "-qm", "base")
        # a "mudança do PR": um ciclo novo, um arquivo novo, um import removido
        (self.repo / "app" / "json.py").write_text("from app import util\n")
        (self.repo / "app" / "novo.py").write_text("from app import modelos\n")
        (self.repo / "scripts" / "rodar.py").write_text("from app import nucleo\n")
        # o que o git ignora não entra
        (self.repo / ".gitignore").write_text("lixo/\n")
        (self.repo / "lixo").mkdir()
        (self.repo / "lixo" / "gerado.py").write_text("from app import nucleo\n")

    def tearDown(self):
        self.tmp.cleanup()

    def rodar(self, *args):
        saida = Path(self.tmp.name) / "r.json"
        r = subprocess.run([sys.executable, "-m", "grafo_neon", "comparar", *args, "--json", str(saida)],
                           capture_output=True, text=True, cwd=RAIZ)
        self.assertIn(r.returncode, (0, 1), r.stderr)
        return r.returncode, json.loads(saida.read_text(encoding="utf-8"))

    def test_acha_ciclo_novo_imports_novos_e_removidos(self):
        codigo, r = self.rodar(str(self.repo), "--base", "main")
        self.assertEqual(codigo, 0)
        self.assertEqual(r["novas"], [["app/json.py", "app/util.py"], ["app/novo.py", "app/modelos.py"]])
        self.assertEqual(r["removidas"], [["scripts/rodar.py", "scripts/util_local.py"]])
        self.assertEqual([c["arquivos"] for c in r["ciclos_novos"]], [["app/json.py", "app/util.py"]])
        self.assertEqual(r["fecham_ciclo"], [["app/json.py", "app/util.py"]])
        self.assertEqual(r["ciclos_resolvidos"], [])
        self.assertEqual((r["antes"]["ciclos"], r["depois"]["ciclos"]), (1, 2))
        # app/novo.py é novo e ninguém o importa; scripts/util_local.py perdeu o import, mas scripts/ é ponto de entrada
        self.assertEqual(r["sem_uso_novos"], ["app/novo.py"])

    def test_falha_com_ciclo_novo_quando_pedido(self):
        codigo, _ = self.rodar(str(self.repo), "--base", "main", "--falhar-com-ciclo-novo")
        self.assertEqual(codigo, 1)

    def test_compara_duas_versoes_do_git_e_subpasta(self):
        _git(self.repo, "add", "-A")
        _git(self.repo, "commit", "-qm", "pr")
        (self.repo / "app" / "json.py").write_text("x = 1\n")  # mudança fora do commit: não pode contar
        _, r = self.rodar(str(self.repo), "--base", "HEAD~1", "--head", "HEAD")
        self.assertIn(["app/json.py", "app/util.py"], r["novas"])
        _, sub = self.rodar(str(self.repo / "app"), "--base", "HEAD~1", "--head", "HEAD")
        self.assertEqual(sub["novas"], [["json.py", "util.py"], ["novo.py", "modelos.py"]])
        self.assertEqual(sub["removidas"], [])

    def test_relatorio_markdown_e_pagina(self):
        md, html = Path(self.tmp.name) / "r.md", Path(self.tmp.name) / "g" / "grafo.html"
        self.rodar(str(self.repo), "--base", "main", "--markdown", str(md), "--html", str(html), "--link", "https://x/1")
        texto_md = md.read_text(encoding="utf-8")
        self.assertTrue(texto_md.startswith("<!-- grafo-neon -->"))
        self.assertIn("```mermaid", texto_md)
        self.assertIn("linkStyle 0 stroke:#cf222e", texto_md)  # o import que fecha o ciclo vem primeiro, em vermelho
        self.assertIn("[ver o grafo completo](https://x/1)", texto_md)
        self.assertIn("**Possível código morto:** 1 arquivo ficou sem ninguém que o importe", texto_md)
        self.assertIn("- `app/novo.py`", texto_md)
        pagina = html.read_text(encoding="utf-8")
        self.assertIn("GrafoNeon.montar(", pagina)
        # a página desenha a comparação: o import novo e o removido, com o arquivo novo marcado
        dados = json.loads(re.search(r"GrafoNeon\.montar\((\{.*?\})\);", pagina, re.S).group(1))
        c = lambda i: dados["nos"][i]["c"]  # noqa: E731
        self.assertEqual(sorted(f"{c(a)}>{c(b)}" for a, b in dados["dif"]["novas"]), ["app/json.py>app/util.py", "app/novo.py>app/modelos.py"])
        self.assertEqual([f"{c(a)}>{c(b)}" for a, b in dados["dif"]["removidas"]], ["scripts/rodar.py>scripts/util_local.py"])
        self.assertEqual([c(i) for i in dados["dif"]["nosNovos"]], ["app/novo.py"])
        self.assertEqual(dados["dif"]["nosRemovidos"], [])
        self.assertEqual((dados["dif"]["base"], dados["dif"]["alvo"]), ("main", "versão atual"))


class TestRoteiro(unittest.TestCase):
    def rodar(self, *args):
        return subprocess.run([sys.executable, "-m", "grafo_neon", "roteiro", *args], capture_output=True, text=True, cwd=RAIZ)

    def test_projeto_todo_em_camadas(self):
        with tempfile.TemporaryDirectory() as tmp:
            md = Path(tmp) / "r.md"
            r = self.rodar(str(FIXTURES / "python"), "--markdown", str(md))
            self.assertEqual(r.returncode, 0, r.stderr)
            self.assertIn("10 arquivos em 3 camadas", r.stdout)
            self.assertIn("10 arquivos em 4 camadas", self.rodar(str(FIXTURES / "python"), "--com-leves").stdout)
            self.assertLess(r.stdout.index("app/json.py"), r.stdout.index("app/util.py"))  # o que é importado vem antes
            self.assertIn("1 arquivo sem nenhuma ligação ficou de fora", r.stdout)
            texto_md = md.read_text(encoding="utf-8")
            self.assertIn("## Camada 1 · base", texto_md)
            self.assertIn("- [ ] `app/nucleo.py` ↻ ciclo", texto_md)
            self.assertNotIn("\n\n\n", texto_md)

    def test_um_arquivo(self):
        r = self.rodar(str(FIXTURES / "python"), "--arquivo", "app/util.py")
        self.assertEqual(r.stdout.strip().split("\n")[1:], ["  1. app/json.py", "  2. app/util.py"])
        self.assertEqual(self.rodar(str(FIXTURES / "python"), "--arquivo", "nao/existe.py").returncode, 1)


class TestVerificar(unittest.TestCase):
    def rodar(self, *args):
        return subprocess.run([sys.executable, "-m", "grafo_neon", "verificar", *args], capture_output=True, text=True, cwd=RAIZ)

    def test_regras_quebradas_falham(self):
        r = self.rodar(str(FIXTURES / "php"))
        self.assertEqual(r.returncode, 1, r.stdout + r.stderr)
        self.assertIn("2 imports quebram as regras", r.stdout)
        self.assertIn("models não pode importar services (ordem das camadas)", r.stdout)

    def test_ciclo_de_pacote_e_explicado(self):
        r = self.rodar(str(FIXTURES / "pybib"))
        self.assertIn("pacote/__init__.py -> pacote/rotas.py -> pacote/__init__.py  (idioma de pacote do Python", r.stdout)
        r = self.rodar(str(FIXTURES / "pybib"), "--sem-exemplos")
        self.assertNotIn("examples/", r.stdout)

    def test_ciclos_so_falham_quando_pedido(self):
        r = self.rodar(str(FIXTURES / "python"))
        self.assertEqual(r.returncode, 0)  # código morto só avisa
        self.assertIn("[aviso] possível código morto: 1 arquivo que ninguém importa", r.stdout)
        self.assertIn("  app/solto.py", r.stdout)
        self.assertEqual(self.rodar(str(FIXTURES / "python"), "--falhar-com-ciclo").returncode, 1)
        self.assertEqual(self.rodar(str(FIXTURES / "c"), "--falhar-com-ciclo").returncode, 0)

    def test_erro_de_configuracao_falha(self):
        with tempfile.TemporaryDirectory() as tmp:
            regras = Path(tmp) / "r.json"
            regras.write_text('{"camadas": {"a": "app"}, "ordem": ["a", "nao_existe"]}')
            r = self.rodar(str(FIXTURES / "python"), "--regras", str(regras))
            self.assertEqual(r.returncode, 1)
            self.assertIn('"ordem" cita a camada "nao_existe"', r.stdout)


@unittest.skipUnless(shutil.which("git"), "precisa do git")
class TestCompararRegras(unittest.TestCase):
    def test_so_conta_violacao_nova(self):
        with tempfile.TemporaryDirectory() as tmp:
            repo = Path(tmp) / "repo"
            shutil.copytree(FIXTURES / "php", repo)
            pedido = (repo / "app" / "Models" / "Pedido.php").read_text()
            (repo / "app" / "Models" / "Pedido.php").unlink()
            _git(repo, "init", "-q", "-b", "main")
            _git(repo, "add", "-A")
            _git(repo, "commit", "-qm", "base")
            (repo / "app" / "Models" / "Pedido.php").write_text(pedido)   # o PR: um Model que importa um Service
            saida, md = Path(tmp) / "r.json", Path(tmp) / "r.md"
            r = subprocess.run([sys.executable, "-m", "grafo_neon", "comparar", str(repo), "--base", "main",
                                "--json", str(saida), "--markdown", str(md), "--falhar-com-regra"],
                               capture_output=True, text=True, cwd=RAIZ)
            self.assertEqual(r.returncode, 1, r.stdout + r.stderr)
            res = json.loads(saida.read_text(encoding="utf-8"))
            self.assertEqual(res["violacoes_novas"], [{"de": "app/Models/Pedido.php", "para": "app/Services/Orcamento.php",
                                                       "regra": "models não pode importar services (ordem das camadas)"}])
            self.assertEqual((res["regras"]["antes"], res["regras"]["depois"]), (1, 2))
            texto = md.read_text(encoding="utf-8")
            self.assertIn("quebra 1 regra de arquitetura", texto)
            self.assertIn("stroke:#bf8700", texto)


@unittest.skipUnless(shutil.which("git"), "precisa do git")
class TestImpacto(unittest.TestCase):
    """grafo-neon impacto num ramo com uma mudança commitada e outra ainda não commitada."""

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.repo = Path(self.tmp.name) / "repo"
        shutil.copytree(FIXTURES / "python", self.repo)
        testes = self.repo / "tests"
        testes.mkdir()
        (testes / "test_util.py").write_text("from app import util\n")
        (testes / "test_rodar.py").write_text("from scripts import rodar\n")
        (testes / "test_nada.py").write_text("x = 1\n")
        _git(self.repo, "init", "-q", "-b", "main")
        _git(self.repo, "add", "-A")
        _git(self.repo, "commit", "-qm", "base")
        _git(self.repo, "checkout", "-qb", "mudanca")
        (self.repo / "app" / "json.py").write_text("def carregar():\n    return {\"versao\": 2}\n")
        _git(self.repo, "commit", "-qam", "muda json")
        with open(self.repo / "scripts" / "util_local.py", "a") as f:
            f.write("# ainda não commitado\n")

    def tearDown(self):
        self.tmp.cleanup()

    def rodar(self, *args, cwd=None):
        env = dict(os.environ, PYTHONPATH=str(RAIZ))
        return subprocess.run([sys.executable, "-m", "grafo_neon", "impacto", *args], capture_output=True, text=True,
                              cwd=cwd or RAIZ, env=env)

    def test_afetados_e_testes(self):
        r = self.rodar(str(self.repo), "--desde", "main", "--formato", "json")
        self.assertEqual(r.returncode, 0, r.stderr)
        res = json.loads(r.stdout)
        self.assertEqual(res["mudados"], ["app/json.py", "scripts/util_local.py"])
        dist = {x["caminho"]: x["distancia"] for x in res["afetados"]}
        self.assertEqual((dist["app/util.py"], dist["scripts/rodar.py"], dist["tests/test_util.py"]), (1, 1, 2))
        self.assertNotIn("tests/test_nada.py", dist)
        self.assertEqual(res["testes"], ["tests/test_rodar.py", "tests/test_util.py"])

    def test_lista_de_testes_para_o_pytest(self):
        r = self.rodar("--desde", "main", "--so-testes", "--formato", "lista", cwd=self.repo)
        self.assertEqual(r.stdout.split(), ["tests/test_rodar.py", "tests/test_util.py"])

    def test_sem_git_usa_lista_de_arquivos(self):
        r = self.rodar(str(FIXTURES / "python"), "--arquivos", "app/json.py", "--formato", "json")
        self.assertEqual([x["caminho"] for x in json.loads(r.stdout)["afetados"]][:1], ["app/util.py"])

    def test_alcance_no_relatorio_do_pr_mesmo_ignorando_testes(self):
        saida = Path(self.tmp.name) / "r.json"
        r = subprocess.run([sys.executable, "-m", "grafo_neon", "comparar", str(self.repo), "--base", "main",
                            "--sem-testes", "--json", str(saida)], capture_output=True, text=True, cwd=RAIZ)
        self.assertEqual(r.returncode, 0, r.stderr)
        imp = json.loads(saida.read_text(encoding="utf-8"))["impacto"]
        self.assertEqual((imp["mudados"], imp["testes"]), (2, ["tests/test_rodar.py", "tests/test_util.py"]))


@unittest.skipUnless(shutil.which("node"), "precisa do Node.js")
class TestParidadeComOSite(unittest.TestCase):
    """O site (analisador.js) e o script precisam achar exatamente os mesmos imports."""

    def test_mesmas_arestas_e_nomes(self):
        for nome in PROJETOS:
            with self.subTest(projeto=nome):
                r = subprocess.run(["node", str(RAIZ / "testes" / "ferramentas" / "analisar.js"), str(FIXTURES / nome)],
                                   capture_output=True, text=True, check=True)
                js = json.loads(r.stdout)
                py = grafo_neon.montar_grafo(FIXTURES / nome, False, 600, None)
                self.assertEqual(texto(js), texto(py))
                self.assertEqual(sorted((n["c"], n["n"]) for n in js["nos"]), sorted((n["c"], n["n"]) for n in py["nos"]))
                self.assertEqual(js["semUso"], py["semUso"])
                self.assertEqual(js["semUsoPublico"], py["semUsoPublico"])
        r = subprocess.run(["node", str(RAIZ / "testes" / "ferramentas" / "analisar.js"), str(FIXTURES / "pybib"), "--sem-exemplos"],
                           capture_output=True, text=True, check=True)
        js = json.loads(r.stdout)
        py = grafo_neon.montar_grafo(FIXTURES / "pybib", False, 600, None, sem_exemplos=True)
        self.assertEqual((texto(js), js["semUso"], js["semUsoPublico"]), (texto(py), py["semUso"], py["semUsoPublico"]))

    def test_mesmo_roteiro_de_leitura(self):
        from grafo_neon.grafo import roteiro
        for nome in PROJETOS:
            with self.subTest(projeto=nome):
                r = subprocess.run(["node", str(RAIZ / "testes" / "ferramentas" / "analisar.js"), str(FIXTURES / nome), "--roteiro"],
                                   capture_output=True, text=True, check=True)
                js = json.loads(r.stdout)
                py = grafo_neon.montar_grafo(FIXTURES / nome, False, 600, None)
                cp = [n["c"] for n in py["nos"]]
                self.assertEqual([(x["camada"], js["nos"][x["i"]]["c"], x["ciclo"]) for x in js["roteiro"]],
                                 [(x["camada"], cp[x["i"]], x["ciclo"]) for x in roteiro(len(cp), py["arestas"], cp)])

    def test_mesmo_corte_quando_passa_do_limite(self):
        # com empate de grau, os dois precisam cortar os mesmos arquivos
        for nome in PROJETOS:
            for limite in (2, 3, 4):
                with self.subTest(projeto=nome, limite=limite):
                    r = subprocess.run(["node", str(RAIZ / "testes" / "ferramentas" / "analisar.js"), str(FIXTURES / nome),
                                        "--max-nos", str(limite)], capture_output=True, text=True, check=True)
                    js = json.loads(r.stdout)
                    py = grafo_neon.montar_grafo(FIXTURES / nome, False, limite, None)
                    self.assertEqual(texto(js), texto(py))


if __name__ == "__main__":
    unittest.main()
