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


  var cfg = window.NOKVETH_CONFIG || {};
  var callCfg = cfg.calls || {};
  var STUN = [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' }
  ];
  var ICE = (callCfg.iceServers && callCfg.iceServers.length) ? callCfg.iceServers : STUN;
  var GATHER_MS = 4000;
  var RING_MS = 45000;
  /* A room call takes as many people as the room has. What is rationed is the
     picture, never the sound: at most four cameras at once, and none at all
     once the call is big enough that the mesh itself starts to strain. */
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
    speaker: ''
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

  function onCalls(list) {
    if (!session()) return;
    var now = Date.now();
    list = list || [];
    /* no permission, no ring: the call is refused quietly and never shown */
    if (!allowed()) {
      list.forEach(function (c) {
        if (c.state === 'ringing' && same(c.calleeUid, myUid())) {
          try { backend().updateCall(c.id, { state: 'declined', endedAt: Date.now(), endedBy: 'busy' }); } catch (e) {}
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
        try { backend().updateCall(c.id, { state: 'declined', endedAt: Date.now(), endedBy: 'busy' }); } catch (e) {}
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
    if (API.isOwner && API.isOwner()) { try { API.backend.leaveCall(call.id); } catch (e) {} return; }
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
    if (API.isOwner && API.isOwner()) { declineIncoming(); return; }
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
      want.video = { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: 'user' };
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
      toast(mediaError(err));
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
      if (API.isOwner && API.isOwner()) {
        /* the owner listens, never joins */
        observe(callId, call.members || [], namesFor(call.members || []), false, 'room');
        return;
      }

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
      connected: false
    };
    S.pcs[leg] = rec;

    pc.onconnectionstatechange = function () {
      var st = pc.connectionState;
      if (st === 'connected') {
        rec.connected = true;
        onLegConnected(leg);
      } else if (st === 'failed') {
        if (rec.watch || S.role === 'observer') { closePC(leg); return; }
        setStatus('Connection lost');
      }
    };
    pc.ontrack = function (ev) { onTrack(leg, ev); };
    return rec;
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
    S.stream.getTracks().forEach(function (track) {
      if (kinds.length && kinds.indexOf(track.kind) === -1) return;
      try { pc.addTrack(track, S.stream); } catch (e) {}
    });
    if (watchLeg) {
      /* the owner only listens: never send back what was offered as recvonly */
      pc.getTransceivers().forEach(function (tr) {
        if (tr.direction === 'sendrecv') tr.direction = 'sendonly';
      });
    }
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
    return pc.createOffer().then(function (offer) {
      return pc.setLocalDescription(offer);
    }).then(function () {
      return waitGather(pc);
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

  function answerOffer(leg, sig) {
    if (S.role === 'observer' || !S.stream) return Promise.resolve();
    closePC(leg);
    var rec = newPC(leg, { uids: sig.uids, names: sig.names, watch: !!sig.watch });
    var pc = rec.pc;
    return pc.setRemoteDescription(new RTCSessionDescription({ type: sig.type, sdp: sig.sdp }))
      .then(function () {
        addLocalTracks(pc, !!sig.watch);
        return pc.createAnswer();
      })
      .then(function (answer) { return pc.setLocalDescription(answer); })
      .then(function () { return waitGather(pc); })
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
        rec.remoteSet = true;
        rec.pc.setRemoteDescription(new RTCSessionDescription({ type: sig.type, sdp: sig.sdp }))
          .catch(function (err) { console.warn('[nokveth] answer', err); });
        return;
      }

      if (sig.kind === 'bye' && sig.from !== myUid()) closePC(leg);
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
        tile.video.srcObject = new MediaStream([ev.track]);
        tile.video.classList.add('on');
        var p = tile.video.play();
        if (p && p.catch) p.catch(function () {});
      } catch (e) {}
    } else {
      try {
        tile.audio.srcObject = new MediaStream([ev.track]);
        tryPlay(tile.audio);
      } catch (e) {}
      tile.hasAudio = true;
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
    backend().setMyMedia(S.callId, { muted: S.muted, camOff: S.camOff, hasCam: hasCam });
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

    $('callKind').textContent = opts.kind || (S.mode === 'video' ? 'Video call' : 'Voice call');
    $('callTitle').textContent = opts.title || S.peerName || 'Call';
    S.connected = false;
    S.startedAt = 0;
    clearInterval(S.clock);
    S.clock = null;

    if (!opts.observer) tileFor(S.peerUid, S.peerName);
    paintBar();
    paintStatus();
    if (API && API.onCallUI) API.onCallUI(true);
  }

  function paintBar() {
    var ringing = !!(S.incoming && !S.isAnswered);
    var observer = S.role === 'observer';
    $('callAccept').hidden = !ringing;
    $('callDecline').hidden = !ringing;
    $('callMute').hidden = ringing || observer;
    $('callCam').hidden = ringing || observer || S.mode !== 'video';
    $('callHang').hidden = ringing;
    $('callHang').textContent = (observer || S.kind === 'room') ? 'Leave' : '';
    $('callVideoToggle').hidden = !observer;
    if (observer) $('callVideoToggle').textContent = S.watchVideo ? 'Audio only' : 'Watch video';
    /* adding a person only makes sense in a call that is already running, and
       never in the room call, where anybody can walk in anyway */
    var add = $('callAdd');
    if (add) add.hidden = observer || ringing || S.kind !== 'direct' || !S.isAnswered;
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
      mute.setAttribute('aria-label', S.muted ? 'Unmute' : 'Mute');
      mute.title = S.muted ? 'Unmute' : 'Mute';
    }
    var cam = $('callCam');
    if (cam) {
      cam.classList.toggle('off', !!S.camOff);
      cam.setAttribute('aria-label', S.camOff ? 'Turn the camera on' : 'Turn the camera off');
      cam.title = S.camOff ? 'Turn the camera on' : 'Turn the camera off';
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
      '<div class="call-tile-face"><span class="call-avatar">' + esc(initials(name)) + '</span></div>' +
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
    if (row.muted) html += '<span class="call-flag">mic off</span>';
    if (row.hasCam && row.camOff) html += '<span class="call-flag">cam off</span>';
    if (tile.flags.innerHTML !== html) tile.flags.innerHTML = html;
  }

  function localPreview(stream) {
    var wrap = $('callSelf');
    var video = $('callSelfVideo');
    if (!wrap || !video) return;
    wrap.hidden = false;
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
    if (S.kind === 'room' && S.camOff) {
      var members = (S.call && S.call.members) || [];
      if (members.length > AUDIO_ONLY_ABOVE) {
        return toast('Sound only - ' + members.length + ' people is too many for video here.');
      }
      if (videoPublishers() >= MAX_VIDEO) {
        return toast('Video is full - ' + MAX_VIDEO + ' cameras at a time. You are on sound.');
      }
    }
    S.camOff = !S.camOff;
    S.stream.getVideoTracks().forEach(function (t) { t.enabled = !S.camOff; });
    var video = $('callSelfVideo');
    if (video) video.classList.toggle('off', !!S.camOff);
    paintToggles();
    publishState();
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

  function hangup() {
    if (S.incoming && !S.isAnswered) { declineIncoming(); return; }
    var callId = S.callId;
    var role = S.role;
    sayGoodbye();
    if (callId && S.kind === 'room' && role !== 'observer') {
      var members = (S.call && S.call.members) || [];
      if (members.length <= 1) {
        try { backend().updateCall(callId, { state: 'ended', endedAt: Date.now(), endedBy: myName() }); } catch (e) {}
      }
      try { backend().leaveCall(callId); } catch (e) {}
    }
    if (callId && role !== 'observer') {
      try { backend().updateCall(callId, { state: 'ended', endedAt: Date.now(), endedBy: myName() }); } catch (e) {}
    }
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

  function teardown(message) {
    if (S.ended) return;
    S.ended = true;
    stopRing();
    clearInterval(S.clock);
    S.clock = null;

    closeAllPCs();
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
  }

  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState !== 'visible' || !S.open) return;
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
        seen: Object.keys(S.answered).length, stream: !!S.stream
      };
    },
    supported: supported
  };
})(window);
