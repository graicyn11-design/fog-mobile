// GIF search through Flackle's own GIF picker: the request it makes is learned at sign-in or
// during feature setup; until then, likely Flackle API paths are tried. Results from the common
// GIF providers (Tenor, Giphy, Klipy) and plain {url, preview} lists are all understood.

import AsyncStorage from "@react-native-async-storage/async-storage";

import { useLearned } from "./learned";
import { HttpError, type Rest } from "./rest";
import { normalizeGifs } from "./gifParse";
import type { Gif } from "./types";

export { mediaInText, normalizeGifs, previewOf } from "./gifParse";

const SEARCH = ["/api/gifs/search?q={q}", "/api/gif/search?q={q}", "/api/gifs?q={q}", "/api/tenor/search?q={q}", "/api/giphy/search?q={q}", "/api/klipy/search?q={q}", "/api/media/gifs/search?q={q}"];
const TRENDING = ["/api/gifs/trending", "/api/gifs/featured", "/api/gif/trending", "/api/tenor/featured", "/api/giphy/trending", "/api/klipy/trending", "/api/gifs"];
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

/** Trending when the query is empty, otherwise a search. */
export async function liveGifs(rest: Rest, query: string): Promise<Gif[]> {
  const q = query.trim();
  const kind = q ? "search" : "trending";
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

