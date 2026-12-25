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

## Hiding an emoji without moving the sprite

`assets/emoji-data.js` is a 48 x 40 grid of tiles, and both the picker and the
renderer find a tile by the entry's position in `window.NOK_EMOJI`, never by an
id in the entry. Deleting an entry in the middle moves every later entry one
tile, and every emoji after it draws its neighbour's picture. The grid has 1920
slots and the array has 1900 entries, so there is no room at the tail either.

So an emoji is hidden, not deleted: the entry keeps its place and carries
`x:1`, and the two consumers skip marked entries (`assets/emoji.js` for the
picker, `assets/emoji-inline.js` for the renderer). The artwork stays in the
sprite and nothing moves. `x:1` means hidden; terser keeps the key and drops
comments, which is why the meaning lives here and not in the data file.

The flags live in the array. Whatever regenerates `assets/emoji-data.js` drops
them, and a regeneration has to re-apply them, or the hidden set comes back
into the picker.

## A refused message, and the card that says so

One list refuses a message: `settings/moderation.blockedWords`, the copy every
member may read. `settings/admin` is the owner's own record of the same list and
is **not** what a send is checked against - it cannot be read by a member, so a
check against it passes silently for everybody but the owner. That was the state
of custom rooms before this build: `sendRoomMessage` read the owner's document,
the read was refused, the list came back empty and no message was ever checked.
Every write path now asks the member-readable copy.

The list is one box, one entry per line, in the dashboard's room section. It
ships with the nineteen symbols already in it (the default when nothing has ever
been saved) and the owner edits it like any other text field. An empty line is
ignored. A line of one character is banned wherever that character appears; a
longer line is banned as a whole word, because a substring test would fire
inside innocent words. Both sides are folded first - U+FE0F, tashkeel, tatweel,
zero-width characters, alef/yaa/taa-marbuta forms, and separators sitting
directly between two Arabic letters - so «س.ع.د» and «سعد» meet in the same form.

Five write paths refuse (`sendMessage`, `sendDirect`, `sendRoomMessage`,
`scheduleMessage`, `editMessage`), and so do the two other edits
(`editDirect`, `editRoomMessage`). The whole message is refused; nothing is cut
out of it.

**The card depends on a rules publish.** `refusals/{id}` and
`rooms/{roomId}/refusals/{id}` are new blocks in `firestore.rules`. Until they
are published, a refusal is still refused and the sender still sees the words,
but the room card never appears - the write is denied and the page swallows it.
The document is one field, `at`, and its id is the minute, which is what keeps
the card honest: there is no field in it that could name the sender, and no
member can put words into the room through it. The words on the card come from
`settings/greeting.warning`, which only the owner writes.

The card's text is edited in the dashboard's room section, beside the welcome
and the owner-chat card, and it is a third field of the same document
(`settings/greeting`), saved with `merge`. First line is the label above the
words, the rest is the words; «Nokveth Chat» is drawn by the card.

`assets/dash.js` is minified in this tree, so that panel is a string edit inside
the minified room section, not readable source. `node --check` passes; there is
no readable diff to review.

The box ships with thirty-five entries: the nineteen symbols, then the sixteen
words the owner confirmed. Eight more sit in `BLOCKED_PENDING` in
`assets/firebase-backend.js`, beside the list and outside it, waiting for his
answer - moving those eight strings into `BLOCKED_DEFAULT` is the whole change.

## A new settings document needs a line in the rules

`settings` reads are an allow-list, not "anything but admin". V61 narrowed
`settings get` to the documents the page actually reads - `greeting`, `plans`,
`welcome`, `moderation`, `shutters`, `ownerIntro`, `pinned` - because a wider
door let a member read any settings document anybody added later.

The cost of that: **add a settings document and members cannot read it** until
its name is added to that list in `firestore.rules`, and the failure is silent.
The read comes back empty, the feature behaves as if nothing was ever saved, and
nothing in the console says why. The owner's own reads still work, so it looks
like a bug in the feature rather than in the rules.

So when a build introduces a settings document, the same deploy adds its name to
the `settings get` clause, and the rules publish goes out with the client. A
settings document that is the owner's alone belongs in the `isOwner()` branch
instead, the way `admin` does.
