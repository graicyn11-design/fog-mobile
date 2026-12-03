// GIF search the way Flackle's own picker does it (CONFIRMED from flackle.com/app): GET /api/gifs
// gives a KLIPY app key, and the picker searches KLIPY directly with it. If that ever stops
// working, a request learned during feature setup and then older guesses are tried. Results from
// the common GIF providers (Tenor, Giphy, KLIPY) and plain {url, preview} lists are understood.

import AsyncStorage from "@react-native-async-storage/async-storage";

import { klipyUrl, paths } from "./endpoints";
import { useLearned } from "./learned";
import { HttpError, type Rest } from "./rest";
import { normalizeGifs } from "./gifParse";
import type { Gif } from "./types";

export { mediaInText, normalizeGifs, previewOf } from "./gifParse";

const SEARCH = ["/api/gifs/search?q={q}", "/api/gif/search?q={q}", "/api/gifs?q={q}", "/api/tenor/search?q={q}", "/api/giphy/search?q={q}", "/api/klipy/search?q={q}", "/api/media/gifs/search?q={q}"];
const TRENDING = ["/api/gifs/trending", "/api/gifs/featured", "/api/gif/trending", "/api/tenor/featured", "/api/giphy/trending", "/api/klipy/trending"];
const KEY = (kind: string) => `flackle.gifPath.${kind}.v1`;

export class GifsNotSetUp extends Error {
  constructor() {
    super("GIF search isn't set up yet");
  }
}

async function viaLearned(rest: Rest, kind: "search" | "trending", q: string): Promise<Gif[] | null> {
  const learned = useLearned.getState().gifs.find((g) => g.kind === kind);
  if (!learned) return null;
  const url = learned.url.replace("{q}", encodeURIComponent(q));
  if (learned.flackle) {
    const u = new URL(url);
    return normalizeGifs(await rest.request(u.pathname + u.search));
  }
  const res = await fetch(url, { headers: { Accept: "application/json" } });
  if (!res.ok) throw new HttpError(res.status, new URL(url).pathname);
  return normalizeGifs(await res.json());
}

let klipy: { appKey: string; customerId: string; at: number } | null = null;

async function viaKlipy(rest: Rest, q: string): Promise<Gif[] | null> {
  if (!klipy || Date.now() - klipy.at > 6 * 3600_000) {
    let cfg: any = null;
    try {
      cfg = await rest.request(paths.gifConfig, { cache: "no-store" } as RequestInit);
    } catch {
      return null;
    }
    const k = cfg?.klipy;
    if (!k?.app_key) return null;
    klipy = { appKey: String(k.app_key), customerId: String(k.customer_id ?? ""), at: Date.now() };
  }
  const res = await fetch(klipyUrl(klipy.appKey, klipy.customerId, q), { headers: { Accept: "application/json" } });
  if (res.status === 429) throw new Error("KLIPY is busy right now. Try again in a bit.");
  if (!res.ok) {
    klipy = null;
    return null;
  }
  return normalizeGifs(await res.json());
}

/** Trending when the query is empty, otherwise a search. */
export async function liveGifs(rest: Rest, query: string): Promise<Gif[]> {
  const q = query.trim();
  const kind = q ? "search" : "trending";
  const confirmed = await viaKlipy(rest, q);
  if (confirmed) return confirmed;
  const learned = await viaLearned(rest, kind, q);
  if (learned) return learned;

  const remembered = await AsyncStorage.getItem(KEY(kind)).catch(() => null);
  const order = [...new Set([remembered, ...(kind === "search" ? SEARCH : TRENDING)].filter(Boolean) as string[])];
  for (const tpl of order) {
    try {
      const gifs = normalizeGifs(await rest.request(tpl.replace("{q}", encodeURIComponent(q))));
      if (tpl !== remembered) AsyncStorage.setItem(KEY(kind), tpl).catch(() => {});
      return gifs;
    } catch (e) {
      if (e instanceof HttpError && e.status === 401) break;
    }
  }
  throw new GifsNotSetUp();
}

