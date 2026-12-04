// HTTP to Flackle's API with your session, plus endpoint discovery for the paths that
// aren't confirmed yet (see endpoints.ts). Which candidate answered is remembered.

import AsyncStorage from "@react-native-async-storage/async-storage";

import { ORIGIN, REFRESH_PATH, candidates } from "./endpoints";
import type { Session } from "./session";

export class HttpError extends Error {
  constructor(public status: number, public path: string, body?: string) {
    super(`HTTP ${status} for ${path}${body ? `: ${body.slice(0, 160)}` : ""}`);
  }
}

export type Resource = keyof typeof candidates;

const RESOLVED_KEY = "flackle.endpoints.v1";

export interface ProbeLog {
  resource: Resource;
  path: string;
  status: number | "error";
  at: number;
}

export class Rest {
  private resolved: Partial<Record<Resource, string>> = {};
  private loaded = false;
  readonly probes: ProbeLog[] = [];

  constructor(private session: Session) {}

  get origin() {
    return this.session.apiOrigin || ORIGIN;
  }

  // Flackle signs requests with its session cookies, which the web view shares with the app's
  // own requests. Setting a Cookie header by hand would replace them, so none is added here.
  headers(): Record<string, string> {
    return {
      Accept: "application/json",
      Origin: ORIGIN,
      Referer: ORIGIN + "/app",
      "X-Requested-With": "XMLHttpRequest",
      ...this.session.headers,
    };
  }

  private refreshing: Promise<boolean> | null = null;
  private refreshedAt = 0;

  /** Flackle's access cookie is short-lived; this trades the refresh cookie for a new one. */
  refresh(): Promise<boolean> {
    if (Date.now() - this.refreshedAt < 5000) return Promise.resolve(true);
    if (!this.refreshing) {
      this.refreshing = fetch(ORIGIN + REFRESH_PATH, { method: "POST", credentials: "include", headers: this.headers() })
        .then((r) => {
          if (r.ok) this.refreshedAt = Date.now();
          return r.ok;
        })
        .catch(() => false)
        .finally(() => {
          this.refreshing = null;
        });
    }
    return this.refreshing;
  }

  /** fetch with the session, refreshing once and retrying when the access cookie has expired. */
  async raw(path: string, init: RequestInit = {}): Promise<Response> {
    const go = () =>
      fetch(path.startsWith("http") ? path : this.origin + path, {
        ...init,
        credentials: "include",
        headers: { ...this.headers(), ...(typeof init.body === "string" ? { "Content-Type": "application/json" } : {}), ...(init.headers as any) },
      });
    let res = await go();
    if (res.status === 401 && (await this.refresh())) res = await go();
    return res;
  }

  async request<T = any>(path: string, init: RequestInit = {}): Promise<T> {
    const res = await this.raw(path, init);
    if (!res.ok) throw new HttpError(res.status, path, await res.text().catch(() => ""));
    const type = res.headers.get("content-type") || "";
    if (!type.includes("json")) throw new HttpError(res.status, path, "not JSON");
    return res.json();
  }

  /** Like request, for calls that may answer with no body (204). */
  async call(path: string, init: RequestInit = {}): Promise<any> {
    const res = await this.raw(path, init);
    if (!res.ok) throw new HttpError(res.status, path, await res.text().catch(() => ""));
    const text = await res.text().catch(() => "");
    try {
      return text ? JSON.parse(text) : null;
    } catch {
      return null;
    }
  }

  /** Multipart upload with progress (fetch can't report upload progress; XHR can). */
  async uploadFile(path: string, method: string, field: string, file: { uri: string; name: string; mimeType: string }, onProgress: (p: number) => void): Promise<any> {
    try {
      return await this.uploadOnce(path, method, field, file, onProgress);
    } catch (e) {
      if (e instanceof HttpError && e.status === 401 && (await this.refresh())) return this.uploadOnce(path, method, field, file, onProgress);
      throw e;
    }
  }

  private uploadOnce(path: string, method: string, field: string, file: { uri: string; name: string; mimeType: string }, onProgress: (p: number) => void): Promise<any> {
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open(method, this.origin + path);
      xhr.withCredentials = true;
      for (const [k, v] of Object.entries(this.headers())) if (k.toLowerCase() !== "content-type") xhr.setRequestHeader(k, v);
      xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(e.loaded / e.total);
      xhr.onload = () => {
        this.probes.push({ resource: "upload" as any, path, status: xhr.status, at: Date.now() });
        if (xhr.status < 200 || xhr.status >= 300) return reject(new HttpError(xhr.status, path, xhr.responseText));
        try {
          resolve(JSON.parse(xhr.responseText));
        } catch {
          reject(new HttpError(xhr.status, path, "not JSON"));
        }
      };
      xhr.onerror = () => reject(new Error(`Upload failed for ${path}`));
      const form = new FormData();
      // React Native's FormData takes {uri, name, type} for files on disk.
      form.append(field, { uri: file.uri, name: file.name, type: file.mimeType } as any);
      xhr.send(form);
    });
  }

  /** Multipart with several fields: files ({uri, name, mimeType}) and plain text values. */
  async uploadForm(path: string, method: string, files: Record<string, { uri: string; name: string; mimeType: string }>, fields: Record<string, string> = {}): Promise<any> {
    const send = async () => {
      const form = new FormData();
      for (const [k, f] of Object.entries(files)) form.append(k, { uri: f.uri, name: f.name, type: f.mimeType } as any);
      for (const [k, v] of Object.entries(fields)) form.append(k, v);
      const headers = { ...this.headers() } as Record<string, string>;
      return fetch(this.origin + path, { method, body: form as any, credentials: "include", headers });
    };
    let res = await send();
    if (res.status === 401 && (await this.refresh())) res = await send();
    if (!res.ok) throw new HttpError(res.status, path, await res.text().catch(() => ""));
    const text = await res.text().catch(() => "");
    try {
      return text ? JSON.parse(text) : null;
    } catch {
      return null;
    }
  }

  private async loadResolved() {
    if (this.loaded) return;
    this.loaded = true;
    try {
      this.resolved = JSON.parse((await AsyncStorage.getItem(RESOLVED_KEY)) || "{}");
    } catch {}
  }

  /**
   * GETs a resource whose path isn't confirmed: the remembered path first, then paths seen at
   * sign-in that match a candidate, then the remaining candidates.
   */
  async discover<T = any>(resource: Resource, id?: string): Promise<{ json: T; path: string }> {
    await this.loadResolved();
    const fill = (p: string) => (id ? p.replace(":id", id) : p);
    const list = candidates[resource];
    const seen = list.filter((c) => this.session.apiPaths.includes(c));
    const order = [...new Set([this.resolved[resource], ...seen, ...list].filter(Boolean) as string[])];
    let lastErr: unknown;
    for (const tpl of order) {
      const path = fill(tpl);
      try {
        const json = await this.request<T>(path);
        this.probes.push({ resource, path, status: 200, at: Date.now() });
        if (this.resolved[resource] !== tpl) {
          this.resolved[resource] = tpl;
          AsyncStorage.setItem(RESOLVED_KEY, JSON.stringify(this.resolved)).catch(() => {});
        }
        return { json, path };
      } catch (e) {
        this.probes.push({ resource, path, status: e instanceof HttpError ? e.status : "error", at: Date.now() });
        lastErr = e;
        if (e instanceof HttpError && e.status === 401) break; // signed out: no point trying more
      }
    }
    throw lastErr ?? new Error(`No endpoint answered for ${resource}`);
  }

  resolvedPaths() {
    return { ...this.resolved };
  }

  static async forgetResolved() {
    await AsyncStorage.removeItem(RESOLVED_KEY);
  }
}
