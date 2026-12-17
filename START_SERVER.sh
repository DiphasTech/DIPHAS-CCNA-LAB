#!/usr/bin/env bash
set -euo pipefail
PORT="${1:-8080}"
ROOT="$(cd "$(dirname "$0")" && pwd)"
APP="$ROOT/app"
cd "$APP"
echo "DIPHAS CCNA LAB — LEARN. PRACTISE. VERIFY. EXCEL."
echo "Serving offline application at http://localhost:${PORT}"
python3 -m http.server "$PORT" --bind 127.0.0.1
