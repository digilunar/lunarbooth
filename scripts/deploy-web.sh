#!/usr/bin/env bash
# Deploys the web app (renderer/) to the server you configure.
#
# Kredensial TIDAK disimpan di file ini. Set lewat environment variable:
#   LUNARBOOTH_HOST  user@server, contoh: deploy@your-server.example.com
#   LUNARBOOTH_KEY   path ke private key SSH, default: ~/.ssh/id_ed25519
# Contoh: LUNARBOOTH_HOST=deploy@your-server LUNARBOOTH_KEY=~/.ssh/deploy npm run deploy:web
#
# Every deploy gets a new build id: index.html loads JS/CSS from /v/<build>/..., so browsers and
# Cloudflare always fetch fresh code (nginx rewrites /v/<build>/x -> /x on the server).
set -euo pipefail
HOST="${LUNARBOOTH_HOST:?Set LUNARBOOTH_HOST=user@server first}"
KEY="${LUNARBOOTH_KEY:-$HOME/.ssh/id_ed25519}"
WEBROOT="/www/wwwroot/Lunarbooth"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
BUILD="$(date +%Y%m%d%H%M%S)"

TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
cp -r "$ROOT/renderer/." "$TMP/"
sed -i \
  -e "s#href=\"css/app.css\"#href=\"v/$BUILD/css/app.css\"#" \
  -e "s#src=\"js/app.js\"#src=\"v/$BUILD/js/app.js\"#" \
  "$TMP/index.html"
grep -q "v/$BUILD/js/app.js" "$TMP/index.html" || { echo "index.html not rewritten" >&2; exit 1; }

# offline support: the service worker stores every app file of this build
FILES_JSON="$(cd "$TMP" && find . -type f ! -name sw.js ! -name index.html ! -name robots.txt ! -name sitemap.xml ! -name '*.map' \
  | sed 's|^\./||' | sort | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>process.stdout.write(JSON.stringify(s.trim().split('\n'))))")"
node -e "
const fs = require('fs'); const f = process.argv[1];
let s = fs.readFileSync(f, 'utf8');
s = s.replace(\"'__BUILD__'\", JSON.stringify(process.argv[2])).replace(\"'__FILES__'\", process.argv[3]);
fs.writeFileSync(f, s);" "$TMP/sw.js" "$BUILD" "$FILES_JSON"
grep -q "__FILES__" "$TMP/sw.js" && { echo "sw.js not filled" >&2; exit 1; }

tar -czf - -C "$TMP" . | ssh -i "$KEY" -o BatchMode=yes "$HOST" \
  "tar --warning=no-timestamp -xzf - -C '$WEBROOT' 2>&1 | grep -v user.ini || true; chown -R www:www '$WEBROOT' 2>/dev/null || true"
echo "Deployed build $BUILD"
