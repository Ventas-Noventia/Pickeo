#!/bin/bash
set -e
noventia_root="$(cd -- "$(dirname -- "$0")" && pwd)"
cd -- "$noventia_root"
noventia_node="$(command -v node || true)"
if [ -z "$noventia_node" ] && [ -x /opt/homebrew/bin/node ]; then noventia_node=/opt/homebrew/bin/node; fi
if [ -z "$noventia_node" ] && [ -x /usr/local/bin/node ]; then noventia_node=/usr/local/bin/node; fi
if [ -z "$noventia_node" ]; then
  echo 'Para consultar pedidos necesitas Node.js 20 o posterior.'
  echo 'Si ya lo tienes, abre tu terminal habitual en esta carpeta y ejecuta: node activar-pedidos-automaticos.mjs'
  read -r -p 'Pulsa Enter para cerrar…' noventia_answer
  exit 1
fi
exec "$noventia_node" activar-pedidos-automaticos.mjs
