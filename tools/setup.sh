#!/usr/bin/env bash
# Gets the test and video tools ready in a fresh Linux workspace. Run from anywhere: bash tools/setup.sh
# The tools read fixed paths, so this sets them up:
#   /home/claude/tools          -> this folder (a link, unless that path already exists)
#   /home/claude/scout-cards    -> the repo (a link, unless that path already exists)
#   /tmp/fonts                  -> fonts + supabase-js, served to the page offline
#   dist/ and /tmp/pdist        -> the built app, and a copy with a test hook (window.JBF._ev)
set -e
REPO="$(cd "$(dirname "$0")/.." && pwd)"
mkdir -p /home/claude
[ -e /home/claude/scout-cards ] || ln -s "$REPO" /home/claude/scout-cards
[ -e /home/claude/tools ] || ln -s "$REPO/tools" /home/claude/tools
python3 -c "import playwright, PIL" 2>/dev/null || pip install --break-system-packages -q playwright pillow
python3 -m playwright install chromium >/dev/null
if [ ! -d /tmp/fonts/node_modules/@supabase ]; then
  mkdir -p /tmp/fonts && cd /tmp/fonts && npm init -y >/dev/null
  npm i -s @fontsource/barlow-condensed @fontsource/bebas-neue @fontsource/inter-tight @fontsource/jetbrains-mono \
    @fontsource/kalam @fontsource/oswald @fontsource/patrick-hand @fontsource/playfair-display @fontsource/space-grotesk @supabase/supabase-js
fi
cd "$REPO" && npm run build >/dev/null
rm -rf /tmp/pdist && cp -r dist /tmp/pdist
sed -i 's/window.JBF={/window.JBF={_ev:function(s){return eval(s)},/' /tmp/pdist/app.js
grep -q '_ev:function' /tmp/pdist/app.js && echo "ready: /tmp/pdist has the test hook"
command -v ffmpeg >/dev/null || echo "note: ffmpeg is missing; the guide videos need it"
