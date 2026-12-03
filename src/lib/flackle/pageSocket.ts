// The live connection. The app opens Flackle's socket itself (gateway.ts), the same way
// flackle.com/app does. If that can't open in time, it falls back to Flackle's own web app
// running in an invisible web view (SocketHost): the page signs in to its socket as usual, and
// this bridge relays every frame to the native app and sends ours through the same socket.

import { create } from "zustand";

import { Gateway, parseFrames } from "./gateway";
import type { Rest } from "./rest";
import type { ConnectionState, Frame, Transport } from "./types";

/** How long the direct socket gets before the web app fallback is tried. */
const DIRECT_TIMEOUT = 25_000;
const MAX_QUEUE = 50;
const AUTH_PAGE = /\/(login|signin|sign-in|register|signup|auth)(\/|$|\?)/i;

/** Injected into flackle.com before its scripts run. */
export const SOCKET_BRIDGE = `
(function () {
  if (window.__appSocket) return;
  var post = function (type, data) {
    try { window.ReactNativeWebView.postMessage(JSON.stringify({ appSocket: 1, type: type, data: data })); } catch (e) {}
  };
  var sockets = [];
  var Native = window.WebSocket;
  window.WebSocket = new Proxy(Native, {
    construct: function (t, a, nt) {
      var ws = Reflect.construct(t, a, nt);
      try {
        if (/flackle\\.com/.test(String(a[0]))) {
          sockets.push(ws);
          ws.addEventListener("open", function () { post("open", {}); });
          ws.addEventListener("close", function (e) {
            sockets = sockets.filter(function (s) { return s !== ws; });
            post("close", { code: e.code, reason: e.reason });
          });
          ws.addEventListener("message", function (e) { if (typeof e.data === "string") post("frame", e.data); });
        }
      } catch (e) {}
      return ws;
    }
  });
  var active = function () {
    for (var i = sockets.length - 1; i >= 0; i--) if (sockets[i].readyState === 1) return sockets[i];
    return null;
  };
  window.__appSocket = {
    send: function (json) { var s = active(); if (s) s.send(json); else post("dropped", {}); }
  };
  // The page is invisible: keep it quiet.
  try { HTMLMediaElement.prototype.play = function () { return Promise.resolve(); }; } catch (e) {}
  setInterval(function () { post("ping", { href: location.href, open: !!active() }); }, 4000);
})();
true;
`;

export const socketSend = (json: string) => `window.__appSocket && window.__appSocket.send(${JSON.stringify(json)}); true;`;

// ---------- host store (read by SocketHost) ----------

interface HostStore {
  active: PageTransport | null;
  /** Changes force the web view to reload. */
  reloadKey: number;
  command: { seq: number; js: string } | null;
  run(js: string): void;
  reload(): void;
}

let seq = 0;
export const useSocketHost = create<HostStore>()((set) => ({
  active: null,
  reloadKey: 0,
  command: null,
  run: (js) => set({ command: { seq: ++seq, js } }),
  reload: () => set((s) => ({ reloadKey: s.reloadKey + 1 })),
}));

// ---------- page transport ----------

export class PageTransport implements Transport {
  readonly kind = "page";
  state: ConnectionState = "idle";
  readonly recent: { dir: "in" | "out"; type: string; at: number }[] = [];
  lastClose?: { code: number; reason: string; at: number };
  private queue: string[] = [];
  private authPings = 0;

  constructor(private onFrame: (f: Frame) => void, private onState: (s: ConnectionState) => void) {}

  private setState(s: ConnectionState) {
    if (this.state === s) return;
    this.state = s;
    this.onState(s);
  }

  private track(dir: "in" | "out", type: string) {
    this.recent.push({ dir, type, at: Date.now() });
    if (this.recent.length > 40) this.recent.shift();
  }

  start() {
    this.setState("connecting");
    useSocketHost.setState({ active: this });
  }

  stop() {
    if (useSocketHost.getState().active === this) useSocketHost.setState({ active: null });
    this.setState("idle");
  }

  send(frame: Frame) {
    const json = JSON.stringify(frame);
    this.track("out", frame.type);
    if (this.state === "open") useSocketHost.getState().run(socketSend(json));
    else if (!/typing/.test(frame.type)) {
      this.queue.push(json);
      if (this.queue.length > MAX_QUEUE) this.queue.shift();
    }
  }

  reconnectNow() {
    this.setState("reconnecting");
    useSocketHost.getState().reload();
  }

  /** Messages from the page bridge (via SocketHost). */
  onBridge(type: string, data: any) {
    switch (type) {
      case "open": {
        this.authPings = 0;
        this.setState("open");
        const pending = this.queue.splice(0);
        for (const json of pending) useSocketHost.getState().run(socketSend(json));
        return;
      }
      case "close":
        this.lastClose = { code: Number(data?.code) || 0, reason: String(data?.reason ?? ""), at: Date.now() };
        if (this.state === "open") this.setState("reconnecting"); // Flackle's page reconnects by itself
        return;
      case "frame":
        for (const f of parseFrames(String(data))) {
          if (f.type === "pong") continue;
          this.track("in", f.type);
          this.onFrame(f);
        }
        return;
      case "ping":
        if (data?.open && this.state !== "open") this.onBridge("open", {});
        // Flackle's page bounced to its login screen: the session has ended.
        if (AUTH_PAGE.test(String(data?.href ?? ""))) {
          if (++this.authPings >= 2) this.setState("signed-out");
        } else this.authPings = 0;
        return;
      case "gone":
        // The page's process was stopped by the system; it is reloading.
        if (this.state === "open") this.setState("reconnecting");
        return;
    }
  }
}

// ---------- direct first, the web app as backup ----------

export class LiveTransport implements Transport {
  kind = "direct";
  state: ConnectionState = "idle";
  private direct: Gateway;
  private page: PageTransport | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor(rest: Rest, serverIds: () => string[], private onFrame: (f: Frame) => void, private onState: (s: ConnectionState) => void) {
    this.direct = new Gateway(rest, serverIds, onFrame, (s) => !this.page && this.relay(s));
  }

  get recent() {
    return (this.page ?? this.direct).recent;
  }
  get lastClose() {
    return (this.page ?? this.direct).lastClose;
  }
  get lastError() {
    return this.direct.lastError;
  }

  private relay(s: ConnectionState) {
    this.state = s;
    this.onState(s);
    if (s === "open" && this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }

  start() {
    this.direct.start();
    this.armFallback();
  }

  private armFallback() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.timer = null;
      const s = this.direct.state;
      if (s !== "open" && s !== "signed-out" && s !== "idle") this.usePage();
    }, DIRECT_TIMEOUT);
  }

  private usePage() {
    this.kind = "web app (direct didn't connect)";
    this.direct.stop();
    this.page = new PageTransport(this.onFrame, (s) => this.relay(s));
    this.page.start();
  }

  /** Re-sends the server subscription after the server list changes. */
  subscribe() {
    if (!this.page) this.direct.subscribe();
  }

  stop() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.page?.stop();
    this.direct.stop();
  }

  send(frame: Frame) {
    (this.page ?? this.direct).send(frame);
  }

  /** Tries the direct socket again (and drops the web app fallback). */
  reconnectNow() {
    if (this.page) {
      this.page.stop();
      this.page = null;
      this.kind = "direct";
      this.direct.start();
    }
    this.direct.reconnectNow();
    this.armFallback();
  }
}
