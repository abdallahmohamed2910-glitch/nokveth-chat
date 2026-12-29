#!/usr/bin/env bash
# Reads every changed file back from the live origin and compares it with the
# working tree. A push is not a deploy until this passes.
set -u
build="${1:-}"
base="https://nokveth.podu.dev"
fail=0
[ -n "$build" ] || { echo "usage: verify-live.sh <build-number>"; exit 2; }

check() {
  local url="$base/$1?cb=$RANDOM$RANDOM" local_file="$2"
  curl -sS "$url" -o /tmp/live.check || { echo "FAIL: could not fetch $1"; fail=1; return; }
  local a b
  a=$(sha256sum /tmp/live.check | cut -d' ' -f1)
  b=$(sha256sum "$local_file" | cut -d' ' -f1)
  if [ "$a" = "$b" ]; then
    echo "ok   $1  $(wc -c < /tmp/live.check) bytes  ${a:0:12}"
  else
    echo "FAIL $1  live ${a:0:12} ($(wc -c < /tmp/live.check) b) vs tree ${b:0:12} ($(wc -c < "$local_file") b)"
    fail=1
  fi
}

echo "index.html markers:"
curl -sS "$base/index.html?cb=$RANDOM$RANDOM" | grep -o 'assets/app\.js?v=[0-9]*\|assets/app\.css?v=[0-9]*\|assets/later\.js?v=[0-9]*' || fail=1
curl -sS "$base/sw.js?cb=$RANDOM" | grep -o 'nokveth-shell-v[0-9]*' || fail=1

for f in $(git diff --name-only HEAD~1 -- assets 2>/dev/null); do
  [ -f "$f" ] && check "$f" "$f"
done
check "index.html" index.html
check "sw.js" sw.js

[ "$fail" -eq 0 ] && echo "live matches the tree for build ${build}" || echo "LIVE DOES NOT MATCH"
exit "$fail"
