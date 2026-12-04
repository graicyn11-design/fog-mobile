// Link previews under messages, like Discord's embeds: the site, title, description and picture
// for links in a message, and a playable card for YouTube videos.
//
// CONFIRMED from flackle.com/app: GET /api/link-preview?url=… → { preview: { url, type, embeds:
// [{ providerName, providerUrl, title, titleUrl, description, author: { name, url }, imageUrl,
// thumbnailUrl, videoUrl, color }] }, token }. Messages can also carry those embeds already.

import { useEffect, useState } from "react";

import type { Rest } from "./flackle/rest";
import type { LinkEmbed } from "./flackle/types";
import { useChat } from "./store";

export type { LinkEmbed };

const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : undefined);

/** The video id of a YouTube link (watch, youtu.be, shorts, embed, live, music). */
export function youtubeIdOf(url: string): string | undefined {
  const m =
    url.match(/^https?:\/\/(?:www\.|m\.|music\.)?youtube\.com\/(?:watch\?(?:[^#]*&)?v=|shorts\/|embed\/|live\/|v\/)([\w-]{11})/i) ??
    url.match(/^https?:\/\/(?:www\.)?youtu\.be\/([\w-]{11})/i) ??
    url.match(/^https?:\/\/(?:www\.)?youtube-nocookie\.com\/embed\/([\w-]{11})/i);
  return m?.[1];
}

/** Seconds to start at, from a YouTube link's t= or start= (e.g. 90, 1m30s). */
export function youtubeStartOf(url: string): number | undefined {
  const m = url.match(/[?&#](?:t|start)=([\dhms]+)/i);
  if (!m) return undefined;
  const v = m[1];
  if (/^\d+$/.test(v)) return Number(v);
  const h = Number(v.match(/(\d+)h/)?.[1] ?? 0), mi = Number(v.match(/(\d+)m/)?.[1] ?? 0), s = Number(v.match(/(\d+)s/)?.[1] ?? 0);
  return h * 3600 + mi * 60 + s || undefined;
}

const MEDIA_FILE = /\.(?:gif|png|jpe?g|webp|mp4|webm|mov|m4v)(?:\?|$)/i;
const MEDIA_HOST = /^https?:\/\/(?:media\d*\.giphy\.com|i\.giphy\.com|(?:www\.)?giphy\.com|media\.tenor\.com|c\.tenor\.com|tenor\.com|static\.klipy\.com|media\.klipy\.com|cdn\.flackle\.com)\//i;
const FLACKLE_PAGE = /^https?:\/\/(?:www\.)?flackle\.com\/(?:invite|gift|app)\b/i;

/** Links in a message that get a preview (not pictures, GIFs, invites or links wrapped in <…>). */
export function previewLinks(content: string): string[] {
  if (!content) return [];
  const out: string[] = [];
  for (const m of content.matchAll(/(<)?(https?:\/\/[^\s<>]+)(>)?/g)) {
    if (m[1] && m[3]) continue; // <https://…> means "no preview", like on Discord
    let url = m[2].replace(/[),.!?]+$/, "");
    // A masked link: [text](url)
    if (url.endsWith(")") && !url.includes("(")) url = url.slice(0, -1);
    if (MEDIA_FILE.test(url) || MEDIA_HOST.test(url) || FLACKLE_PAGE.test(url)) continue;
    if (!out.includes(url)) out.push(url);
    if (out.length >= 3) break;
  }
  return out;
}

function fromEmbed(e: any, url: string): LinkEmbed {
  const titleUrl = str(e.titleUrl) ?? str(e.title_url) ?? str(e.url) ?? url;
  return {
    url,
    provider: str(e.providerName) ?? str(e.provider_name) ?? str(e.provider?.name),
    providerUrl: str(e.providerUrl) ?? str(e.provider_url) ?? str(e.provider?.url),
    title: str(e.title),
    titleUrl,
    description: str(e.description),
    author: str(e.author?.name) ?? str(e.author_name),
    authorUrl: str(e.author?.url) ?? str(e.author_url),
    imageUrl: str(e.imageUrl) ?? str(e.image_url) ?? str(e.image?.url),
    thumbnailUrl: str(e.thumbnailUrl) ?? str(e.thumbnail_url) ?? str(e.thumbnail?.url),
    videoUrl: str(e.videoUrl) ?? str(e.video_url),
    color: typeof e.color === "number" ? `#${e.color.toString(16).padStart(6, "0")}` : str(e.color),
    youtubeId: youtubeIdOf(titleUrl) ?? youtubeIdOf(url),
  };
}

function rest(): Rest | null {
  const b: any = useChat.getState().backend;
  return b?.kind === "live" ? (b.rest as Rest) : null;
}

const cache = new Map<string, LinkEmbed | null>();
const pending = new Map<string, Promise<LinkEmbed | null>>();

async function fetchPreview(url: string): Promise<LinkEmbed | null> {
  const yt = youtubeIdOf(url);
  const r = rest();
  if (!r) {
    // Demo: YouTube cards still show, with the video's own picture.
    return yt ? { url, provider: "YouTube", providerUrl: "https://www.youtube.com/", title: "YouTube video", titleUrl: url, imageUrl: `https://i.ytimg.com/vi/${yt}/hqdefault.jpg`, youtubeId: yt, color: "#ff0000" } : null;
  }
  try {
    const j: any = await r.request(`/api/link-preview?url=${encodeURIComponent(url)}`);
    const e = (j?.preview?.embeds ?? j?.embeds ?? [])[0];
    if (e) {
      const out = fromEmbed(e, url);
      if (yt && !out.imageUrl) out.imageUrl = `https://i.ytimg.com/vi/${yt}/hqdefault.jpg`;
      if (yt && !out.color) out.color = "#ff0000";
      return out.title || out.description || out.imageUrl || out.youtubeId ? out : null;
    }
  } catch {}
  return yt ? { url, provider: "YouTube", title: "YouTube video", titleUrl: url, imageUrl: `https://i.ytimg.com/vi/${yt}/hqdefault.jpg`, youtubeId: yt, color: "#ff0000" } : null;
}

/** The preview for a link: undefined while loading, null when there's none. */
export function useLinkPreview(url: string | undefined, known?: LinkEmbed): LinkEmbed | null | undefined {
  const [value, setValue] = useState<LinkEmbed | null | undefined>(() => (known ? known : url ? cache.get(url) : null));
  useEffect(() => {
    if (known || !url) return;
    if (cache.has(url)) return setValue(cache.get(url));
    let alive = true;
    let p = pending.get(url);
    if (!p) {
      p = fetchPreview(url).then((v) => {
        cache.set(url, v);
        pending.delete(url);
        return v;
      });
      pending.set(url, p);
    }
    p.then((v) => alive && setValue(v));
    return () => {
      alive = false;
    };
  }, [url, known]);
  return known ?? value;
}
