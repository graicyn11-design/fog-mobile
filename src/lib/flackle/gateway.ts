// Flackle's real-time socket: wss://ws.flackle.com/ws carrying JSON { type, payload } frames.
// Reconnects with backoff, replays any auth frames captured at sign-in, answers pings, and
// queues frames sent while disconnected.

import { AppState, type AppStateStatus } from "react-native";

import { ORIGIN } from "./endpoints";
import type { Session } from "./session";
import type { ConnectionState, Frame, Transport } from "./types";

const MAX_QUEUE = 50;

export class Gateway implements Transport {
  readonly kind = "direct";
  private ws: WebSocket | null = null;
  private attempts = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private queue: string[] = [];
  private stopped = true;
  private appSub: { remove(): void } | null = null;
  state: ConnectionState = "idle";
  /** Last few frame types, newest last (for Diagnostics). */
  readonly recent: { dir: "in" | "out"; type: string; at: number }[] = [];
  lastClose?: { code: number; reason: string; at: number };

  constructor(
    private session: Session,
    private onFrame: (f: Frame) => void,
    private onState: (s: ConnectionState) => void
  ) {}

  start() {
    if (!this.stopped) return;
    this.stopped = false;
    this.appSub = AppState.addEventListener("change", this.onAppState);
    this.open();
  }

  stop() {
    this.stopped = true;
    this.appSub?.remove();
    this.appSub = null;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    const ws = this.ws;
    this.ws = null;
    ws?.close(1000, "bye");
    this.setState("idle");
  }

  send(frame: Frame) {
    const data = JSON.stringify(frame);
    this.track("out", frame.type);
    if (this.ws && this.ws.readyState === WebSocket.OPEN) this.ws.send(data);
    else if (!/typing/.test(frame.type)) {
      this.queue.push(data);
      if (this.queue.length > MAX_QUEUE) this.queue.shift();
    }
  }

  private onAppState = (s: AppStateStatus) => {
    // Phones suspend sockets in the background; reconnect right away when the app returns.
    if (s === "active" && !this.stopped && (!this.ws || this.ws.readyState > WebSocket.OPEN)) {
      this.attempts = 0;
      this.open();
    }
  };

  private setState(s: ConnectionState) {
    this.state = s;
    this.onState(s);
  }

  private track(dir: "in" | "out", type: string) {
    this.recent.push({ dir, type, at: Date.now() });
    if (this.recent.length > 40) this.recent.shift();
  }

  private open() {
    if (this.stopped) return;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.setState(this.attempts ? "reconnecting" : "connecting");

    // Cookies are added by the platform's own cookie store; adding them here too would send two
    // Cookie headers. Only a header Flackle's web app really used is passed on.
    const headers: Record<string, string> = { Origin: ORIGIN };
    if (this.session.headers["authorization"]) headers.Authorization = this.session.headers["authorization"];

    let ws: WebSocket;
    try {
      // React Native's WebSocket accepts headers as a third argument (browsers ignore it).
      ws = new (WebSocket as any)(this.session.wsUrl, undefined, { headers });
    } catch {
      return this.retry();
    }
    this.ws = ws;

    ws.onopen = () => {
      if (this.ws !== ws) return;
      this.attempts = 0;
      for (const f of this.session.wsAuthFrames) ws.send(JSON.stringify(f));
      const pending = this.queue.splice(0);
      for (const d of pending) ws.send(d);
      this.setState("open");
    };

    ws.onmessage = (ev: MessageEvent) => {
      if (this.ws !== ws || typeof ev.data !== "string") return;
      let f: Frame;
      try {
        f = JSON.parse(ev.data);
      } catch {
        return;
      }
      if (!f || typeof f.type !== "string") return;
      this.track("in", f.type);
      if (f.type === "ping" || f.type === "heartbeat") {
        ws.send(JSON.stringify({ type: f.type === "ping" ? "pong" : "heartbeat_ack", payload: f.payload }));
        return;
      }
      this.onFrame(f);
    };

    ws.onerror = () => {};
    ws.onclose = (ev: CloseEvent) => {
      if (this.ws !== ws) return;
      this.ws = null;
      this.lastClose = { code: ev.code, reason: ev.reason, at: Date.now() };
      // 4001/4003/4004 are the usual "not authenticated" codes.
      if ([4001, 4003, 4004, 1008].includes(ev.code) && this.attempts > 2) return this.setState("signed-out");
      this.retry();
    };
  }

  private retry() {
    if (this.stopped) return;
    this.attempts++;
    this.setState(this.attempts > 6 ? "offline" : "reconnecting");
    const delay = Math.min(30000, 800 * 2 ** Math.min(this.attempts, 6)) * (0.75 + Math.random() * 0.5);
    this.timer = setTimeout(() => this.open(), delay);
  }

  reconnectNow() {
    this.attempts = 0;
    this.ws?.close();
    this.ws = null;
    this.open();
  }
}
