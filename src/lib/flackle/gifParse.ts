// Pure GIF helpers (no app imports): provider response parsing and finding image links in text.

import type { Gif } from "./types";

const str = (v: unknown) => (typeof v === "string" && v ? v : undefined);
const num = (v: unknown) => (typeof v === "number" ? v : typeof v === "string" && v ? Number(v) : undefined);

function fromItem(r: any, i: number): Gif | null {
  if (!r || typeof r !== "object") return null;
  if (typeof r.type === "string" && r.type !== "gif" && r.file) return null; // KLIPY ads and stickers
  const id = String(r.id ?? r.slug ?? i);
  // Tenor v2 / v1
  const mf = r.media_formats ?? r.media?.[0];
  if (mf) {
    const full = mf.gif ?? mf.mediumgif ?? mf.tinygif ?? mf.webp;
    const prev = mf.tinygif ?? mf.nanogif ?? mf.tinywebp ?? full;
    if (full?.url) return { id, url: full.url, preview: prev?.url ?? full.url, width: full.dims?.[0], height: full.dims?.[1] };
  }
  // Giphy
  if (r.images) {
    const im = r.images;
    const full = im.downsized_medium ?? im.original ?? im.fixed_width ?? im.downsized;
    const prev = im.fixed_width_downsampled ?? im.fixed_width_small ?? im.fixed_width ?? full;
    if (full?.url) return { id, url: full.url, preview: prev?.url ?? full.url, width: num(full.width), height: num(full.height) };
  }
  // Klipy
  if (r.file) {
    const pick = (size: string) => r.file?.[size]?.gif ?? r.file?.[size]?.webp;
    const full = pick("md") ?? pick("hd") ?? pick("sm");
    const prev = pick("sm") ?? pick("xs") ?? full;
    const video = r.file?.md?.mp4?.url ?? r.file?.hd?.mp4?.url;
    if (full?.url) return { id, url: full.url, preview: prev?.url ?? full.url, width: num(full.width), height: num(full.height), videoUrl: str(video) };
  }
  // Plain shapes
  const url = str(r.url) ?? str(r.gif_url) ?? str(r.gif) ?? str(r.src) ?? str(r.media_url) ?? str(r.original_url);
  if (!url) return null;
  return {
    id,
    url,
    preview: str(r.preview) ?? str(r.preview_url) ?? str(r.thumbnail) ?? str(r.thumbnail_url) ?? str(r.tiny_url) ?? url,
    width: num(r.width),
    height: num(r.height),
  };
}

export function normalizeGifs(json: any): Gif[] {
  const list =
    (Array.isArray(json) && json) ||
    json?.results ||
    (Array.isArray(json?.data) ? json.data : json?.data?.data) ||
    json?.gifs ||
    json?.items ||
    json?.data?.results ||
    [];
  return (Array.isArray(list) ? list : []).map(fromItem).filter((g): g is Gif => !!g);
}

/** Direct image/GIF links inside a message (shown inline instead of as text). */
const MEDIA_URL =
  /(https?:\/\/[^\s<>]+?\.(?:gif|png|jpe?g|webp|mp4|webm|mov|m4v)(?:\?[^\s<>]*)?)(?=[\s)]|$)|(https?:\/\/(?:media\d*\.giphy\.com|i\.giphy\.com|media\.tenor\.com|c\.tenor\.com|static\.klipy\.com|media\.klipy\.com)\/[^\s<>]+)|(data:image\/(?:gif|png|webp|jpeg);base64,[A-Za-z0-9+/=]+)/gi;
const GIPHY_PAGE = /^https?:\/\/(?:www\.)?giphy\.com\/gifs\/(?:[\w-]*-)?([A-Za-z0-9]+)\/?$/;

export function mediaInText(content: string): { urls: string[]; onlyMedia: boolean } {
  const text = content.trim();
  const giphy = text.match(GIPHY_PAGE);
  if (giphy) return { urls: [`https://i.giphy.com/${giphy[1]}.gif`], onlyMedia: true };
  const urls = [...text.matchAll(MEDIA_URL)].map((m) => m[0]).slice(0, 3);
  const rest = urls.reduce((t, u) => t.replace(u, ""), text).trim();
  return { urls, onlyMedia: urls.length > 0 && rest === "" };
}

/** Short text for list rows and notifications. */
export function previewOf(content: string): string {
  const { onlyMedia, urls } = mediaInText(content);
  if (onlyMedia) return /\.gif|giphy|tenor|klipy|image\/gif/i.test(urls[0]) ? "GIF" : /\.(mp4|webm|mov|m4v)(\?|$)/i.test(urls[0]) ? "Video" : "Photo";
  // Custom emoji read as their name.
  return content.replace(/<a?:([\w~-]+):\d+>/g, ":$1:");
}
