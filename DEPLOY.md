# Deploying nokveth-chat

The site is static files on GitHub Pages, plus two Workers and the Firestore
rules. A push to `main` is a deploy; the branch `chain/2026-12-25` carries the
same commits.

## The rule that matters most

**Never open a file for writing before you have read it.** In Python,

```python
open(path, 'w').write(open(path).read() + more)   # WRONG - truncates first
```

evaluates left to right: the file is emptied, the read returns nothing, and the
write puts back only `more`. That is exactly how build 284 shipped a 9,556-byte
`app.css` in place of a 223,406-byte one, and the whole site lost its styling
for six minutes.

Do it in this order instead:

```python
text = open(path, encoding='utf-8').read()   # read first
text = text + more
tmp = path + '.new'
open(tmp, 'w', encoding='utf-8').write(text) # write beside it
os.replace(tmp, path)                        # then move it into place
```

## Before a push

Run `bash scripts/check-committed.sh <build>` as well, **after the commit and before
the push**. It reads the three marker files out of `HEAD`, not off the disk: a file
whose size did not change (286 to 287 is the same length) can be skipped by git's
stat cache and left behind in the commit. Build 287 went out once without its
markers exactly that way.

Run `bash scripts/preflight.sh <build>`. It refuses on:

- `assets/app.css` smaller than 200,000 bytes, or with fewer than 2,000 rule
  blocks, or with unbalanced braces;
- `index.html` not carrying `?v=<build>` on `app.js`, `later.js` and `app.css`;
- `sw.js` not carrying `nokveth-shell-v<build>`;
- `assets/later.js` not carrying `var s="<build>"`;
- any tracked file that shrank to a tenth of the same file in the previous
  commit - that is a file that was cut, not edited.

## After a push

GitHub Pages builds in about a minute, and its edge cache can hold the bare
address for longer. Fetch every changed file from the live origin with a
cache-buster and compare **size and sha256** against the working tree before
saying it is deployed:

```bash
bash scripts/verify-live.sh <build>
```

A build is not done when it is pushed - it is done when the live origin is
fetched and the marker reads the new number.

## The other two pieces

- Push worker: `PUT /api/v4/accounts/{account}/workers/scripts/nokveth-push`
  with FormData `metadata` (main_module, compatibility_date, bindings: the
  plain_text and kv ones only) and the module as a Blob of type
  `application/javascript+module`. Omitting `secret_text` bindings keeps the
  secrets. The module source comes from a commit-pinned raw URL.
- Firestore rules: paste in the console editor, hash it, publish, reload, and
  re-read the editor to prove the published text is the one that was hashed.
