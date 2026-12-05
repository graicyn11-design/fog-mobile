// Runs inside Flackle's own web app (flackle.com/app, in an invisible web view) so Flackle's real
// voice engine does the call, while the app shows native controls.
//
// The engine is driven through the web app's own voice store (the same one its buttons use),
// found through the page's module loader by its export name, useVoiceStore:
//   join(scope, { ring }) with scope { kind: "guild", serverId, channelId } or { kind: "dm", conversationId }
//   leave(), toggleMute(), toggleDeafen(); state.connection.status says "connecting" / "connected" / "failed".
// If that store can't be found (Flackle changed its code), the older fallback clicks the channel
// on the page instead. Audio levels come from the call's own statistics either way.
//
// Echo: Flackle's default voice settings turn echo cancellation off (fine on a PC with
// headphones). On a phone the call plays out of the speaker right next to the mic, so that loops
// your voice back to everyone. The mic request is rewritten to always cancel echo and noise.

export const VOICE_BRIDGE = `
(function () {
  if (window.__appVoice) return;
  var post = function (type, data) {
    try { window.ReactNativeWebView.postMessage(JSON.stringify({ appVoice: 1, type: type, data: data || {} })); } catch (e) {}
  };
  var pcs = [], localStreams = [], remoteStreams = [], muted = false, deafened = false, state = "idle", busy = false, wantLeave = false;
  var target = null;
  var setState = function (s, extra) { if (state === s) return; state = s; post("state", Object.assign({ state: s }, extra || {})); };
  var live = function (p) { var x = p.connectionState || p.iceConnectionState; return x === "connected" || x === "completed"; };
  var wait = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
  var until = async function (fn, ms) {
    var end = Date.now() + ms;
    while (Date.now() < end) { var v; try { v = fn(); } catch (e) {} if (v) return v; await wait(300); }
    return null;
  };

  // ---- audio levels (from the call's statistics) ----
  // Measured with getStats rather than an extra audio graph: on phones a second audio context
  // can pull the call's sound onto the media route, where echo cancellation can't hear it.
  var reading = false;
  setInterval(async function () {
    if (state !== "connected" || reading) return;
    reading = true;
    var self = 0, remote = 0;
    try {
      for (var i = 0; i < pcs.length; i++) {
        var pc = pcs[i];
        if (pc.connectionState === "closed") continue;
        var stats = await pc.getStats();
        stats.forEach(function (r) {
          if (r.kind !== "audio" || typeof r.audioLevel !== "number") return;
          if (r.type === "media-source") self = Math.max(self, r.audioLevel);
          else if (r.type === "inbound-rtp") remote = Math.max(remote, r.audioLevel);
        });
      }
    } catch (e) {}
    reading = false;
    post("levels", { self: muted || deafened ? 0 : self, remote: deafened ? 0 : remote });
  }, 300);

  // ---- keep the hidden page light ----
  // The page is never seen, so skip drawing it (and its animations); its scripts and audio keep
  // running. Less work for the page means less lag in the call.
  var quietStyle = null;
  var quiet = function () {
    try {
      quietStyle = document.createElement("style");
      quietStyle.textContent = "body>*{content-visibility:hidden!important}*,*::before,*::after{animation:none!important;transition:none!important}";
      (document.head || document.documentElement).appendChild(quietStyle);
    } catch (e) {}
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", quiet); else quiet();

  // ---- Flackle's desktop layout ----
  // On a phone-sized screen Flackle's web app shows "Flackle Mobile is coming soon" over
  // everything (narrower than 780 px), which hides the call's video stage. Lay the page out
  // 1100 px wide (the web view scales it to fit) so the real call view with cameras and screen
  // shares shows, and hide that notice in case it appears anyway.
  var WIDE = "width=1100";
  var desktopView = function () {
    try {
      var head = document.head || document.documentElement;
      var fix = function () {
        var m = document.querySelector('meta[name="viewport"]');
        if (!m) { m = document.createElement("meta"); m.setAttribute("name", "viewport"); head.appendChild(m); }
        if (m.getAttribute("content") !== WIDE) m.setAttribute("content", WIDE);
      };
      fix();
      var st = document.createElement("style");
      st.textContent = "[data-mobile-gate]{display:none!important}";
      head.appendChild(st);
      new MutationObserver(fix).observe(head, { childList: true, subtree: true, attributes: true, attributeFilter: ["content"] });
    } catch (e) {}
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", desktopView); else desktopView();

  // ---- hooks installed before Flackle's scripts run ----
  // Cancel echo and noise, in mono: a phone's speaker is right next to its mic. Each can be
  // switched off in the app's voice settings (opts, set with setOptions).
  var opts = { echo: true, noise: true, agc: true, ptt: false, flackleNoise: false, deviceId: "" };
  var phoneAudio = function (a) {
    var o = a && typeof a === "object" ? Object.assign({}, a) : {};
    o.echoCancellation = !!opts.echo;
    o.noiseSuppression = !!opts.noise;
    o.autoGainControl = !!opts.agc;
    o.channelCount = { ideal: 1 };
    return o;
  };
  // Flackle's own voice settings: push to talk, its noise cancellation, which microphone.
  var applyFlackleSettings = function (vs) {
    var v = { inputMode: opts.ptt ? "push_to_talk" : "voice_activity", noiseCancellation: opts.flackleNoise ? "on" : "off", echoCancellation: !!opts.echo, autoGainControl: !!opts.agc };
    if (opts.deviceId) v.inputDeviceId = opts.deviceId;
    // setVoiceSettings lives in Flackle's local preferences store (not the call store).
    if (callStore("setVoiceSettings", [v])) return;
    try { var st = vs && vs.getState(); if (st && st.setVoiceSettings) st.setVoiceSettings(v); } catch (e) {}
  };
  var md = navigator.mediaDevices;
  if (md && md.getUserMedia) {
    var gum = md.getUserMedia.bind(md);
    md.getUserMedia = function (c) {
      try { if (c && c.audio) c = Object.assign({}, c, { audio: phoneAudio(c.audio) }); } catch (e) {}
      return gum(c).then(function (s) { localStreams.push(s); return s; },
        function (err) { post("error", { reason: "mic", message: String((err && err.name) || err) }); throw err; });
    };
  }
  // ---- sharing the phone's screen ----
  // Phones' web views can't capture the screen, so the app does it (Android's screen capture)
  // and serves the frames on this phone; here they're drawn into a canvas whose stream is what
  // Flackle shares. screenReady/screenFailed are called by the app after you allow it.
  var screen = { pending: null, stop: null };
  if (md) {
    md.getDisplayMedia = function () {
      return new Promise(function (resolve, reject) {
        if (screen.pending) screen.pending.reject(new DOMException("Replaced", "AbortError"));
        screen.pending = { resolve: resolve, reject: reject };
        post("screen-request", {});
      });
    };
  }
  var screenReady = function (info) {
    var p = screen.pending;
    screen.pending = null;
    if (!p) return;
    try {
      var canvas = document.createElement("canvas");
      canvas.width = info.width || 720; canvas.height = info.height || 1280;
      var ctx = canvas.getContext("2d");
      ctx.fillStyle = "#000"; ctx.fillRect(0, 0, canvas.width, canvas.height);
      var fps = info.fps || 12;
      var stream = canvas.captureStream(fps);
      var track = stream.getVideoTracks()[0];
      var stopped = false;
      var stop = function (fromPhone) {
        if (stopped) return;
        stopped = true;
        screen.stop = null;
        try { nativeTrackStop.call(track); } catch (e) {}
        try { track.dispatchEvent(new Event("ended")); } catch (e) {}
        if (fromPhone) {
          var vs = voiceStore(); var ms = vs && vs.getState().mediaSession;
          try { if (ms && ms.stopScreenshare) ms.stopScreenshare(); } catch (e) {}
        } else post("screen-stopped", {});
      };
      var nativeTrackStop = track.stop;
      track.stop = function () { stop(false); };
      screen.stop = stop;
      // Frames keep coming while you're in other apps. Only the phone saying sharing ended
      // (410) stops it; a missed frame is just tried again.
      (async function () {
        while (!stopped) {
          var t0 = Date.now();
          try {
            var r = await fetch(info.url + "?t=" + t0, { cache: "no-store" });
            if (r.status === 200) {
              var bmp = await createImageBitmap(await r.blob());
              if (canvas.width !== bmp.width || canvas.height !== bmp.height) { canvas.width = bmp.width; canvas.height = bmp.height; }
              ctx.drawImage(bmp, 0, 0);
              if (bmp.close) bmp.close();
            } else if (r.status === 410) { stop(true); break; }
          } catch (e) { await wait(250); }
          var left = 1000 / fps - (Date.now() - t0);
          if (left > 0) await wait(left);
        }
      })();
      p.resolve(stream);
    } catch (e) {
      p.reject(e);
      post("screen-stopped", {});
    }
  };
  var screenFailed = function () {
    var p = screen.pending;
    screen.pending = null;
    if (p) p.reject(new DOMException("Permission denied", "NotAllowedError"));
  };

  // ...including when the page changes settings on a mic that's already open.
  try {
    var MST = window.MediaStreamTrack && window.MediaStreamTrack.prototype;
    if (MST && MST.applyConstraints) {
      var nativeApply = MST.applyConstraints;
      MST.applyConstraints = function (c) {
        try { if (this.kind === "audio") c = phoneAudio(c); } catch (e) {}
        return nativeApply.call(this, c);
      };
    }
  } catch (e) {}
  if (window.RTCPeerConnection) {
    var NativePC = window.RTCPeerConnection;
    window.RTCPeerConnection = new Proxy(NativePC, {
      construct: function (t, a, nt) {
        var pc = Reflect.construct(t, a, nt);
        pcs.push(pc);
        pc.addEventListener("track", function (e) {
          // Play incoming audio as soon as it arrives instead of buffering extra for smoothness:
          // this is most of the delay you hear on phones.
          try { if (e.receiver) { if ("jitterBufferTarget" in e.receiver) e.receiver.jitterBufferTarget = 0; if ("playoutDelayHint" in e.receiver) e.receiver.playoutDelayHint = 0; } } catch (x) {}
          var s = (e.streams && e.streams[0]) || new MediaStream([e.track]);
          if (remoteStreams.indexOf(s) < 0) remoteStreams.push(s);
        });
        return pc;
      }
    });
  }
  // Voice frames on the page's own socket (one message can hold several lines).
  var NativeWS = window.WebSocket;
  window.WebSocket = new Proxy(NativeWS, {
    construct: function (t, a, nt) {
      var ws = Reflect.construct(t, a, nt);
      try {
        if (/flackle\\.com/.test(String(a[0]))) ws.addEventListener("message", function (ev) {
          if (typeof ev.data !== "string" || ev.data.length > 50000) return;
          ev.data.split("\\n").forEach(function (line) {
            if (!line || line[0] !== "{" || !/voice|participant|speaking|call/.test(line.slice(0, 60))) return;
            try { var f = JSON.parse(line); if (f && /voice|participant|speaking|call/i.test(f.type)) post("frame", f); } catch (e) {}
          });
        });
      } catch (e) {}
      return ws;
    }
  });

  // ---- Flackle's own stores, found by export name ----
  var req = null, mods = {};
  var getReq = function () {
    if (req) return req;
    try { (self.webpackChunk_N_E = self.webpackChunk_N_E || []).push([[Symbol("appVoice")], {}, function (r) { req = r; }]); } catch (e) {}
    return req;
  };
  var findExport = function (name) {
    if (mods[name]) return mods[name];
    var r = getReq();
    if (!r || !r.m) return null;
    var needle = name + ":()=>";
    for (var id in r.m) {
      try {
        var src = Function.prototype.toString.call(r.m[id]);
        if (src.indexOf(needle) < 0 && src.indexOf(name + ":function") < 0) continue;
        var ex = r(id);
        if (ex && ex[name]) { mods[name] = ex[name]; return ex[name]; }
      } catch (e) {}
    }
    return null;
  };
  var voiceStore = function () { return findExport("useVoiceStore"); };
  // Stores whose export names are minified: found by a method they have (e.g. the local voice
  // preferences with setUserVolume, setVoiceSettings and setUserLocallyMuted).
  var storeCache = {};
  var storeWith = function (method) {
    if (storeCache[method]) return storeCache[method];
    var r = getReq();
    if (!r || !r.m) return null;
    for (var id in r.m) {
      try {
        var src = Function.prototype.toString.call(r.m[id]);
        if (src.indexOf(method + ":") < 0) continue;
        var ex = r(id);
        for (var k in ex) {
          var v = ex[k];
          if (v && typeof v.getState === "function") {
            var st = v.getState();
            if (st && typeof st[method] === "function") { storeCache[method] = v; return v; }
          }
        }
      } catch (e) {}
    }
    return null;
  };
  var callStore = function (method, args) {
    var s = storeWith(method);
    if (!s) return false;
    try { s.getState()[method].apply(null, args || []); return true; } catch (e) { return false; }
  };
  // Your per-person volumes and "mute for me" list, for the app's menus.
  var sendUserPrefs = function () {
    var s = storeWith("setUserVolume");
    if (!s) return;
    try {
      var st = s.getState();
      post("userprefs", { volumes: st.userVolumes || {}, muted: st.locallyMutedUserIds || [], screenVolumes: st.screenshareVolumes || {} });
    } catch (e) {}
  };
  var signedIn = function () { var a = findExport("useAuthStore"); try { return a && a.getState().user; } catch (e) { return null; } };

  var targetKey = function () { return target && (target.kind === "dm" ? target.conversationId : target.channelId); };
  var lastSent = "";
  var sendParticipants = function (s) {
    var id = targetKey();
    if (!id || !s || !s.statesByScope) return;
    var key = null;
    for (var k in s.statesByScope) { if (k.split(":").indexOf(String(id)) >= 0 || k === String(id)) { key = k; break; } }
    var people = [];
    var m = key ? s.statesByScope[key] || {} : {};
    var speaking = s.speakingByUser || {};
    for (var uid in m) {
      var p = m[uid] || {};
      people.push({ id: String(p.userId || uid), name: p.displayName || p.username || "Someone", avatarUrl: p.avatarUrl || undefined,
        muted: !!(p.selfMute || p.serverMute), deafened: !!(p.selfDeafen || p.serverDeafen), speaking: !!speaking[uid],
        video: !!p.cameraOn, sharing: !!p.screenSharing });
    }
    var json = JSON.stringify(people);
    if (json === lastSent) return;
    lastSent = json;
    post("participants", { key: String(id), list: people });
  };

  var subscribed = false;
  var watchStore = function (vs) {
    if (subscribed) return;
    subscribed = true;
    var prevStatus = null;
    var timer = null;
    vs.subscribe(function (s) {
      var c = s.connection;
      var st = c ? c.status || "connecting" : null;
      if (st !== prevStatus) {
        if (st === "connected") setState("connected");
        else if (st === "failed") post("error", { reason: "rtc-failed" });
        else if (!c && prevStatus) setState(wantLeave ? "left" : "disconnected");
        prevStatus = st;
      }
      var ls = s.localState || {};
      if (!!ls.selfMute !== muted || !!ls.selfDeafen !== deafened) {
        muted = !!ls.selfMute; deafened = !!ls.selfDeafen;
        post("local", { muted: muted, deafened: deafened });
      }
      if (!timer) timer = setTimeout(function () { timer = null; sendParticipants(vs.getState()); }, 250);
    });
  };

  // ---- older fallback: click the channel on the page ----
  var norm = function (s) { return String(s || "").replace(/\\s+/g, " ").trim().toLowerCase(); };
  var visible = function (el) { var r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
  var findChannelEl = function (name, id) {
    var a = id && (document.querySelector('a[href$="/' + id + '"]') || document.querySelector('[data-channel-id="' + id + '"]'));
    if (a) return a;
    var all = document.querySelectorAll("a,button,[role],span,p,div");
    for (var i = 0; i < all.length; i++) {
      var el = all[i];
      if (el.children.length > 4 || !visible(el)) continue;
      if (norm(el.textContent) === norm(name)) return el.closest('a,button,[role="button"],[tabindex]') || el;
    }
    return null;
  };
  var domJoin = async function (t) {
    var ch = await until(function () { return findChannelEl(t.channelName, t.channelId); }, 10000);
    if (!ch) return post("error", { reason: "channel-not-found" });
    ch.click();
    var ok = await until(function () { return state === "connected" || pcs.some(live); }, 25000);
    if (ok) setState("connected"); else post("error", { reason: pcs.length ? "rtc-timeout" : "no-voice-started" });
  };

  window.__appVoice = {
    join: async function (t) {
      if (busy) return;
      busy = true; wantLeave = false; target = t; lastSent = "";
      setState("joining");
      try {
        var who = await until(signedIn, 25000);
        var vs = await until(voiceStore, who ? 8000 : 1);
        if (!vs) {
          if (!who && !document.querySelector('[data-self-card-trigger], .bg-ui-rail')) return post("error", { reason: "not-signed-in" });
          if (t.kind === "dm") return post("error", { reason: "engine-not-found" });
          return await domJoin(t);
        }
        watchStore(vs);
        applyFlackleSettings(vs);
        var scope = t.kind === "dm" ? { kind: "dm", conversationId: String(t.conversationId) } : { kind: "guild", serverId: String(t.serverId), channelId: String(t.channelId) };
        // The web app checks channel permissions it loads in the background, so a join right after
        // the page opens can be ignored; try a few times.
        for (var i = 0; i < 6 && !vs.getState().connection && !wantLeave; i++) {
          try { await vs.getState().join(scope, { ring: !!t.ring }); } catch (e) {}
          if (vs.getState().connection) break;
          await wait(1200 + i * 800);
        }
        if (wantLeave) return;
        if (!vs.getState().connection) return post("error", { reason: "join-refused" });
        if (muted !== !!t.muted) { try { vs.getState().toggleMute(); } catch (e) {} }
        if (deafened !== !!t.deafened) { try { vs.getState().toggleDeafen(); } catch (e) {} }
        sendParticipants(vs.getState());
        var ok = await until(function () { var c = vs.getState().connection; return !c || c.status === "connected" || c.status === "failed"; }, 30000);
        var c = vs.getState().connection;
        if (c && c.status === "connected") setState("connected");
        else if (!ok) post("error", { reason: "rtc-timeout" });
      } finally {
        busy = false;
      }
    },
    leave: async function () {
      wantLeave = true;
      var vs = voiceStore();
      if (vs && vs.getState().connection) { try { await vs.getState().leave(); } catch (e) {} }
      else {
        pcs.forEach(function (pc) { try { pc.close(); } catch (e) {} });
        localStreams.forEach(function (s) { s.getTracks().forEach(function (tr) { tr.stop(); }); });
      }
      await wait(400);
      setState("left");
    },
    setMute: function (v) {
      var vs = voiceStore();
      if (vs && vs.getState().connection) { if (!!vs.getState().localState.selfMute !== !!v) vs.getState().toggleMute(); return; }
      muted = !!v;
      localStreams.forEach(function (s) { s.getAudioTracks().forEach(function (t) { t.enabled = !muted; }); });
    },
    // "Show Flackle's page" on the call screen: draw the page again while it's on screen, with
    // Flackle's video stage (cameras and screen shares) filling it.
    setVisible: function (v) {
      if (quietStyle) quietStyle.disabled = !!v;
      var vs = voiceStore();
      try { if (vs && vs.getState().setVoiceStageVisible) vs.getState().setVoiceStageVisible(!!v); } catch (e) {}
      try { if (vs && vs.getState().setStageFullscreen) vs.getState().setStageFullscreen(!!v); } catch (e) {}
    },
    // Your camera on or off (Flackle's own camera switch).
    setCamera: function (on) {
      var vs = voiceStore();
      if (!vs) return post("error", { reason: "camera" });
      var st = vs.getState();
      try { if (st.setCameraDesired) st.setCameraDesired(!!on); else if (st.setCamera) st.setCamera(!!on); } catch (e) { post("error", { reason: "camera" }); }
    },
    // Start watching someone's screen share.
    watch: function (userId) {
      var vs = voiceStore();
      try { if (vs && vs.getState().startWatchingScreenshare) vs.getState().startWatchingScreenshare(String(userId)); } catch (e) {}
    },
    // Voice settings from the app (echo/noise/gain on the mic, push to talk, microphone).
    setOptions: function (o) {
      opts = Object.assign(opts, o || {});
      localStreams.forEach(function (s) { s.getAudioTracks().forEach(function (t) { try { t.applyConstraints({}); } catch (e) {} }); });
      var vs = voiceStore();
      if (vs) applyFlackleSettings(vs);
    },
    // Push to talk: talking while the button is held.
    ptt: function (on) {
      var vs = voiceStore();
      try { if (vs && vs.getState().setPttTransmitting) return vs.getState().setPttTransmitting(!!on); } catch (e) {}
      callStore("setPttTransmitting", [!!on]);
    },
    // Someone's volume just for you (0-300), "mute for me", and a screen share's volume.
    userVolume: function (a) { callStore("setUserVolume", [String(a.userId), Number(a.volume)]); sendUserPrefs(); },
    localMute: function (a) { callStore("setUserLocallyMuted", [String(a.userId), !!a.muted]) || callStore("toggleUserLocallyMuted", [String(a.userId)]); sendUserPrefs(); },
    screenVolume: function (a) { callStore("setScreenshareVolume", [String(a.userId), Number(a.volume)]); sendUserPrefs(); },
    userPrefs: function () { sendUserPrefs(); },
    // The microphones the call can use.
    devices: async function () {
      try {
        var list = await navigator.mediaDevices.enumerateDevices();
        post("devices", { inputs: list.filter(function (d) { return d.kind === "audioinput"; }).map(function (d) { return { id: d.deviceId, label: d.label || "Microphone" }; }) });
      } catch (e) { post("devices", { inputs: [] }); }
    },
    // Your screen on or off, through Flackle's own screen sharing.
    shareScreen: async function (on) {
      var vs = voiceStore();
      var ms = vs && vs.getState().mediaSession;
      if (!ms) return post("error", { reason: "screen" });
      try {
        if (on) {
          var r = await ms.startScreenshare();
          if (r && r.ok === false && r.reason !== "cancelled") post("error", { reason: "screen" });
          if (r && r.ok === false) post("screen-stopped", {});
        } else {
          if (screen.stop) screen.stop(false);
          await ms.stopScreenshare();
        }
      } catch (e) { post("error", { reason: "screen" }); post("screen-stopped", {}); }
    },
    screenReady: screenReady,
    screenFailed: screenFailed,
    setDeafen: function (v) {
      var vs = voiceStore();
      if (vs && vs.getState().connection) { if (!!vs.getState().localState.selfDeafen !== !!v) vs.getState().toggleDeafen(); return; }
      deafened = !!v;
      document.querySelectorAll("audio,video").forEach(function (el) { el.muted = deafened; });
    }
  };
  post("ready");
})();
true;
`;

export const voiceCall = (
  fn:
    | "join" | "leave" | "setMute" | "setDeafen" | "setVisible" | "setCamera" | "watch" | "setOptions" | "ptt" | "devices" | "shareScreen" | "screenReady" | "screenFailed"
    | "userVolume" | "localMute" | "screenVolume" | "userPrefs",
  arg?: unknown
) =>
  `window.__appVoice && window.__appVoice.${fn}(${arg === undefined ? "" : JSON.stringify(arg)}); true;`;
