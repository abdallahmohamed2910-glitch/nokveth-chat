# Call recording — what to publish, in order

This build adds call recording to Nokveth Chat. Nothing about it is live until
the four steps below are done; the page keeps working with or without them.

## 1. Files to put on GitHub (branch `main`, same paths)

    index.html                  one script line, one chip element
    assets/recorder.js          NEW — the recording engine
    assets/calls.js             starts and stops the recording, draws the chip
    assets/firebase-backend.js  the upload and the row in Firestore
    assets/dash.js              the recordings table in the owner's Calls section
    assets/app.css              the chip and the table
    assets/i18n-literals.js     the Arabic for the new words
    sw.js                       cache v46, recorder.js in the offline shell
    firestore.rules             the new `callRecordings` block

## 2. Firestore rules

Paste `firestore.rules` into Firebase console → Firestore → Rules → Publish.
The only new block is `match /callRecordings/{recId}`. Without it the files
still upload to Cloudinary, but the row is refused and the dashboard stays
empty: the list is owner-only by design.

## 3. Cloudinary

Nothing to change. The unsigned preset already allows `webm`, `ogg`, `mp3` and
`mp4`, and an audio upload lands as a `video` resource. Recordings are stored in
the same preset folder as the rest of the media.

## 4. Check it

Open the site on two devices (or two browsers), start a call, accept it: both
screens show a small `REC ●` chip in the corner for as long as either side is
recording, and both get one line saying the call is being recorded. End the
call, then open the owner dashboard → Calls: the recording is under
**Recordings** with who, when, how long, a player and a download.

## The limits, and why

| | |
|---|---|
| Format | opus in webm (`audio/mp4` on Safari), 32 kbps — speech is clear at that rate |
| Size | about 14 MB an hour, so a long call is cheap |
| One recording | 60 minutes, or 40 MB, whichever comes first |
| When a limit is hit | the recording stops by itself, the file made so far is kept and marked “cut at the limit”, and the chip goes away. The call carries on. |
| One file per call | a call that was cut does not start a second file |
| Nothing recorded | calls shorter than about a second, and every call the owner only listens in on |

The owner's listen-in legs are deliberately silent: nobody in the call can see
that he is there, so a recording made from there could not be shown to them.
A recording is made by the two people in the call, on their own devices, and
lands in the owner's dashboard.

## What a recording contains

One file per person per call: that person's microphone plus everybody else's
voice, mixed by the browser. A two-person call therefore makes two files, one
from each side, and both appear in the dashboard under the same call. That is
on purpose: if one device fails there is still the other side.

## Known limit

Recording is started by each person's own browser. A person running a modified
copy of the page could record without showing the chip. Nothing in a peer to
peer call can prevent that from the server; what the site does guarantee is
that its own page always shows REC, and that the mark is in the call document
both sides can read.
