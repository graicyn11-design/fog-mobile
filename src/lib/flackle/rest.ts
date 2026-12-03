// HTTP to Flackle's API with your session, plus endpoint discovery for the paths that
// aren't confirmed yet (see endpoints.ts). Which candidate answered is remembered.

import AsyncStorage from "@react-native-async-storage/async-storage";

import { ORIGIN, candidates } from "./endpoints";
import { bearerFromStorage, type Session } from "./session";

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

  headers(): Record<string, string> {
    const h: Record<string, string> = {
      Accept: "application/json",
      Origin: ORIGIN,
      Referer: ORIGIN + "/",
      ...this.session.headers,
    };
    if (!Object.keys(this.session.headers).some((k) => k.toLowerCase() === "authorization")) {
      const bearer = bearerFromStorage(this.session.storageTokens);
      if (bearer) h.Authorization = `Bearer ${bearer}`;
    }
    // HttpOnly cookies already ride along via the shared cookie store; readable ones are added
    // explicitly too in case the platform didn't sync them.
    if (this.session.cookie) h.Cookie = this.session.cookie;
    return h;
  }

  async request<T = any>(path: string, init: RequestInit = {}): Promise<T> {
    const res = await fetch(this.origin + path, {
      ...init,
      credentials: "include",
      headers: { ...this.headers(), ...(init.body ? { "Content-Type": "application/json" } : {}), ...(init.headers as any) },
    });
    if (!res.ok) throw new HttpError(res.status, path, await res.text().catch(() => ""));
    const type = res.headers.get("content-type") || "";
    if (!type.includes("json")) throw new HttpError(res.status, path, "not JSON");
    return res.json();
  }

  /** Multipart upload with progress (fetch can't report upload progress; XHR can). */
  uploadFile(path: string, method: string, field: string, file: { uri: string; name: string; mimeType: string }, onProgress: (p: number) => void): Promise<any> {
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
