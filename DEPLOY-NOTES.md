# Deploying Nokveth Chat — the traps we have actually hit

Notes for whoever pushes the next build. Every line here cost somebody a
broken deploy or a wrong "it is live" report. Nothing here is theory.

## A build is not done when it is pushed

GitHub Pages serves from its own cache, and it kept serving the previous build
for about ninety seconds after a push. Fetch the live origin and read the
number before calling a build live:

- `index.html` — every `?v=` token must read the new number, and none the old;
- `sw.js` — `var CACHE = 'nokveth-shell-v<build>'`;
- `assets/later.js` — its own `var s="<build>"` token.

Use a cache-buster on the fetch (`?cb=<timestamp>`, `cache: 'no-store'`).
Fetching the bare address proves nothing. If the first read shows the old
number, wait and read again rather than reporting the push as live.

## The git stat cache lies after the sandbox restarts

Symptom: `git add -A` stages only some of the changed files, `git status` says
clean, and the commit that goes out carries new `app.js` under old `?v=` URLs in
`index.html`. Everything looks fine until the site serves new code under an old
cache name, which is the worst kind of wrong because nothing errors.

It happens when the file's mtime and size still match the index entry after the
working tree was rewritten (a sandbox restart, a re-cloned worktree).

Do this instead of trusting `git add`:

    git status --short                 # read it, do not assume
    git hash-object -w <file>          # write the blob from the working tree
    git update-index --cacheinfo 100644,<sha>,<file>

and before pushing, check every file you meant to change:

    for f in index.html sw.js assets/app.js assets/later.js; do
      [ "$(git hash-object "$f")" = "$(git rev-parse HEAD:"$f")" ] && echo "OK  $f" || echo "MISMATCH $f"
    done

`git show --stat HEAD` is the cheap first check: if a file you edited is not in
that list, it did not go in.

## Patches almost never bump the later.js token

`assets/later.js` carries `var s="<build>"` and nearly every patch bumps
`index.html` and `sw.js` but not this. If it is not bumped, every lazy module is
still fetched under the old URL. Set it by hand on every build.

## Minified files diff as whole lines

`assets/dash.js` and `assets/plans-owner.js` are minified to a single line, so a
one-word change produces a whole-line diff of a hundred kilobytes. That is
normal; review those hunks by searching for the anchor string instead of reading
the line.

## Never move a DOM node that contains an iframe

Moving a node in the DOM reloads any iframe inside it. Two placement functions
fighting over the same anchor restarted the room's video every 1.5 seconds.
Position the player by layout, not by re-inserting it.

## Firestore rules are a separate publish

Editing `firestore.rules` in the repo changes nothing until the file is pasted
into Firebase console → Firestore → Rules → Publish. Do it with the build, not
hours later: a client that writes a field the published rules do not list yet is
refused, and `hasOnly` means one missing field refuses the whole write.
