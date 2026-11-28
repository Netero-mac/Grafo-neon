#!/usr/bin/env bash
# Cria ou atualiza o comentário do Grafo neon no pull request.
# Mantém um comentário só, editado a cada push, achado pelo marcador <!-- grafo-neon -->.
# Uso: comentar.sh RELATORIO.md NUMERO_DO_PR   (precisa de GH_TOKEN e GITHUB_REPOSITORY)
set -uo pipefail
relatorio="$1"
pr="$2"
repo="$GITHUB_REPOSITORY"
marcador='<!-- grafo-neon -->'

id=$(gh api "repos/$repo/issues/$pr/comments" --paginate \
  --jq ".[] | select(.body | startswith(\"$marcador\")) | .id" 2>/dev/null | tail -n 1)

if [ -n "$id" ]; then
  gh api -X PATCH "repos/$repo/issues/comments/$id" -F "body=@$relatorio" > /dev/null && { echo "Comentário atualizado."; exit 0; }
else
  gh api -X POST "repos/$repo/issues/$pr/comments" -F "body=@$relatorio" > /dev/null && { echo "Comentário criado."; exit 0; }
fi
echo "::warning title=Grafo neon::Não consegui comentar no PR (PR vindo de fork ou sem a permissão pull-requests: write). O relatório está no resumo do job."
exit 0
