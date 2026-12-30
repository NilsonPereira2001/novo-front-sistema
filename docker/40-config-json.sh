#!/bin/sh
# Gera config.json com o endereço da API desta empresa (variável API_URL).
set -eu
url="${API_URL:-/backend}"
case "$url" in
  *\"*|*\\*) echo "API_URL inválida" >&2; exit 1 ;;
esac
printf '{ "apiUrl": "%s" }\n' "$url" > /usr/share/nginx/html/config.json
