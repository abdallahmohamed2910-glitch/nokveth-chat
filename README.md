# Nokveth Chat

One public room. Name and password only — no email, no Google, no verification.
Red on black in dark mode, red on white in light mode.

Everything in this folder is a static site: no build step, no server of your own.
Host it on GitHub Pages, keep messages in Firebase Firestore, keep media on Cloudinary.
All three have a free tier that needs no card.

---

## 1. Before it can open

There is no local mode and no demo data. The site talks to Firestore and Cloudinary
from the first run, so until `assets/config.js` is filled in the page shows a single
**Connect Firebase** screen and nothing else.

The room starts genuinely empty: no accounts, no messages, no stickers except the six
built-in ones. The first account created is **Nokveth** and it owns the admin panel;
every account after that is a real person signing up.

To look at the code without a project, serve the folder and read the setup screen:

```bash
python3 -m http.server 8080
# then open http://localhost:8080/site/
```

> Microphone recording needs `http://localhost` or `https://`. It will not work from `file://`.

## 2. The config block — the only edit

`assets/config.js` ships empty on purpose: no fake values, no placeholders that look
real. Paste the seven values below and that is the whole configuration.

| Paste this | Into this field | Where it comes from |
|---|---|---|
| `apiKey` | `firebase.apiKey` | Firebase → ⚙ Project settings → Your apps → Web app → `firebaseConfig` |
| `authDomain` | `firebase.authDomain` | same `firebaseConfig` |
| `projectId` | `firebase.projectId` | same `firebaseConfig` |
| `storageBucket` | `firebase.storageBucket` | same `firebaseConfig` |
| `messagingSenderId` | `firebase.messagingSenderId` | same `firebaseConfig` |
| `appId` | `firebase.appId` | same `firebaseConfig` |
| Cloud name | `cloudinary.cloudName` | Cloudinary dashboard → Dashboard → Cloud name |
| Preset name | `cloudinary.uploadPreset` | Cloudinary → ⚙ Settings → Upload → Upload presets → the **Unsigned** preset |

`room` is already filled in and does not need touching (`name`, `ownerName`, `pageSize`).

Nothing in this file is a secret. A Firebase **web** config is public by design, and an
unsigned Cloudinary preset is meant to be used from the browser. Do not put a Firebase
service-account JSON, an API secret, or a Cloudinary API secret anywhere in this folder.

## 3. Firebase (messages + accounts)

1. Go to <https://console.firebase.google.com> → **Add project**. Name it anything
   (e.g. `nokveth-chat`). Google Analytics is not needed.
2. In the project: **Build → Authentication → Get started → Email/Password → Enable → Save**.
   This is the sign-in method even though people never type an email: the site turns the
   username into a private internal address (`u-<hex>@nokveth-chat.app`). Nothing is ever
   emailed or verified.
3. **Build → Firestore Database → Create database** → pick a region near Egypt
   (`europe-west1` or `me-west1` if offered) → **Production mode** → Create.
4. **Project settings (⚙) → Your apps → Web (</>)** → register the app → copy the
   `firebaseConfig` values into `assets/config.js`.
5. Open `firestore.rules` from this folder and paste it into **Firestore → Rules**,
   then Publish. One line holds the owner's account id, and that id is the only thing
   that makes anybody the owner:
   `request.auth.uid == 'PFs2SwBkwGOUlOq1bmOnMzRZH8G2'`. If you build this site on a
   new Firebase project, copy the new owner's uid from **Authentication → Users** into
   that line, and into `room.ownerUid` in `assets/config.js`. No name, no field in a
   document and no client flag can make an account the owner.

## 4. Cloudinary (images, video, voice notes, files)

1. Sign up free at <https://cloudinary.com/users/register/free> — no card.
2. Dashboard → copy the **Cloud name** into `config.js`.
3. **Settings (⚙) → Upload → Upload presets → Add upload preset**:
   - Signing mode: **Unsigned**
   - Folder: `nokveth`
   - **Allowed formats**: `jpg,png,webp,gif,avif,mp4,webm,mov,ogg,mp3,wav,pdf`
   - **Max file size**: `10 MB` for images, `100 MB` for video (set the stricter one your plan allows)
   - Save, then copy the preset name into `uploadPreset`.

**Lock the preset down, or anybody can upload on your account.** An unsigned preset is
usable from the browser by design, which means anyone who reads `config.js` can post files
to your Cloudinary account without ever opening your site. The two settings above are the
cheap fix and take a minute: with them a stranger can only upload the listed formats, under
the listed sizes, into the `nokveth` folder, and you can see and delete everything from the
Cloudinary media library. The complete fix is signed uploads through a small server-side
signer (a Cloudflare Worker on its free tier is enough) that hands out a short-lived
signature per upload, so the browser never holds a usable credential. Until that exists,
treat the preset settings as the lock on the door.

Free plan limits used by this app: 25 credits/month (1 credit = 1 GB stored or 1 GB delivered),
max image 10 MB, max video 100 MB. The app refuses anything larger.

## 5. GitHub Pages (the site itself)

1. Create a public repository, e.g. `nokveth-chat`.
2. Upload everything in this folder (`index.html`, `assets/`, `firestore.rules`,
   `.nojekyll`) to the repository root.
3. **Settings → Pages → Source: Deploy from a branch → Branch: main / (root) → Save**.
4. After a minute the site is at `https://<your-username>.github.io/nokveth-chat/`.

Free tier: 1 GB site size, 100 GB/month bandwidth, 10 builds per hour. No card.
A public repository means anyone can read the code — that is fine, because all the
protection lives in the Firestore rules, not in the page.

## 6. First run — create the owner account

1. With `room.ownerUid` left empty in `assets/config.js`, the site offers
   **Set up the owner account** with the name `Nokveth` fixed. Choose a password only
   you know. Nobody, including this project, knows it. Then put that account's uid in
   `room.ownerUid` and in the rules line above: from then on the site opens on the
   sign-in form and the setup screen never appears again.
2. That account is the only admin: it sees **Admin panel** in the sidebar. No other
   account renders or can reach that panel.
3. Nothing else to edit. The rules recognise the owner by account id alone, so a name
   is only a label: claiming the name `Nokveth` in a document does nothing, and a
   second account with somebody else's name is refused by the rules themselves.

Why nobody can take the name later: a name is reserved in `nameClaims/<lowercased name>`,
a document that can be created once and never updated or deleted, and profile documents
are equally immutable. Only one document can ever exist at `nameClaims/nokveth`, so only
one account can ever hold that name, and nobody can rename themselves into it.

## What the room can do

| | |
|---|---|
| Messages | one public room, 4,000 characters max, live counter from 3,500 |
| Replies | reply to any message, quoted above your own |
| Mentions | type `@` to pick a member, mention is highlighted, they get a notice |
| Reactions | six emoji, anyone can add or remove their own |
| Typing | "X is typing" while someone writes |
| Online | online list and member list in the sidebar |
| History | 30 messages at a time, earlier ones load on scroll |
| Search | search the room from the header |
| Stickers | sticker panel on the message bar, six built-in, upload your own as **only me** or **shared on the site** |
| Media | photo, video, voice note (recorded in the browser), any file |
| Admin | owner only: delete any message, blocked words, blocked devices |
| Theme | dark (red on black) / light (red on white), follows the device until you toggle |

---

## The assistant in the System chat

The System chat is the owner's own screen. A message that is one of its
commands runs that command; **anything else is a sentence to the assistant**.
It answers in the chat, in the language he wrote in.

### Where it runs

On two hosted Workers, not on his PC: the push Worker
(`https://nokveth-push.abdallah-mohamed2910.workers.dev`) holds the gateway key
as a secret and answers `/ai`; behind it sits an OpenAI-compatible gateway that
pools several free providers, at
`https://shinigami-gateway.abdallah-mohamed2910.workers.dev/v1`. The page calls
the push Worker, so it works on his phone too, and the gateway only answers the
origin `https://nokveth.podu.dev`.

`assets/config.js` holds where to look and nothing secret:

```js
ai: {
  endpoint: "https://shinigami-gateway.abdallah-mohamed2910.workers.dev/v1",
  model: "auto",
  proxy: "https://nokveth-push.abdallah-mohamed2910.workers.dev"
}
```

No key goes in this file and this repository is public, so none ever should.
`/ai` takes a request only from a signed-in account with a valid Firebase ID
token, and it reaches the gateway through its service binding, so the key never
leaves the Worker. Rotate it with `wrangler secret put AI_GATEWAY_KEY` on the
push Worker; nothing in the page changes. Never put an account password, a
Firebase service account or a Cloudinary API secret in this file either.

### What it can do

It can **run every command the System chat has** - the list below - by asking
for it in words («افتحلي الأرقام»، «اعلن للناس…»). A command run by the
assistant goes through the same handler the composer uses, so the result is the
same screen or the same write.

| | |
|---|---|
| الأوامر · القايمة · الرسايل · الأعضاء · الخطط · الصلاة · قفل الموقع · المحادثات · الرومات · الأرقام · الأغنية · ملخص · التسجيلات · باك اب | run at once: they open a screen or read something |
| اعلن … | asks first: a card with the exact words, and a button |

Beyond the commands it can open his private chat with a member, open a room,
send a private message from his account, change a plan, remove an account,
change the three site texts, the blocked words, the prayer pause and the site
lock. Everything that changes what other people see is drawn as a card naming
exactly what will happen; he presses the button. The model cannot press it.

### What it remembers

It keeps a memory of the owner in one document, `settings/aiMemory`: a list of
short facts about him, and the last turns of the conversation. It is written by
the owner's account only, carries the uid it was written for, and refuses to
load for any other account, so one person's memory can never surface in
somebody else's chat. The rules name it for the owner alone; the code also
works before those rules are pasted, by reading the same row from the settings
list the owner is already allowed to read.

The model is told to add a `"remember": ["..."]` list when it learns something
durable - a name, a preference, a decision - and never for a number it read
from the site. The browser keeps its own copy too, so a failed write never
loses the thread on that device.

### How it talks

Egyptian colloquial Arabic, like a friend: short lines, his name now and then,
an emoji where the feeling is. Not فصحى, not a manual. The voice is written into
`assets/ai-knowledge.js` (the TONE block), so it can be changed without touching
code.

### What it cannot do

It cannot edit a message, block a device, change a password, change the rules,
publish code, start or stop the song, or move one member's permissions one by
one. It can remove one message or one announcement - always a named one, always
through a card that shows the exact text and where it goes, and only after he
presses it. It cannot touch any account but his own: the screen it
lives in is owner-only, and every action runs in his own session, so the
Firestore rules apply to it exactly as they apply to him. It never reads other
people's private messages, so it cannot summarise them.

### Pictures and emoji

An image he attaches is shrunk in the page, sent to the gateway with the
question, and **not uploaded anywhere**: no Cloudinary, no third-party host. A
small copy stays in the chat log so a reload still shows it. Emoji in this chat
are plain Unicode: the site's own emoji are pictures with codes, and a picture
of an emoji is not an emoji to a model.

### Security notes for whoever keeps this

- The Worker answers CORS for `https://nokveth.podu.dev` only. A second origin
  needs a line there, not here.
- An action name the assistant was not given is refused here, arguments are
  type-checked and capped here, and its words are inserted as text, never HTML.
- The assistant answers for the owner only: the screen is owner-only, every
  action runs in his session, and `ask()` checks the session before it does
  anything.

## Free tier limits, in one place

**Firestore (messages)** — 50,000 reads/day · 20,000 writes/day · 20,000 deletes/day ·
1 GB stored · 10 GB/month out. Resets daily. Over the limit the service pauses until reset;
it does not bill you, because the Spark plan has no card on file.

**Cloudinary (media)** — 25 credits/month (1 credit = 1 GB stored **or** 1 GB delivered) ·
max image 10 MB · max video 100 MB.

**GitHub Pages (the page)** — 1 GB site · 100 GB/month · 10 builds/hour.

## Known limits of this build

- **Calls need a TURN server to work everywhere.** `assets/config.js` ships with STUN only,
  so a call connects on ordinary home and mobile networks but fails on strict ones (many
  offices, some mobile carriers, symmetric NAT). Add a TURN entry to `iceServers` in
  `assets/config.js` to fix that. Use short-lived credentials minted by a small server,
  never a static username and password in a file anybody can read.

- **IP blocking** is only real on Firebase with a Cloud Function (Blaze plan). On the free
  Spark plan the browser cannot see another visitor's IP, so the admin panel blocks the
  *device id* instead. The panel says so.
- **Search** covers the newest 300 messages (Firestore has no full-text search).
- **Passwords** are handled by Firebase Authentication; they are never stored by this app.
- Deleting a message removes the document from Firestore outright: nothing is left in its
  place, so no "this message was deleted" row stays in anybody's view.
- **A deleted message leaves every open screen**, except one older than the newest 30
  that a client has already paged in with "load older": that one needs a reload, because
  the live listener does not cover it.
- **A deleted pinned message stays in the pinned bar** until the pin is cleared; the pin
  is a reference in `settings/pinned`, not part of the message.
- **A burning message is hidden, not erased.** It is visible to each person once: whoever
  opens it records that, and from then on it is hidden for them alone. The person who sent
  it keeps their own copy and the owner keeps every copy, so the document itself stays in
  Firestore, with its words, for as long as the message exists. A burn is a per-reader
  view, not a delete. The thread list shows a burning message as "Burning message", never
  its words, because the sidebar is read without opening anything.
- **A burning message can still be carried out by hand.** The page offers no forward, reply
  or copy button while one is open, but anything a person has been shown once can be retyped
  or screenshotted, and a reply written before this build keeps the words it quoted.
- The owner account name is reserved: nobody else can register `Nokveth`.

## Files

```
index.html                  the page shell
sw.js                       service worker (offline shell, cache version)
manifest.json               installable app metadata
firestore.rules             paste into Firebase console → Rules
assets/config.js            ← the one block you fill in
assets/firebase-backend.js  Firestore + Cloudinary, size and type checks before upload
assets/app.js               UI controller (messages, composer, calls wiring, admin)
assets/ai.js                the assistant in the System chat (actions, images, static emoji)
assets/ai-knowledge.js      everything the assistant knows about this site
assets/app.css              themes and layout
assets/i18n.js              every interface word, Arabic first
assets/i18n-literals.js     the Arabic for text the code writes at runtime
assets/lock.js              app lock (PIN, loaded before the app)
assets/media.js             photo, video, voice note, file handling
assets/player.js            the video player
assets/gallery.js           image viewer
assets/sound.js             interface sounds
assets/splash.js            the opening screen
assets/calls.js             voice calls (WebRTC)
assets/games.js             the games library
assets/games-solo.js        the single-player games
assets/games-online.js      the turn-based online games
assets/games-owner.js       owner control over which games are free
assets/dash.js              admin panel
assets/notify.js            notifications
assets/stickers.js          six built-in vector stickers
assets/favicon.svg
```
