"""Rodado direto (python -m app.tarefa): ninguém importa, mas é ponto de entrada."""
from app import util

if __name__ == "__main__":
    util.registrar("tarefa")
