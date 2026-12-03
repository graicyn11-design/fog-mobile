// Your Flackle session, captured while you sign in on flackle.com inside the app.
// Kept in the phone's secure storage (Keychain / Android Keystore). Nothing is sent anywhere
// except to Flackle itself.

import AsyncStorage from "@react-native-async-storage/async-storage";
import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";

import { ORIGIN, WS_URL, templatePath } from "./endpoints";
import type { Frame } from "./types";

export interface Session {
  capturedAt: number;
  /** Auth-looking headers Flackle's web app sent on its own API calls (e.g. Authorization). */
  headers: Record<string, string>;
  /** Readable cookies (HttpOnly ones travel automatically through the shared cookie store). */
  cookie?: string;
  /** Token-looking localStorage entries, used as a Bearer fallback when no header was seen. */
  storageTokens: Record<string, string>;
  apiOrigin: string;
  wsUrl: string;
  /** Auth/identify-style frames the web app sent right after connecting; replayed on connect. */
  wsAuthFrames: Frame[];
  /** API paths seen during sign-in, as templates (/api/servers/:id/channels). */
  apiPaths: string[];
}

export const emptySession = (): Session => ({
  capturedAt: Date.now(),
  headers: {},
  storageTokens: {},
  apiOrigin: ORIGIN,
  wsUrl: WS_URL,
  wsAuthFrames: [],
  apiPaths: [],
});

const KEY = "flackle.session.v1";
const useSecure = Platform.OS === "ios" || Platform.OS === "android";

export async function loadSession(): Promise<Session | null> {
  try {
    const raw = useSecure ? await SecureStore.getItemAsync(KEY) : await AsyncStorage.getItem(KEY);
    return raw ? { ...emptySession(), ...JSON.parse(raw) } : null;
  } catch {
    return null;
  }
}

export async function saveSession(s: Session): Promise<void> {
  const raw = JSON.stringify(s);
  if (useSecure) await SecureStore.setItemAsync(KEY, raw);
  else await AsyncStorage.setItem(KEY, raw);
}

export async function clearSession(): Promise<void> {
  if (useSecure) await SecureStore.deleteItemAsync(KEY);
  else await AsyncStorage.removeItem(KEY);
}

// ---------- sign-in in progress ----------
// Saved as you go, so if the phone stops the app while you're getting a code from your
// authenticator, reopening it continues on the sign-in page instead of starting over.

const PENDING = "flackle.signin.pending.v1";

export interface PendingSignIn {
  session: Session;
  href: string;
}

export async function savePendingSignIn(p: PendingSignIn): Promise<void> {
  const raw = JSON.stringify(p);
  if (useSecure) await SecureStore.setItemAsync(PENDING, raw);
  else await AsyncStorage.setItem(PENDING, raw);
}

export async function loadPendingSignIn(): Promise<PendingSignIn | null> {
  try {
    const raw = useSecure ? await SecureStore.getItemAsync(PENDING) : await AsyncStorage.getItem(PENDING);
    if (!raw) return null;
    const p = JSON.parse(raw);
    return { session: { ...emptySession(), ...p.session }, href: String(p.href || "") };
  } catch {
    return null;
  }
}

export async function clearPendingSignIn(): Promise<void> {
  if (useSecure) await SecureStore.deleteItemAsync(PENDING).catch(() => {});
  else await AsyncStorage.removeItem(PENDING).catch(() => {});
}

/**
 * Fills a one-time code into the page: the focused box, a box that looks like a code field, or a
 * row of single-character boxes. Uses the native value setter so React-style forms notice.
 */
export const fillCodeScript = (code: string) => `
(function (code) {
  var report = function (n) { try { window.ReactNativeWebView.postMessage(JSON.stringify({ appOtp: 1, filled: n })); } catch (e) {} };
  var setVal = function (el, v) {
    var proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, "value").set.call(el, v);
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
  };
  var usable = function (el) {
    var r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && !el.disabled && !el.readOnly && /^(text|tel|number|password|)$/i.test(el.getAttribute("type") || "");
  };
  var inputs = [].slice.call(document.querySelectorAll("input")).filter(usable);
  var boxes = inputs.filter(function (el) { return el.maxLength === 1; });
  if (boxes.length >= 4) {
    for (var i = 0; i < boxes.length && i < code.length; i++) { boxes[i].focus(); setVal(boxes[i], code[i]); }
    return report(Math.min(boxes.length, code.length));
  }
  var a = document.activeElement;
  var target = a && a.tagName === "INPUT" && usable(a) ? a : null;
  if (!target) target = inputs.filter(function (el) {
    var hint = [el.name, el.id, el.placeholder, el.getAttribute("aria-label"), el.getAttribute("autocomplete")].join(" ");
    return /one-time-code|code|otp|totp|2fa|mfa|token|verif|authenticat/i.test(hint) || el.inputMode === "numeric";
  })[0] || (inputs.length === 1 ? inputs[0] : null);
  if (!target) return report(0);
  target.focus();
  setVal(target, code);
  report(code.length);
})(${JSON.stringify(code)});
true;
`;

// ---------- capture inside flackle.com ----------

/** Redacted structure of a JSON value: keys and kinds, never message text. */
export type Shape = any;

/** Messages posted by CAPTURE_SCRIPT from inside the page. */
export type CaptureEvent =
  | { kind: "http"; data: { url: string; method: string; status: number; headers: Record<string, string>; contentType?: string; body?: Shape; response?: Shape; gif?: boolean } }
  | { kind: "ws"; data: { url: string } }
  | { kind: "wsframe"; data: Frame }
  | { kind: "frame"; data: { dir: "in" | "out"; type: string; shape: Shape } }
  | { kind: "socket"; data: { host: string } }
  | { kind: "rtc"; data: { state: string; path: string } }
  | { kind: "storage"; data: { href: string; cookie: string; localStorage: Record<string, string> } };

/**
 * Injected into flackle.com before its own scripts run (the same approach Fog Client uses on
 * desktop). It reports how the web app talks to its servers so the native app can do the same:
 * auth headers, the socket URL, auth-style socket frames, token-looking storage keys, and the
 * SHAPE of other requests and frames (field names and kinds). Text values are replaced with
 * "<str>", so message content, names and passwords never leave the page.
 */
export const CAPTURE_SCRIPT = `
(function () {
  if (window.__appCapture) return;
  window.__appCapture = true;
  var post = function (kind, data) {
    try { window.ReactNativeWebView.postMessage(JSON.stringify({ appCapture: 1, kind: kind, data: data })); } catch (e) {}
  };
  var AUTH_HEADER = /^(authorization|x-[\\w-]*(token|auth|session|csrf)[\\w-]*)$/i;
  var API = /\\/api\\//;
  var GIF = /tenor\\.googleapis\\.com|g\\.tenor\\.com|api\\.tenor\\.com|api\\.giphy\\.com|api\\.klipy\\.com|\\/gifs?(\\/|\\?|$)|tenor|giphy|klipy/i;
  var AUTH_FRAME = /auth|identify|hello|login|session|token|ready|resume|init|connect|subscribe/i;
  var KEEP = /^(type|kind|emoji|emoji_name|emoji_id|reaction|action|op|event|status|state|muted|deafened|self_mute|self_deaf|speaking|content_type|mime_type|method)$/i;
  var tpl = function (p) { return String(p).replace(/\\/\\d{3,}(?=\\/|$)/g, "/:id"); };

  var shape = function (v, d) {
    d = d || 0;
    if (d > 5) return "...";
    if (typeof File !== "undefined" && v instanceof File) return "<file:" + (v.type || "?") + ">";
    if (typeof Blob !== "undefined" && v instanceof Blob) return "<file:" + (v.type || "?") + ">";
    if (Array.isArray(v)) return v.length ? [shape(v[0], d + 1)] : [];
    if (v && typeof v === "object") {
      var o = {};
      Object.keys(v).slice(0, 40).forEach(function (k) {
        var x = v[k];
        o[k] = KEEP.test(k) && (typeof x === "string" || typeof x === "boolean" || typeof x === "number") && String(x).length < 40 ? x : shape(x, d + 1);
      });
      return o;
    }
    if (typeof v === "string") return /^\\d{6,}$/.test(v) ? "<id>" : /^https?:/.test(v) ? "<url>" : "<str>";
    if (typeof v === "number") return v > 1e9 ? "<id|time>" : "<num>";
    return typeof v;
  };
  var bodyShape = function (b) {
    try {
      if (!b) return undefined;
      if (typeof FormData !== "undefined" && b instanceof FormData) {
        var o = {};
        b.forEach(function (v, k) { o[k] = shape(v); });
        return { __form: o };
      }
      if (typeof b === "string") return shape(JSON.parse(b));
    } catch (e) {}
    return undefined;
  };

  var nativeFetch = window.fetch;
  window.fetch = function (input, init) {
    var url = "", headers = {}, method = "GET", body, ctype;
    try {
      url = new URL(typeof input === "string" || input instanceof URL ? String(input) : input.url, location.href).href;
      method = ((init && init.method) || (input && input.method) || "GET").toUpperCase();
      var h = new Headers((init && init.headers) || (input && input.headers) || {});
      h.forEach(function (v, k) { if (AUTH_HEADER.test(k)) headers[k] = v; if (k === "content-type") ctype = v; });
      if (method !== "GET") body = bodyShape(init && init.body);
      if (init && typeof FormData !== "undefined" && init.body instanceof FormData) ctype = "multipart/form-data";
    } catch (e) {}
    var p = nativeFetch.apply(this, arguments);
    p.then(function (res) {
      var gif = GIF.test(url);
      if (!API.test(url) && !gif) return;
      var send = function (resp) { post("http", { url: url, method: method, status: res.status, headers: gif ? {} : headers, contentType: ctype, body: body, response: resp, gif: gif }); };
      if (method === "GET" && !gif) return send();
      res.clone().json().then(function (j) { send(shape(j)); }, function () { send(); });
    }, function () {});
    return p;
  };

  var open = XMLHttpRequest.prototype.open, setH = XMLHttpRequest.prototype.setRequestHeader, xsend = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.open = function (m, u) { this.__appReq = { method: String(m).toUpperCase(), url: String(u), headers: {} }; return open.apply(this, arguments); };
  XMLHttpRequest.prototype.setRequestHeader = function (k, v) {
    if (this.__appReq) { if (AUTH_HEADER.test(k)) this.__appReq.headers[k] = v; if (/^content-type$/i.test(k)) this.__appReq.contentType = v; }
    return setH.apply(this, arguments);
  };
  XMLHttpRequest.prototype.send = function (b) {
    var r = this.__appReq, xhr = this;
    if (r) {
      if (r.method !== "GET") r.body = bodyShape(b);
      if (typeof FormData !== "undefined" && b instanceof FormData) r.contentType = "multipart/form-data";
      xhr.addEventListener("loadend", function () {
        try {
          var url = new URL(r.url, location.href).href;
          var gif = GIF.test(url);
          if (!API.test(url) && !gif) return;
          var resp; try { if (r.method !== "GET" || gif) resp = shape(JSON.parse(xhr.responseText)); } catch (e) {}
          post("http", { url: url, method: r.method, status: xhr.status, headers: gif ? {} : r.headers, contentType: r.contentType, body: r.body, response: resp, gif: gif });
        } catch (e) {}
      });
    }
    return xsend.apply(this, arguments);
  };

  var seenOut = {}, seenIn = {};
  var NativeWS = window.WebSocket;
  window.WebSocket = new Proxy(NativeWS, {
    construct: function (target, args, newTarget) {
      var ws = Reflect.construct(target, args, newTarget);
      try {
        var url = String(args[0]);
        if (/flackle\\.com/.test(url)) {
          post("ws", { url: url });
          var sent = 0, nativeSend = ws.send;
          ws.send = function (d) {
            try {
              if (typeof d === "string") {
                var f = JSON.parse(d);
                if (f && typeof f.type === "string") {
                  if (sent < 12 && AUTH_FRAME.test(f.type)) { sent++; post("wsframe", f); }
                  if (!seenOut[f.type]) { seenOut[f.type] = 1; post("frame", { dir: "out", type: f.type, shape: shape(f.payload) }); }
                }
              }
            } catch (e) {}
            return nativeSend.apply(this, arguments);
          };
          ws.addEventListener("message", function (ev) {
            try {
              if (typeof ev.data !== "string" || ev.data[0] !== "{") return;
              var f = JSON.parse(ev.data);
              if (f && typeof f.type === "string" && !seenIn[f.type]) { seenIn[f.type] = 1; post("frame", { dir: "in", type: f.type, shape: shape(f.payload) }); }
            } catch (e) {}
          });
        } else {
          try { post("socket", { host: new URL(url).host }); } catch (e) {}
        }
      } catch (e) {}
      return ws;
    }
  });

  if (window.RTCPeerConnection) {
    var NativePC = window.RTCPeerConnection;
    window.RTCPeerConnection = new Proxy(NativePC, {
      construct: function (t, a, nt) {
        var pc = Reflect.construct(t, a, nt);
        post("rtc", { state: "new", path: tpl(location.pathname) });
        pc.addEventListener("connectionstatechange", function () { post("rtc", { state: pc.connectionState, path: tpl(location.pathname) }); });
        return pc;
      }
    });
  }

  var snap = function () {
    var ls = {};
    try {
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i);
        if (/token|auth|session|jwt|access|refresh/i.test(k)) ls[k] = localStorage.getItem(k);
      }
    } catch (e) {}
    post("storage", { href: location.href, cookie: document.cookie, localStorage: ls });
  };
  window.addEventListener("load", snap);
  setInterval(snap, 2000);
})();
true;
`;

/** Folds one capture event into the session being built. */
export function applyCapture(s: Session, ev: CaptureEvent): Session {
  switch (ev.kind) {
    case "http": {
      let u: URL;
      try {
        u = new URL(ev.data.url);
      } catch {
        return s;
      }
      if (!/flackle\.com$/.test(u.hostname)) return s;
      const ok = ev.data.status >= 200 && ev.data.status < 400;
      const headers = { ...s.headers };
      for (const [k, v] of Object.entries(ev.data.headers || {})) if (v) headers[k.toLowerCase()] = v;
      const tpl = templatePath(u.pathname);
      const apiPaths = ok && ev.data.method.toUpperCase() === "GET" && !s.apiPaths.includes(tpl) ? [...s.apiPaths, tpl] : s.apiPaths;
      return { ...s, headers, apiPaths, apiOrigin: ok ? u.origin : s.apiOrigin };
    }
    case "ws":
      return /^wss?:\/\/[^/]*flackle\.com\//.test(ev.data.url) ? { ...s, wsUrl: ev.data.url } : s;
    case "wsframe": {
      const f = ev.data;
      if (!f || typeof f.type !== "string" || f.payload === undefined) return s;
      if (s.wsAuthFrames.some((x) => x.type === f.type)) return s;
      return { ...s, wsAuthFrames: [...s.wsAuthFrames, f].slice(0, 4) };
    }
    case "storage":
      return {
        ...s,
        cookie: ev.data.cookie || s.cookie,
        storageTokens: { ...s.storageTokens, ...(ev.data.localStorage || {}) },
      };
    default:
      return s;
  }
}

/** Best-effort signal that the person is signed in: Flackle's own API answered an authed call. */
export function looksSignedIn(s: Session, href: string): boolean {
  const onAuthPage = /\/(login|signin|sign-in|register|signup|auth)(\/|$|\?)/i.test(href);
  const authed = s.apiPaths.some((p) => /servers|conversations|channels|users|me/.test(p));
  return !onAuthPage && authed;
}

/** Pulls a usable bearer token out of a storage value (raw string or JSON with a token field). */
export function bearerFromStorage(tokens: Record<string, string>): string | undefined {
  for (const v of Object.values(tokens)) {
    if (!v) continue;
    const t = v.trim().replace(/^"|"$/g, "");
    if (/^[\w-]+\.[\w-]+\.[\w-]+$/.test(t) || /^[A-Za-z0-9_\-.]{24,}$/.test(t)) return t;
    try {
      const j = JSON.parse(v);
      const found = j?.access_token ?? j?.accessToken ?? j?.token ?? j?.state?.token ?? j?.state?.accessToken;
      if (typeof found === "string" && found.length > 16) return found;
    } catch {}
  }
  return undefined;
}
