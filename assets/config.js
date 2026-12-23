/* Nokveth Chat — configuration
 * ---------------------------------------------------------------------------
 * The site talks to Firebase Firestore (messages + accounts) and Cloudinary
 * (media) from the first run. There is no local fallback: while this block is
 * empty the page shows a "Connect Firebase" screen and nothing else.
 *
 * This is the only file to edit. Paste each value between the quotes.
 * None of it is secret: a Firebase web config is public by design, and an
 * unsigned Cloudinary upload preset is meant to be used from the browser.
 */

window.NOKVETH_CONFIG = {
  firebase: {
    // Firebase console -> gear icon "Project settings" -> Your apps -> Web app
    // -> SDK setup and configuration -> Config. Copy from `firebaseConfig`.
    apiKey: "AIzaSyBC1K8ICN0ZT438CeLzXzRq3f9ly5Yea7w",              // firebaseConfig.apiKey
    authDomain: "nokveth-chat.firebaseapp.com",          // firebaseConfig.authDomain
    projectId: "nokveth-chat",           // firebaseConfig.projectId
    storageBucket: "nokveth-chat.firebasestorage.app",       // firebaseConfig.storageBucket
    messagingSenderId: "581545548426",   // firebaseConfig.messagingSenderId
    appId: "1:581545548426:web:0f629461592bad11526b73"                // firebaseConfig.appId
  },
  room: {
    name: "general",
    ownerName: "Nokveth",
    /* The owner's account id, from Firebase Authentication -> Users.
       The rules decide who the owner is by this id alone, so nothing else can
       ever be the owner. Leave it empty only on a brand-new project: the site
       then offers to create the owner account itself. */
    ownerUid: "PFs2SwBkwGOUlOq1bmOnMzRZH8G2",
    pageSize: 30          // messages loaded per page
  },
  /* Push that arrives while the app is closed. The relay is the Cloudflare
     Worker in worker/ — paste its URL here after deploying it (worker/README
     has the three dashboard steps). Leave it empty and the site behaves
     exactly as it did: alerts only while a tab is alive.
     The VAPID public key does not need to be pasted: the worker hands it out
     and the app remembers it. Put it here only if you ever want to pin it. */
  push: {
    endpoint: "https://nokveth-push.abdallah-mohamed2910.workers.dev",
    publicKey: ""          // optional, base64url; empty means "ask the worker"
  },
  cloudinary: {
    // Cloudinary dashboard -> Dashboard -> "Cloud name"
    cloudName: "e1d5n0vi",
    // Kept only so a page cached from an older build still finds the name it
    // asks for. Nothing in this build uploads through a preset: every upload
    // is signed by the Worker (/sign), and the preset itself is Signed, so an
    // unsigned request is refused by Cloudinary rather than accepted.
    uploadPreset: "nokveth"
  },
  calls: {
    // Voice and video travel directly between the two devices, so a call costs
    // nothing. These two free STUN servers are enough on most home, mobile and
    // cafe networks. A strict network (a locked-down office, a university)
    // blocks the direct path; only then do you need a relay (TURN). Leave this
    // list alone for the free setup, or add one line when you have a relay:
    //
    //   { urls: "turn:turn.example.com:3478", username: "user", credential: "pass" }
    //
    /* STUN finds the address; TURN carries the media when two networks
       cannot reach each other (a mobile network, a strict router). Without a
       TURN relay a call stays on "Connecting" for ever. No iceTransportPolicy
       is set on purpose: "relay" would force every call through the relay and
       waste it, and the direct path is better when it works. */
    /* Two STUN servers, nothing else: a relay that is listed and dead costs
       seconds on every call while the browser waits for it, so a TURN line is
       only ever added here when it is a relay that actually answers.

       TURN is what makes a call work when the two networks cannot reach each
       other (mobile data, a strict router, a school network). Without it those
       calls stay on "Connecting" and then fail. No relay is written here on
       purpose: a credential belongs to the person running the site, and a
       made-up one only makes every call slower.

       To turn it on, add your own relay inside this array:

         { urls: "turn:turn.example.com:3478", username: "USER", credential: "PASS" },
         { urls: "turns:turn.example.com:5349", username: "USER", credential: "PASS" },

       A TURN relay can be as small as a cheap VPS running coturn. */
    iceServers: [
      { urls: "stun:stun.l.google.com:19302" },
      { urls: "stun:stun1.l.google.com:19302" },
      { urls: "stun:stun.cloudflare.com:3478" },
      /* TURN: the relay for the calls STUN cannot make — two people behind
         different carrier NATs, or an office that blocks everything else.
         STUN only tells each side its public address; when neither address can
         be reached directly, the media has to go through a relay or the call
         sits on "Connecting" for ever.

         Metered Open Relay free tier (500 MB a month). The credential below is
         static and readable by anyone who opens this file, so the monthly
         allowance can be spent by others; rotate it from the Metered dashboard
         if that happens. Port 443 and TCP are here on purpose: they get through
         the networks that block everything else. */
      { urls: "stun:stun.relay.metered.ca:80" },
      { urls: "turn:global.relay.metered.ca:80",
        username: "fc930ecd816ba367b296c106", credential: "TvlLk/OOOTxK78Fe" },
      { urls: "turn:global.relay.metered.ca:80?transport=tcp",
        username: "fc930ecd816ba367b296c106", credential: "TvlLk/OOOTxK78Fe" },
      { urls: "turn:global.relay.metered.ca:443",
        username: "fc930ecd816ba367b296c106", credential: "TvlLk/OOOTxK78Fe" },
      { urls: "turns:global.relay.metered.ca:443?transport=tcp",
        username: "fc930ecd816ba367b296c106", credential: "TvlLk/OOOTxK78Fe" },
    ]
  },
};

/* The GIF tab. A GIPHY API key is a public key by design: it names the app
   that is making the call and nothing else, so it belongs in this file with
   the rest of the browser-side config. Empty would leave the tab explaining
   itself instead of showing GIFs. */
window.NOK_GIPHY_KEY = "Lq5PuhYnZqRzRxZSsx2xju47Ni6qCaQR";
