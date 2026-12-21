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
  cloudinary: {
    // Cloudinary dashboard -> Dashboard -> "Cloud name"
    cloudName: "e1d5n0vi",
    // Cloudinary -> gear icon Settings -> Upload -> Upload presets
    // -> the preset whose Signing mode is "Unsigned" -> its name
    uploadPreset: "nokveth"
  },
  room: {
    name: "general",      // room name shown in the header
    ownerName: "Nokveth", // the account that owns the admin panel
    pageSize: 30          // messages loaded per page
  }
};
