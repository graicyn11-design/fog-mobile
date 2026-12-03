// Live connection through Flackle's own web app, running in an invisible web view (SocketHost).
// Flackle's page signs in to its socket exactly the way it always does (tokens, tickets, cookies,
// whatever it uses), and this bridge relays every frame to the native app and sends ours through
// the same socket. All screens stay native; only the transport borrows the page.
//
// If the page doesn't get a socket open in time, the direct connection (gateway.ts) takes over.

import { create } from "zustand";

import { Gateway } from "./gateway";
import type { Session } from "./session";
import type { ConnectionState, Frame, Transport } from "./types";

const OPEN_TIMEOUT = 30_000;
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
      case "frame": {
        let f: Frame;
        try {
          f = JSON.parse(String(data));
        } catch {
          return;
        }
        if (!f || typeof f.type !== "string") return;
        this.track("in", f.type);
        this.onFrame(f);
        return;
      }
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

// ---------- page first, direct as backup ----------

export class LiveTransport implements Transport {
  kind = "page";
  state: ConnectionState = "idle";
  private page: PageTransport;
  private direct: Gateway | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor(private session: Session, private onFrame: (f: Frame) => void, private onState: (s: ConnectionState) => void) {
    this.page = new PageTransport(onFrame, (s) => this.relay(s));
  }

  get recent() {
    return (this.direct ?? this.page).recent;
  }
  get lastClose() {
    return (this.direct ?? this.page).lastClose;
  }

  private relay(s: ConnectionState) {
    this.state = s;
    this.onState(s);
  }

  start() {
    this.page.start();
    this.timer = setTimeout(() => {
      if (this.page.state !== "open" && this.page.state !== "signed-out") this.useDirect();
    }, OPEN_TIMEOUT);
  }

  private useDirect() {
    this.kind = "direct (page didn't connect)";
    this.page.stop();
    this.direct = new Gateway(this.session, this.onFrame, (s) => this.relay(s));
    this.direct.start();
  }

  stop() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.page.stop();
    this.direct?.stop();
    this.direct = null;
  }

  send(frame: Frame) {
    (this.direct ?? this.page).send(frame);
  }

  reconnectNow() {
    (this.direct ?? this.page).reconnectNow();
  }

  /** For SocketHost. */
  get pageTransport() {
    return this.page;
  }
}
