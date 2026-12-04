// Your account, with the same calls Flackle's own settings make (CONFIRMED from flackle.com/app,
// read-only inspection):
//   PUT  /api/users/bento {layout: {version, cards: [{id, type, data}], desktop: [{id,w,h}], mobile: [...]}}
//   PUT  /api/users/card-colors {top, bottom}            profile card colors
//   POST /api/users/banner (multipart "image")           profile banner
//   GET|PUT /api/users/activity-settings {sharing, hidden_apps}
//   GET  /api/emoji → {packs, favourites, auto_subscribe, auto_subscribe_new}
//   PUT  /api/emoji/favourites {emojis}; PUT /api/emoji/settings {auto_subscribe, auto_subscribe_new}
//   PUT|DELETE /api/emoji-packs/{id}/subscription; POST /api/emoji-packs/{id}/emojis (multipart image, name)
//   GET  /api/gifs → {folders, saved}; POST /api/gifs/folders {name}; PATCH|DELETE /api/gifs/folders/{id}
//   POST /api/servers/@me/folders {name, color}; PATCH|DELETE /api/servers/@me/folders/{id} {name, color, emoji}
//   PUT  /api/servers/@me/settings {servers: [{server_id, position, folder_id | clear_folder}]}
//   GET  /api/moderation/warnings → {warnings}; POST /api/moderation/warnings/seen
//   GET|POST /api/gdpr {type: "data" | "delete"}; POST /api/gdpr/cancel-deletion
//   POST /api/reports {report_type, category, subcategory, additional_info, reported_user_id |
//        reported_message_id + reported_channel_id | reported_conversation_id, is_ongoing_issue,
//        is_immediate_danger}
// In demo mode these work on invented data.

import { create } from "zustand";

import { useCustomEmoji } from "./customEmoji";
import { listFrom } from "./flackle/normalize";
import type { Rest } from "./flackle/rest";
import type { Id, RailItem } from "./flackle/types";
import { useChat } from "./store";

function rest(): Rest | null {
  const b: any = useChat.getState().backend;
  return b?.kind === "live" ? (b.rest as Rest) : null;
}
const json = (body: unknown) => ({ body: JSON.stringify(body) });
const str = (v: unknown) => (typeof v === "string" && v ? v : undefined);
const newId = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);

// ---------------------------------------------------------------- profile cards

export type CardType = "text" | "section" | "link" | "image" | "music" | "game" | "time" | "weather" | "aboutme";

export interface AboutBlock {
  id: string;
  type: "markdown" | "header" | "link" | "image" | "social";
  content?: string;
  url?: string;
  platform?: string;
  username?: string;
  order: number;
}

export interface Card {
  id: string;
  type: CardType;
  data: { content?: string; title?: string; url?: string; games?: string[]; timezone?: string; location?: string; blocks?: AboutBlock[] };
}

export interface Placement { id: string; w: number; h: number }

export interface ProfileLayout {
  version: number;
  cards: Card[];
  desktop: Placement[];
  mobile: Placement[];
}

/** Each card's size on Flackle's profile grid (12 wide on computers). */
export const CARD_SIZES: Record<CardType, { w: number; h: number }> = {
  text: { w: 4, h: 2 }, link: { w: 2, h: 2 }, image: { w: 4, h: 4 }, music: { w: 4, h: 2 }, game: { w: 2, h: 4 },
  time: { w: 2, h: 2 }, weather: { w: 2, h: 2 }, section: { w: 12, h: 1 }, aboutme: { w: 3, h: 6 },
};

export const CARD_LABELS: Record<CardType, { name: string; hint: string; icon: string }> = {
  aboutme: { name: "About me", hint: "Text, headings, links and socials in one card", icon: "person-outline" },
  text: { name: "Note", hint: "Anything, in markdown", icon: "document-text-outline" },
  section: { name: "Section title", hint: "Splits your profile into parts", icon: "remove-outline" },
  link: { name: "Link", hint: "A website or social account", icon: "link-outline" },
  image: { name: "Picture", hint: "A link to an image", icon: "image-outline" },
  music: { name: "Music", hint: "A Spotify, Apple Music, TIDAL or Deezer link", icon: "musical-notes-outline" },
  game: { name: "Games", hint: "What you play", icon: "game-controller-outline" },
  time: { name: "Local time", hint: "So people know when you're around", icon: "time-outline" },
  weather: { name: "Weather", hint: "The weather where you are", icon: "partly-sunny-outline" },
};

export function newCard(type: CardType): Card {
  const data: Card["data"] =
    type === "aboutme" ? { blocks: [{ id: newId(), type: "markdown", content: "", order: 0 }] } : type === "game" ? { games: [] } : type === "time" ? { timezone: Intl.DateTimeFormat().resolvedOptions().timeZone } : {};
  return { id: newId(), type, data };
}

/** Whether Flackle would keep this card (it drops empty ones when saving). */
export function cardFilled(c: Card): boolean {
  const d = c.data;
  switch (c.type) {
    case "text": return !!d.content?.trim();
    case "section": return !!d.title?.trim();
    case "link": case "image": case "music": return !!d.url?.trim();
    case "game": return !!d.games?.length;
    case "time": return !!d.timezone;
    case "weather": return !!d.location?.trim();
    case "aboutme": return !!d.blocks?.some((b) => (b.type === "markdown" || b.type === "header" ? b.content?.trim() : b.type === "social" ? b.username?.trim() : b.url?.trim()));
  }
}

export async function loadMyLayout(): Promise<ProfileLayout> {
  const me = useChat.getState().me;
  const r = rest();
  if (!r || !me) return { version: 1, cards: [], desktop: [], mobile: [] };
  const res: any = await r.request(`/api/users/${me.id}/bento`);
  const l = res?.layout ?? res ?? {};
  const cards: Card[] = (Array.isArray(l.cards) ? l.cards : []).map((c: any) => ({ id: String(c.id ?? newId()), type: String(c.type) as CardType, data: c.data ?? {} }));
  const pl = (x: any): Placement[] => (Array.isArray(x) ? x.map((p: any) => ({ id: String(p.id), w: Number(p.w ?? 2), h: Number(p.h ?? 2) })) : []);
  return { version: Number(l.version ?? 1), cards, desktop: pl(l.desktop), mobile: pl(l.mobile) };
}

/** Saves your profile cards in the order given, keeping sizes you set on a computer. */
export async function saveMyLayout(prev: ProfileLayout, cards: Card[]) {
  const kept = cards.filter(cardFilled).map((c) => ({
    ...c,
    data: c.type === "aboutme" ? { ...c.data, blocks: (c.data.blocks ?? []).map((b, i) => ({ ...b, order: i })) } : c.data,
  }));
  const size = (list: Placement[], c: Card, cols: number) => {
    const old = list.find((p) => p.id === c.id);
    const d = CARD_SIZES[c.type] ?? { w: 2, h: 2 };
    return { id: c.id, w: Math.min(old?.w ?? d.w, cols), h: old?.h ?? d.h };
  };
  const layout = { version: prev.version || 1, cards: kept, desktop: kept.map((c) => size(prev.desktop, c, 12)), mobile: kept.map((c) => size(prev.mobile, c, 4)) };
  const r = rest();
  if (!r) return;
  await r.request(`/api/users/bento`, { method: "PUT", ...json({ layout }) });
}

export async function setCardColors(top: string | null, bottom: string | null) {
  await rest()?.request(`/api/users/card-colors`, { method: "PUT", ...json({ top, bottom }) });
}

export async function uploadBanner(file: { uri: string; name: string; mimeType: string }): Promise<string | undefined> {
  const r = rest();
  if (!r) return file.uri;
  const res: any = await r.uploadFile("/api/users/banner", "POST", "image", file, () => {});
  const url = str(res?.banner_url) ?? str(res?.url) ?? str(res?.user?.banner_url);
  const me = useChat.getState().me;
  if (me && url) useChat.setState({ me: { ...me, bannerUrl: url } });
  return url;
}

export async function removeBanner() {
  await rest()?.call("/api/users/banner", { method: "DELETE" });
  const me = useChat.getState().me;
  if (me) useChat.setState({ me: { ...me, bannerUrl: undefined } });
}

// ---------------------------------------------------------------- activity privacy

export async function loadActivitySettings(): Promise<{ sharing: boolean; hiddenApps: string[] }> {
  const r = rest();
  if (!r) return { sharing: true, hiddenApps: [] };
  const j: any = await r.request("/api/users/activity-settings");
  return { sharing: j?.sharing !== false, hiddenApps: Array.isArray(j?.hidden_apps) ? j.hidden_apps.map(String) : [] };
}

export async function saveActivitySettings(v: { sharing: boolean; hiddenApps: string[] }) {
  await rest()?.request("/api/users/activity-settings", { method: "PUT", ...json({ sharing: v.sharing, hidden_apps: v.hiddenApps }) });
}

// ---------------------------------------------------------------- emoji packs and favorites

export interface EmojiPack {
  id: Id;
  name: string;
  access?: string;
  serverId?: Id;
  sourceName?: string;
  sourceIconUrl?: string;
  emojis: { id: Id; name: string; url: string }[];
  subscribed: boolean;
  canManage: boolean;
  subscribers?: number;
}

interface EmojiStore {
  packs: EmojiPack[];
  favourites: string[];
  autoSubscribe: boolean;
  autoSubscribeNew: boolean;
  personalLimit?: number;
  loaded: boolean;
  load(force?: boolean): Promise<void>;
  toggleFavourite(token: string): Promise<void>;
  setSubscribed(pack: EmojiPack, on: boolean): Promise<void>;
  saveSettings(v: { autoSubscribe?: boolean; autoSubscribeNew?: boolean }): Promise<void>;
}

const DEMO_PACKS: EmojiPack[] = [
  { id: "p1", name: "Night Owls", sourceName: "Night Owls", emojis: [{ id: "9001", name: "owlwave", url: "https://cdn.flackle.com/emojis/9001" }], subscribed: true, canManage: true, subscribers: 41 },
];

export const useEmojiPacks = create<EmojiStore>()((set, get) => ({
  packs: [],
  favourites: [],
  autoSubscribe: true,
  autoSubscribeNew: true,
  loaded: false,

  async load(force) {
    if (get().loaded && !force) return;
    const r = rest();
    if (!r) return set({ packs: DEMO_PACKS, loaded: true });
    try {
      const j: any = await r.request("/api/emoji");
      set({
        loaded: true,
        packs: listFrom(j, "packs").map((p: any) => ({
          id: String(p.id),
          name: String(p.name ?? "Emoji"),
          access: str(p.access),
          serverId: p.server_id != null ? String(p.server_id) : undefined,
          sourceName: str(p.source_name),
          sourceIconUrl: str(p.source_icon_url),
          emojis: (p.emojis ?? []).map((e: any) => ({ id: String(e.id), name: String(e.name), url: String(e.url ?? `https://cdn.flackle.com/emojis/${e.id}`) })),
          subscribed: !!p.subscribed,
          canManage: !!p.can_manage,
          subscribers: p.subscriber_count != null ? Number(p.subscriber_count) : undefined,
        })),
        favourites: Array.isArray(j?.favourites) ? j.favourites.map((x: any) => String(typeof x === "string" ? x : x?.id ?? x?.emoji ?? "")).filter(Boolean) : [],
        autoSubscribe: j?.auto_subscribe !== false,
        autoSubscribeNew: j?.auto_subscribe_new !== false,
        personalLimit: j?.personal_pack_limit != null ? Number(j.personal_pack_limit) : undefined,
      });
    } catch {}
  },

  async toggleFavourite(token) {
    const cur = get().favourites;
    const next = cur.includes(token) ? cur.filter((x) => x !== token) : [token, ...cur].slice(0, 60);
    set({ favourites: next });
    await rest()?.request("/api/emoji/favourites", { method: "PUT", ...json({ emojis: next }) }).catch(() => set({ favourites: cur }));
  },

  async setSubscribed(pack, on) {
    set((s) => ({ packs: s.packs.map((p) => (p.id === pack.id ? { ...p, subscribed: on } : p)) }));
    try {
      await rest()?.call(`/api/emoji-packs/${pack.id}/subscription`, { method: on ? "PUT" : "DELETE" });
    } catch (e) {
      set((s) => ({ packs: s.packs.map((p) => (p.id === pack.id ? { ...p, subscribed: !on } : p)) }));
      throw e;
    }
    // The emoji picker's list of your custom emoji follows what you're subscribed to.
    void useCustomEmoji.getState().load();
  },

  async saveSettings(v) {
    const next = { autoSubscribe: v.autoSubscribe ?? get().autoSubscribe, autoSubscribeNew: v.autoSubscribeNew ?? get().autoSubscribeNew };
    set(next);
    await rest()?.request("/api/emoji/settings", { method: "PUT", ...json({ auto_subscribe: next.autoSubscribe, auto_subscribe_new: next.autoSubscribeNew }) });
  },
}));

/** Adds an emoji (a picture from your phone) to a pack you manage. */
export async function uploadEmoji(packId: Id, file: { uri: string; name: string; mimeType: string }, name: string) {
  const r = rest();
  if (!r) return;
  await r.uploadForm(`/api/emoji-packs/${packId}/emojis`, "POST", { image: file }, { name });
  await useEmojiPacks.getState().load(true);
}

export async function deleteEmoji(packId: Id, emojiId: Id) {
  await rest()?.call(`/api/emoji-packs/${packId}/emojis/${emojiId}`, { method: "DELETE" });
  await useEmojiPacks.getState().load(true);
}

// ---------------------------------------------------------------- GIF folders

export interface GifFolder { id: Id; name: string; iconUrl?: string; count?: number }

export async function loadGifFolders(): Promise<GifFolder[]> {
  const r = rest();
  if (!r) return [{ id: "f1", name: "reactions", count: 3 }];
  const j: any = await r.request("/api/gifs");
  return listFrom(j, "folders").map((f: any) => ({
    id: String(f.id),
    name: String(f.name ?? "Folder"),
    iconUrl: str(f.icon_url),
    count: Array.isArray(f.gifs) ? f.gifs.length : f.count != null ? Number(f.count) : undefined,
  }));
}

export async function createGifFolder(name: string) {
  await rest()?.request("/api/gifs/folders", { method: "POST", ...json({ name }) });
}

export async function renameGifFolder(id: Id, name: string) {
  await rest()?.request(`/api/gifs/folders/${id}`, { method: "PATCH", ...json({ name }) });
}

export async function deleteGifFolder(id: Id) {
  await rest()?.call(`/api/gifs/folders/${id}`, { method: "DELETE" });
}

// ---------------------------------------------------------------- server folders

export const FOLDER_COLORS = ["#5865f2", "#3ba55d", "#faa61a", "#ed4245", "#eb459e", "#9b59b6", "#1abc9c", "#99aab5"];

/** Saves where every server sits in your list (and which folder it's in), like Flackle does. */
async function saveRail(rail: RailItem[]) {
  useChat.setState({ rail });
  const r = rest();
  if (!r) return;
  const servers: Record<string, unknown>[] = [];
  let pos = 0;
  for (const item of rail) {
    if (item.kind === "server") servers.push({ server_id: item.id, position: pos++, clear_folder: true });
    else for (const id of item.folder.serverIds) servers.push({ server_id: id, position: pos++, folder_id: item.folder.id });
  }
  await r.request("/api/servers/@me/settings", { method: "PUT", ...json({ servers }) });
}

/** Makes a folder holding the given servers (where the first one was). */
export async function createServerFolder(name: string, color: string, serverIds: Id[]) {
  const r = rest();
  let id = `local-${Date.now()}`;
  if (r) {
    const res: any = await r.request("/api/servers/@me/folders", { method: "POST", ...json({ name, color }) });
    id = String(res?.folder?.id ?? res?.id ?? id);
  }
  const rail = useChat.getState().rail;
  const at = Math.max(0, rail.findIndex((i) => (i.kind === "server" ? serverIds.includes(i.id) : i.folder.serverIds.some((x) => serverIds.includes(x)))));
  const stripped = rail
    .map((i) => (i.kind === "folder" ? { ...i, folder: { ...i.folder, serverIds: i.folder.serverIds.filter((x) => !serverIds.includes(x)) } } : i))
    .filter((i) => (i.kind === "server" ? !serverIds.includes(i.id) : i.folder.serverIds.length > 0));
  const next: RailItem[] = [...stripped];
  next.splice(Math.min(at, next.length), 0, { kind: "folder", folder: { id, name, color, serverIds } });
  await saveRail(next);
}

export async function editServerFolder(folderId: Id, fields: { name?: string; color?: string }) {
  await rest()?.request(`/api/servers/@me/folders/${encodeURIComponent(folderId)}`, { method: "PATCH", ...json(fields) });
  useChat.setState((s) => ({ rail: s.rail.map((i) => (i.kind === "folder" && i.folder.id === folderId ? { ...i, folder: { ...i.folder, ...fields } } : i)) }));
}

/** Removes a folder; its servers stay, where the folder was. */
export async function deleteServerFolder(folderId: Id) {
  const rail = useChat.getState().rail;
  const next: RailItem[] = [];
  for (const i of rail) {
    if (i.kind === "folder" && i.folder.id === folderId) i.folder.serverIds.forEach((id) => next.push({ kind: "server", id }));
    else next.push(i);
  }
  await saveRail(next).catch(() => {});
  await rest()?.call(`/api/servers/@me/folders/${encodeURIComponent(folderId)}`, { method: "DELETE" }).catch(() => {});
}

/** Puts a server into a folder (or out of any folder with null). */
export async function moveServerToFolder(serverId: Id, folderId: Id | null) {
  const rail = useChat.getState().rail;
  const at = rail.findIndex((i) => (i.kind === "server" ? i.id === serverId : i.folder.serverIds.includes(serverId)));
  const stripped = rail
    .map((i) => (i.kind === "folder" ? { ...i, folder: { ...i.folder, serverIds: i.folder.serverIds.filter((x) => x !== serverId) } } : i))
    .filter((i) => (i.kind === "server" ? i.id !== serverId : i.folder.serverIds.length > 0));
  let next: RailItem[];
  if (folderId) next = stripped.map((i) => (i.kind === "folder" && i.folder.id === folderId ? { ...i, folder: { ...i.folder, serverIds: [...i.folder.serverIds, serverId] } } : i));
  else {
    next = [...stripped];
    next.splice(Math.min(Math.max(0, at), next.length), 0, { kind: "server", id: serverId });
  }
  await saveRail(next);
}

// ---------------------------------------------------------------- account standing and data

export interface Warning { id: Id; reason: string; at?: number; seen: boolean; serverName?: string; severity?: string }

export async function loadWarnings(): Promise<Warning[]> {
  const r = rest();
  if (!r) return [];
  const j: any = await r.request("/api/moderation/warnings");
  return listFrom(j, "warnings").map((w: any) => ({
    id: String(w.id ?? newId()),
    reason: String(w.reason ?? w.message ?? w.text ?? w.description ?? "Rule violation"),
    at: w.created_at ? Date.parse(w.created_at) : undefined,
    seen: !!(w.seen_at ?? w.seen),
    serverName: str(w.server_name) ?? str(w.server?.name),
    severity: str(w.severity) ?? str(w.level),
  }));
}

export async function markWarningsSeen() {
  await rest()?.call("/api/moderation/warnings/seen", { method: "POST" });
}

export interface DataRequest { id: Id; type: "data" | "delete" | string; submittedAt?: number; dueAt?: number; fulfilledAt?: number; cancelledAt?: number }

export async function loadDataRequests(): Promise<DataRequest[]> {
  const r = rest();
  if (!r) return [];
  const j: any = await r.request("/api/gdpr");
  return listFrom(j, "requests").map((x: any) => ({
    id: String(x.id),
    type: String(x.type),
    submittedAt: x.submitted_at ? Date.parse(x.submitted_at) : undefined,
    dueAt: x.due_at ? Date.parse(x.due_at) : undefined,
    fulfilledAt: x.fulfilled_at ? Date.parse(x.fulfilled_at) : undefined,
    cancelledAt: x.cancelled_at ? Date.parse(x.cancelled_at) : undefined,
  }));
}

/** "data": a copy of everything Flackle has on you, by email. "delete": deletes your account. */
export async function requestData(type: "data" | "delete") {
  await rest()?.request("/api/gdpr", { method: "POST", ...json({ type }) });
}

export async function cancelDeletion() {
  await rest()?.call("/api/gdpr/cancel-deletion", { method: "POST" });
}

/** Whether your account is waiting to be deleted (from /api/auth/me). */
export async function deletionPending(): Promise<boolean> {
  const r = rest();
  if (!r) return false;
  const me: any = await r.request("/api/auth/me").catch(() => null);
  return !!(me?.deletion_pending ?? me?.user?.deletion_pending);
}

// ---------------------------------------------------------------- reports

export const REPORT_CATEGORIES: { id: string; label: string }[] = [
  { id: "harassment", label: "Harassment or hate" },
  { id: "sexual_content", label: "Sexual or explicit content" },
  { id: "threats", label: "Threats or violence" },
  { id: "child_safety", label: "Child safety concern" },
  { id: "scam_fraud", label: "Scam or fraud" },
  { id: "privacy_doxing", label: "Privacy or doxing" },
  { id: "illegal", label: "Illegal or regulated content" },
  { id: "self_harm", label: "Self-harm or suicide content" },
  { id: "other", label: "Other rule violation" },
];

export type ReportTarget =
  | { kind: "user"; userId: Id }
  | { kind: "message"; messageId: Id; userId?: Id; serverId?: Id; channelId?: Id; conversationId?: Id };

export async function sendReport(target: ReportTarget, v: { category: string; details: string; ongoing: boolean; danger: boolean }) {
  const r = rest();
  if (!r) return;
  const body: Record<string, unknown> = {
    report_type: target.kind,
    category: v.category,
    subcategory: null,
    additional_info: v.details.trim() || null,
    is_ongoing_issue: v.ongoing,
    is_immediate_danger: v.danger,
  };
  if (target.kind === "user") body.reported_user_id = target.userId;
  else {
    body.reported_message_id = target.messageId;
    if (target.userId) body.reported_user_id = target.userId;
    if (target.channelId) body.reported_channel_id = target.channelId;
    if (target.conversationId) body.reported_conversation_id = target.conversationId;
  }
  await r.request("/api/reports", { method: "POST", ...json(body) });
}
