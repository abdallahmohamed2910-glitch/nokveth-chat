/* Nokveth Chat — voice and video calls
 * ---------------------------------------------------------------------------
 * WebRTC, one to one. The sound and the picture travel straight between the
 * two devices; Firebase only carries the handshake, so a call costs a few
 * kilobytes instead of megabytes.
 *
 * The shape is the one firestore.rules allows:
 *   calls/<callId>             the call itself: members, mode, state, and each
 *                              person's microphone / camera state
 *   calls/<callId>/signals/*   one document per offer or answer. Append only:
 *                              the rules refuse updates, so a new negotiation
 *                              writes new documents.
 *
 * Nothing here runs until app.js calls init() with the backend.
 */
(function (global) {
  'use strict';
  /* names and device labels arrive from documents and from the operating
     system; toast() paints HTML, so they are escaped here */
  function escCall(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }


  /* two tiny marks for the tiles: a crossed microphone and a crossed camera */
  var MARK = {
    micOff: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 5a3 3 0 0 1 6 0v6a3 3 0 0 1-.6 1.8"/><path d="M5 11a7 7 0 0 0 10.7 6"/><path d="M12 18v3"/><path d="M4 4l16 16"/></svg>',
    camOff: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15.5 10.5v4.2a2.3 2.3 0 0 1-2.3 2.3H5.3A2.3 2.3 0 0 1 3 14.7V9.3A2.3 2.3 0 0 1 5.3 7h4"/><path d="M15.5 12l5.5-3.5v7L17 13"/><path d="M4 4l16 16"/></svg>'
  };

  var cfg = window.NOKVETH_CONFIG || {};
  var callCfg = cfg.calls || {};
  var STUN = [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' }
  ];
  var ICE = (callCfg.iceServers && callCfg.iceServers.length) ? callCfg.iceServers : STUN;
  /* a call between two networks that cannot see each other only works through
     a relay. When the site has none, the failure is said out loud instead of
     leaving the person watching "Connecting" for ever. */
  function hasRelay() {
    return ICE.some(function (s) { return /^turns?:/i.test((s && s.urls) || ''); });
  }
  function relayHint() {
    if (hasRelay()) return '';
    return window.NokvethI18n && window.NokvethI18n.lang() === 'ar'
      ? ' (الموقع مفيهوش سيرفر TURN، فالمكالمة على الشبكة دي مش هتعدي. ضيف TURN في assets/config.js.)'
      : ' (This site has no TURN relay, so a call on this network cannot get through. Add one in assets/config.js.)';
  }
  /* trickle ICE: a candidate goes to the other side the moment the browser
     finds one, so the offer leaves with the first candidate instead of waiting
     for gathering to finish. GATHER_MS is only the fallback for a browser that
     reports no candidate at all. */
  var FIRST_CANDIDATE_MS = 1500;
  var GATHER_MS = 4000;
  var RING_MS = 45000;
  /* a connection that stays new/checking this long is not going to come up on
     its own: the screen says so instead of sitting on "Connecting" for ever */
  var STALL_MS = 13000;
  /* A room call takes as many people as the room has. What is rationed is the
     picture, never the sound: at most four cameras at once, and none at all
     once the call is big enough that the mesh itself starts to strain. */
  /* a label this file writes itself. The dictionary holds the Arabic, and asking
 * for it here keeps the words right the moment they are written, instead of
 * depending on the page observer noticing them afterwards. */
function say(text) {
  var lit = window.NOKVETH_LITERALS;
  if (!lit || !lit[text]) return text;
  return ar() ? lit[text] : text;
}

/* the same rule as app.js: a line carrying a number keeps both versions */
function ar() {
  return !(window.NokvethI18n && window.NokvethI18n.lang && window.NokvethI18n.lang() === 'en');
}

var MAX_VIDEO = 4;
  var AUDIO_ONLY_ABOVE = 6;
  var RING_FRESH_MS = 90000;
  var PRUNE_MS = 120000;

  var API = null;

  var S = {
    open: false,          /* the call screen is showing */
    ended: false,
    callId: '',
    role: '',             /* caller | callee | observer */
    kind: 'direct',       /* direct | room */
    mode: 'audio',
    peerUid: '',
    peerName: '',
    stream: null,         /* my microphone and camera */
    call: null,           /* the live call document */
    media: {},            /* uid -> { muted, camOff, hasCam } */
    pcs: {},              /* leg -> { pc, uids, names, watch, ... } */
    facing: 'user',       /* which camera is sending right now */
    stallTimer: null,     /* the 1 second check on a connection that will not come up */
    stallAt: 0,           /* when the current attempt started */
    statsTimer: null,     /* the 2 second getStats poll */
    net: null,            /* the last measured bitrate and frame size */
    wake: null,           /* the screen wake lock while a call is up */
    tiles: {},            /* uid -> { root, video, audio, flags } */
    answered: {},         /* signal ids already handled */
    unsubs: [],           /* listeners opened for this call */
    callsUnsub: null,
    incoming: null,
    status: '',
    connected: false,
    startedAt: 0,
    clock: null,
    ring: null,
    ringTimer: null,
    muted: false,
    camOff: false,
    watchVideo: true,
    soundBlocked: false,
    isAnswered: false,
    observeMembers: null,
    observeNames: null,
    speaker: '',
    rec: null,            /* the recorder of my own side of this call */
    recMeta: null,        /* who, when, which call: kept while it records */
    remote: {},           /* uid -> the other person's stream, for the mix */
    recSaid: false,       /* the "being recorded" line is said once a call */
    recDone: false        /* this call has had its recording: never a second one */
  };

  /* ------------------------------------------------------------------ utils */

  function $(id) { return document.getElementById(id); }
  function $$(sel) { return Array.prototype.slice.call(document.querySelectorAll(sel)); }

  function backend() { return API && API.backend; }
  function session() { return backend() && backend().session; }
  function myUid() { var s = session(); return s ? s.uid : ''; }
  function myName() { var s = session(); return s ? s.name : ''; }

  function esc(str) {
    if (API && API.esc) return API.esc(str);
    return String(str == null ? '' : str).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }
  function initials(name) { return String(name || '?').trim().charAt(0).toUpperCase() || '?'; }
  function toast(message) { if (API && API.toast) API.toast(esc(message)); }
  function same(a, b) { return String(a || '').toLowerCase() === String(b || '').toLowerCase(); }
  function supported() {
    return !!(global.RTCPeerConnection && navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
  }

  /* ------------------------------------------------------------------- boot */

  function init(bridge) {
    if (API) return;
    API = bridge;
    if (!API || !API.backend) return;
    wireDom();
    watchCalls();
    if (!supported()) $$('.call-door').forEach(function (b) { b.hidden = true; });
  }

  function shutdown() {
    if (S.open && S.callId) {
      if (S.role !== 'observer') {
        try { backend().updateCall(S.callId, { state: 'ended', endedAt: Date.now(), endedBy: myName() }); } catch (e) {}
      }
      sayGoodbye();
    }
    teardown('');
    if (S.callsUnsub) { try { S.callsUnsub(); } catch (e) {} S.callsUnsub = null; }
  }

  /* ------------------------------------------------------------------- ring */

  function watchCalls() {
    if (!backend() || !backend().watchMyCalls) return;
    if (S.callsUnsub) { try { S.callsUnsub(); } catch (e) {} }
    S.callsUnsub = backend().watchMyCalls(onCalls);
  }

  /* say no to a ring this device will not take: no permission on the account,
     or already in another call. `endedBy` has to be the name the rules know —
     they refuse any other value — and the write is caught because a refusal
     here must never reach the console as an unhandled rejection. */
  function decline(callId) {
    if (!callId) return;
    try {
      var job = backend().updateCall(callId, { state: 'declined', endedAt: Date.now(), endedBy: myName() });
      if (job && job.catch) job.catch(function () {});
    } catch (e) {}
  }

  function onCalls(list) {
    if (!session()) return;
    var now = Date.now();
    list = list || [];
    /* no permission, no ring: the call is refused quietly and never shown */
    if (!allowed()) {
      list.forEach(function (c) {
        if (c.state === 'ringing' && same(c.calleeUid, myUid())) {
          decline(c.id);
        }
        if (c.state === 'active' && c.invited && c.invited[myUid()]) {
          var inv = Object.assign({}, c.invited);
          inv[myUid()] = 0;
          try { backend().updateCall(c.id, { invited: inv }); } catch (e) {}
        }
      });
      return;
    }

    /* a finished call takes itself away after a while */
    list.forEach(function (c) {
      var endedAt = c.endedAt || c.createdAt || 0;
      if (c.state !== 'ringing' && c.state !== 'active' && now - endedAt > PRUNE_MS) {
        try { backend().dropCall(c.id); } catch (e) {}
      }
    });

    var ringing = list.filter(function (c) {
      return c.state === 'ringing'
        && same(c.calleeUid, myUid())
        && now - (c.createdAt || 0) < RING_FRESH_MS;
    }).sort(function (a, b) { return (b.createdAt || 0) - (a.createdAt || 0); });

    if (S.open) {
      /* already busy: the ring is answered with a polite no, and the caller
         sees it end straight away */
      ringing.forEach(function (c) {
        if (S.callId === c.id) return;
        decline(c.id);
      });
      return;
    }

    /* somebody was added to a call that is already running */
    var invited = list.filter(function (c) {
      return c.state === 'active'
        && c.invited && c.invited[myUid()]
        && now - (c.invited[myUid()] || 0) < RING_FRESH_MS;
    }).sort(function (a, b) { return (b.createdAt || 0) - (a.createdAt || 0); });

    if (!ringing.length && invited.length && !S.open) {
      showInvite(invited[0]);
      return;
    }

    if (!ringing.length) {
      if (S.incoming) dismissIncoming();
      return;
    }
    if (S.incoming && S.incoming.callId === ringing[0].id) return;
    showIncoming(ringing[0]);
  }

  /* an invitation into a call that is already going: the same screen, but
     nothing about the call document changes until they accept */
  function showInvite(call) {
    S.ended = false;
    var inviter = call.invitedBy || call.callerUid;
    S.incoming = {
      callId: call.id,
      fromUid: inviter,
      fromName: nameOfMemberIn(call, inviter) || 'Someone',
      mode: call.mode,
      invited: true
    };
    S.callId = call.id;
    S.call = call;
    S.role = 'invitee';
    S.kind = 'direct';
    S.mode = call.mode === 'video' ? 'video' : 'audio';
    S.peerUid = inviter;
    S.peerName = S.incoming.fromName;
    S.isAnswered = false;
    openScreen({ kind: S.mode === 'video' ? 'Video call' : 'Voice call' });
    setStatus(S.incoming.fromName + ' added you to a call');
    startRing();
    watchCall();
  }

  function nameOfMemberIn(call, uid) {
    var members = (call && call.members) || [];
    var i = members.indexOf(uid);
    return i !== -1 ? ((call.names || [])[i] || '') : '';
  }

  function showIncoming(call) {
    /* a ring never reaches the owner: he is not in calls at all */
    S.ended = false;
    S.incoming = {
      callId: call.id,
      fromUid: call.callerUid,
      fromName: (call.names && call.names[0]) || 'Someone',
      mode: call.mode
    };
    S.callId = call.id;
    S.role = 'callee';
    S.mode = call.mode === 'video' ? 'video' : 'audio';
    S.peerUid = call.callerUid;
    S.peerName = S.incoming.fromName;
    S.isAnswered = false;
    openScreen({ kind: S.mode === 'video' ? 'Video call' : 'Voice call' });
    setStatus(S.mode === 'video' ? 'Incoming video call' : 'Incoming voice call');
    startRing();
    watchCall();
  }

  function dismissIncoming() {
    stopRing();
    S.incoming = null;
    teardown('');
  }

  function acceptIncoming() {
    if (!S.incoming) return;
    if (S.incoming.invited) return joinInvited();
    stopRing();
    var callId = S.callId;
    setStatus('Connecting…');
    $('callAccept').hidden = true;
    $('callDecline').hidden = true;
    getLocal(S.mode).then(function (stream) {
      S.stream = stream;
      S.isAnswered = true;
      localPreview(stream);
      return backend().updateCall(callId, { state: 'active', answeredAt: Date.now() });
    }).then(function () {
      S.incoming = null;
      paintBar();
      watchSignals();
      publishState();
    }).catch(function (err) {
      toast(mediaError(err));
      declineIncoming();
    });
  }

  /* joining a call that is already active: my microphone goes on, and I reach
     out to everybody who is already there */
  function joinInvited() {
    /* the owner account stays out of every call: see the note in app.js */
    var callId = S.callId;
    stopRing();
    setStatus('Connecting…');
    $('callAccept').hidden = true;
    $('callDecline').hidden = true;
    getLocal(S.mode).then(function (stream) {
      S.stream = stream;
      S.isAnswered = true;
      localPreview(stream);
      S.incoming = null;
      paintBar();
      watchSignals();
      publishState();
      var members = (S.call && S.call.members) || [];
      members.forEach(function (uid) {
        if (uid === myUid()) return;
        var leg = legKey(myUid(), uid);
        if (S.pcs[leg]) return;
        createOffer(uid, nameOfMember(uid), {});
      });
    }).catch(function (err) {
      toast(mediaError(err));
      declineIncoming();
    });
  }

  /* the person already in the call picks somebody else: they are written into
     the call's members and get a ring, and the conversation stays as it was */
  function addPerson(uid, name) {
    if (!S.callId || !S.call || !backend().updateCall) return;
    var members = (S.call.members || []).slice();
    if (members.indexOf(uid) !== -1) { toast('They are already in this call.'); return; }
    members.push(uid);
    var names = (S.call.names || []).slice();
    names.push(name || '');
    var invited = Object.assign({}, S.call.invited || {});
    invited[uid] = Date.now();
    var patch = { members: members, names: names, invited: invited, invitedBy: myUid() };
    backend().updateCall(S.callId, patch)
      .then(function () { toast('Ringing ' + (escCall(name) || 'them') + '…'); })
      .catch(function () { toast('Could not add them to the call.'); });
  }

  function declineIncoming() {
    var callId = S.callId;
    stopRing();
    if (callId) {
      try { backend().updateCall(callId, { state: 'declined', endedAt: Date.now(), endedBy: myName() }); } catch (e) {}
    }
    cleanMySignals();
    teardown('');
  }

  /* ------------------------------------------------------------ permission */

  function getLocal(mode) {
    var md = navigator.mediaDevices;
    if (!md || !md.getUserMedia) {
      return Promise.reject(new Error('This browser cannot use the microphone here. Open the site over https.'));
    }
    var want = {
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      video: false
    };
    if (mode === 'video') {
      /* 1080p as the ideal, 720p still accepted: a phone that cannot give the
         larger frame hands back the smaller one instead of failing */
      want.video = {
        width: { ideal: 1920 }, height: { ideal: 1080 },
        frameRate: { ideal: 30, max: 30 },
        facingMode: S.facing || 'user'
      };
    }
    return md.getUserMedia(want).catch(function (err) {
      if (mode === 'video' && err && (err.name === 'NotFoundError' || err.name === 'OverconstrainedError')) {
        return md.getUserMedia({ audio: true, video: true });
      }
      throw err;
    });
  }

  function mediaError(err) {
    var name = err && err.name;
    if (name === 'NotAllowedError' || name === 'SecurityError') {
      return 'Allow the microphone and camera for this site, then try again.';
    }
    if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
      return 'No microphone or camera was found on this device.';
    }
    if (name === 'NotReadableError') {
      return 'Another app is using the microphone or camera.';
    }
    /* a device error we do not know by name still must not arrive as
       Firebase's own English */
    if (err && err.message) return window.friendlyError ? window.friendlyError(err) : err.message;
    return 'Could not open the microphone.';
  }

  /* --------------------------------------------------------------- outgoing */

  function allowed() {
    return !(API && API.canCall) || API.canCall();
  }

  function start(uid, name, mode) {
    if (!API || !supported()) { toast('This browser cannot make calls.'); return; }
    if (!allowed()) { toast('Calls are not available for your account.'); return; }
    if (!uid) return;
    if (S.open) { toast('You are already in a call.'); return; }
    S.ended = false;
    S.role = 'caller';
    S.kind = 'direct';
    S.callId = '';
    S.call = null;
    S.peerUid = uid;
    S.peerName = name || '';
    S.mode = mode === 'video' ? 'video' : 'audio';
    S.isAnswered = false;
    S.pcs = {}; S.tiles = {}; S.media = {}; S.answered = {};
    S.remote = {}; S.rec = null; S.recMeta = null; S.recSaid = false; S.recDone = false;
    S.connected = false; S.startedAt = 0;
    S.muted = false; S.camOff = false; S.soundBlocked = false;
    openScreen({ kind: S.mode === 'video' ? 'Video call' : 'Voice call' });
    setStatus('Calling…');

    getLocal(S.mode).then(function (stream) {
      S.stream = stream;
      localPreview(stream);
      return backend().startCall(uid, S.peerName, S.mode);
    }).then(function (callId) {
      S.callId = callId;
      watchCall();
      watchSignals();
      return createOffer(uid, S.peerName, {});
    }).then(function () {
      publishState();
    }).catch(function (err) {
      /* the rules refuse a call to somebody whose calls are off, and that
         refusal deserves its own sentence instead of a generic one */
      var code = String((err && err.code) || '');
      var msg = String((err && err.message) || '');
      if (/permission-denied/i.test(code) || /insufficient permissions/i.test(msg)) {
        toast('That person cannot take calls right now.');
      } else {
        toast(mediaError(err));
      }
      hangup();
    });
  }

  /* ------------------------------------------------------------- the room */

  /* anybody may open a call in the public room; everybody sees it and may join */
  function startRoom(mode) {
    mode = 'audio';               /* the room always starts on sound */
    if (!API || !supported()) { toast('This browser cannot make calls.'); return; }
    if (!allowed()) { toast('Calls are not available for your account.'); return; }
    if (S.open) { toast('You are already in a call.'); return; }
    S.ended = false;
    S.role = 'callee';
    S.kind = 'room';
    S.callId = '';
    S.call = null;
    S.peerUid = '';
    S.peerName = '';
    S.mode = mode === 'video' ? 'video' : 'audio';
    S.isAnswered = true;
    S.pcs = {}; S.tiles = {}; S.media = {}; S.answered = {};
    S.remote = {}; S.rec = null; S.recMeta = null; S.recSaid = false; S.recDone = false;
    S.connected = false; S.startedAt = 0;
    S.muted = false; S.camOff = false; S.soundBlocked = false;
    openScreen({ kind: 'Room call', title: 'The room' });
    setStatus('Joining...');

    getLocal(S.mode).then(function (stream) {
      S.stream = stream;
      localPreview(stream);
      return backend().startRoomCall(S.mode);
    }).then(function (callId) {
      S.callId = callId;
      watchCall();
      watchSignals();
      publishState();
      S.connected = true;
      S.startedAt = Date.now();
      startClock();
    }).catch(function (err) {
      toast(mediaError(err));
      hangup();
    });
  }

  /* late to the party: add myself to the call, then reach out to everybody
     already in it */
  function joinRoom(callId) {
    if (!API || !supported()) { toast('This browser cannot make calls.'); return; }
    if (S.open) { toast('You are already in a call.'); return; }
    if (!callId) return;

    backend().getCall(callId).then(function (call) {
      /* a call that is over cannot be joined, whatever the button says */
      if (!call || call.state !== 'active' || call.endedAt) { toast('That call has ended.'); return; }
      var members = (call.members || []).filter(function (u) { return u !== myUid(); });

      S.ended = false;
      S.role = 'callee';
      S.kind = 'room';
      S.callId = callId;
      S.call = call;
      S.peerUid = '';
      S.peerName = '';
      S.mode = call.mode === 'video' ? 'video' : 'audio';
      S.isAnswered = true;
      S.pcs = {}; S.tiles = {}; S.media = call.media || {}; S.answered = {};
      S.remote = {}; S.rec = null; S.recMeta = null; S.recSaid = false; S.recDone = false;
      S.connected = false; S.startedAt = 0;
      S.muted = false; S.camOff = false; S.soundBlocked = false;
      openScreen({ kind: 'Room call', title: 'The room' });
      setStatus('Joining...');
      members.forEach(function (uid) { tileFor(uid, nameOfMember(uid)); });

      getLocal(S.mode).then(function (stream) {
        S.stream = stream;
        localPreview(stream);
        return backend().joinCall(callId);
      }).then(function () {
        watchCall();
        watchSignals();
        publishState();
        members.forEach(function (uid) {
          createOffer(uid, nameOfMember(uid), {});
        });
        S.connected = true;
        S.startedAt = Date.now();
        startClock();
      }).catch(function (err) {
        toast(mediaError(err));
        hangup();
      });
    }).catch(function () { toast('That call has ended.'); });
  }

  function namesFor(uids) {
    return (uids || []).map(function (uid) { return nameOfMember(uid); });
  }

  function nameOfMember(uid) {
    if (API && API.nameForUid) {
      var n = API.nameForUid(uid);
      if (n) return n;
    }
    if (S.call && S.call.names && S.call.members) {
      var i = S.call.members.indexOf(uid);
      if (i !== -1 && S.call.names[i]) return S.call.names[i];
    }
    /* the call document may not carry a name for somebody who joined late;
       the member list does */
    if (API && API.accounts) {
      var list = API.accounts() || [];
      for (var k = 0; k < list.length; k++) {
        if (list[k] && list[k].uid === uid) return list[k].name || '';
      }
    }
    return '';
  }

  /* the member list of a room call is the source of truth: a new face gets a
     tile, and the owner quietly reaches out to it */
  function syncMembers(call) {
    if (S.kind !== 'room') {
      /* a direct call that grew: reach out to anybody I have no leg with */
      if (S.role === 'observer' || !S.isAnswered) return;
      (call.members || []).forEach(function (uid) {
        if (uid === myUid()) return;
        var leg = legKey(myUid(), uid);
        if (S.pcs[leg]) return;
        createOffer(uid, nameOfMember(uid), {});
      });
      return;
    }
    var members = call.members || [];
    if (S.role !== 'observer' && S.isAnswered && members.indexOf(myUid()) === -1) {
      teardown('You left the call.');
      return;
    }
    /* a person who left takes their tile and their connection with them:
       before this the tile stayed, frozen, for the rest of the call */
    Object.keys(S.tiles).forEach(function (uid) {
      if (members.indexOf(uid) !== -1) return;
      var t = S.tiles[uid];
      try {
        if (t.video) t.video.srcObject = null;
        if (t.audio) t.audio.srcObject = null;
        if (t.root && t.root.parentNode) t.root.parentNode.removeChild(t.root);
      } catch (e) {}
      delete S.tiles[uid];
      closePC(legKey(myUid(), uid));
      var stage = $('callStage');
      if (stage) stage.setAttribute('data-count', String(Object.keys(S.tiles).length));
    });
    members.forEach(function (uid) {
      if (uid === myUid()) return;
      tileFor(uid, nameOfMember(uid));
    });
    if (S.role === 'observer') {
      members.forEach(function (uid) {
        var leg = legKey(myUid(), uid);
        if (S.pcs[leg]) return;
        createOffer(uid, nameOfMember(uid), { watch: true, video: S.watchVideo });
      });
    }
  }

  /* --------------------------------------------------------------- observer */

  /* the owner, listening in. No microphone, no camera, nothing in the call
     document: one recvonly connection to each of the two people. */
  function observe(callId, members, names, videoOn, kind) {
    if (!API || !supported()) { toast('This browser cannot make calls.'); return; }
    if (S.open) { toast('You are already in a call.'); return; }
    if (!callId || !members || members.length < 2) return;
    S.ended = false;
    S.role = 'observer';
    S.kind = kind === 'room' ? 'room' : 'direct';
    S.callId = callId;
    S.mode = 'video';
    S.watchVideo = !!videoOn;
    S.peerUid = '';
    S.peerName = '';
    S.stream = null;
    S.isAnswered = true;
    S.pcs = {}; S.tiles = {}; S.media = {}; S.answered = {};
    S.remote = {}; S.rec = null; S.recMeta = null; S.recSaid = false; S.recDone = false;
    S.connected = false; S.startedAt = 0;
    S.observeMembers = members.slice(0, 2);
    S.observeNames = (names || []).slice(0, 2);
    openScreen({
      kind: 'Listening in',
      title: (S.observeNames[0] || 'Someone') + ' and ' + (S.observeNames[1] || 'someone'),
      observer: true
    });
    setStatus('Connecting…');
    S.observeMembers.forEach(function (uid, i) { tileFor(uid, S.observeNames[i] || ''); });

    backend().getCall(callId).then(function (call) {
      if (!call || call.state !== 'active') { teardown('That call has already ended.'); return; }
      watchCall();
      watchSignals();
      S.observeMembers.forEach(function (uid, i) {
        createOffer(uid, S.observeNames[i] || '', { watch: true, video: S.watchVideo });
      });
    }).catch(function () { teardown('That call has already ended.'); });
  }

  function restartObserver() {
    if (S.role !== 'observer' || !S.observeMembers) return;
    var callId = S.callId;
    Object.keys(S.pcs).forEach(function (leg) {
      try { backend().addSignal(callId, { leg: leg, kind: 'bye', uids: S.pcs[leg].uids, names: S.pcs[leg].names }); } catch (e) {}
      closePC(leg);
    });
    S.connected = false;
    S.startedAt = 0;
    setStatus('Connecting…');
    setTimeout(function () {
      if (S.role !== 'observer' || !S.observeMembers) return;
      S.observeMembers.forEach(function (uid, i) {
        createOffer(uid, S.observeNames[i] || '', { watch: true, video: S.watchVideo });
      });
    }, 350);
  }

  /* ------------------------------------------------------------- connection
   * This block is the transport, and it is deliberately the only place that
   * knows how a call is carried. It is a full mesh: one RTCPeerConnection per
   * pair of people, offered by whoever joins. Swapping in a relay (an SFU)
   * means replacing createOffer/answerOffer/handleSignals with "publish my
   * stream once, subscribe to everyone else" — the screen, the buttons, the
   * microphone and camera state, the ring and the room bar all stay as they
   * are, because none of them touch a peer connection directly.
   */

  function legKey(a, b) { return [String(a), String(b)].sort().join('__'); }

  function otherUid(rec) {
    return (rec.uids || []).filter(function (u) { return u !== myUid(); })[0] || '';
  }

  function nameOf(rec, uid) {
    var list = rec.uids || [];
    var i = list.indexOf(uid);
    return (i !== -1 && rec.names && rec.names[i]) || '';
  }

  /* ---- picture quality -------------------------------------------------
   * Three things decide what the other side actually sees: what the camera
   * captures, how many bits the encoder is allowed, and which codec it uses.
   * The first is a constraint, the other two are set on the sender.
   */
  function tuneSender(sender) {
    if (!sender || !sender.getParameters || !sender.setParameters) return;
    try {
      var p = sender.getParameters();
      p.encodings = p.encodings && p.encodings.length ? p.encodings : [{}];
      var kind = sender.track && sender.track.kind;
      p.encodings.forEach(function (enc) {
        if (kind === 'video') {
          /* a room call shares the uplink between everyone watching, a one to
             one call can spend it all on one picture */
          enc.maxBitrate = S.kind === 'room' ? 1200000 : 2500000;
          enc.maxFramerate = 30;
        } else if (kind === 'audio') {
          enc.maxBitrate = 64000;
        }
      });
      if (kind === 'video' && 'degradationPreference' in p) p.degradationPreference = 'balanced';
      sender.setParameters(p);
    } catch (e) {}
  }

  /* VP9 gives a cleaner picture at the same bitrate, but only when both ends
     have it: the offer carries the order, and the answer decides. */
  function preferVP9(pc) {
    if (!pc || !pc.getTransceivers) return;
    var caps = (window.RTCRtpSender && RTCRtpSender.getCapabilities)
      ? RTCRtpSender.getCapabilities('video') : null;
    if (!caps || !caps.codecs) return;
    var vp9 = caps.codecs.filter(function (c) { return /VP9/i.test(c.mimeType); });
    var rest = caps.codecs.filter(function (c) { return !/VP9/i.test(c.mimeType); });
    if (!vp9.length) return;
    var order = vp9.concat(rest);
    try {
      pc.getTransceivers().forEach(function (tr) {
        if (!tr.setCodecPreferences) return;
        if (tr.receiver && tr.receiver.track && tr.receiver.track.kind !== 'video' &&
            tr.sender && tr.sender.track && tr.sender.track.kind !== 'video') return;
        tr.setCodecPreferences(order);
      });
    } catch (e) {}
  }

  function newPC(leg, meta) {
    closePC(leg);
    var pc = new RTCPeerConnection({ iceServers: ICE, iceCandidatePoolSize: 0 });
    var rec = {
      pc: pc,
      uids: meta.uids || [],
      names: meta.names || [],
      watch: !!meta.watch,
      remoteSet: false,
      applied: {},
      connected: false,
      /* candidates that arrive before the other side's description: held here
         and added the moment there is something to add them to */
      pending: [],
      firstCandidate: null
    };
    rec.firstCandidate = new Promise(function (resolve) { rec.resolveFirst = resolve; });
    S.pcs[leg] = rec;
    /* a fresh leg is a fresh attempt: the clock starts again and any message
       about the last attempt goes away */
    if (S.open) { S.stallAt = Date.now(); hideStall(); startStallWatch(); }

    pc.onicecandidate = function (ev) {
      if (!ev || !ev.candidate || !ev.candidate.candidate) {
        if (rec.resolveFirst) { rec.resolveFirst(); rec.resolveFirst = null; }
        return;
      }
      sendCandidate(rec, ev.candidate);
      if (rec.resolveFirst) { rec.resolveFirst(); rec.resolveFirst = null; }
    };

    pc.onconnectionstatechange = function () {
      var st = pc.connectionState;
      if (st === 'connected') {
        rec.connected = true;
        clearTimeout(rec.dropTimer);
        onLegConnected(leg);
        return;
      }
      if (rec.watch || S.role === 'observer') {
        if (st === 'failed' || st === 'closed') closePC(leg);
        return;
      }
      if (st === 'failed') { setStatus('Connection lost'); dropSoon(leg); return; }
      /* "disconnected" is often a few seconds of a bad network: give it a
         moment before ending the call, and cancel the moment it comes back */
      if (st === 'disconnected') {
        setStatus('Reconnecting…');
        dropSoon(leg);
      }
    };
    pc.ontrack = function (ev) { onTrack(leg, ev); };
    /* the ice state fails before the connection state sometimes, and on a
       phone that lost its network it is the first thing that notices */
    pc.oniceconnectionstatechange = function () {
      var st = pc.iceConnectionState;
      if (st === 'failed') { setStatus('Connection lost'); dropSoon(leg); }
      else if (st === 'disconnected') { setStatus('Reconnecting…'); dropSoon(leg); }
      else if (st === 'connected' || st === 'completed') { clearTimeout(rec.dropTimer); }
    };
    return rec;
  }

  function dropSoon(leg) {
    var rec = S.pcs[leg];
    if (!rec) return;
    clearTimeout(rec.dropTimer);
    rec.dropTimer = setTimeout(function () {
      var live = S.pcs[leg];
      if (!live) return;
      if (live.pc.connectionState === 'connected') return;
      if (S.kind === 'direct' && S.role !== 'observer') {
        /* the usual reason a direct call cannot connect is that neither
           network can reach the other and the site has no relay: say so */
        teardown('The connection dropped.' + relayHint());
        return;
      }
      setStatus('Connection lost');
    }, 6000);
  }

  function closePC(leg) {
    var rec = S.pcs[leg];
    if (!rec) return;
    try { rec.pc.onconnectionstatechange = null; } catch (e) {}
    try { rec.pc.ontrack = null; } catch (e) {}
    try { rec.pc.close(); } catch (e) {}
    delete S.pcs[leg];
  }

  function closeAllPCs() {
    Object.keys(S.pcs).forEach(closePC);
  }

  function onLegConnected(leg) {
    var rec = S.pcs[leg];
    if (!rec) return;
    if (S.role === 'observer') {
      if (!S.connected) {
        S.connected = true;
        S.startedAt = Date.now();
        startClock();
      }
      paintStatus();
      return;
    }
    if (rec.watch) return;            /* the owner's quiet leg: no trace in the UI */
    S.connected = true;
    /* the connection is up, so the other side's voice is really flowing: the
       mix is rebuilt once here, which is the moment a source made too early
       starts carrying sound */
    if (S.rec) {
      Object.keys(S.remote).forEach(function (uid) { S.rec.attach(uid, S.remote[uid]); });
    }
    if (!S.startedAt) S.startedAt = Date.now();
    startClock();
    paintStatus();
  }

  function offeredKinds(pc) {
    var kinds = [];
    pc.getTransceivers().forEach(function (tr) {
      var kind = tr.receiver && tr.receiver.track && tr.receiver.track.kind;
      if (kind && kinds.indexOf(kind) === -1) kinds.push(kind);
    });
    return kinds;
  }

  function addLocalTracks(pc, watchLeg) {
    if (!S.stream) return;
    var kinds = offeredKinds(pc);
    var sending = {};
    try {
      pc.getSenders().forEach(function (sender) {
        if (sender.track) sending[sender.track.kind] = true;
      });
    } catch (e) {}
    S.stream.getTracks().forEach(function (track) {
      if (kinds.length && kinds.indexOf(track.kind) === -1) return;
      if (sending[track.kind]) return;
      try { pc.addTrack(track, S.stream); } catch (e) {}
    });
    try {
      pc.getSenders().forEach(function (sender) { tuneSender(sender); });
    } catch (e) {}
    if (watchLeg) {
      /* the owner only listens: never send back what was offered as recvonly */
      pc.getTransceivers().forEach(function (tr) {
        if (tr.direction === 'sendrecv') tr.direction = 'sendonly';
      });
    }
  }

  /* one signal document per candidate, on the same leg as the offer it belongs
     to. firestore.rules allows the kinds offer/answer/bye only, so this needs
     the word 'candidate' added there — see the report. */
  function sendCandidate(rec, cand) {
    if (!S.callId || !rec || !rec.pc || rec.watch) return;
    if (S.role === 'observer') return;
    var be = backend();
    if (!be || !be.addSignal) return;
    var uids = (rec.uids || []).slice();
    if (uids.length !== 2 || uids[0] === uids[1]) return;
    try {
      S.sent = (S.sent || 0) + 1;
      var job = be.addSignal(S.callId, {
        leg: legKey(uids[0], uids[1]),
        kind: 'candidate',
        uids: uids,
        names: (rec.names || []).slice(),
        candidate: String(cand.candidate),
        sdpMid: cand.sdpMid === undefined ? null : cand.sdpMid,
        sdpMLineIndex: cand.sdpMLineIndex === undefined ? null : cand.sdpMLineIndex
      });
      if (job && job.catch) job.catch(function () {});
    } catch (e) {}
  }

  function takeCandidate(rec, sig) {
    if (!rec || !rec.pc || !sig.candidate) return;
    var cand = {
      candidate: String(sig.candidate),
      sdpMid: sig.sdpMid === undefined ? null : sig.sdpMid,
      sdpMLineIndex: sig.sdpMLineIndex === undefined ? null : sig.sdpMLineIndex
    };
    S.got = (S.got || 0) + 1;
    if (rec.pc.remoteDescription && rec.pc.remoteDescription.type) {
      rec.pc.addIceCandidate(new RTCIceCandidate(cand)).catch(function () {});
      return;
    }
    /* the other side's description has not arrived yet: hold it, newest last */
    if (rec.pending.length > 60) rec.pending.shift();
    rec.pending.push(cand);
  }

  function flushCandidates(rec) {
    if (!rec || !rec.pc) return;
    var list = rec.pending || [];
    rec.pending = [];
    list.forEach(function (cand) {
      rec.pc.addIceCandidate(new RTCIceCandidate(cand)).catch(function () {});
    });
  }

  /* the offer goes out as soon as one candidate exists, or after a short wait
     when the browser has none yet: the rest trickle in behind it */
  function localReady(pc, rec) {
    return new Promise(function (resolve) {
      var done = false;
      function finish() {
        if (done) return;
        done = true;
        clearTimeout(timer);
        resolve(pc.localDescription);
      }
      var timer = setTimeout(finish, GATHER_MS);
      if (rec && rec.firstCandidate) {
        rec.firstCandidate.then(finish);
        setTimeout(finish, FIRST_CANDIDATE_MS);
      } else {
        finish();
      }
    });
  }

  function waitGather(pc) {
    return new Promise(function (resolve) {
      if (pc.iceGatheringState === 'complete') { resolve(pc.localDescription); return; }
      var done = false;
      var timer = null;
      function finish() {
        if (done) return;
        done = true;
        clearTimeout(timer);
        try { pc.removeEventListener('icegatheringstatechange', check); } catch (e) {}
        resolve(pc.localDescription);
      }
      function check() { if (pc.iceGatheringState === 'complete') finish(); }
      try { pc.addEventListener('icegatheringstatechange', check); } catch (e) {}
      timer = setTimeout(finish, GATHER_MS);
    });
  }

  function createOffer(peerUid, peerName, opts) {
    /* A private call has two members. Anything that used to reach for the
       owner as a third listener left a peer connection nobody ever answered,
       so a leg is only opened to somebody who is actually in the call. */
    var inCall = (S.call && (S.call.members || []).indexOf(peerUid) !== -1)
      || (S.observeMembers || []).indexOf(peerUid) !== -1
      || peerUid === S.peerUid;
    if (!inCall) return Promise.resolve();
    opts = opts || {};
    var leg = legKey(myUid(), peerUid);
    var rec = newPC(leg, { uids: [myUid(), peerUid], names: [myName(), peerName], watch: !!opts.watch });
    var pc = rec.pc;
    if (opts.watch) {
      pc.addTransceiver('audio', { direction: 'recvonly' });
      if (opts.video) pc.addTransceiver('video', { direction: 'recvonly' });
    } else {
      addLocalTracks(pc);
    }
    preferVP9(pc);
    return pc.createOffer().then(function (offer) {
      return pc.setLocalDescription(offer);
    }).then(function () {
      return localReady(pc, rec);
    }).then(function () {
      var sdp = pc.localDescription;
      if (!sdp) throw new Error('Could not start the call.');
      return backend().addSignal(S.callId, {
        leg: leg,
        kind: 'offer',
        uids: [myUid(), peerUid],
        names: [myName(), peerName],
        watch: !!opts.watch,
        type: sdp.type,
        sdp: sdp.sdp
      });
    });
  }

  /* Two people can offer the same leg at the same moment. The callee accepts,
     the call document turns 'active', its snapshot handler reaches out to the
     other member before the caller's offer has landed — so both sides send an
     offer and then each answers the other's. Each side ends up with a
     connection that is answering an offer nobody is listening to, and ICE never
     completes: every signal arrives and the call sits on "Connecting".
     Perfect negotiation, decided the same way on both sides: the higher uid is
     the polite one. It rolls its own offer back and answers; the other side
     keeps its offer and ignores one that arrives while its offer stands. */
  function politeFor(peerUid) {
    return String(myUid()) > String(peerUid);
  }

  function answerOffer(leg, sig) {
    if (S.role === 'observer' || !S.stream) return Promise.resolve();
    /* a second offer on a leg that is already running (somebody turned their
       camera on) is answered on the same connection: closing it here would
       drop the sound and, worse, look like a lost connection to both sides */
    var live = S.pcs[leg];
    var rec;
    if (live && live.pc && live.pc.signalingState !== 'closed' &&
        (live.pc.signalingState === 'have-local-offer' || live.pc.signalingState === 'have-remote-offer')) {
      /* both sides offered. The impolite side keeps its own offer and drops
         this one; the polite side takes its offer back and answers. */
      if (!politeFor(sig.from)) return Promise.resolve();
      rec = live;
      rec.remoteSet = true;
      var pcRoll = rec.pc;
      return pcRoll.setLocalDescription({ type: 'rollback' })
        .then(function () {
          return pcRoll.setRemoteDescription(new RTCSessionDescription({ type: sig.type, sdp: sig.sdp }));
        })
        .then(function () {
          flushCandidates(rec);
          addLocalTracks(pcRoll, !!sig.watch);
          return pcRoll.createAnswer();
        })
        .then(function (answer) { return pcRoll.setLocalDescription(answer); })
        .then(function () { return localReady(pcRoll, rec); })
        .then(function () {
          var sdp = pcRoll.localDescription;
          if (!sdp) return;
          return backend().addSignal(S.callId, {
            leg: leg, kind: 'answer', replyTo: sig.id, uids: sig.uids, names: sig.names,
            type: sdp.type, sdp: sdp.sdp
          });
        })
        .catch(function (err) { console.warn('[nokveth] could not settle a double offer', err); });
    }
    if (live && live.pc && live.pc.signalingState !== 'closed' && live.pc.remoteDescription) {
      rec = live;
      rec.remoteSet = true;
      var pcLive = rec.pc;
      return pcLive.setRemoteDescription(new RTCSessionDescription({ type: sig.type, sdp: sig.sdp }))
        .then(function () { flushCandidates(rec); addLocalTracks(pcLive, !!sig.watch); return pcLive.createAnswer(); })
        .then(function (answer) { return pcLive.setLocalDescription(answer); })
        .then(function () { return localReady(pcLive, rec); })
        .then(function () {
          var sdp = pcLive.localDescription;
          if (!sdp) return;
          return backend().addSignal(S.callId, {
            leg: leg, kind: 'answer', replyTo: sig.id, uids: sig.uids, names: sig.names,
            type: sdp.type, sdp: sdp.sdp
          });
        })
        .catch(function (err) { console.warn('[nokveth] renegotiation failed', err); });
    }
    closePC(leg);
    rec = newPC(leg, { uids: sig.uids, names: sig.names, watch: !!sig.watch });
    var pc = rec.pc;
    return pc.setRemoteDescription(new RTCSessionDescription({ type: sig.type, sdp: sig.sdp }))
      .then(function () {
        flushCandidates(rec);
        addLocalTracks(pc, !!sig.watch);
        return pc.createAnswer();
      })
      .then(function (answer) { return pc.setLocalDescription(answer); })
      .then(function () { return localReady(pc, rec); })
      .then(function () {
        var sdp = pc.localDescription;
        if (!sdp) return;
        return backend().addSignal(S.callId, {
          leg: leg,
          kind: 'answer',
          replyTo: sig.id,
          uids: sig.uids,
          names: sig.names,
          type: sdp.type,
          sdp: sdp.sdp
        });
      })
      .catch(function (err) { console.warn('[nokveth] could not answer a call leg', err); });
  }

  function handleSignals(list) {
    if (!S.callId || !S.open) return;
    (list || []).forEach(function (sig) {
      if (!sig || !sig.uids || sig.uids.indexOf(myUid()) === -1) return;
      /* a signal is only accepted from one of the two people in its own leg,
         so nobody can speak for somebody else's connection */
      if (!sig.from || sig.uids.indexOf(sig.from) === -1) return;
      var leg = sig.leg || legKey(sig.uids[0], sig.uids[1]);
      var key = leg + '|' + sig.id;

      if (sig.kind === 'offer') {
        if (sig.from === myUid() || S.role === 'observer') return;
        if (S.answered[key]) return;
        S.answered[key] = true;
        answerOffer(leg, sig);
        return;
      }

      if (sig.kind === 'answer') {
        if (sig.from === myUid()) return;
        var rec = S.pcs[leg];
        if (!rec || !rec.pc) return;
        if (rec.applied[sig.id]) return;
        rec.applied[sig.id] = true;
        if (rec.remoteSet) return;
        /* an answer to an offer this side rolled back is not an answer to
           anything: applying it would throw and leave the leg wedged */
        if (rec.pc.signalingState !== 'have-local-offer') return;
        rec.remoteSet = true;
        rec.pc.setRemoteDescription(new RTCSessionDescription({ type: sig.type, sdp: sig.sdp }))
          .then(function () { flushCandidates(rec); })
          .catch(function (err) { console.warn('[nokveth] answer', err); });
        return;
      }

      if (sig.kind === 'candidate') {
        if (sig.from === myUid()) return;
        /* the same signal arrives again on every snapshot: adding it twice
           costs a full round of candidates each time, so each id goes in once */
        var crec = S.pcs[leg];
        if (crec) {
          crec.candSeen = crec.candSeen || {};
          if (crec.candSeen[sig.id]) return;
          crec.candSeen[sig.id] = true;
        }
        takeCandidate(crec, sig);
        return;
      }

      if (sig.kind === 'restart' && sig.from !== myUid()) {
        closePC(leg);
        setStatus('Adding the picture…');
        return;
      }

      if (sig.kind === 'bye' && sig.from !== myUid()) {
        closePC(leg);
        /* one to one: the person on the other side has hung up, so the call is
           over here too instead of a black screen with a running timer */
        if (S.kind === 'direct' && S.role !== 'observer') teardown('The call ended.');
        return;
      }
    });
  }

  function onTrack(leg, ev) {
    var rec = S.pcs[leg];
    if (!rec) return;
    var uid = otherUid(rec);
    if (!uid) return;
    var tile = tileFor(uid, nameOf(rec, uid));
    if (!tile) return;
    if (ev.track.kind === 'video') {
      try {
        ev.track.onunmute = function () { tile.video.classList.add('on'); };
        tile.video.srcObject = new MediaStream([ev.track]);
        tile.video.classList.add('on');
        var p = tile.video.play();
        if (p && p.catch) p.catch(function () {});
      } catch (e) {}
    } else {
      var voice = new MediaStream([ev.track]);
      S.remote[uid] = voice;
      try {
        tile.audio.srcObject = voice;
        tryPlay(tile.audio);
      } catch (e) {}
      tile.hasAudio = true;
      /* the same stream that is played to me is mixed into the recording. A
         remote track can still be muted at this moment, and a source node made
         from a muted track stays silent afterwards in some browsers, so the
         mix is attached again the moment the track really starts. */
      if (S.rec) S.rec.attach(uid, voice);
      ev.track.onunmute = function () {
        if (S.rec) S.rec.attach(uid, S.remote[uid] || voice);
      };
    }
    renderTile(tile);
  }

  /* ---------------------------------------------------------------- watch */

  function watchCall() {
    var unsub = backend().watchCall(S.callId, function (call) {
      if (!call) { if (S.open) teardown('The call ended.'); return; }
      S.call = call;
      S.media = call.media || {};
      Object.keys(S.tiles).forEach(function (uid) { renderFlags(S.tiles[uid]); });
      syncMembers(call);

      if (call.state === 'ended' || call.state === 'declined' || call.state === 'cancelled') {
        var why = call.state === 'declined' ? 'Call declined.' : 'The call ended.';
        if (!S.isAnswered && S.role === 'caller') why = 'The call was not answered.';
        teardown(why);
        return;
      }
      if (call.state === 'active' && S.role === 'caller' && !S.isAnswered) {
        S.isAnswered = true;
        if (!S.connected) setStatus('Connecting…');
      }

      /* the chip follows the call document, so it goes up or down on both
         screens the moment either side starts or stops */
      paintRecChip();
      if (anyRecording()) sayRecordingOnce();
      /* recording begins when there is a call to record: a room call is live
         from the first write, a direct one the moment it is answered. This
         sits after the answer is marked, so the first snapshot of an answered
         call is enough to start it. */
      if (call.state === 'active' && S.isAnswered) startRecording();
    });
    S.unsubs.push(unsub);
  }

  function watchSignals() {
    var unsub = backend().watchSignals(S.callId, handleSignals);
    S.unsubs.push(unsub);
  }

  function publishState() {
    if (!S.callId || S.role === 'observer' || !backend().setMyMedia) return;
    var hasCam = !!(S.stream && S.stream.getVideoTracks().length);
    backend().setMyMedia(S.callId, {
      muted: S.muted, camOff: S.camOff, hasCam: hasCam, rec: !!S.rec
    });
  }

  /* ------------------------------------------------------------- the screen */

  function openScreen(opts) {
    opts = opts || {};
    S.open = true;
    S.ended = false;
    var screen = $('callScreen');
    if (!screen) return;
    screen.hidden = false;
    $('callStage').innerHTML = '';
    $('callStage').setAttribute('data-count', '0');
    $('callSelf').hidden = true;
    S.tiles = {};

    screen.setAttribute('data-call-state', 'live');
    $('callKind').textContent = opts.kind || say(S.mode === 'video' ? 'Video call' : 'Voice call');
    $('callTitle').textContent = opts.title || S.peerName || say('Call');
    resetPip();
    S.connected = false;
    S.startedAt = 0;
    clearInterval(S.clock);
    S.clock = null;

    if (!opts.observer) tileFor(S.peerUid, S.peerName);
    paintRecChip();
    paintBar();
    paintStatus();
    holdWake();
    startStallWatch();
    if (!opts.observer) startStats();
    if (API && API.onCallUI) API.onCallUI(true);
  }

  function paintBar() {
    var ringing = !!(S.incoming && !S.isAnswered);
    var observer = S.role === 'observer';
    var screen = $('callScreen');
    if (screen) screen.setAttribute('data-call-state', ringing ? 'incoming' : 'live');
    $('callAccept').hidden = !ringing;
    $('callDecline').hidden = !ringing;
    $('callMute').hidden = ringing || observer;
    /* the camera stays reachable in a voice call: turning it on there is the
       normal way to move from sound to picture without starting again */
    $('callCam').hidden = ringing || observer;
    $('callHang').hidden = ringing;
    var hangLabel = $('callHangLabel');
    if (hangLabel) hangLabel.textContent = say((observer || S.kind === 'room') ? 'Leave' : 'End');
    $('callVideoToggle').hidden = !observer;
    var watchLabel = $('callVideoToggleLabel');
    if (observer && watchLabel) watchLabel.textContent = say(S.watchVideo ? 'Audio only' : 'Watch video');
    /* adding a person only makes sense in a call that is already running, and
       never in the room call, where anybody can walk in anyway */
    var add = $('callAdd');
    if (add) add.hidden = observer || ringing || S.kind !== 'direct' || !S.isAnswered;
    /* sharing a screen only makes sense where a picture is already going out */
    var share = $('callShare');
    if (share) {
      /* reachable in any live call: a call that started on sound can still
         share a screen once the camera is on, and saying that beats a button
         that is not there at all */
      share.hidden = observer || ringing;
      paintShareLabel();
    }
    paintSpeaker();
    paintToggles();
  }

  function paintSpeaker() {
    var btn = $('callSpeaker');
    if (!btn) return;
    var can = ('setSinkId' in HTMLMediaElement.prototype)
      && !!(navigator.mediaDevices && navigator.mediaDevices.enumerateDevices);
    btn.hidden = !can || S.role === 'observer' || !!(S.incoming && !S.isAnswered);
  }

  function paintToggles() {
    var mute = $('callMute');
    if (mute) {
      mute.classList.toggle('off', !!S.muted);
      var muteWord = say(S.muted ? 'Unmute' : 'Mute');
      mute.setAttribute('aria-label', muteWord);
      mute.setAttribute('aria-pressed', S.muted ? 'true' : 'false');
      mute.title = muteWord;
      var muteLabel = $('callMuteLabel');
      if (muteLabel) muteLabel.textContent = muteWord;
    }
    var cam = $('callCam');
    if (cam) {
      cam.classList.toggle('off', !!S.camOff);
      var camTip = say(S.camOff ? 'Turn the camera on' : 'Turn the camera off');
      cam.setAttribute('aria-label', camTip);
      cam.setAttribute('aria-pressed', S.camOff ? 'true' : 'false');
      cam.title = camTip;
      var camLabel = $('callCamLabel');
      if (camLabel) camLabel.textContent = say(S.camOff ? 'Camera on' : 'Camera off');
    }
    var badge = $('callSelfBadge');
    if (badge) {
      badge.hidden = !(S.muted || S.camOff);
      badge.textContent = S.muted && S.camOff ? 'mic and camera off' : (S.muted ? 'mic off' : 'camera off');
    }
    var sound = $('callSound');
    if (sound) sound.hidden = !S.soundBlocked;
  }

  function setStatus(text) { S.status = text; paintStatus(); }

  function paintStatus() {
    var el = $('callStatus');
    if (!el) return;
    var screen = $('callScreen');
    if (screen) screen.setAttribute('data-connected', (S.connected && S.startedAt) ? 'true' : 'false');
    if (S.connected && S.startedAt) {
      el.textContent = (S.role === 'observer' ? 'Listening · ' : 'Connected · ') + clockText();
    } else {
      el.textContent = S.status || '';
    }
  }

  function clockText() {
    var total = Math.max(0, Math.round((Date.now() - S.startedAt) / 1000));
    return Math.floor(total / 60) + ':' + String(total % 60).padStart(2, '0');
  }

  function startClock() {
    clearInterval(S.clock);
    S.clock = setInterval(paintStatus, 1000);
    paintStatus();
  }

  function tileFor(uid, name) {
    if (!uid) return null;
    if (S.tiles[uid]) return S.tiles[uid];
    var stage = $('callStage');
    if (!stage) return null;
    var root = document.createElement('div');
    root.className = 'call-tile';
    root.innerHTML =
      '<video class="call-remote-video" playsinline autoplay></video>' +
      '<audio class="call-remote-audio" autoplay></audio>' +
      '<div class="call-tile-face"><span class="call-avatar">' + esc(initials(name)) + '</span>' +
      '<span class="call-tile-hint">' + esc(name || 'Someone') + '</span></div>' +
      '<div class="call-tile-bar"><span class="call-tile-name">' + esc(name || 'Someone') + '</span>' +
      '<span class="call-flags"></span></div>';
    stage.appendChild(root);
    var tile = {
      uid: uid,
      name: name || '',
      root: root,
      video: root.querySelector('.call-remote-video'),
      audio: root.querySelector('.call-remote-audio'),
      flags: root.querySelector('.call-flags'),
      hasAudio: false
    };
    S.tiles[uid] = tile;
    stage.setAttribute('data-count', String(Object.keys(S.tiles).length));
    renderTile(tile);
    return tile;
  }

  function renderTile(tile) { renderFlags(tile); }

  function renderFlags(tile) {
    if (!tile || !tile.flags) return;
    var row = S.media[tile.uid] || {};
    var html = '';
    if (row.muted) html += '<span class="call-flag" title="Microphone off" aria-label="Microphone off">' + MARK.micOff + '</span>';
    if (row.hasCam && row.camOff) html += '<span class="call-flag" title="Camera off" aria-label="Camera off">' + MARK.camOff + '</span>';
    if (tile.flags.innerHTML !== html) tile.flags.innerHTML = html;
    /* a tile whose camera is off shows the face again, so the screen is never
       an unexplained black rectangle */
    if (tile.root) tile.root.classList.toggle('no-video', !!(row.hasCam && row.camOff));
  }

  /* ---- my own picture, movable ------------------------------------------
     In a video call the small tile of me sits in a corner; dragging it moves
     it anywhere that stays on the screen, and the corner is remembered for
     the rest of the call. */
  var PIP = { dragged: false };

  function resetPip() {
    PIP.dragged = false;
    var el = $('callSelf');
    if (!el) return;
    el.style.removeProperty('left');
    el.style.removeProperty('top');
    el.style.removeProperty('right');
    el.style.removeProperty('bottom');
    el.classList.remove('dragging');
  }

  function clampPip(el, x, y) {
    var r = el.getBoundingClientRect();
    var pad = 12;
    var bar = $('callBar');
    var barH = bar ? bar.getBoundingClientRect().height : 96;
    var maxX = window.innerWidth - r.width - pad;
    var maxY = window.innerHeight - r.height - pad - barH;
    return {
      x: Math.min(Math.max(pad, x), Math.max(pad, maxX)),
      y: Math.min(Math.max(pad, y), Math.max(pad, maxY))
    };
  }

  function wirePip() {
    var el = $('callSelf');
    if (!el || el.__pipWired) return;
    el.__pipWired = true;
    var start = null;
    el.addEventListener('pointerdown', function (ev) {
      if (!S.open || el.hidden) return;
      var r = el.getBoundingClientRect();
      start = { id: ev.pointerId, px: ev.clientX, py: ev.clientY, x: r.left, y: r.top, moved: false };
      try { el.setPointerCapture(ev.pointerId); } catch (e) {}
      el.classList.add('dragging');
      ev.preventDefault();
    });
    el.addEventListener('pointermove', function (ev) {
      if (!start) return;
      var dx = ev.clientX - start.px;
      var dy = ev.clientY - start.py;
      if (!start.moved && Math.abs(dx) + Math.abs(dy) < 4) return;
      start.moved = true;
      var p = clampPip(el, start.x + dx, start.y + dy);
      el.style.left = p.x + 'px';
      el.style.top = p.y + 'px';
      el.style.right = 'auto';
      el.style.bottom = 'auto';
      PIP.dragged = true;
    });
    var end = function (ev) {
      if (!start) return;
      start = null;
      el.classList.remove('dragging');
      try { el.releasePointerCapture(ev.pointerId); } catch (e) {}
    };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
    window.addEventListener('resize', function () {
      if (!PIP.dragged || !S.open) return;
      var r = el.getBoundingClientRect();
      var p = clampPip(el, r.left, r.top);
      el.style.left = p.x + 'px';
      el.style.top = p.y + 'px';
    });
  }

  function localPreview(stream) {
    var wrap = $('callSelf');
    var video = $('callSelfVideo');
    if (!wrap || !video) return;
    /* a voice call has no picture of me to show: the small tile belongs to a
       video call, and in a voice call it was a black square labelled
       "camera off" for no reason */
    wrap.hidden = S.mode !== 'video';
    try {
      video.srcObject = stream;
      var p = video.play();
      if (p && p.catch) p.catch(function () {});
    } catch (e) {}
    video.classList.toggle('off', !!S.camOff);
    paintToggles();
  }

  function tryPlay(el) {
    if (!el) return;
    var p = el.play();
    if (p && p.catch) {
      p.catch(function () {
        S.soundBlocked = true;
        paintToggles();
      });
    }
  }

  function playEverything() {
    Object.keys(S.tiles).forEach(function (uid) {
      var tile = S.tiles[uid];
      if (!tile || !tile.audio || !tile.audio.srcObject) return;
      var p = tile.audio.play();
      if (p && p.catch) p.catch(function () {});
    });
    S.soundBlocked = false;
    paintToggles();
  }

  /* --------------------------------------------------------------- controls */

  function toggleMute() {
    if (!S.stream) return;
    S.muted = !S.muted;
    S.stream.getAudioTracks().forEach(function (t) { t.enabled = !S.muted; });
    paintToggles();
    publishState();
  }

  /* how many people are publishing a picture right now, me included */
  function videoPublishers() {
    var media = S.media || {};
    return Object.keys(media).filter(function (uid) {
      var row = media[uid] || {};
      return row.hasCam && !row.camOff;
    }).length;
  }

  function toggleCam() {
    if (!S.stream) return;
    /* no picture track yet: this call started on sound, so one is asked for
       now and the offer carries it to the other side */
    if (!S.stream.getVideoTracks().length) return turnCameraOn();
    if (S.kind === 'room' && S.camOff) {
      var members = (S.call && S.call.members) || [];
      if (members.length > AUDIO_ONLY_ABOVE) {
        return toast(ar() ? 'صوت بس — ' + members.length + ' واحد كتير على الفيديو هنا.'
          : 'Sound only - ' + members.length + ' people is too many for video here.');
      }
      if (videoPublishers() >= MAX_VIDEO) {
        return toast(ar() ? 'الفيديو كامل — ' + MAX_VIDEO + ' كاميرات في نفس الوقت. إنت على الصوت.'
          : 'Video is full - ' + MAX_VIDEO + ' cameras at a time. You are on sound.');
      }
    }
    S.camOff = !S.camOff;
    S.stream.getVideoTracks().forEach(function (t) { t.enabled = !S.camOff; });
    var video = $('callSelfVideo');
    if (video) video.classList.toggle('off', !!S.camOff);
    paintToggles();
    publishState();
  }

  /* the same connection, a new offer: the picture joins a call that is
     already carrying the sound */
  function renegotiate(rec, peerUid) {
    var leg = legKey(myUid(), peerUid);
    var uids = (rec.uids || []).slice();
    var names = (rec.names || []).slice();
    /* The leg is rebuilt rather than renegotiated: a fresh connection is the
       path every call already proves works, and renegotiating in place is
       where glare eats the picture. Both sides drop the old leg on the same
       signal, so nobody sees a lost connection. */
    closePC(leg);
    try {
      backend().addSignal(S.callId, { leg: leg, kind: 'restart', uids: uids, names: names });
    } catch (e) {}
    return createOffer(peerUid, S.peerName, {}).catch(function (err) {
      console.warn('[nokveth] could not add the picture', err);
      toast('The camera could not be added to this call.');
    });
  }

  function turnCameraOn() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      return toast('This browser cannot open a camera.');
    }
    setStatus('Starting the camera…');
    navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' }, audio: false })
      .then(function (stream) {
        var track = stream.getVideoTracks()[0];
        if (!track) throw new Error('no camera');
        try { S.stream.addTrack(track); } catch (e) {}
        S.camOff = false;
        S.mode = 'video';
        localPreview(S.stream);
        paintToggles();
        publishState();
        /* a fresh offer on the same conversation: the picture joins the call
           that is already running instead of starting a new one */
        var peers = Object.keys(S.pcs).map(function (leg) { return S.pcs[leg]; })
          .filter(function (rec) { return rec && !rec.watch; });
        if (!peers.length) return;
        var other = otherUid(peers[0]);
        if (!other) return;
        setStatus('Adding the picture…');
        return renegotiate(peers[0], other);
      })
      .catch(function (err) {
        S.camOff = true;
        paintToggles();
        toast(mediaError(err));
        setStatus('');
      });
  }

  function toggleSpeaker() {
    if (!('setSinkId' in HTMLMediaElement.prototype)) {
      toast('This browser picks the speaker itself.');
      return;
    }
    if (!navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) return;
    navigator.mediaDevices.enumerateDevices().then(function (list) {
      var outs = list.filter(function (d) { return d.kind === 'audiooutput'; });
      if (!outs.length) { toast('No other speaker found.'); return; }
      var i = 0;
      for (var k = 0; k < outs.length; k++) {
        if (outs[k].deviceId === S.speaker) { i = (k + 1) % outs.length; break; }
      }
      var pick = outs[i];
      S.speaker = pick.deviceId;
      Object.keys(S.tiles).forEach(function (uid) {
        var tile = S.tiles[uid];
        if (tile && tile.audio && tile.audio.setSinkId) {
          tile.audio.setSinkId(pick.deviceId).catch(function () {});
        }
      });
      toast('Sound: ' + (escCall(pick.label) || 'default output'));
    }).catch(function () { toast('This browser will not switch the speaker.'); });
  }

  function toggleWatchVideo() {
    if (S.role !== 'observer') return;
    S.watchVideo = !S.watchVideo;
    $('callVideoToggle').textContent = S.watchVideo ? 'Audio only' : 'Watch video';
    restartObserver();
  }

  function sayGoodbye() {
    if (!S.callId) return;
    Object.keys(S.pcs).forEach(function (leg) {
      var rec = S.pcs[leg];
      try {
        backend().addSignal(S.callId, { leg: leg, kind: 'bye', uids: rec.uids, names: rec.names });
      } catch (e) {}
    });
  }

  /* my own legs go with me, so a finished call leaves nothing behind */
  function cleanMySignals() {
    if (!S.callId || !backend().clearSignals) return;
    try { backend().clearSignals(S.callId); } catch (e) {}
  }

  function hangup() {
    if (S.incoming && !S.isAnswered) { declineIncoming(); return; }
    var callId = S.callId;
    var role = S.role;
    sayGoodbye();
    if (callId && role !== 'observer') {
      if (S.kind === 'room') {
        /* the button leaves the call; it does not close it on everybody. The
           call is over only when nobody is left to talk to, and one person
           staying alone is over too. */
        var members = (S.call && S.call.members) || [];
        var staying = members.filter(function (u) { return u !== myUid(); });
        var ended = staying.length <= 1
          ? backend().updateCall(callId, { state: 'ended', endedAt: Date.now(), endedBy: myName() })
          : Promise.resolve();
        /* two writes, not one: firestore.rules allows either a state change by
           a member or a members-only change, never both together, and the
           state change has to happen while I am still a member */
        Promise.resolve(ended).catch(function () {}).then(function () {
          try { backend().leaveCall(callId); } catch (e) {}
        });
      } else {
        /* a direct call is two people: one leaving is the call over */
        try { backend().updateCall(callId, { state: 'ended', endedAt: Date.now(), endedBy: myName() }); } catch (e) {}
      }
    }
    cleanMySignals();
    teardown('');
  }

  /* ------------------------------------------------------------------- ring */

  function startRing() {
    stopRing();
    if (API && API.beep) API.beep();
    S.ring = setInterval(function () { if (API && API.beep) API.beep(); }, 2200);
    S.ringTimer = setTimeout(function () {
      if (S.incoming && !S.isAnswered) declineIncoming();
    }, RING_MS);
  }

  function stopRing() {
    clearInterval(S.ring);
    clearTimeout(S.ringTimer);
    S.ring = null;
    S.ringTimer = null;
  }

  /* ---------------------------------------------------------------- teardown */

  /* ---- what the call is actually doing ---------------------------------
   * getStats is the only honest answer to "is this a good picture": it
   * reports the bitrate the encoder really sent and the size the decoder
   * really got, so the chip on screen shows measured numbers.
   */
  function startStats() {
    if (S.statsTimer) return;
    S.statsTimer = setInterval(function () {
      var leg = Object.keys(S.pcs)[0];
      var rec = leg && S.pcs[leg];
      if (!rec || !rec.pc || !rec.pc.getStats) return;
      rec.pc.getStats(null).then(function (report) {
        var out = { kbps: 0, w: 0, h: 0, rtt: 0, codec: '' };
        report.forEach(function (st) {
          if (st.type === 'outbound-rtp' && st.kind === 'video') {
            if (st.frameWidth) { out.w = st.frameWidth; out.h = st.frameHeight; }
            if (st.codecId && report.get) {
              var c = report.get(st.codecId);
              if (c && c.mimeType) out.codec = String(c.mimeType).replace('video/', '');
            }
            out._bytes = st.bytesSent;
            out._ts = st.timestamp;
          }
          if (st.type === 'inbound-rtp' && st.kind === 'video' && !out.w && st.frameWidth) {
            out.w = st.frameWidth; out.h = st.frameHeight;
            out._bytes = st.bytesReceived; out._ts = st.timestamp;
          }
          if (st.type === 'candidate-pair' && st.state === 'succeeded' && st.currentRoundTripTime) {
            out.rtt = Math.round(st.currentRoundTripTime * 1000);
          }
        });
        var prev = S.net || {};
        if (out._bytes !== undefined && prev.bytes !== undefined && prev.ts) {
          var dt = (out._ts - prev.ts) / 1000;
          if (dt > 0.2) out.kbps = Math.max(0, Math.round(((out._bytes - prev.bytes) * 8) / dt / 1000));
        }
        S.net = { bytes: out._bytes, ts: out._ts, kbps: out.kbps || prev.kbps || 0,
          w: out.w || prev.w || 0, h: out.h || prev.h || 0, rtt: out.rtt || prev.rtt || 0,
          codec: out.codec || prev.codec || '' };
        paintQuality();
      }).catch(function () {});
    }, 2000);
  }

  function stopStats() {
    clearInterval(S.statsTimer);
    S.statsTimer = null;
    S.net = null;
    var chip = $('callQuality');
    if (chip) chip.remove();
  }

  function paintQuality() {
    var stage = $('callStage');
    if (!stage || !S.open || S.role === 'observer') return;
    var n = S.net;
    if (!n || !n.w) return;
    var chip = $('callQuality');
    if (!chip) {
      chip = document.createElement('div');
      chip.id = 'callQuality';
      chip.className = 'call-quality';
      stage.appendChild(chip);
    }
    var parts = [n.h + 'p'];
    if (n.kbps) parts.push((n.kbps / 1000).toFixed(1) + ' Mbps');
    if (n.codec) parts.push(n.codec.toUpperCase());
    chip.textContent = parts.join(' · ');
    chip.setAttribute('data-net', n.kbps >= 800 ? 'good' : n.kbps >= 300 ? 'ok' : 'weak');
  }

  /* ---- the screen staying awake ----------------------------------------
   * A call on a phone dies when the screen sleeps, and the wake lock is the
   * only way a page may ask for it. It is released by the browser whenever
   * the tab goes to the background, so it is asked for again on return.
   */
  function holdWake() {
    if (!navigator.wakeLock || S.wake) return;
    navigator.wakeLock.request('screen').then(function (lock) {
      S.wake = lock;
      lock.addEventListener('release', function () { S.wake = null; });
    }).catch(function () {});
  }

  function releaseWake() {
    if (S.wake) { try { S.wake.release(); } catch (e) {} S.wake = null; }
  }

  /* ---- front and back camera -------------------------------------------
   * Replacing the track keeps the call up: no new offer, no renegotiation,
   * the other side simply starts receiving the other lens.
   */
  function flipCamera() {
    if (!S.open || !S.stream || S.role === 'observer') return Promise.resolve(false);
    var next = (S.facing || 'user') === 'user' ? 'environment' : 'user';
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return Promise.resolve(false);
    return navigator.mediaDevices.getUserMedia({
      video: { facingMode: { exact: next }, width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 30 } },
      audio: false
    }).then(function (stream) {
      var track = stream.getVideoTracks()[0];
      if (!track) return false;
      S.facing = next;
      S.stream.getVideoTracks().forEach(function (old) { try { old.stop(); } catch (e) {} S.stream.removeTrack(old); });
      S.stream.addTrack(track);
      Object.keys(S.pcs).forEach(function (leg) {
        var rec = S.pcs[leg];
        try {
          rec.pc.getSenders().forEach(function (sender) {
            if (sender.track && sender.track.kind === 'video') {
              sender.replaceTrack(track);
              tuneSender(sender);
            }
          });
        } catch (e) {}
      });
      var self = $('callSelfVideo');
      if (self) { self.srcObject = S.stream; self.play && self.play().catch(function () {}); }
      return true;
    }).catch(function (err) {
      toast(mediaError(err));
      return false;
    });
  }

  /* ---- the screen instead of the camera --------------------------------
   * The screen goes into the same video slot the camera was using, so the
   * other side keeps one picture and nothing is renegotiated. The camera is
   * asked for again the moment sharing stops, and a share the person ends
   * from the browser's own bar brings the camera back by itself.
   */
  function shareScreen() {
    if (!S.open || S.role === 'observer') return Promise.resolve(false);
    if (S.share) return stopShare();
    var md = navigator.mediaDevices;
    if (!md || !md.getDisplayMedia) {
      toast('This browser cannot share the screen.');
      return Promise.resolve(false);
    }
    return md.getDisplayMedia({ video: { frameRate: { ideal: 15, max: 20 } }, audio: false })
      .then(function (stream) {
        var track = stream.getVideoTracks()[0];
        if (!track) return false;
        S.share = stream;
        S.wasVoice = !(S.stream && S.stream.getVideoTracks().length);
        if (S.stream) {
          S.stream.getVideoTracks().forEach(function (t) {
            try { t.stop(); } catch (e) {}
            try { S.stream.removeTrack(t); } catch (e) {}
          });
          S.stream.addTrack(track);
        }
        /* a call already sending a picture just swaps the track; a voice call
           has no picture slot at all, so the screen is added as one and the leg
           is rebuilt — the same path turning the camera on uses */
        var swapped = swapVideoTrack(track);
        if (!swapped) {
          var peers = Object.keys(S.pcs).map(function (leg) { return S.pcs[leg]; })
            .filter(function (rec) { return rec && rec.pc && !rec.watch; });
          peers.forEach(function (rec) {
            try { rec.pc.addTrack(track, S.stream); } catch (e) {}
          });
          if (peers.length) {
            S.mode = 'video';
            setStatus('Adding the picture…');
            peers.forEach(function (rec) {
              var other = otherUid(rec);
              if (other) renegotiate(rec, other);
            });
          }
        }
        localPreview(S.stream);
        paintBar();
        track.addEventListener('ended', function () { if (S.share) stopShare(); });
        paintShareLabel();
        toast('Your screen is on the call now.');
        return true;
      })
      .catch(function (err) {
        /* the person closing the picker is not a failure worth a sentence */
        if (err && err.name === 'NotAllowedError') return false;
        toast(mediaError(err));
        return false;
      });
  }

  function stopShare() {
    if (!S.share) return Promise.resolve(false);
    S.share.getTracks().forEach(function (t) { try { t.stop(); } catch (e) {} });
    S.share = null;
    /* the call was sound only before the share: it goes back to being sound
       only, instead of asking for a camera nobody turned on */
    if (S.wasVoice) {
      S.wasVoice = false;
      S.mode = 'audio';
      if (S.stream) {
        S.stream.getVideoTracks().forEach(function (t) {
          try { t.stop(); } catch (e) {}
          try { S.stream.removeTrack(t); } catch (e) {}
        });
      }
      Object.keys(S.pcs).forEach(function (leg) {
        try {
          S.pcs[leg].pc.getSenders().forEach(function (sender) {
            if (sender.track && sender.track.kind === 'video') sender.replaceTrack(null);
          });
        } catch (e) {}
      });
      paintShareLabel();
      paintBar();
      return Promise.resolve(true);
    }
    var md = navigator.mediaDevices;
    if (!md || !md.getUserMedia) { paintShareLabel(); return Promise.resolve(false); }
    return md.getUserMedia({
      video: { width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 30, max: 30 }, facingMode: S.facing || 'user' },
      audio: false
    }).then(function (stream) {
      var track = stream.getVideoTracks()[0];
      if (!track) { paintShareLabel(); return false; }
      if (S.stream) {
        S.stream.getVideoTracks().forEach(function (t) {
          try { t.stop(); } catch (e) {}
          try { S.stream.removeTrack(t); } catch (e) {}
        });
        S.stream.addTrack(track);
      }
      swapVideoTrack(track);
      paintShareLabel();
      return true;
    }).catch(function (err) {
      paintShareLabel();
      /* a call that had no picture before the share keeps none after it: the
         senders get null so nobody is left looking at a frozen last frame */
      if (S.wasVoice) {
        Object.keys(S.pcs).forEach(function (leg) {
          try {
            S.pcs[leg].pc.getSenders().forEach(function (sender) {
              if (sender.track && sender.track.kind === 'video') sender.replaceTrack(null);
            });
          } catch (e) {}
        });
      }
      toast(mediaError(err));
      return false;
    });
  }

  function swapVideoTrack(track) {
    var swapped = false;
    Object.keys(S.pcs).forEach(function (leg) {
      var rec = S.pcs[leg];
      try {
        rec.pc.getSenders().forEach(function (sender) {
          if (sender.track && sender.track.kind === 'video') {
            sender.replaceTrack(track);
            tuneSender(sender);
            swapped = true;
          }
        });
      } catch (e) {}
    });
    var self = $('callSelfVideo');
    if (self && S.stream) { self.srcObject = S.stream; if (self.play) self.play().catch(function () {}); }
    return swapped;
  }

  function paintShareLabel() {
    var btn = $('callShare');
    var label = $('callShareLabel');
    if (label) label.textContent = say(S.share ? 'Stop sharing' : 'Share');
    if (btn) btn.setAttribute('aria-pressed', S.share ? 'true' : 'false');
  }

  /* ---- a call that will not connect ------------------------------------
   * new and checking are the states where nothing has failed yet: the two
   * browsers are still trying. When they stay there, the honest thing is to
   * say so, name the likely cause, and leave the choice to the person: the
   * call is never ended for them.
   */
  function stallState() {
    var live = 0, up = false;
    Object.keys(S.pcs).forEach(function (leg) {
      var rec = S.pcs[leg];
      if (!rec || !rec.pc) return;
      live++;
      var st = rec.pc.connectionState || rec.pc.iceConnectionState;
      if (st === 'connected' || st === 'completed') up = true;
    });
    return { live: live, up: up };
  }

  function startStallWatch() {
    if (S.stallTimer) return;
    S.stallAt = Date.now();
    S.stallTimer = setInterval(checkStall, 1000);
  }

  function stopStallWatch() {
    clearInterval(S.stallTimer);
    S.stallTimer = null;
    hideStall();
  }

  function checkStall() {
    if (!S.open || S.ended) { stopStallWatch(); return; }
    var now = stallState();
    if (now.up) { hideStall(); return; }
    if (!now.live) return;
    if (Date.now() - S.stallAt < STALL_MS) return;
    showStall();
  }

  function hideStall() {
    var box = $('callStall');
    if (box && box.parentNode) box.parentNode.removeChild(box);
  }

  function showStall() {
    var stage = $('callStage');
    if (!stage || $('callStall') || S.role === 'observer') return;
    var box = document.createElement('div');
    box.id = 'callStall';
    box.setAttribute('role', 'status');
    box.style.cssText = 'position:absolute;inset-inline:12px;bottom:12px;z-index:5;display:flex;' +
      'flex-wrap:wrap;align-items:center;gap:8px;padding:11px 13px;border-radius:14px;' +
      'background:rgba(10,12,18,.94);border:1px solid rgba(248,113,113,.45);color:#f4f4f7;' +
      'font-size:12.5px;line-height:1.55;text-align:start;';

    var text = document.createElement('span');
    text.style.cssText = 'flex:1 1 160px;min-width:0;';
    text.textContent = ar()
      ? 'الاتصال مش قادر يقوم. الشبكة هنا غالبًا بتمنع الاتصال المباشر بين الجهازين — محتاج سيرفر وسيط (TURN) أو شبكة تانية.'
      : 'The connection is not coming up. This network is probably blocking a direct call between the two devices — it needs a relay (TURN) or another network.';
    box.appendChild(text);

    var again = document.createElement('button');
    again.type = 'button';
    again.textContent = ar() ? 'جرّب تاني' : 'Try again';
    again.style.cssText = 'padding:7px 12px;border-radius:9px;border:1px solid rgba(255,255,255,.18);' +
      'background:transparent;color:inherit;font:inherit;font-size:12px;font-weight:650;cursor:pointer;';
    again.addEventListener('click', function () { retryConnection(); });
    box.appendChild(again);

    var close = document.createElement('button');
    close.type = 'button';
    close.textContent = ar() ? 'اقفل' : 'Close';
    close.style.cssText = 'padding:7px 12px;border-radius:9px;border:0;background:var(--accent,#e11d2e);' +
      'color:#fff;font:inherit;font-size:12px;font-weight:650;cursor:pointer;';
    close.addEventListener('click', function () { hangup(); });
    box.appendChild(close);

    stage.appendChild(box);
  }

  /* try again rebuilds the legs: the same path turning the camera on uses, so
     there is one way a connection is made, not two */
  function retryConnection() {
    hideStall();
    S.stallAt = Date.now();
    var peers = Object.keys(S.pcs).map(function (leg) { return S.pcs[leg]; })
      .filter(function (rec) { return rec && rec.pc && !rec.watch; });
    if (!peers.length) {
      toast(ar() ? 'لسه مفيش حد في المكالمة.' : 'Nobody is on the call yet.');
      return;
    }
    setStatus(ar() ? 'بيحاول تاني…' : 'Trying again…');
    peers.forEach(function (rec) {
      var other = otherUid(rec);
      if (other) renegotiate(rec, other);
    });
  }

  /* ------------------------------------------------------------ recording
   * Every person in a call records their own side of it: the microphone in
   * front of them and every other voice they hear, mixed by the browser into
   * one file. There is no server in the middle of a call, so this is the only
   * place both sides exist together.
   *
   * It is never silent. The moment a recording starts, this side writes a
   * `rec` mark into its own media row on the call document, and every screen
   * draws the REC chip from those marks: both people see it for as long as
   * either of them is recording, including when the other person is the one
   * recording. The owner listening in (role 'observer') records nothing at
   * all: his legs are invisible to the people in the call, so a recording
   * there could not be shown to them.
   */
  function recorderLib() { return global.NokvethRecorder || null; }

  function canRecord() {
    var lib = recorderLib();
    return !!(lib && lib.supported && lib.supported());
  }

  function startRecording() {
    if (S.rec || S.recDone || S.role === 'observer' || !S.open) return;
    if (!S.callId || !canRecord()) return;
    var session = null;
    try {
      session = recorderLib().begin({ callId: S.callId });
    } catch (e) {
      session = null;
    }
    if (!session) return;
    S.rec = session;
    S.recMeta = {
      callId: S.callId,
      kind: S.kind,
      mode: S.mode,
      startedAt: Date.now(),
      members: ((S.call && S.call.members) || []).slice(),
      names: ((S.call && S.call.names) || []).slice()
    };
    if (S.stream) session.attach('me', S.stream);
    Object.keys(S.remote).forEach(function (uid) { session.attach(uid, S.remote[uid]); });
    publishState();
    paintRecChip();
    sayRecordingOnce();
  }

  /* said out loud, once per call, so nobody has to notice a small chip */
  function sayRecordingOnce() {
    if (S.recSaid) return;
    S.recSaid = true;
    toast('This call is being recorded. You both see REC while it records.');
  }

  function stopRecording() {
    var session = S.rec;
    if (!session) return;
    S.rec = null;
    /* one recording per call: when the hour is up, or the file got too big,
       it stops and is kept. The call carrying on does not start a second one. */
    S.recDone = true;
    var meta = S.recMeta || {};
    S.recMeta = null;
    var call = S.call;
    if (call) {
      if (call.members && call.members.length) meta.members = call.members.slice();
      if (call.names && call.names.length) meta.names = call.names.slice();
      meta.mode = call.mode || meta.mode;
      meta.kind = call.kind === 'room' ? 'room' : 'direct';
    }
    /* the mark comes off before the file is built: the chip goes away on both
       screens the moment recording stops, not when the upload finishes */
    publishState();
    paintRecChip();
    var job = null;
    try {
      job = session.stop('ended');
    } catch (e) {
      job = null;
    }
    if (!job || !job.then) return;
    job.then(function (out) {
      var lib = recorderLib();
      if (!out || !out.blob || !out.bytes) return;
      if (lib && out.bytes < lib.silence) return;
      saveRecording(meta, out);
    }).catch(function () {});
  }

  /* the file goes to Cloudinary, the row the owner reads goes to Firestore.
     A call that never reached either is only a lost recording, never a broken
     screen: every failure here is swallowed. */
  function saveRecording(meta, out) {
    var be = backend();
    if (!be || !be.uploadCallRecording || !be.saveCallRecording) return;
    var name = 'call-' + String(meta.callId || 'call').slice(0, 24) + '-' + Date.now() +
      (out.ext || '.webm');
    var file = out.blob;
    try {
      file = new File([out.blob], name, { type: out.mime || 'audio/webm' });
    } catch (e) {
      /* an older browser without the File constructor: the Blob still carries
         the type, and Cloudinary reads the bytes */
      file = out.blob;
    }
    be.uploadCallRecording(file).then(function (up) {
      return be.saveCallRecording({
        callId: meta.callId || '',
        kind: meta.kind === 'room' ? 'room' : 'direct',
        mode: meta.mode === 'video' ? 'video' : 'audio',
        members: meta.members || [],
        names: meta.names || [],
        startedAt: meta.startedAt || 0,
        endedAt: Date.now(),
        duration: Math.round(out.ms || 0),
        bytes: out.bytes || 0,
        mime: out.mime || '',
        url: (up && up.url) || '',
        publicId: (up && up.publicId) || '',
        capped: !!out.capped
      });
    }).catch(function () {});
  }

  /* the chip is drawn from the call document, so it says the truth on both
     screens: mine while I record, and the other side's while they do */
  function anyRecording() {
    if (S.rec) return true;
    var media = S.media || {};
    return Object.keys(media).some(function (uid) {
      return !!(media[uid] && media[uid].rec === true);
    });
  }

  function paintRecChip() {
    var chip = $('callRec');
    if (!chip) return;
    var on = !!(S.open && anyRecording());
    chip.hidden = !on;
    chip.classList.toggle('on', on);
  }

  function teardown(message) {
    if (S.ended) return;
    S.ended = true;
    stopRecording();
    stopRing();
    stopStallWatch();
    stopStats();
    releaseWake();
    clearInterval(S.clock);
    S.clock = null;

    closeAllPCs();
    if (S.share) {
      S.share.getTracks().forEach(function (t) { try { t.stop(); } catch (e) {} });
      S.share = null;
    }
    if (S.stream) {
      S.stream.getTracks().forEach(function (t) { try { t.stop(); } catch (e) {} });
    }
    S.stream = null;

    S.unsubs.forEach(function (u) { try { u(); } catch (e) {} });
    S.unsubs = [];

    S.open = false;
    S.callId = '';
    S.call = null;
    S.role = '';
    S.mode = 'audio';
    S.peerUid = '';
    S.peerName = '';
    S.incoming = null;
    S.isAnswered = false;
    S.connected = false;
    S.startedAt = 0;
    S.muted = false;
    S.camOff = false;
    S.soundBlocked = false;
    S.status = '';
    S.media = {};
    S.answered = {};
    S.observeMembers = null;
    S.observeNames = null;
    S.speaker = '';
    S.remote = {};
    S.rec = null;
    S.recMeta = null;
    S.recSaid = false;
    S.recDone = false;
    var chip = $('callRec');
    if (chip) { chip.hidden = true; chip.classList.remove('on'); }

    Object.keys(S.tiles).forEach(function (uid) {
      var tile = S.tiles[uid];
      if (!tile) return;
      try { tile.video.srcObject = null; } catch (e) {}
      try { tile.audio.srcObject = null; } catch (e) {}
    });
    S.tiles = {};
    S.pcs = {};

    var screen = $('callScreen');
    if (screen) screen.hidden = true;
    var stage = $('callStage');
    if (stage) { stage.innerHTML = ''; stage.setAttribute('data-count', '0'); }
    var self = $('callSelf');
    if (self) self.hidden = true;
    var video = $('callSelfVideo');
    if (video) { try { video.srcObject = null; } catch (e) {} }

    if (API && API.onCallUI) API.onCallUI(false);
    if (message) toast(message);
  }

  /* -------------------------------------------------------------------- dom */

  function wireDom() {
    var bind = function (id, fn) {
      var el = $(id);
      if (el) el.addEventListener('click', function (ev) { ev.preventDefault(); fn(); });
    };
    bind('callMute', toggleMute);
    bind('callCam', toggleCam);
    bind('callSpeaker', toggleSpeaker);
    bind('callHang', hangup);
    bind('callAccept', acceptIncoming);
    bind('callDecline', declineIncoming);
    bind('callSound', playEverything);
    bind('callVideoToggle', toggleWatchVideo);
    bind('callShare', function () { if (S.share) stopShare(); else shareScreen(); });
    wirePip();
  }

  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState !== 'visible' || !S.open) return;
    /* the browser drops a wake lock the moment the tab is hidden, so it is
       asked for again on the way back instead of being assumed */
    holdWake();
    paintStatus();
    paintToggles();
  });

  global.NokvethCalls = {
    init: init,
    start: start,
    startRoom: startRoom,
    joinRoom: joinRoom,
    maxVideo: MAX_VIDEO,
    audioOnlyAbove: AUDIO_ONLY_ABOVE,
    flipCamera: flipCamera,
    shareScreen: shareScreen,
    stopShare: stopShare,
    quality: function () { return S.net ? Object.assign({}, S.net) : null; },
    observe: observe,
    addPerson: addPerson,
    members: function () { return (S.call && S.call.members) || []; },
    hangup: hangup,
    shutdown: shutdown,
    isOpen: function () { return S.open; },
    debug: function () {
      return {
        open: S.open, callId: S.callId, role: S.role, kind: S.kind,
        pcs: Object.keys(S.pcs).map(function (k) {
          return k + ':' + S.pcs[k].pc.connectionState + ':rs=' + S.pcs[k].remoteSet;
        }),
        seen: Object.keys(S.answered).length, stream: !!S.stream,
        muted: S.muted, camOff: S.camOff, status: S.status,
        facing: S.facing, net: S.net, wake: !!S.wake, share: !!S.share,
        sent: S.sent || 0, got: S.got || 0,
        pending: Object.keys(S.pcs).reduce(function (n, k) { return n + ((S.pcs[k].pending || []).length); }, 0),
        video: (function () {
          try { var t = S.stream && S.stream.getVideoTracks()[0]; return t ? t.getSettings() : null; }
          catch (e) { return null; }
        })()
      };
    },
    supported: supported
  };
})(window);
