// Flackle's real-time socket, opened the way flackle.com/app opens it:
//   1. GET /api/ws/url (with the session cookies) → { url, ticket }
//   2. connect to url?ticket=…&sendq=1&tab=<random id>; the server answers with "hello"
//   3. send "subscribe_servers" so server channel messages arrive
//   4. heartbeat: { type: "ping", payload: { idle } } every 45 s, expecting "pong" within 20 s
// A ticket is good for one connection, so every reconnect fetches a new one.
// One socket message can carry several JSON frames separated by newlines.

import { AppState, type AppStateStatus } from "react-native";

import { HEARTBEAT_MS, HEARTBEAT_TIMEOUT_MS, ORIGIN, WS_TICKET_PATH, frames } from "./endpoints";
import type { Rest } from "./rest";
import type { ConnectionState, Frame, Transport } from "./types";

const MAX_QUEUE = 50;

const randomId = () =>
  "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === "x" ? r : (r & 0x3) | 0x8).toString(16);
  });

/** Splits one socket message into frames. */
export function parseFrames(data: string): Frame[] {
  const out: Frame[] = [];
  for (const line of data.split("\n")) {
    if (!line.trim()) continue;
    try {
      const f = JSON.parse(line);
      if (f && typeof f.type === "string") out.push(f);
    } catch {}
  }
  return out;
}

export class Gateway implements Transport {
  readonly kind = "direct";
  private ws: WebSocket | null = null;
  private attempts = 0;
  private authFailures = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private beat: ReturnType<typeof setTimeout> | null = null;
  private beatDeadline: ReturnType<typeof setTimeout> | null = null;
  private lastPong = 0;
  /** When anything last arrived on the socket. */
  private lastHeard = 0;
  private queue: string[] = [];
  private stopped = true;
  private opening = false;
  private appSub: { remove(): void } | null = null;
  /** One id per app run, like a browser tab. */
  private readonly tab = randomId();
  state: ConnectionState = "idle";
  /** Last few frame types, newest last (for Diagnostics). */
  readonly recent: { dir: "in" | "out"; type: string; at: number }[] = [];
  lastClose?: { code: number; reason: string; at: number };
  /** What went wrong before the socket opened, if anything (for Diagnostics). */
  lastError?: string;

  constructor(
    private rest: Rest,
    private serverIds: () => string[],
    private onFrame: (f: Frame) => void,
    private onState: (s: ConnectionState) => void
  ) {}

  start() {
    if (!this.stopped) return;
    this.stopped = false;
    this.appSub = AppState.addEventListener("change", this.onAppState);
    void this.open();
  }

  stop() {
    this.stopped = true;
    this.appSub?.remove();
    this.appSub = null;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.stopBeat();
    const ws = this.ws;
    this.ws = null;
    try {
      ws?.close(1000, "client disconnect");
    } catch {}
    this.setState("idle");
  }

  get isOpen() {
    return !!this.ws && this.ws.readyState === WebSocket.OPEN;
  }

  send(frame: Frame) {
    const data = JSON.stringify(frame);
    this.track("out", frame.type);
    if (this.isOpen) this.ws!.send(data);
    else if (!/typing/.test(frame.type)) {
      this.queue.push(data);
      if (this.queue.length > MAX_QUEUE) this.queue.shift();
    }
  }

  /** Server ids changed (e.g. the list loaded after the socket opened). */
  subscribe() {
    const ids = this.serverIds();
    if (this.isOpen && ids.length) this.send({ type: frames.subscribeServers, payload: { server_ids: ids } });
  }

  private awaySince = 0;

  private onAppState = (s: AppStateStatus) => {
    if (this.stopped) return;
    if (s !== "active") {
      if (!this.awaySince) this.awaySince = Date.now();
      return;
    }
    const away = this.awaySince ? Date.now() - this.awaySince : 0;
    this.awaySince = 0;
    // Phones pause sockets in the background, and one can look open while it's actually dead.
    // After more than a few seconds away, open a fresh one right away instead of waiting for the
    // heartbeat to notice, unless it kept working the whole time ("Stay connected in the
    // background"), which the heartbeat shows.
    const heardRecently = this.isOpen && Date.now() - this.lastHeard < HEARTBEAT_MS + HEARTBEAT_TIMEOUT_MS;
    if (!this.ws || this.ws.readyState > WebSocket.OPEN || (away > 10_000 && !heardRecently)) {
      this.attempts = 0;
      this.reconnectNow();
    } else if (this.isOpen) this.ping();
  };

  private setState(s: ConnectionState) {
    if (this.state === s) return;
    this.state = s;
    this.onState(s);
  }

  private track(dir: "in" | "out", type: string) {
    if (type === "ping" || type === "pong") return;
    this.recent.push({ dir, type, at: Date.now() });
    if (this.recent.length > 40) this.recent.shift();
  }

  /** Asks Flackle for a one-time socket ticket. null = signed out. */
  private async ticket(): Promise<{ url: string; ticket: string } | null> {
    const res = await this.rest.raw(WS_TICKET_PATH);
    if (res.status === 401 || res.status === 403) return null;
    if (!res.ok) throw new Error(`Socket ticket: HTTP ${res.status}`);
    const json: any = await res.json();
    if (!json?.ticket) throw new Error("Socket ticket: no ticket in the answer");
    return { url: String(json.url || "wss://ws.flackle.com/ws"), ticket: String(json.ticket) };
  }

  private async open() {
    if (this.stopped || this.opening) return;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.opening = true;
    this.setState(this.attempts ? "reconnecting" : "connecting");

    let t: { url: string; ticket: string } | null;
    try {
      t = await this.ticket();
    } catch (e) {
      this.opening = false;
      this.lastError = e instanceof Error ? e.message : String(e);
      return this.retry();
    }
    this.opening = false;
    if (this.stopped) return;
    if (!t) {
      this.lastError = "Flackle says you're signed out";
      return this.setState("signed-out");
    }

    const url = `${t.url}${t.url.includes("?") ? "&" : "?"}ticket=${encodeURIComponent(t.ticket)}&sendq=1&tab=${this.tab}`;
    let ws: WebSocket;
    try {
      // React Native's WebSocket takes headers as a third argument. The ticket does the signing
      // in; the origin matches the web app's. The key must be lowercase: Android adds its own
      // origin (the socket's host) unless it finds exactly "origin".
      ws = new (WebSocket as any)(url, undefined, { headers: { origin: ORIGIN } });
    } catch (e) {
      this.lastError = e instanceof Error ? e.message : String(e);
      return this.retry();
    }
    const old = this.ws;
    this.ws = ws;
    if (old) {
      old.onclose = null;
      try {
        old.close();
      } catch {}
    }

    ws.onopen = () => {
      if (this.ws !== ws) return;
      this.attempts = 0;
      this.authFailures = 0;
      this.lastError = undefined;
      this.setState("open");
      const ids = this.serverIds();
      if (ids.length) ws.send(JSON.stringify({ type: frames.subscribeServers, payload: { server_ids: ids } }));
      const pending = this.queue.splice(0);
      for (const d of pending) ws.send(d);
      this.startBeat();
    };

    ws.onmessage = (ev: MessageEvent) => {
      if (this.ws !== ws || typeof ev.data !== "string") return;
      this.lastHeard = Date.now();
      for (const f of parseFrames(ev.data)) {
        if (f.type === "pong") {
          this.lastPong = Date.now();
          continue;
        }
        this.track("in", f.type);
        this.onFrame(f);
      }
    };

    ws.onerror = () => {};
    ws.onclose = (ev: CloseEvent) => {
      if (this.ws !== ws) return;
      this.ws = null;
      this.stopBeat();
      this.lastClose = { code: ev.code, reason: ev.reason, at: Date.now() };
      if (this.stopped) return;
      // Codes used by flackle.com/app: 4001 = session ended, 4003 = this session was opened
      // somewhere else, 1012 = server restarting.
      if (ev.code === 4001) {
        if (++this.authFailures >= 2) return this.setState("signed-out");
        void this.rest.refresh().then(() => this.retry(0));
        return;
      }
      if (ev.code === 1012) return this.retry(2000 + Math.random() * 3000);
      this.retry();
    };
  }

  private ping() {
    if (!this.isOpen) return;
    const sentAt = Date.now();
    this.ws!.send(JSON.stringify({ type: frames.ping, payload: { idle: AppState.currentState !== "active" } }));
    if (this.beatDeadline) clearTimeout(this.beatDeadline);
    const ws = this.ws;
    this.beatDeadline = setTimeout(() => {
      this.beatDeadline = null;
      // No pong: the connection is dead even if the phone hasn't noticed yet.
      if (this.ws === ws && this.lastPong < sentAt) {
        try {
          ws?.close(4002, "heartbeat stall");
        } catch {}
        if (this.ws === ws) {
          this.ws = null;
          this.stopBeat();
          this.retry(0);
        }
      }
    }, HEARTBEAT_TIMEOUT_MS);
  }

  private startBeat() {
    this.stopBeat();
    const loop = () => {
      this.beat = setTimeout(() => {
        this.ping();
        loop();
      }, HEARTBEAT_MS);
    };
    loop();
  }

  private stopBeat() {
    if (this.beat) clearTimeout(this.beat);
    if (this.beatDeadline) clearTimeout(this.beatDeadline);
    this.beat = null;
    this.beatDeadline = null;
  }

  private retry(delay?: number) {
    if (this.stopped) return;
    if (this.timer) clearTimeout(this.timer);
    this.attempts++;
    this.setState(this.attempts > 6 ? "offline" : "reconnecting");
    const wait = delay ?? Math.min(30000, 800 * 2 ** Math.min(this.attempts, 6)) * (0.75 + Math.random() * 0.5);
    this.timer = setTimeout(() => void this.open(), wait);
  }

  reconnectNow() {
    this.attempts = 0;
    const ws = this.ws;
    this.ws = null;
    this.stopBeat();
    if (ws) {
      ws.onclose = null;
      try {
        ws.close();
      } catch {}
    }
    void this.open();
  }
}
