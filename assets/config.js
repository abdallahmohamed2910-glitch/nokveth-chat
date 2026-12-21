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
  cloudinary: {
    // Cloudinary dashboard -> Dashboard -> "Cloud name"
    cloudName: "e1d5n0vi",
    // Cloudinary -> gear icon Settings -> Upload -> Upload presets
    // -> the preset whose Signing mode is "Unsigned" -> its name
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
    iceServers: [
      { urls: "stun:stun.l.google.com:19302" },
      { urls: "stun:stun1.l.google.com:19302" }
    ]
  },
};
