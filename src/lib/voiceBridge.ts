// Runs inside Flackle's own page (in an invisible web view) so Flackle's real voice engine does
// the call, while the app shows native controls. Robust parts don't depend on Flackle's markup:
//   - mute/deafen work on the actual audio tracks (getUserMedia / RTCPeerConnection hooks),
//   - "connected" comes from the peer connection's own state,
//   - voice activity comes from measuring the audio.
// Only finding and clicking the channel uses the page's layout (by its name, with fallbacks),
// and the person can always open the page and tap it themselves.

export const VOICE_BRIDGE = `
(function () {
  if (window.__appVoice) return;
  var post = function (type, data) {
    try { window.ReactNativeWebView.postMessage(JSON.stringify({ appVoice: 1, type: type, data: data || {} })); } catch (e) {}
  };
  var pcs = [], localStreams = [], remoteStreams = [], muted = false, deafened = false, state = "idle", busy = false;
  var setState = function (s, extra) { state = s; post("state", Object.assign({ state: s }, extra || {})); };
  var live = function (p) { var x = p.connectionState || p.iceConnectionState; return x === "connected" || x === "completed"; };

  // ---- audio levels ----
  var ctx = null, levels = { self: 0, remote: 0 };
  var watchLevel = function (stream, kind) {
    try {
      ctx = ctx || new (window.AudioContext || window.webkitAudioContext)();
      if (ctx.state === "suspended") ctx.resume();
      var an = ctx.createAnalyser();
      an.fftSize = 512;
      ctx.createMediaStreamSource(stream).connect(an);
      var buf = new Uint8Array(an.fftSize);
      setInterval(function () {
        an.getByteTimeDomainData(buf);
        var sum = 0;
        for (var i = 0; i < buf.length; i++) { var v = (buf[i] - 128) / 128; sum += v * v; }
        levels[kind] = Math.max(levels[kind] * 0.6, Math.sqrt(sum / buf.length));
      }, 120);
    } catch (e) {}
  };
  setInterval(function () {
    if (state === "connected") post("levels", { self: muted || deafened ? 0 : levels.self, remote: deafened ? 0 : levels.remote });
    levels.self *= 0.5; levels.remote *= 0.5;
  }, 300);

  // ---- mute / deafen on the real tracks ----
  var applyMute = function () {
    var on = !(muted || deafened);
    localStreams.forEach(function (s) { s.getAudioTracks().forEach(function (t) { t.enabled = on; }); });
    pcs.forEach(function (pc) { try { pc.getSenders().forEach(function (sn) { if (sn.track && sn.track.kind === "audio") sn.track.enabled = on; }); } catch (e) {} });
  };
  var applyDeafen = function () {
    document.querySelectorAll("audio,video").forEach(function (el) { el.muted = deafened; });
    remoteStreams.forEach(function (s) { s.getAudioTracks().forEach(function (t) { t.enabled = !deafened; }); });
  };
  setInterval(applyDeafen, 1000);

  // ---- hooks (installed before Flackle's scripts run) ----
  var md = navigator.mediaDevices;
  if (md && md.getUserMedia) {
    var gum = md.getUserMedia.bind(md);
    md.getUserMedia = function (c) {
      return gum(c).then(function (s) { localStreams.push(s); applyMute(); watchLevel(s, "self"); return s; },
        function (err) { post("error", { reason: "mic", message: String((err && err.name) || err) }); throw err; });
    };
  }
  if (window.RTCPeerConnection) {
    var NativePC = window.RTCPeerConnection;
    window.RTCPeerConnection = new Proxy(NativePC, {
      construct: function (t, a, nt) {
        var pc = Reflect.construct(t, a, nt);
        pcs.push(pc);
        pc.addEventListener("track", function (e) {
          var s = (e.streams && e.streams[0]) || new MediaStream([e.track]);
          if (remoteStreams.indexOf(s) < 0) { remoteStreams.push(s); watchLevel(s, "remote"); }
          applyDeafen();
        });
        var check = function () {
          var x = pc.connectionState || pc.iceConnectionState;
          if (x === "connected" || x === "completed") { applyMute(); if (state !== "connected") setState("connected"); }
          else if (x === "failed") post("error", { reason: "rtc-failed" });
          else if ((x === "closed" || x === "disconnected") && state === "connected" && !pcs.some(live)) setState("disconnected");
        };
        pc.addEventListener("connectionstatechange", check);
        pc.addEventListener("iceconnectionstatechange", check);
        return pc;
      }
    });
  }
  // Voice-related frames on Flackle's own socket carry who is in the call.
  var NativeWS = window.WebSocket;
  window.WebSocket = new Proxy(NativeWS, {
    construct: function (t, a, nt) {
      var ws = Reflect.construct(t, a, nt);
      try {
        if (/flackle\\.com/.test(String(a[0]))) ws.addEventListener("message", function (ev) {
          if (typeof ev.data !== "string" || ev.data.length > 20000 || ev.data[0] !== "{") return;
          try { var f = JSON.parse(ev.data); if (f && /voice|participant|speaking|call/i.test(f.type)) post("frame", f); } catch (e) {}
        });
      } catch (e) {}
      return ws;
    }
  });

  // ---- finding things on the page ----
  var norm = function (s) { return String(s || "").replace(/\\s+/g, " ").trim().toLowerCase(); };
  var visible = function (el) { var r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
  var clickable = function (el) {
    return el.closest('a,button,[role="button"],[role="link"],[role="treeitem"],[class*="SidebarItem_item"],[data-channel-id],[tabindex]') || el;
  };
  var byText = function (text) {
    text = norm(text);
    var all = document.querySelectorAll('a,button,[role],span,p,div');
    for (var i = 0; i < all.length; i++) {
      var el = all[i];
      if (el.children.length > 4 || !visible(el)) continue;
      var tx = norm(el.textContent);
      if (tx === text || tx.replace(/^[^a-z0-9]+/, "") === text) return clickable(el);
    }
    return null;
  };
  var findServer = function (name, id) {
    var a = id && document.querySelector('a[href*="' + id + '"]');
    if (a) return a;
    var c = document.querySelectorAll('[aria-label],[title],img[alt]');
    for (var i = 0; i < c.length; i++) {
      var l = norm(c[i].getAttribute("aria-label") || c[i].getAttribute("title") || c[i].getAttribute("alt"));
      if (l && l === norm(name)) return clickable(c[i]);
    }
    return null;
  };
  var findChannel = function (name, id) {
    return (id && (document.querySelector('a[href$="/' + id + '"]') || document.querySelector('a[href*="/' + id + '/"]') || document.querySelector('[data-channel-id="' + id + '"]'))) || byText(name);
  };
  var findButton = function (re) {
    var els = document.querySelectorAll('button,[role="button"]');
    for (var i = 0; i < els.length; i++) {
      var l = norm(els[i].getAttribute("aria-label") || els[i].getAttribute("title") || els[i].textContent);
      if (re.test(l) && visible(els[i])) return els[i];
    }
    return null;
  };
  var wait = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
  var until = async function (fn, ms) {
    var end = Date.now() + ms;
    while (Date.now() < end) { var v = fn(); if (v) return v; await wait(300); }
    return null;
  };

  window.__appVoice = {
    join: async function (t) {
      if (busy || state === "connected") return;
      busy = true;
      setState("joining");
      try {
        var ready = await until(function () { return document.querySelector('[data-self-card-trigger], .bg-ui-rail, [class*="SidebarItem_item"]'); }, 25000);
        if (!ready) return post("error", { reason: "not-signed-in" });
        if (!pcs.some(live)) {
          var ch = findChannel(t.channelName, t.channelId);
          if (!ch) {
            var sv = findServer(t.serverName, t.serverId);
            if (sv) { sv.click(); await wait(1200); }
            ch = await until(function () { return findChannel(t.channelName, t.channelId); }, 8000);
          }
          if (!ch) return post("error", { reason: "channel-not-found" });
          ch.click();
          await wait(1000);
          if (!pcs.length) { var jb = findButton(/^(join( voice| call| channel)?|connect)$/); if (jb) jb.click(); }
        }
        var ok = await until(function () { return state === "connected"; }, 25000);
        if (!ok) post("error", { reason: pcs.length ? "rtc-timeout" : "no-voice-started" });
      } finally {
        busy = false;
      }
    },
    leave: async function () {
      var b = findButton(/disconnect|^leave( voice| call| channel)?$|hang ?up|end call/);
      if (b) b.click();
      await wait(800);
      pcs.forEach(function (pc) { try { pc.close(); } catch (e) {} });
      localStreams.forEach(function (s) { s.getTracks().forEach(function (tr) { tr.stop(); }); });
      setState("left");
    },
    setMute: function (v) { muted = !!v; applyMute(); },
    setDeafen: function (v) { deafened = !!v; applyMute(); applyDeafen(); }
  };
  post("ready");
})();
true;
`;

export const voiceCall = (fn: "join" | "leave" | "setMute" | "setDeafen", arg?: unknown) =>
  `window.__appVoice && window.__appVoice.${fn}(${arg === undefined ? "" : JSON.stringify(arg)}); true;`;
