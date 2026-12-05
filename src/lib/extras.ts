// The rest of Flackle's web app, with the same calls it makes:
// channel notification settings, leaving servers, saved media, your typing indicator, server
// permissions and moderation (roles, nicknames, timeouts, kicks, bans), channel management,
// forwarding messages, lifts, gifts and profile cards ("bento": about me, links, music, games…).
// In demo mode these work on invented data or do nothing, so every screen can be tried.

import { create } from "zustand";

import { listFrom, toUser } from "./flackle/normalize";
import type { Rest } from "./flackle/rest";
import type { Id, User } from "./flackle/types";
import { usePeople } from "./members";
import { useChat } from "./store";

function rest(): Rest | null {
  const b: any = useChat.getState().backend;
  return b?.kind === "live" ? (b.rest as Rest) : null;
}
const json = (body: unknown) => ({ body: JSON.stringify(body) });
const FOREVER = "9999-12-31T23:59:59.000Z";
const untilFrom = (minutes: number | null) => (minutes === null ? null : minutes === Infinity ? FOREVER : new Date(Date.now() + minutes * 60_000).toISOString());

// ---------------------------------------------------------------- channel notification settings

export type ChannelLevel = "default" | "all" | "mentions" | "nothing";

export const useChannelPrefs = create<{ byKey: Record<string, { level?: ChannelLevel; mutedUntil?: number }>; loaded: Record<Id, boolean> }>()(() => ({
  byKey: {},
  loaded: {},
}));

/** Loads a server's per-channel notification settings (once per session). */
export async function loadChannelSettings(serverId: Id) {
  const r = rest();
  if (!r || useChannelPrefs.getState().loaded[serverId]) return;
  useChannelPrefs.setState((s) => ({ loaded: { ...s.loaded, [serverId]: true } }));
  try {
    const res = await r.request(`/api/servers/${serverId}/channel-settings`);
    const byKey: Record<string, { level?: ChannelLevel; mutedUntil?: number }> = {};
    for (const c of listFrom(res, "channel_settings", "settings")) {
      if (c?.channel_id == null) continue;
      byKey[`c:${serverId}:${c.channel_id}`] = { level: c.notification_level ?? undefined, mutedUntil: c.muted_until ? Date.parse(c.muted_until) || undefined : undefined };
    }
    useChannelPrefs.setState((s) => ({ byKey: { ...s.byKey, ...byKey } }));
  } catch {
    useChannelPrefs.setState((s) => ({ loaded: { ...s.loaded, [serverId]: false } }));
  }
}

export function channelMuted(key: string): boolean {
  const p = useChannelPrefs.getState().byKey[key];
  return !!p?.mutedUntil && p.mutedUntil > Date.now();
}

async function patchChannel(serverId: Id, channelId: Id, body: Record<string, unknown>) {
  await rest()?.request(`/api/servers/${serverId}/channels/${channelId}/settings`, { method: "PATCH", ...json(body) });
}

export async function setChannelMuted(serverId: Id, channelId: Id, minutes: number | null) {
  const key = `c:${serverId}:${channelId}`;
  const until = untilFrom(minutes);
  useChannelPrefs.setState((s) => ({ byKey: { ...s.byKey, [key]: { ...s.byKey[key], mutedUntil: until ? Date.parse(until) : undefined } } }));
  await patchChannel(serverId, channelId, until ? { muted_until: until } : { clear_muted_until: true, muted_until: null }).catch(() => {});
}

export async function setChannelLevel(serverId: Id, channelId: Id, level: ChannelLevel) {
  const key = `c:${serverId}:${channelId}`;
  useChannelPrefs.setState((s) => ({ byKey: { ...s.byKey, [key]: { ...s.byKey[key], level } } }));
  await patchChannel(serverId, channelId, { notification_level: level }).catch(() => {});
}

// ---------------------------------------------------------------- servers and channels

/** Leaves a server (Flackle's DELETE /api/servers/{id}/members/@me). */
export async function leaveServer(serverId: Id) {
  const r = rest();
  if (r) await r.call(`/api/servers/${serverId}/members/@me`, { method: "DELETE" });
  useChat.setState((s) => ({
    servers: s.servers.filter((x) => x.id !== serverId),
    rail: s.rail
      .map((i) => (i.kind === "folder" ? { ...i, folder: { ...i.folder, serverIds: i.folder.serverIds.filter((x) => x !== serverId) } } : i))
      .filter((i) => (i.kind === "server" ? i.id !== serverId : i.folder.serverIds.length > 0)),
    selectedServerId: s.selectedServerId === serverId ? null : s.selectedServerId,
  }));
  if (r) void useChat.getState().loadServers(true);
}

export async function createChannel(serverId: Id, name: string, kind: "text" | "voice" | "stats", categoryId?: Id) {
  const r = rest();
  if (r) await r.request(`/api/servers/${serverId}/channels`, { method: "POST", ...json({ name, type: kind, category_id: categoryId ?? null }) });
  await useChat.getState().loadChannels(serverId, true);
}

export async function updateChannel(serverId: Id, channelId: Id, fields: { name?: string; topic?: string }) {
  const r = rest();
  if (r) await r.request(`/api/servers/${serverId}/channels/${channelId}`, { method: "PATCH", ...json(fields) });
  useChat.setState((s) => ({ channels: { ...s.channels, [serverId]: (s.channels[serverId] ?? []).map((c) => (c.id === channelId ? { ...c, ...fields } : c)) } }));
}

export async function deleteChannel(serverId: Id, channelId: Id) {
  const r = rest();
  if (r) await r.call(`/api/servers/${serverId}/channels/${channelId}`, { method: "DELETE" });
  useChat.setState((s) => ({ channels: { ...s.channels, [serverId]: (s.channels[serverId] ?? []).filter((c) => c.id !== channelId) } }));
}

// ---------------------------------------------------------------- permissions and moderation

/** Flackle's permission bits (the same numbers its role editor uses). */
export const PERM = {
  VIEW: 1n,
  SEND: 2n,
  MANAGE_MESSAGES: 8n,
  CREATE_INVITE: 32n,
  KICK: 64n,
  BAN: 128n,
  MANAGE_CHANNELS: 256n,
  MANAGE_ROLES: 512n,
  MANAGE_SERVER: 1024n,
  MANAGE_NICKNAMES: 4096n,
  ADMIN: 8192n,
  TIMEOUT: 1n << 27n,
  PIN: 1n << 31n,
  MUTE_MEMBERS: 131072n,
  MOVE_MEMBERS: 262144n,
  DEAFEN_MEMBERS: 1n << 20n,
  VIDEO: 1n << 21n,
  VIEW_STATS: 1n << 24n,
  VIEW_AUDIT_LOG: 1n << 29n,
  MANAGE_EMOJI: 1n << 33n,
  MANAGE_PERMISSIONS: 1n << 30n,
  BULK_DELETE: 1n << 28n,
  SAVE_MEDIA: 1n << 32n,
} as const;

export const usePerms = create<{ bySrv: Record<Id, bigint>; owner: Record<Id, boolean> }>()(() => ({ bySrv: {}, owner: {} }));

export async function loadPerms(serverId: Id) {
  const r = rest();
  if (!r) {
    // Demo: you run Night Owls, so its moderation tools show.
    usePerms.setState((s) => ({ bySrv: { ...s.bySrv, [serverId]: serverId === "2001" ? PERM.ADMIN : PERM.VIEW | PERM.SEND }, owner: { ...s.owner, [serverId]: serverId === "2001" } }));
    return;
  }
  try {
    const res: any = await r.request(`/api/servers/${serverId}/permissions/@me`);
    const bits = BigInt(String(res?.permissions ?? "0"));
    usePerms.setState((s) => ({ bySrv: { ...s.bySrv, [serverId]: bits } }));
  } catch {}
}

/** Whether you can do something in a server (administrators can do everything). */
export function can(bits: bigint | undefined, perm: bigint): boolean {
  if (bits === undefined) return false;
  return (bits & PERM.ADMIN) !== 0n || (bits & perm) !== 0n;
}

export async function kickMember(serverId: Id, userId: Id) {
  await rest()?.call(`/api/servers/${serverId}/members/${userId}`, { method: "DELETE", ...json({}) });
  removeMemberLocally(serverId, userId);
}

export async function banMember(serverId: Id, userId: Id, reason?: string) {
  await rest()?.request(`/api/servers/${serverId}/bans`, { method: "POST", ...json({ user_id: userId, reason: reason || null }) });
  removeMemberLocally(serverId, userId);
}

export async function unbanMember(serverId: Id, userId: Id) {
  await rest()?.call(`/api/servers/${serverId}/bans/${userId}`, { method: "DELETE" });
}

export async function loadBans(serverId: Id): Promise<{ user: User; reason?: string }[]> {
  const r = rest();
  if (!r) return [{ user: { id: "1099", username: "spammy", displayName: "Spammy McSpam" }, reason: "posting links" }];
  const res = await r.request(`/api/servers/${serverId}/bans`);
  return listFrom(res, "bans").map((b: any) => ({ user: toUser(b.user ?? { id: b.user_id, username: b.username, display_name: b.display_name, avatar_url: b.avatar_url }), reason: b.reason ?? undefined }));
}

export async function timeoutMember(serverId: Id, userId: Id, seconds: number | null) {
  const r = rest();
  if (!r) return;
  if (seconds === null) await r.call(`/api/servers/${serverId}/members/${userId}/timeout`, { method: "DELETE" });
  else await r.request(`/api/servers/${serverId}/members/${userId}/timeout`, { method: "PUT", ...json({ duration_seconds: seconds }) });
}

export async function setMemberRoles(serverId: Id, userId: Id, roleIds: Id[]) {
  const r = rest();
  if (r) {
    // Flackle's web app sends what changed ({add, remove}); the whole list is the fallback.
    const before = usePeople.getState().byServer[serverId]?.members[userId]?.roleIds ?? [];
    const add = roleIds.filter((x) => !before.includes(x));
    const remove = before.filter((x) => !roleIds.includes(x));
    try {
      await r.request(`/api/servers/${serverId}/members/${userId}/roles`, { method: "PATCH", ...json({ add, remove }) });
    } catch {
      await r.request(`/api/servers/${serverId}/members/${userId}/roles`, { method: "PATCH", ...json({ role_ids: roleIds }) });
    }
  }
  usePeople.setState((s) => {
    const sp = s.byServer[serverId];
    const m = sp?.members[userId];
    if (!sp || !m) return {};
    return { byServer: { ...s.byServer, [serverId]: { ...sp, members: { ...sp.members, [userId]: { ...m, roleIds } } } } };
  });
}

export async function setNickname(serverId: Id, userId: Id, nickname: string) {
  await rest()?.request(`/api/servers/${serverId}/members/${userId}`, { method: "PATCH", ...json({ nickname: nickname || null }) });
  usePeople.setState((s) => {
    const sp = s.byServer[serverId];
    const m = sp?.members[userId];
    if (!sp || !m) return {};
    return { byServer: { ...s.byServer, [serverId]: { ...sp, members: { ...sp.members, [userId]: { ...m, nickname: nickname || undefined } } } } };
  });
}

function removeMemberLocally(serverId: Id, userId: Id) {
  usePeople.setState((s) => {
    const sp = s.byServer[serverId];
    if (!sp?.members[userId]) return {};
    const members = { ...sp.members };
    delete members[userId];
    return { byServer: { ...s.byServer, [serverId]: { ...sp, members } } };
  });
}

// ---------------------------------------------------------------- forwarding

export type ForwardTarget = { kind: "dm"; conversationId: Id } | { kind: "channel"; serverId: Id; channelId: Id };

/** Forwards a message to DMs and channels, with an optional note (Flackle's /api/messages/forward). */
export async function forwardMessage(messageId: Id, targets: ForwardTarget[], note?: string) {
  const r = rest();
  if (!r) return;
  const destinations = targets.map((t) => (t.kind === "dm" ? { conversation_id: t.conversationId } : { server_id: t.serverId, channel_id: t.channelId }));
  try {
    await r.request("/api/messages/forward", { method: "POST", ...json({ message_id: messageId, destinations, note: note || null }) });
  } catch (e: any) {
    if (!/HTTP 4(00|22)/.test(String(e?.message))) throw e;
    // The web app also names chats as "c:<conversation>" and "g:<server>:<channel>".
    const keys = targets.map((t) => (t.kind === "dm" ? `c:${t.conversationId}` : `g:${t.serverId}:${t.channelId}`));
    await r.request("/api/messages/forward", { method: "POST", ...json({ message_id: messageId, destinations: keys, note: note || null }) });
  }
}

// ---------------------------------------------------------------- saved media

export interface SavedItem {
  id: Id;
  url: string;
  name?: string;
  contentType?: string;
  width?: number;
  height?: number;
  size?: number;
}

export async function loadSaved(cursor?: string): Promise<{ items: SavedItem[]; cursor?: string; used?: number; budget?: number }> {
  const r = rest();
  if (!r) return { items: [] };
  const res: any = await r.request(`/api/media/saved${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ""}`);
  const items = listFrom(res, "items").map((it: any) => {
    const a = it.attachment ?? it.media ?? it;
    return {
      id: String(it.id ?? a.id ?? a.url),
      url: String(a.url ?? it.url ?? ""),
      name: a.file_name ?? a.name ?? undefined,
      contentType: a.content_type ?? undefined,
      width: Number(a.width) || undefined,
      height: Number(a.height) || undefined,
      size: Number(a.file_size) || undefined,
    };
  }).filter((x) => x.url);
  return { items, cursor: res?.next_cursor ?? res?.cursor ?? undefined, used: Number(res?.used) || undefined, budget: Number(res?.budget) || undefined };
}

/** Saves a photo, video or file from a message to your saved media (Flackle's POST /api/media/save {url}). */
export async function saveMediaUrl(url: string): Promise<{ used?: number; budget?: number }> {
  const r = rest();
  if (!r) return {};
  const j: any = await r.request("/api/media/save", { method: "POST", ...json({ url }) });
  return { used: j?.used != null ? Number(j.used) : undefined, budget: j?.budget != null ? Number(j.budget) : undefined };
}

export async function unsaveMedia(item: SavedItem) {
  await rest()?.request("/api/media/unsave", { method: "POST", ...json({ id: item.id, url: item.url }) });
}

// ---------------------------------------------------------------- your typing indicator

export async function saveTypingIndicator(v: { enabled: boolean; text: string; style: "dots" | "emojis"; emojis: string[] }) {
  const r = rest();
  if (!r) return;
  try {
    await r.request("/api/users/typing-indicator", { method: "PATCH", ...json(v) });
  } catch (e: any) {
    if (!/HTTP 4(00|22)/.test(String(e?.message))) throw e;
    await r.request("/api/users/typing-indicator", {
      method: "PATCH",
      ...json({ typing_indicator_enabled: v.enabled, typing_indicator_text: v.text, typing_indicator_style: v.style, typing_indicator_emojis: v.emojis }),
    });
  }
}

// ---------------------------------------------------------------- lifts and gifts

export interface Lift {
  id: Id;
  serverId?: Id;
  serverName?: string;
  expiresAt?: number;
}

export async function loadLifts(): Promise<Lift[]> {
  const r = rest();
  if (!r) return [{ id: "l1" }];
  const res = await r.request("/api/lifts");
  return listFrom(res, "lifts").map((l: any) => ({
    id: String(l.id),
    serverId: l.server_id != null ? String(l.server_id) : undefined,
    serverName: l.server_name ?? l.server?.name ?? undefined,
    expiresAt: l.expires_at ? Date.parse(l.expires_at) : undefined,
  }));
}

export async function assignLift(liftId: Id, serverId: Id) {
  await rest()?.request("/api/lifts/assign", { method: "POST", ...json({ lift_id: liftId, server_id: serverId }) });
}

export async function removeLift(liftId: Id) {
  await rest()?.request("/api/lifts/remove", { method: "POST", ...json({ lift_id: liftId }) });
}

export interface Gift {
  code: string;
  title: string;
  from?: User;
  claimed?: boolean;
  active?: boolean;
}

const toGift = (g: any): Gift => ({
  code: String(g.code ?? g.id),
  title: String(g.title ?? g.name ?? g.sku_name ?? g.product?.name ?? "Flackle gift"),
  from: g.sender || g.from ? toUser(g.sender ?? g.from) : undefined,
  claimed: !!(g.claimed || g.redeemed || g.claimed_at || g.redeemed_at),
  active: g.active ?? g.is_active ?? undefined,
});

export async function loadGifts(): Promise<Gift[]> {
  const r = rest();
  if (!r) return [];
  return listFrom(await r.request("/api/gifts"), "gifts").map(toGift);
}

export async function loadGift(code: string): Promise<Gift> {
  const r = rest();
  if (!r) return { code, title: "Flackle gift (demo)" };
  const res: any = await r.request(`/api/gifts/${encodeURIComponent(code)}`);
  return toGift(res?.gift ?? res);
}

export async function giftAction(code: string, action: "claim" | "reactivate" | "deactivate") {
  await rest()?.request(`/api/gifts/${encodeURIComponent(code)}/${action}`, { method: "POST", ...json({}) });
}

/** flackle.com/gift/CODE links in a message. */
export const giftCodesIn = (text: string) => [...text.matchAll(/https?:\/\/(?:www\.)?flackle\.com\/gift\/([A-Za-z0-9_-]{4,64})/g)].map((m) => m[1]).slice(0, 2);

// ---------------------------------------------------------------- profile cards (bento)

export interface BentoCard {
  type: string;
  title?: string;
  text?: string;
  url?: string;
  imageUrl?: string;
  timezone?: string;
  location?: string;
  games?: string[];
  links?: { label: string; url: string }[];
}

const str = (v: unknown) => (typeof v === "string" && v.trim() ? v : undefined);

export async function loadBento(userId: Id): Promise<BentoCard[]> {
  const r = rest();
  if (!r) return userId === "1001" ? [{ type: "aboutme", text: "night owl, builds weather widgets that are always wrong ☁️" }, { type: "time", timezone: "America/Denver", title: "Local time" }] : [];
  const res: any = await r.request(`/api/users/${userId}/bento`);
  const layout = res?.layout ?? res ?? {};
  const raw: any[] = [layout.mobile, layout.cards, layout.desktop].find((x) => Array.isArray(x) && x.length) ?? [];
  return raw.map((c: any) => {
    const d = c?.data ?? c?.content ?? c ?? {};
    // About me cards hold blocks: text, headings, links, pictures and social accounts.
    const blocks: any[] = Array.isArray(d?.blocks) ? [...d.blocks].sort((a, b) => Number(a?.order ?? 0) - Number(b?.order ?? 0)) : [];
    const blockText = blocks.filter((b) => b?.type === "markdown" || b?.type === "header").map((b) => (b.type === "header" ? `**${b.content ?? ""}**` : String(b.content ?? ""))).join("\n\n");
    const blockLinks = blocks
      .filter((b) => (b?.type === "link" && b.url) || (b?.type === "social" && b.username))
      .map((b) => (b.type === "social" ? { label: `${b.platform ?? "social"}: @${b.username}`, url: socialUrl(String(b.platform ?? ""), String(b.username)) } : { label: String(b.content || b.url), url: String(b.url) }));
    const blockImage = blocks.find((b) => b?.type === "image" && b.url)?.url;
    return {
      type: String(c?.type ?? c?.kind ?? d?.type ?? "text"),
      title: str(c?.title) ?? str(d?.title) ?? str(d?.heading),
      text: str(blockText) ?? str(d?.content) ?? str(d?.markdown) ?? str(d?.text) ?? str(d?.description) ?? str(typeof c?.content === "string" ? c.content : undefined),
      url: str(d?.url) ?? str(d?.link) ?? str(d?.spotify_url),
      imageUrl: str(blockImage) ?? (c?.type === "image" ? str(d?.url) : undefined) ?? str(d?.image_url) ?? str(d?.image) ?? str(d?.src),
      timezone: str(d?.timezone) ?? str(d?.tz),
      location: str(d?.location) ?? str(d?.city) ?? str(d?.name),
      games: Array.isArray(d?.games) ? d.games.map((g: any) => String(g?.name ?? g?.title ?? g)).filter(Boolean) : undefined,
      links: blockLinks.length ? blockLinks : Array.isArray(d?.links) ? d.links.map((l: any) => ({ label: String(l?.label ?? l?.title ?? l?.url ?? ""), url: String(l?.url ?? "") })).filter((l: any) => l.url) : undefined,
    };
  }).filter((c) => c.text || c.title || c.url || c.imageUrl || c.timezone || c.location || c.games?.length || c.links?.length);
}

function socialUrl(platform: string, user: string): string {
  const u = encodeURIComponent(user);
  const map: Record<string, string> = {
    twitter: `https://x.com/${u}`, x: `https://x.com/${u}`, instagram: `https://instagram.com/${u}`, tiktok: `https://tiktok.com/@${u}`,
    youtube: `https://youtube.com/@${u}`, twitch: `https://twitch.tv/${u}`, github: `https://github.com/${u}`, bluesky: `https://bsky.app/profile/${u}`,
    reddit: `https://reddit.com/user/${u}`, steam: `https://steamcommunity.com/id/${u}`, spotify: `https://open.spotify.com/user/${u}`,
  };
  return map[platform.toLowerCase()] ?? `https://${platform}.com/${u}`;
}

// Signed out: forget per-account state.
useChat.subscribe((s, prev) => {
  if (s.backend === prev.backend) return;
  useChannelPrefs.setState({ byKey: {}, loaded: {} });
  usePerms.setState({ bySrv: {}, owner: {} });
});
