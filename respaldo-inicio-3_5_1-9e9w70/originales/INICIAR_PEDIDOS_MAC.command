#!/bin/bash
set -e
noventia_root="$(cd -- "$(dirname -- "$0")" && pwd)"
cd -- "$noventia_root"
noventia_node="$(command -v node || true)"
if [ -z "$noventia_node" ] && [ -x /opt/homebrew/bin/node ]; then noventia_node=/opt/homebrew/bin/node; fi
if [ -z "$noventia_node" ] && [ -x /usr/local/bin/node ]; then noventia_node=/usr/local/bin/node; fi
if [ -z "$noventia_node" ]; then
  echo 'Para consultar pedidos necesitas Node.js 20 o posterior.'
  echo 'Si ya lo tienes, abre tu terminal habitual en esta carpeta y ejecuta: node conector/iniciar.mjs'
  read -r -p 'Pulsa Enter para cerrar…' noventia_answer
  exit 1
fi
"$noventia_node" conector/iniciar.mjs &
noventia_pid=$!
trap 'kill "$noventia_pid" 2>/dev/null || true' EXIT INT TERM HUP
if command -v open >/dev/null 2>&1; then
  open -a 'Google Chrome' "$noventia_root/index.html" 2>/dev/null || open "$noventia_root/index.html"
fi
wait "$noventia_pid"
