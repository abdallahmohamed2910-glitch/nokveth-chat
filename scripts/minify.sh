#!/bin/bash
# Minify the site's own JavaScript and CSS in place.
#
#   bash scripts/minify.sh
#
# Needs terser and csso-cli. Either install them (npm i -g terser csso-cli) or
# let npx fetch them, which is what the fallback below does.
#
# Nothing here renames a top-level name: the page calls into these files by
# their globals (NokvethEmoji, NOKVETH_CONFIG, NOK_COMPOSER...), so terser runs
# with its default mangle scope, which is function-local only.
#
# lottie_light.min.js is already minified upstream and is left alone.
# The readable sources stay in git history: `git show <commit>:assets/app.js`.
set -euo pipefail
cd "$(dirname "$0")/.."

if command -v terser >/dev/null 2>&1; then
  terser() { command terser "$@"; }
else
  terser() { npx -y terser "$@"; }
fi

if command -v csso >/dev/null 2>&1; then
  csso() { command csso "$@"; }
else
  csso() { npx -y csso-cli "$@"; }
fi

for f in assets/*.js; do
  case "$f" in
    *lottie_light.min.js) continue ;;
  esac
  terser "$f" -c passes=2 -m --comments false -o "$f.tmp"
  mv "$f.tmp" "$f"
  echo "js  $f"
done

for f in assets/app.css assets/emoji.css assets/cutout.css; do
  csso --no-restructure --comments none -i "$f" -o "$f.tmp"
  mv "$f.tmp" "$f"
  echo "css $f"
done
