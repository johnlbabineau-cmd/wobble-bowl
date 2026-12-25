#!/bin/bash
# Builds the GitHub Pages copy of Panelbeater into a checkout of the wobble-bowl repository.
# usage: tools/github.sh /path/to/wobble-bowl   (then commit and push that checkout)
set -e
here=$(cd "$(dirname "$0")/.." && pwd); out="$1/panelbeater"; [ -d "$1/.git" ] || { echo "not a checkout: $1"; exit 1; }
ESB=${ESB:-npx --yes esbuild}
mkdir -p "$out/lib" "$out/fonts" "$out/css"
$ESB "$here/site/js/main.js" --bundle --minify --format=esm --target=es2022 --legal-comments=eof --outfile=/tmp/pb-game.js --log-level=warning
v=$(cat /tmp/pb-game.js "$here/site/css/style.css" | sha256sum | cut -c1-10)
ls -t "$out"/game-*.js 2>/dev/null | tail -n +2 | xargs -r rm -f; ls -t "$out"/css/style-*.css 2>/dev/null | tail -n +2 | xargs -r rm -f   # keep the previous build for pages already open
cp /tmp/pb-game.js "$out/game-$v.js"; cp "$here/site/css/style.css" "$out/css/style-$v.css"; cp "$here"/site/fonts/* "$out/fonts/"; cp "$here"/site/lib/peerjs* "$out/lib/"; cp "$here/tools/cover.jpg" "$out/cover.jpg"
python3 - "$here" "$out" "$v" <<'PY'
import sys,re
here,out,v=sys.argv[1:]; s=open(here+'/site/index.html').read(); U='https://johnlbabineau-cmd.github.io/wobble-bowl/panelbeater/'; D='Banger racing and demolition derbies in your browser. Cars crumple, shed parts and spin out. Play solo, split screen or online with friends.'
s=re.sub(r'<meta name="claude:search"[^>]*>\n','',s)
s=s.replace('href="css/style.css"',f'href="css/style-{v}.css"').replace('src="js/main.js"',f'src="game-{v}.js"')
icon="data:image/svg+xml,"+"%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='6' fill='%2314120e'/%3E%3Ctext x='16' y='24' font-family='Arial Black,Arial' font-weight='900' font-size='21' text-anchor='middle' fill='%23ffdf1f'%3EP%3C/text%3E%3C/svg%3E"
s=s.replace('</head>',f'''<meta name="description" content="{D}">
<meta property="og:type" content="website"><meta property="og:title" content="Panelbeater"><meta property="og:description" content="{D}"><meta property="og:url" content="{U}"><meta property="og:image" content="{U}cover.jpg"><meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="{icon}">
</head>''')
assert f'game-{v}.js' in s and f'style-{v}.css' in s
open(out+'/index.html','w').write(s)
PY
rm -rf "$out/src"; mkdir -p "$out/src"; mkdir -p "$out/src/test"; cp -r "$here/site" "$here/tools" "$out/src/"; for t in shot race season play spin tow ball hunt thrown custom daily sweep leak perf mp pj pj3 b1; do cp "$here/test/$t.mjs" "$out/src/test/"; done; cp "$here/tools/README.md" "$out/README.md"
echo "built $v"; du -sh "$out"
