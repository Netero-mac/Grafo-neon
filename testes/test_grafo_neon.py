"""Testes do pacote grafo_neon (linha de comando). Rode com: python -m unittest discover -s testes -v"""
import json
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
        self.assertIn("GrafoNeon.montar(", html.read_text(encoding="utf-8"))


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
