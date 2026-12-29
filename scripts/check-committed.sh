#!/usr/bin/env bash
# The build number lives in three files, and a commit can leave them behind:
# 286 and 287 are the same length, so when a file's stat happens to match the
# index git never reads it and the commit goes out with the old markers.
# This asks HEAD itself, after the commit and before the push.
set -u
build="${1:-}"
fail=0
say() { printf '%s\n' "$*"; }
[ -n "$build" ] || { say "usage: check-committed.sh <build-number>"; exit 2; }

for needle in "assets/app.js?v=${build}" "assets/later.js?v=${build}" "assets/app.css?v=${build}"; do
  git show HEAD:index.html | grep -q -- "$needle" || { say "REFUSED: HEAD index.html is missing ${needle}"; fail=1; }
done
git show HEAD:sw.js | grep -q "nokveth-shell-v${build}" || { say "REFUSED: HEAD sw.js is missing nokveth-shell-v${build}"; fail=1; }
git show HEAD:assets/later.js | grep -q "var s=\"${build}\"" || { say "REFUSED: HEAD later.js is missing var s=\"${build}\""; fail=1; }

[ "$fail" -eq 0 ] && say "HEAD carries build ${build}"
exit "$fail"
