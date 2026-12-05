// Server owner and admin tools, with the same calls Flackle's own server settings make
// (CONFIRMED from flackle.com/app, read-only inspection):
//   POST   /api/servers {name}                                   create a server
//   GET    /api/servers/{s}                                      name, description, icon, banner, defaults
//   PATCH  /api/servers/{s} {name, description, default_notification_level, system_messages}
//   DELETE /api/servers/{s} {confirm_name, password}             delete a server
//   POST/DELETE /api/servers/{s}/icon | /banner (multipart "image")
//   GET    /api/servers/{s}/roles; PATCH /api/servers/{s}/roles/batch (multipart "changes" =
//          {updates, creates, deletes}) — the role editor
//   POST   /api/servers/{s}/categories {name}; PATCH|DELETE /api/servers/{s}/categories/{id}
//   GET|POST /api/servers/{s}/invites {max_uses, expires_at, channel_id, force_new}; DELETE …/invites/{code}
//   PUT    /api/servers/{s}/vanity {code}; PUT …/vanity/pause {paused}
//   POST   /api/servers/{s}/transfer {new_owner_user_id, confirm_name, password}; …/transfer/cancel
//   GET    /api/servers/{s}/audit-log?limit&before&action_type&actor_id → {entries, has_more}
//   GET    /api/servers/{s}/channels/{stats channel}/analytics/bundle, /analytics/calendar?year,
//          /analytics/punchcard?days
//   POST   /api/servers/{s}/channels/{c}/voice/members/{u}/server-mute {muted} | /server-deafen
//          {deafened} | /disconnect; moving someone is …/channels/{target}/voice/members/{u}/move
// In demo mode these work on invented data.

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
const str = (v: unknown) => (typeof v === "string" && v ? v : undefined);

/** Flackle's error text, when it sent one ("Wrong password", "Name doesn't match"…). */
export function errorText(e: unknown, fallback: string): string {
  const m = String((e as any)?.message ?? "");
  const body = m.split(": ").slice(1).join(": ");
  try {
    const j = JSON.parse(body);
    if (typeof j?.error === "string") return j.error;
    if (typeof j?.message === "string") return j.message;
  } catch {}
  return fallback;
}

// ---------------------------------------------------------------- the server itself

export interface ServerInfo {
  id: Id;
  name: string;
  description?: string;
  iconUrl?: string;
  bannerUrl?: string;
  ownerId?: Id;
  defaultNotificationLevel: "all" | "mentions" | "nothing";
  joinChannelId?: Id;
  liftChannelId?: Id;
}

export async function loadServerInfo(serverId: Id): Promise<ServerInfo> {
  const r = rest();
  if (!r) {
    const s = useChat.getState().servers.find((x) => x.id === serverId);
    return { id: serverId, name: s?.name ?? "Server", description: "A cozy server for night owls.", iconUrl: s?.iconUrl, ownerId: useChat.getState().me?.id, defaultNotificationLevel: "mentions" };
  }
  const j: any = await r.request(`/api/servers/${serverId}`);
  const s = j?.server ?? j;
  return {
    id: String(s.id ?? serverId),
    name: String(s.name ?? "Server"),
    description: str(s.description),
    iconUrl: str(s.icon_url),
    bannerUrl: str(s.banner_url),
    ownerId: s.owner_id != null ? String(s.owner_id) : undefined,
    defaultNotificationLevel: s.default_notification_level === "all" || s.default_notification_level === "nothing" ? s.default_notification_level : "mentions",
    joinChannelId: s.system_messages?.join_channel_id != null ? String(s.system_messages.join_channel_id) : undefined,
    liftChannelId: s.system_messages?.lift_channel_id != null ? String(s.system_messages.lift_channel_id) : undefined,
  };
}

export async function updateServer(
  serverId: Id,
  fields: { name?: string; description?: string | null; defaultNotificationLevel?: string; joinChannelId?: Id | null; liftChannelId?: Id | null }
) {
  const body: Record<string, unknown> = {};
  if (fields.name !== undefined) body.name = fields.name;
  if (fields.description !== undefined) body.description = fields.description;
  if (fields.defaultNotificationLevel !== undefined) body.default_notification_level = fields.defaultNotificationLevel;
  if (fields.joinChannelId !== undefined || fields.liftChannelId !== undefined) {
    body.system_messages = {
      ...(fields.joinChannelId !== undefined ? { join_channel_id: fields.joinChannelId } : {}),
      ...(fields.liftChannelId !== undefined ? { lift_channel_id: fields.liftChannelId } : {}),
    };
  }
  await rest()?.request(`/api/servers/${serverId}`, { method: "PATCH", ...json(body) });
  if (fields.name) useChat.setState((s) => ({ servers: s.servers.map((x) => (x.id === serverId ? { ...x, name: fields.name! } : x)) }));
}

export async function uploadServerImage(serverId: Id, which: "icon" | "banner", file: { uri: string; name: string; mimeType: string }) {
  const r = rest();
  if (!r) {
    if (which === "icon") useChat.setState((s) => ({ servers: s.servers.map((x) => (x.id === serverId ? { ...x, iconUrl: file.uri } : x)) }));
    return file.uri;
  }
  const res: any = await r.uploadFile(`/api/servers/${serverId}/${which}`, "POST", "image", file, () => {});
  const url = str(res?.[`${which}_url`]) ?? str(res?.url) ?? str(res?.server?.[`${which}_url`]);
  if (which === "icon" && url) useChat.setState((s) => ({ servers: s.servers.map((x) => (x.id === serverId ? { ...x, iconUrl: url } : x)) }));
  return url;
}

export async function removeServerImage(serverId: Id, which: "icon" | "banner") {
  await rest()?.call(`/api/servers/${serverId}/${which}`, { method: "DELETE" });
  if (which === "icon") useChat.setState((s) => ({ servers: s.servers.map((x) => (x.id === serverId ? { ...x, iconUrl: undefined } : x)) }));
}

/** Makes a new server and opens it. */
export async function createServer(name: string, icon?: { uri: string; name: string; mimeType: string }): Promise<Id> {
  const r = rest();
  let id: Id;
  if (!r) {
    id = String(Date.now());
    useChat.setState((s) => ({ servers: [...s.servers, { id, name }], rail: [...s.rail, { kind: "server", id }], selectedServerId: id }));
    return id;
  }
  const res: any = await r.request(`/api/servers`, { method: "POST", ...json({ name }) });
  id = String(res?.server?.id ?? res?.id);
  if (icon) await uploadServerImage(id, "icon", icon).catch(() => {});
  await useChat.getState().loadServers(true);
  useChat.setState({ selectedServerId: id });
  return id;
}

/** Deletes a server you own. Flackle asks for its exact name and your password. */
export async function deleteServer(serverId: Id, confirmName: string, password: string) {
  await rest()?.call(`/api/servers/${serverId}`, { method: "DELETE", ...json({ confirm_name: confirmName, password }) });
  useChat.setState((s) => ({
    servers: s.servers.filter((x) => x.id !== serverId),
    rail: s.rail
      .map((i) => (i.kind === "folder" ? { ...i, folder: { ...i.folder, serverIds: i.folder.serverIds.filter((x) => x !== serverId) } } : i))
      .filter((i) => (i.kind === "server" ? i.id !== serverId : i.folder.serverIds.length > 0)),
    selectedServerId: s.selectedServerId === serverId ? (s.servers.find((x) => x.id !== serverId)?.id ?? null) : s.selectedServerId,
  }));
}

/** Asks someone to take over a server you own (they accept on Flackle). */
export async function transferServer(serverId: Id, newOwnerId: Id, confirmName: string, password: string) {
  await rest()?.request(`/api/servers/${serverId}/transfer`, { method: "POST", ...json({ new_owner_user_id: newOwnerId, confirm_name: confirmName, password }) });
}

export async function cancelTransfer(serverId: Id) {
  await rest()?.call(`/api/servers/${serverId}/transfer/cancel`, { method: "POST" });
}

/** Answers someone's request to hand you their server. */
export async function answerTransfer(serverId: Id, accept: boolean) {
  await rest()?.call(`/api/servers/${serverId}/transfer/${accept ? "accept" : "deny"}`, { method: "POST" });
  if (accept) void useChat.getState().loadServers(true);
}

// ---------------------------------------------------------------- roles

export interface RoleFull {
  id: Id;
  name: string;
  color?: string;
  position: number;
  everyone: boolean;
  hoist: boolean;
  mentionable: boolean;
  iconEmoji?: string;
  permissions: bigint;
  updatedAt?: string;
}

export async function loadRolesFull(serverId: Id): Promise<RoleFull[]> {
  const r = rest();
  if (!r) {
    return [
      { id: "r1", name: "Night Shift", color: "#c49bff", position: 3, everyone: false, hoist: true, mentionable: true, permissions: 8n | 64n },
      { id: "r2", name: "Regulars", color: "#3ba55d", position: 2, everyone: false, hoist: false, mentionable: false, permissions: 0n },
      { id: "r0", name: "@everyone", position: 0, everyone: true, hoist: false, mentionable: false, permissions: 1n | 2n | 16384n | 32768n | 65536n },
    ];
  }
  const res: any = await r.request(`/api/servers/${serverId}/roles`);
  return listFrom(res, "roles")
    .map((x: any) => ({
      id: String(x.id),
      name: String(x.name ?? "role"),
      color: str(x.color) && x.color !== "#000000" ? x.color : undefined,
      position: Number(x.position ?? 0),
      everyone: !!x.is_everyone,
      hoist: !!x.hoist,
      mentionable: !!x.mentionable,
      iconEmoji: str(x.icon_emoji),
      permissions: (() => {
        try {
          return BigInt(String(x.permissions ?? "0"));
        } catch {
          return 0n;
        }
      })(),
      updatedAt: str(x.updated_at),
    }))
    .sort((a, b) => b.position - a.position);
}

export interface RoleEdit {
  name?: string;
  color?: string | null;
  hoist?: boolean;
  mentionable?: boolean;
  permissions?: bigint;
  iconEmoji?: string | null;
}

/**
 * Saves role changes the way Flackle's role editor does: one batch with the updates, new roles
 * and deleted roles, each update carrying the version it was based on.
 */
export async function saveRoles(serverId: Id, changes: { updates?: { role: RoleFull; edit: RoleEdit }[]; creates?: RoleEdit[]; deletes?: RoleFull[]; order?: Id[] }) {
  const r = rest();
  if (!r) return;
  const fields = (e: RoleEdit) => ({
    ...(e.name !== undefined ? { name: e.name } : {}),
    ...(e.color !== undefined ? { color: e.color } : {}),
    ...(e.hoist !== undefined ? { hoist: e.hoist } : {}),
    ...(e.mentionable !== undefined ? { mentionable: e.mentionable } : {}),
    ...(e.permissions !== undefined ? { permissions: e.permissions.toString() } : {}),
    ...(e.iconEmoji !== undefined ? { icon_emoji: e.iconEmoji } : {}),
  });
  const body = {
    updates: (changes.updates ?? []).map(({ role, edit }) => ({ id: role.id, expected_updated_at: role.updatedAt ?? null, ...fields(edit) })),
    creates: (changes.creates ?? []).map((e, i) => ({ id: `draft:${Date.now()}${i}`, name: e.name ?? "new role", permissions: (e.permissions ?? 0n).toString(), color: e.color ?? null, hoist: !!e.hoist, mentionable: !!e.mentionable })),
    deletes: (changes.deletes ?? []).map((x) => ({ id: x.id, expected_updated_at: x.updatedAt ?? null })),
    // New order, top role first in the list you see; Flackle wants it lowest first.
    ...(changes.order ? { order: [...changes.order].reverse() } : {}),
  };
  const form = new FormData();
  form.append("changes", JSON.stringify(body));
  const res = await r.raw(`/api/servers/${serverId}/roles/batch`, { method: "PATCH", body: form as any });
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${await res.text().catch(() => "")}`);
  // The member list colors come from the roles: load them again.
  usePeople.setState((s) => {
    const sp = s.byServer[serverId];
    return sp ? { byServer: { ...s.byServer, [serverId]: { ...sp, rolesLoaded: false } } } : {};
  });
  void usePeople.getState().loadRoles(serverId);
}

/** The permission switches in Flackle's role editor, in its order. */
export const PERMISSION_LIST: { bit: bigint; name: string; note?: string; group: string }[] = [
  { group: "General", bit: 1n, name: "View channels" },
  { group: "General", bit: 256n, name: "Manage channels" },
  { group: "General", bit: 512n, name: "Manage roles" },
  { group: "General", bit: 1n << 33n, name: "Manage emoji" },
  { group: "General", bit: 1n << 29n, name: "View audit log" },
  { group: "General", bit: 1n << 24n, name: "View server stats" },
  { group: "General", bit: 1n << 25n, name: "View detailed stats" },
  { group: "General", bit: 1024n, name: "Manage server" },
  { group: "General", bit: 1n << 30n, name: "Manage permissions" },
  { group: "Members", bit: 32n, name: "Create invites" },
  { group: "Members", bit: 2048n, name: "Change own nickname" },
  { group: "Members", bit: 4096n, name: "Manage nicknames" },
  { group: "Members", bit: 1n << 22n, name: "Manage members" },
  { group: "Members", bit: 1n << 23n, name: "Give roles" },
  { group: "Members", bit: 64n, name: "Kick members" },
  { group: "Members", bit: 128n, name: "Ban members" },
  { group: "Members", bit: 1n << 27n, name: "Time out members" },
  { group: "Text", bit: 2n, name: "Send messages" },
  { group: "Text", bit: 4n, name: "Attach files" },
  { group: "Text", bit: 16384n, name: "Add reactions" },
  { group: "Text", bit: 16n, name: "Mention @everyone" },
  { group: "Text", bit: 8n, name: "Manage messages" },
  { group: "Text", bit: 1n << 28n, name: "Delete many messages at once" },
  { group: "Text", bit: 1n << 31n, name: "Pin messages" },
  { group: "Text", bit: 1n << 32n, name: "Save media" },
  { group: "Text", bit: 1n << 26n, name: "Skip slowmode" },
  { group: "Voice", bit: 32768n, name: "Connect" },
  { group: "Voice", bit: 65536n, name: "Speak" },
  { group: "Voice", bit: 1n << 21n, name: "Video and screen share" },
  { group: "Voice", bit: 131072n, name: "Mute members" },
  { group: "Voice", bit: 1n << 20n, name: "Deafen members" },
  { group: "Voice", bit: 262144n, name: "Move members" },
  { group: "Advanced", bit: 8192n, name: "Administrator", note: "Every permission, in every channel. Give it carefully." },
];

// ---------------------------------------------------------------- categories

export async function createCategory(serverId: Id, name: string) {
  await rest()?.request(`/api/servers/${serverId}/categories`, { method: "POST", ...json({ name }) });
  if (!rest()) {
    const id = String(Date.now());
    useChat.setState((s) => ({ channels: { ...s.channels, [serverId]: [...(s.channels[serverId] ?? []), { id, serverId, name, kind: "category", position: 99 }] } }));
    return;
  }
  await useChat.getState().loadChannels(serverId, true);
}

export async function renameCategory(serverId: Id, categoryId: Id, name: string) {
  await rest()?.request(`/api/servers/${serverId}/categories/${categoryId}`, { method: "PATCH", ...json({ name }) });
  useChat.setState((s) => ({ channels: { ...s.channels, [serverId]: (s.channels[serverId] ?? []).map((c) => (c.id === categoryId ? { ...c, name } : c)) } }));
}

export async function deleteCategory(serverId: Id, categoryId: Id) {
  await rest()?.call(`/api/servers/${serverId}/categories/${categoryId}`, { method: "DELETE" });
  useChat.setState((s) => ({
    channels: { ...s.channels, [serverId]: (s.channels[serverId] ?? []).filter((c) => c.id !== categoryId).map((c) => (c.parentId === categoryId ? { ...c, parentId: undefined } : c)) },
  }));
}

/** Moves a channel into a category (or out of one, with null). */
export async function moveChannel(serverId: Id, channelId: Id, categoryId: Id | null) {
  await rest()?.request(`/api/servers/${serverId}/channels/${channelId}`, { method: "PATCH", ...json({ category_id: categoryId }) });
  useChat.setState((s) => ({ channels: { ...s.channels, [serverId]: (s.channels[serverId] ?? []).map((c) => (c.id === channelId ? { ...c, parentId: categoryId ?? undefined } : c)) } }));
}

// ---------------------------------------------------------------- invites

export interface ServerInvite {
  code: string;
  uses: number;
  maxUses?: number;
  createdAt?: number;
  expiresAt?: number;
  creator?: User;
}

export async function loadInvites(serverId: Id): Promise<ServerInvite[]> {
  const r = rest();
  if (!r) return [{ code: "nightowls", uses: 12, createdAt: Date.now() - 86400000 * 9, creator: useChat.getState().me ?? undefined }];
  const res: any = await r.request(`/api/servers/${serverId}/invites`);
  return listFrom(res, "invites").map((x: any) => ({
    code: String(x.code),
    uses: Number(x.uses ?? 0),
    maxUses: x.max_uses ? Number(x.max_uses) : undefined,
    createdAt: x.created_at ? Date.parse(x.created_at) : undefined,
    expiresAt: x.expires_at ? Date.parse(x.expires_at) : undefined,
    creator: x.creator_id ? toUser({ id: x.creator_id, username: x.creator_username, display_name: x.creator_display_name ?? x.creator_name, avatar_url: x.creator_avatar_url }) : undefined,
  }));
}

/** A new invite; maxUses 0 = unlimited, expiresIn in seconds (null = never). */
export async function makeInvite(serverId: Id, opts: { maxUses?: number; expiresIn?: number | null; channelId?: Id }): Promise<string> {
  const r = rest();
  if (!r) return "demo" + Math.random().toString(36).slice(2, 7);
  const res: any = await r.request(`/api/servers/${serverId}/invites`, {
    method: "POST",
    ...json({
      max_uses: opts.maxUses || null,
      expires_at: opts.expiresIn ? new Date(Date.now() + opts.expiresIn * 1000).toISOString() : null,
      channel_id: opts.channelId ?? null,
      force_new: true,
    }),
  });
  return String(res?.code ?? res?.invite?.code ?? "");
}

export async function revokeInvite(serverId: Id, code: string) {
  await rest()?.call(`/api/servers/${serverId}/invites/${encodeURIComponent(code)}`, { method: "DELETE" });
}

export async function setVanity(serverId: Id, code: string) {
  await rest()?.request(`/api/servers/${serverId}/vanity`, { method: "PUT", ...json({ code }) });
}

export async function pauseVanity(serverId: Id, paused: boolean) {
  await rest()?.request(`/api/servers/${serverId}/vanity/pause`, { method: "PUT", ...json({ paused }) });
}

// ---------------------------------------------------------------- audit log

export interface AuditEntry {
  id: Id;
  action: string;
  at: number;
  actor?: User;
  targetUser?: User;
  targetName?: string;
  targetKind?: string;
  changes: { key: string; old?: unknown; new?: unknown }[];
  reason?: string;
}

export async function loadAudit(serverId: Id, before?: Id): Promise<{ entries: AuditEntry[]; more: boolean }> {
  const r = rest();
  if (!r) {
    const me = useChat.getState().me ?? undefined;
    return {
      more: false,
      entries: [
        { id: "a2", action: "channel_update", at: Date.now() - 3600_000, actor: me, targetName: "general", targetKind: "channel", changes: [{ key: "topic", new: "say hi 👋" }] },
        { id: "a1", action: "member_ban_add", at: Date.now() - 86400_000, actor: me, targetUser: { id: "1099", username: "spammy", displayName: "Spammy McSpam" }, changes: [], reason: "posting links" },
      ],
    };
  }
  const q = new URLSearchParams({ limit: "50" });
  if (before) q.set("before", before);
  const res: any = await r.request(`/api/servers/${serverId}/audit-log?${q.toString()}`);
  const entries = listFrom(res, "entries").map((x: any) => ({
    id: String(x.id),
    action: String(x.action_type ?? "update"),
    at: Date.parse(x.created_at) || Date.now(),
    actor: x.actor ? toUser(x.actor) : undefined,
    targetUser: x.target_user ? toUser(x.target_user) : undefined,
    targetName: str(x.options?.target_name) ?? str(x.target_name),
    targetKind: str(x.target_kind),
    changes: Array.isArray(x.changes) ? x.changes.map((c: any) => ({ key: String(c.key), old: c.old, new: c.new })) : [],
    reason: str(x.reason) ?? str(x.options?.reason),
  }));
  return { entries, more: !!res?.has_more };
}

/** "Ban added" for "member_ban_add". */
export function auditLabel(action: string): string {
  const words = action.replace(/[_-]+/g, " ").trim();
  const map: Record<string, string> = {
    "member ban add": "banned", "member ban remove": "unbanned", "member kick": "kicked", "member update": "updated member",
    "member role update": "changed roles of", "member timeout": "timed out", "channel create": "created channel", "channel update": "updated channel",
    "channel delete": "deleted channel", "role create": "created role", "role update": "updated role", "role delete": "deleted role",
    "server update": "updated the server", "invite create": "created an invite", "invite delete": "deleted an invite", "message delete": "deleted a message",
    "message pin": "pinned a message", "message unpin": "unpinned a message", "emoji create": "added emoji", "emoji delete": "removed emoji",
    "category create": "created category", "category update": "updated category", "category delete": "deleted category",
  };
  return map[words] ?? words;
}

// ---------------------------------------------------------------- stats channels

export interface StatsPoint { at: number; members: number; online: number; voice: number }
export interface StatsBundle {
  live: { members: number; online: number; voice: number };
  scopes: Record<string, StatsPoint[]>;
  active?: { dau: number; wau: number; mau: number; series: Record<string, { at: number; dau: number; wau: number; mau: number }[]> };
}

export const STATS_SCOPES: [string, string][] = [["1h", "Hour"], ["day", "Day"], ["week", "Week"], ["month", "Month"], ["6months", "6 months"], ["year", "Year"], ["all", "All"]];

export async function loadStats(serverId: Id, channelId: Id): Promise<StatsBundle> {
  const r = rest();
  if (!r) {
    const now = Date.now();
    const mk = (n: number, step: number) => Array.from({ length: n }, (_, i) => ({ at: now - (n - i) * step, members: 40 + Math.round(i * 0.8), online: 8 + Math.round(6 + 5 * Math.sin(i / 2)), voice: Math.max(0, Math.round(2 * Math.sin(i / 3) + 1)) }));
    return { live: { members: 52, online: 11, voice: 2 }, scopes: { "1h": mk(13, 300_000), day: mk(25, 3600_000), week: mk(8, 86400_000), month: mk(31, 86400_000), "6months": mk(26, 7 * 86400_000), year: mk(53, 7 * 86400_000), all: mk(46, 7 * 86400_000) } };
  }
  const j: any = await r.request(`/api/servers/${serverId}/channels/${channelId}/analytics/bundle`);
  const scopes: Record<string, StatsPoint[]> = {};
  for (const [k, v] of Object.entries<any>(j?.scopes ?? {})) {
    scopes[k] = (v?.series ?? []).map((p: any) => ({ at: Date.parse(p.at) || 0, members: Number(p.member_count ?? 0), online: Number(p.presence_count ?? 0), voice: Number(p.voice_peak ?? 0) }));
  }
  const au = j?.active_users;
  return {
    live: { members: Number(j?.live?.member_count ?? 0), online: Number(j?.live?.presence_count ?? 0), voice: Number(j?.live?.voice_count ?? 0) },
    scopes,
    active: au
      ? {
          dau: Number(au.live?.dau ?? 0),
          wau: Number(au.live?.wau ?? 0),
          mau: Number(au.live?.mau ?? 0),
          series: Object.fromEntries(Object.entries<any>(au.scopes ?? {}).map(([k, v]) => [k, (v?.series ?? []).map((p: any) => ({ at: Date.parse(p.at) || 0, dau: Number(p.dau ?? 0), wau: Number(p.wau ?? 0), mau: Number(p.mau ?? 0) }))])),
        }
      : undefined,
  };
}

/** Messages per day for a year: { "2026-03-14": 31, … }. */
export async function loadCalendar(serverId: Id, channelId: Id, year: number): Promise<Record<string, number>> {
  const r = rest();
  if (!r) {
    const out: Record<string, number> = {};
    for (let i = 0; i < 120; i++) out[new Date(Date.now() - i * 86400000).toISOString().slice(0, 10)] = Math.max(0, Math.round(20 * Math.random() - 4));
    return out;
  }
  const j: any = await r.request(`/api/servers/${serverId}/channels/${channelId}/analytics/calendar?year=${year}`);
  return Object.fromEntries((j?.days ?? []).map((d: any) => [String(d.date).slice(0, 10), Number(d.count ?? 0)]));
}

/** Messages by weekday and hour over the last `days` days: grid[weekday 0=Sun][hour]. */
export async function loadPunchcard(serverId: Id, channelId: Id, days: number): Promise<number[][]> {
  const grid = Array.from({ length: 7 }, () => new Array(24).fill(0));
  const r = rest();
  if (!r) {
    for (let d = 0; d < 7; d++) for (let h = 0; h < 24; h++) grid[d][h] = Math.max(0, Math.round(10 * Math.sin((h - 6) / 4) + (d === 5 || d === 6 ? 4 : 0) + Math.random() * 3));
    return grid;
  }
  const j: any = await r.request(`/api/servers/${serverId}/channels/${channelId}/analytics/punchcard?days=${days}`);
  for (const c of j?.cells ?? []) {
    const wd = c.date ? new Date(String(c.date).slice(0, 10) + "T12:00:00").getDay() : Number(c.weekday ?? 0);
    const h = Number(c.hour ?? 0);
    if (wd >= 0 && wd < 7 && h >= 0 && h < 24) grid[wd][h] += Number(c.count ?? 0);
  }
  return grid;
}

// ---------------------------------------------------------------- voice moderation

const voicePath = (s: Id, c: Id, u: Id, what: string) => `/api/servers/${s}/channels/${c}/voice/members/${u}/${what}`;

export async function serverMute(serverId: Id, channelId: Id, userId: Id, muted: boolean) {
  await rest()?.request(voicePath(serverId, channelId, userId, "server-mute"), { method: "POST", ...json({ muted }) });
}

export async function serverDeafen(serverId: Id, channelId: Id, userId: Id, deafened: boolean) {
  await rest()?.request(voicePath(serverId, channelId, userId, "server-deafen"), { method: "POST", ...json({ deafened }) });
}

/** Moves someone to another voice channel. */
export async function moveVoiceMember(serverId: Id, toChannelId: Id, userId: Id) {
  await rest()?.call(voicePath(serverId, toChannelId, userId, "move"), { method: "POST" });
}

export async function disconnectVoiceMember(serverId: Id, channelId: Id, userId: Id) {
  await rest()?.call(voicePath(serverId, channelId, userId, "disconnect"), { method: "POST" });
}

// ---------------------------------------------------------------- channel and category permissions

export interface Override { kind: "role" | "user"; id: Id; name: string; allow: bigint; deny: bigint }
export interface Overrides { overrides: Override[]; version?: string; synced: boolean }

const big = (v: unknown) => {
  try {
    return BigInt(String(v ?? "0"));
  } catch {
    return 0n;
  }
};

/** Who gets what in a channel or category (Flackle's "Advanced permissions"). */
export async function loadOverrides(serverId: Id, kind: "channel" | "category", id: Id): Promise<Overrides> {
  const r = rest();
  if (!r) return { overrides: [{ kind: "role", id: "r0", name: "@everyone", allow: 0n, deny: 0n }], synced: true };
  const j: any = await r.request(`/api/servers/${serverId}/${kind === "channel" ? "channels" : "categories"}/${id}/permissions`);
  const roles: Override[] = (j?.role_overrides ?? []).map((o: any) => ({ kind: "role" as const, id: String(o.role_id), name: String(o.role_name ?? "role"), allow: big(o.allow), deny: big(o.deny) }));
  const users: Override[] = (j?.user_overrides ?? []).map((o: any) => ({
    kind: "user" as const,
    id: String(o.user_id),
    name: String(o.display_name ?? o.username ?? o.user?.display_name ?? o.user?.username ?? "member"),
    allow: big(o.allow),
    deny: big(o.deny),
  }));
  return { overrides: [...roles, ...users], version: j?.version != null ? String(j.version) : undefined, synced: !!j?.permission_synced };
}

export async function saveOverrides(serverId: Id, kind: "channel" | "category", id: Id, v: Overrides) {
  const r = rest();
  if (!r) return;
  const body: Record<string, unknown> = {
    version: v.version ?? null,
    role_overrides: v.overrides.filter((o) => o.kind === "role").map((o) => ({ role_id: o.id, allow: o.allow.toString(), deny: o.deny.toString() })),
    user_overrides: v.overrides.filter((o) => o.kind === "user").map((o) => ({ user_id: o.id, allow: o.allow.toString(), deny: o.deny.toString() })),
  };
  if (kind === "channel") body.permission_synced = v.synced;
  await r.request(`/api/servers/${serverId}/${kind === "channel" ? "channels" : "categories"}/${id}/permissions`, { method: "PUT", ...json(body) });
}

// ---------------------------------------------------------------- order, channel look, slowmode

/** Saves the order of channels (and which category each is in). */
export async function reorderChannels(serverId: Id, list: { id: Id; position: number; categoryId: Id | null }[]) {
  useChat.setState((s) => ({
    channels: {
      ...s.channels,
      [serverId]: (s.channels[serverId] ?? []).map((c) => {
        const x = list.find((y) => y.id === c.id);
        return x ? { ...c, position: x.position, parentId: x.categoryId ?? undefined } : c;
      }).sort((a, b) => a.position - b.position),
    },
  }));
  await rest()?.request(`/api/servers/${serverId}/channels/positions`, { method: "PUT", ...json({ channels: list.map((x) => ({ id: x.id, position: x.position, category_id: x.categoryId })) }) });
}

export async function reorderCategories(serverId: Id, ids: Id[]) {
  useChat.setState((s) => ({
    channels: { ...s.channels, [serverId]: (s.channels[serverId] ?? []).map((c) => (c.kind === "category" && ids.includes(c.id) ? { ...c, position: ids.indexOf(c.id) } : c)) },
  }));
  await rest()?.request(`/api/servers/${serverId}/categories/positions`, { method: "PUT", ...json({ categories: ids.map((id, position) => ({ id, position })) }) });
}

export interface ChannelExtras { slowmode: number; icon?: string; iconColor?: string; synced?: boolean }

/** Slowmode, icon and icon color (Flackle reads these from the server's channel list). */
export async function loadChannelExtras(serverId: Id): Promise<Record<Id, ChannelExtras>> {
  const r = rest();
  if (!r) return {};
  const j: any = await r.request(`/api/servers/${serverId}/channels`);
  const out: Record<Id, ChannelExtras> = {};
  for (const c of [...(j?.channels ?? [])]) out[String(c.id)] = { slowmode: Number(c.slowmode_seconds ?? 0), icon: str(c.icon), iconColor: str(c.icon_color), synced: !!c.permission_synced };
  for (const c of [...(j?.categories ?? [])]) out[String(c.id)] = { slowmode: 0, icon: str(c.image_url) };
  return out;
}

export async function updateChannelExtras(serverId: Id, channelId: Id, fields: { slowmode?: number; icon?: string | null; iconColor?: string | null }) {
  const body: Record<string, unknown> = {};
  if (fields.slowmode !== undefined) body.slowmode_seconds = fields.slowmode;
  if (fields.icon !== undefined) body.icon = fields.icon;
  if (fields.iconColor !== undefined) body.icon_color = fields.iconColor;
  await rest()?.request(`/api/servers/${serverId}/channels/${channelId}`, { method: "PATCH", ...json(body) });
  useChat.setState((s) => ({
    channels: {
      ...s.channels,
      [serverId]: (s.channels[serverId] ?? []).map((c) => (c.id === channelId ? { ...c, ...(fields.icon !== undefined ? { icon: fields.icon ?? undefined } : {}), ...(fields.iconColor !== undefined ? { iconColor: fields.iconColor ?? undefined } : {}) } : c)),
    },
  }));
}

export const SLOWMODE: [number, string][] = [
  [0, "Off"], [5, "5s"], [10, "10s"], [15, "15s"], [30, "30s"], [60, "1m"], [120, "2m"], [300, "5m"], [600, "10m"], [900, "15m"], [1800, "30m"], [3600, "1h"], [7200, "2h"], [21600, "6h"],
];

/** A category's background picture (a lifts perk): upload, remove, and its opacity. */
export async function setCategoryImage(serverId: Id, categoryId: Id, file: { uri: string; name: string; mimeType: string } | null) {
  const r = rest();
  if (!r) return;
  if (file) await r.uploadForm(`/api/servers/${serverId}/categories/${categoryId}/image`, "POST", { image: file });
  else await r.call(`/api/servers/${serverId}/categories/${categoryId}/image`, { method: "DELETE" });
}

export async function setCategoryImageLook(serverId: Id, categoryId: Id, look: { opacity?: number; enabled?: boolean }) {
  await rest()?.request(`/api/servers/${serverId}/categories/${categoryId}/image`, { method: "PATCH", ...json(look) });
}

// ---------------------------------------------------------------- server emoji packs

export interface ServerPack { id: Id; name: string; emojis: { id: Id; name: string; url: string }[] }

export async function loadServerPacks(serverId: Id): Promise<{ packs: ServerPack[]; limit?: number }> {
  const r = rest();
  if (!r) return { packs: [{ id: "p1", name: "Night Owls", emojis: [{ id: "9001", name: "owlwave", url: "https://cdn.flackle.com/emojis/9001" }] }], limit: 3 };
  const j: any = await r.request(`/api/servers/${serverId}/emoji-packs`);
  return {
    limit: j?.pack_limit != null ? Number(j.pack_limit) : undefined,
    packs: (j?.packs ?? []).map((p: any) => ({
      id: String(p.id),
      name: String(p.name ?? "Emoji"),
      emojis: (p.emojis ?? []).map((e: any) => ({ id: String(e.id), name: String(e.name), url: String(e.url ?? `https://cdn.flackle.com/emojis/${e.id}`) })),
    })),
  };
}

/** A new emoji pack for a server, or a personal one (serverId null). */
export async function createPack(serverId: Id | null, name: string): Promise<Id | undefined> {
  const r = rest();
  if (!r) return undefined;
  const j: any = await r.request(serverId ? `/api/servers/${serverId}/emoji-packs` : "/api/emoji-packs", { method: "POST", ...json({ name }) });
  return j?.id != null ? String(j.id) : j?.pack?.id != null ? String(j.pack.id) : undefined;
}

export async function renamePack(packId: Id, name: string) {
  await rest()?.request(`/api/emoji-packs/${packId}`, { method: "PATCH", ...json({ name }) });
}

export async function deletePack(packId: Id) {
  await rest()?.call(`/api/emoji-packs/${packId}`, { method: "DELETE" });
}

// ---------------------------------------------------------------- moderation extras

/** Deletes the last `count` messages in a channel, with a reason for the audit log. */
export async function bulkDelete(serverId: Id, channelId: Id, count: number, reason: string) {
  const r = rest();
  if (r) await r.request(`/api/servers/${serverId}/channels/${channelId}/messages/bulk-delete`, { method: "POST", ...json({ count, reason: reason.trim() || null }) });
  await useChat.getState().reloadChat(`c:${serverId}:${channelId}`);
}

export interface LiftInfo { level: number; count: number; nextLevelAt?: number; supporterRoleId?: Id; inviteStyle?: { tagline?: string; accentColor?: string; backgroundUrl?: string; bannerUrl?: string } }

export async function loadLiftInfo(serverId: Id): Promise<LiftInfo> {
  const r = rest();
  if (!r) return { level: 1, count: 3, nextLevelAt: 7 };
  const j: any = await r.request(`/api/servers/${serverId}/lifts`);
  const st = j?.invite_style ?? {};
  return {
    level: Number(j?.level ?? 0),
    count: Number(j?.count ?? 0),
    nextLevelAt: j?.next_level_at != null ? Number(j.next_level_at) : undefined,
    supporterRoleId: j?.supporter_role_id != null ? String(j.supporter_role_id) : undefined,
    inviteStyle: { tagline: str(st.tagline), accentColor: str(st.accent_color), backgroundUrl: str(st.background_url), bannerUrl: str(st.banner_url) },
  };
}

/** The role people get automatically while they lift the server (null for none). */
export async function setSupporterRole(serverId: Id, roleId: Id | null) {
  await rest()?.request(`/api/servers/${serverId}/lifts/supporter-role`, { method: "PUT", ...json({ role_id: roleId }) });
}

/** How the server's invite page looks (a lifts perk): a tagline and accent color, and pictures. */
export async function saveInviteStyle(serverId: Id, v: { tagline?: string | null; accentColor?: string | null }) {
  await rest()?.request(`/api/servers/${serverId}/invite-style`, { method: "PATCH", ...json({ tagline: v.tagline ?? null, accent_color: v.accentColor ?? null }) });
}

export async function setInviteStyleImage(serverId: Id, kind: "background" | "banner", file: { uri: string; name: string; mimeType: string } | null) {
  const r = rest();
  if (!r) return;
  if (file) await r.uploadForm(`/api/servers/${serverId}/invite-style/${kind}`, "POST", { image: file });
  else await r.call(`/api/servers/${serverId}/invite-style/${kind}`, { method: "DELETE" });
}
