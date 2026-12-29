#!/usr/bin/env bash
# Refuses a deploy that would ship a cut file or a mismatched build number.
set -u
build="${1:-}"
fail=0
say() { printf '%s\n' "$*"; }
die() { say "REFUSED: $*"; fail=1; }

[ -n "$build" ] || { say "usage: preflight.sh <build-number>"; exit 2; }

css=assets/app.css
[ -f "$css" ] || die "$css is missing"
size=$(wc -c < "$css")
open=$(grep -o '{' "$css" | wc -l)
close=$(grep -o '}' "$css" | wc -l)
say "app.css: ${size} bytes, ${open} rule blocks, braces ${open}/${close}"
[ "$size" -gt 200000 ] || die "app.css is only ${size} bytes (expected > 200000)"
[ "$open" -gt 2000 ] || die "app.css has only ${open} rule blocks (expected > 2000)"
[ "$open" -eq "$close" ] || die "app.css braces are unbalanced"

for needle in "assets/app.js?v=${build}" "assets/later.js?v=${build}" "assets/app.css?v=${build}"; do
  grep -q -- "$needle" index.html || die "index.html is missing ${needle}"
done
grep -q "nokveth-shell-v${build}" sw.js || die "sw.js is missing nokveth-shell-v${build}"
grep -q "var s=\"${build}\"" assets/later.js || die "later.js is missing var s=\"${build}\""

# a file can keep its size and still be empty inside: a snapshot restore left
# assets/firebase-backend.js as 238,415 bytes of NUL in build 290 and shipped.
for f in $(git ls-files 'assets/*.js' 'worker/*.js' '*.html' 'sw.js'); do
  [ -f "$f" ] || continue
  nul=$(tr -d '\000' < "$f" | wc -c)
  raw=$(wc -c < "$f")
  if [ "$raw" -gt 1000 ] && [ "$nul" -lt $((raw / 2)) ]; then
    die "$f is mostly NUL bytes ($raw bytes, only $nul readable) - the file is empty inside"
  fi
done

for f in $(git diff --name-only HEAD~1 -- . 2>/dev/null); do
  [ -f "$f" ] || continue
  now=$(wc -c < "$f")
  was=$(git show "HEAD~1:$f" 2>/dev/null | wc -c)
  if [ "$was" -gt 2000 ] && [ "$now" -lt $((was / 10)) ]; then
    die "$f is ${now} bytes, was ${was} - it was cut, not edited"
  fi
done

if [ "$fail" -ne 0 ]; then
  say "preflight failed - do not push"
  exit 1
fi
say "preflight ok for build ${build}"
