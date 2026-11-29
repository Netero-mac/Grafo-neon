"""Biblioteca de teste: o pacote cria o app e importa as rotas no fim, como num app Flask pequeno."""
from . import nucleo

app = nucleo.criar()

from . import rotas  # noqa: E402  (no fim, de propósito: rotas usa o app)
