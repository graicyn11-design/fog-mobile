// Converts Flackle's JSON into the app's types. Field names marked "confirmed" were read from
// Fog Client's plugins (which were checked against the live app); the rest are tolerant guesses
// that accept the common spellings. If a screen shows blank names or dates, this is the file to fix.

import type { Attachment, Channel, ChannelKind, Conversation, LinkEmbed, Member, Message, Presence, Reaction, ReplyRef, Role, ScopeKey, Server, Uploaded, User } from "./types";

type J = Record<string, any>;

const str = (v: unknown): string | undefined => (v == null ? undefined : String(v));
const first = <T>(...vals: T[]): T | undefined => vals.find((v) => v !== undefined && v !== null && v !== "");

export function toTime(v: unknown): number | undefined {
  if (v == null || v === "") return undefined;
  if (typeof v === "number") return v < 1e12 ? v * 1000 : v; // seconds or ms
  const t = Date.parse(String(v));
  return Number.isNaN(t) ? undefined : t;
}

/** Snowflake-style ids carry a timestamp; used when a message has no date field. */
export function timeFromId(id: string): number | undefined {
  try {
    const n = BigInt(id);
    // Discord-style epoch guess. Only used as a last resort.
    const ms = Number(n >> 22n) + 1420070400000;
    return ms > 1.5e12 && ms < 4e12 ? ms : undefined;
  } catch {
    return undefined;
  }
}

/** Unwraps {data: [...]}, {servers: [...]}, {items: [...]} or a bare array. */
export function listFrom(json: any, ...keys: string[]): J[] {
  if (Array.isArray(json)) return json;
  if (!json || typeof json !== "object") return [];
  for (const k of [...keys, "data", "items", "results"]) if (Array.isArray(json[k])) return json[k];
  return [];
}

export function toUser(u: J | undefined | null): User {
  u = u || {};
  const username = first(str(u.username), str(u.handle), str(u.name), "unknown")!;
  return {
    id: first(str(u.id), str(u.user_id), username)!,
    username,
    // confirmed: sender.display_name, sender.username
    displayName: first(str(u.display_name), str(u.displayName), str(u.global_name), str(u.nickname), username)!,
    avatarUrl: first(str(u.avatar_url), str(u.avatarUrl), str(u.avatar), str(u.image), str(u.picture)),
    bannerUrl: first(str(u.banner_url), str(u.bannerUrl)),
    status: first(str(u.custom_status?.text), typeof u.custom_status === "string" ? u.custom_status : undefined),
    createdAt: toTime(u.created_at),
    ...(u.typing_indicator_enabled
      ? {
          typingText: str(u.typing_indicator_text),
          typingEmojis: Array.isArray(u.typing_indicator_emojis) ? u.typing_indicator_emojis.filter((e: unknown) => typeof e === "string" && e) : undefined,
        }
      : {}),
  };
}

const PRESENCES = ["online", "idle", "dnd", "offline"];
export const toPresence = (v: unknown): Presence | undefined => {
  const s = typeof v === "string" ? v.toLowerCase() : "";
  if (PRESENCES.includes(s)) return s as Presence;
  if (s === "invisible") return "offline";
  if (s === "away") return "idle";
  if (s === "busy" || s === "do_not_disturb") return "dnd";
  return undefined;
};

export function toRole(r: J): Role {
  return {
    id: String(r.id),
    name: first(str(r.name), "role")!,
    color: typeof r.color === "string" && /^#[0-9a-f]{6}$/i.test(r.color) ? r.color : undefined,
    position: Number(r.position ?? 0) || 0,
    hoist: !!r.hoist,
    iconUrl: str(r.icon_url),
    everyone: !!r.is_everyone,
  };
}

export function toMember(m: J): Member {
  return {
    user: toUser(m.user ?? m),
    nickname: first(str(m.nickname), str(m.nick)),
    roleIds: Array.isArray(m.role_ids) ? m.role_ids.map(String) : Array.isArray(m.roles) ? m.roles.map((r: any) => String(r?.id ?? r)) : [],
    presence: toPresence(m.presence ?? m.status),
    joinedAt: toTime(m.joined_at),
  };
}

export function toServer(s: J): Server {
  return {
    id: String(first(s.id, s.server_id, s.guild_id)),
    name: first(str(s.name), str(s.title), "Server")!,
    iconUrl: first(str(s.icon_url), str(s.iconUrl), str(s.icon), str(s.image)),
    ownerId: s.owner_id != null ? String(s.owner_id) : undefined,
  };
}

function channelKind(t: unknown): ChannelKind {
  const v = String(t ?? "text").toLowerCase();
  if (v === "0" || v.includes("text") || v === "chat") return "text";
  if (v === "2" || v.includes("voice") || v.includes("audio")) return "voice";
  if (v === "4" || v.includes("categ")) return "category";
  if (v.includes("stat") || v.includes("analytic")) return "stats";
  return "other";
}

export function toChannel(c: J, serverId: string): Channel {
  return {
    id: String(first(c.id, c.channel_id)),
    serverId: String(first(c.server_id, c.guild_id, serverId)),
    name: first(str(c.name), "channel")!,
    kind: channelKind(first(c.type, c.kind, c.channel_type)),
    parentId: first(str(c.parent_id), str(c.category_id), str(c.parentId)),
    position: Number(first(c.position, c.order, c.sort, 0)),
    topic: first(str(c.topic), str(c.description)),
    icon: str(c.icon),
    iconColor: str(c.icon_color),
    slowmode: c.slowmode_seconds != null ? Number(c.slowmode_seconds) || 0 : undefined,
  };
}

export function toConversation(c: J, meId?: string): Conversation {
  const members = listFrom(first(c.members, c.participants, c.recipients, c.users) ?? [], "members").map((m) =>
    toUser(m.user ?? m)
  );
  const others = members.filter((m) => m.id !== meId);
  const named = first(str(c.name), str(c.title));
  const last = c.last_message ?? c.lastMessage;
  return {
    id: String(first(c.id, c.conversation_id)),
    name: named || others.map((m) => m.displayName).join(", ") || "Direct message",
    avatarUrl: first(str(c.icon_url), str(c.avatar_url), others.length === 1 ? others[0].avatarUrl : undefined),
    members,
    lastMessageId: first(str(c.last_message_id), str(last?.id)),
    lastMessagePreview: first(str(last?.content), str(c.last_message_content)),
    lastActivity: first(toTime(c.last_message_at), toTime(c.updated_at), toTime(last?.created_at), toTime(c.created_at)),
    // Flackle leaves unread_count out when it's 0.
    unreadCount: Number(first(c.unread_count, c.unreadCount) ?? 0) || 0,
    muted: c.is_muted === true || c.muted === true,
  };
}

/** A link straight to a video file (mp4, webm, mov) that the app can play. */
export const isVideoFileUrl = (u: string) => /\.(mp4|webm|mov|m4v)(\?|#|$)/i.test(u) || /(klipy|tenor|giphy)\.com\/.+\.(mp4|webm)/i.test(u);

function toAttachments(m: J): Attachment[] {
  const raw = [
    ...listFrom(m.attachments ?? m.files ?? [], "attachments"),
    // GIFs and stickers sent from Flackle's picker can come only as media, with no file.
    ...(Array.isArray(m.media) ? m.media : []),
  ];
  const out: Attachment[] = raw
    .map((a) => {
      const video = str(a.video_url);
      const url = String(first(a.url, a.proxy_url, a.src, a.href) ?? "");
      return {
        url,
        name: first(str(a.file_name), str(a.filename), str(a.name)),
        contentType: first(str(a.content_type), str(a.contentType), str(a.mime_type), typeof a.type === "string" && a.type.includes("/") ? a.type : undefined),
        width: a.width ? Number(a.width) : undefined,
        height: a.height ? Number(a.height) : undefined,
        ...(video && !url ? { url: video, contentType: "video/mp4" } : {}),
      };
    })
    .filter((a) => a.url);
  if (typeof m.image_url === "string") out.push({ url: m.image_url, contentType: "image/*" });
  // Link previews: images and videos (a video plays; a GIF-style video still shows its picture).
  for (const e of Array.isArray(m.embeds) ? m.embeds : []) {
    const url = str(e?.url);
    const video = str(e?.video_url);
    const type = String(e?.type ?? "");
    // Only real video files play here (not, say, a YouTube player page).
    if (video && /video/.test(type) && isVideoFileUrl(video)) out.push({ url: video, contentType: "video/mp4", poster: url, width: Number(e.width) || undefined, height: Number(e.height) || undefined });
    else if (url && /image|gif/.test(type)) out.push({ url, contentType: "image/*", width: Number(e.width) || undefined, height: Number(e.height) || undefined });
  }
  // The same picture as both a link in the text and media: show it once.
  const content = typeof m.content === "string" ? m.content : "";
  const seen = new Set<string>();
  return out.filter((a) => {
    if (seen.has(a.url) || content.includes(a.url)) return false;
    seen.add(a.url);
    return true;
  });
}

/** Turns a reaction's emoji field (string or {name, id, url}) into a key and optional image. */
export function emojiOf(e: any): { emoji: string; imageUrl?: string } | null {
  if (typeof e === "string" && e) {
    // Custom emoji: "<:name:id>" or "name:id".
    const c = e.match(/^<?a?:?([\w~-]+):(\d{5,})>?$/);
    return c ? { emoji: e, imageUrl: `https://cdn.flackle.com/emojis/${c[2]}` } : { emoji: e };
  }
  if (e && typeof e === "object") {
    const name = str(e.name ?? e.emoji ?? e.unicode ?? e.native);
    const id = str(e.id);
    if (!name && !id) return null;
    const custom = !!id && (!!e.url || /^\d{5,}$/.test(id));
    return {
      emoji: custom ? `${name ?? "emoji"}:${id}` : (name ?? id!),
      imageUrl: first(str(e.url), str(e.image_url), custom ? `https://cdn.flackle.com/emojis/${id}` : undefined),
    };
  }
  return null;
}

/** Accepts [{emoji, count, me}], [{emoji_name, users:[…]}], or a {"👍": 3} map. */
/** Link previews in a message's embeds (camelCase or snake_case). Picture and GIF embeds aren't here. */
export function toLinkEmbeds(raw: unknown): LinkEmbed[] {
  if (!Array.isArray(raw)) return [];
  const out: LinkEmbed[] = [];
  for (const e of raw as any[]) {
    if (!e || typeof e !== "object") continue;
    const title = str(e.title);
    const provider = str(e.providerName) ?? str(e.provider_name) ?? str(e.provider?.name);
    const description = str(e.description);
    if (!title && !provider && !description) continue;
    const titleUrl = str(e.titleUrl) ?? str(e.title_url) ?? str(e.url) ?? "";
    out.push({
      url: str(e.url) ?? titleUrl,
      provider,
      providerUrl: str(e.providerUrl) ?? str(e.provider_url) ?? str(e.provider?.url),
      title,
      titleUrl,
      description,
      author: str(e.author?.name) ?? str(e.author_name),
      authorUrl: str(e.author?.url) ?? str(e.author_url),
      imageUrl: str(e.imageUrl) ?? str(e.image_url) ?? str(e.image?.url),
      thumbnailUrl: str(e.thumbnailUrl) ?? str(e.thumbnail_url) ?? str(e.thumbnail?.url),
      videoUrl: str(e.videoUrl) ?? str(e.video_url),
      color: typeof e.color === "number" ? `#${e.color.toString(16).padStart(6, "0")}` : str(e.color),
      youtubeId: youtubeIdOf(titleUrl),
    });
  }
  return out;
}

const youtubeIdOf = (url: string) =>
  (url.match(/^https?:\/\/(?:www\.|m\.|music\.)?youtube\.com\/(?:watch\?(?:[^#]*&)?v=|shorts\/|embed\/|live\/)([\w-]{11})/i) ?? url.match(/^https?:\/\/(?:www\.)?youtu\.be\/([\w-]{11})/i))?.[1];

export function toReactions(raw: any, meId?: string): Reaction[] | undefined {
  if (!raw) return undefined;
  if (!Array.isArray(raw) && typeof raw === "object") {
    return Object.entries(raw)
      .map(([emoji, v]: [string, any]) => ({ emoji, count: typeof v === "number" ? v : Number(v?.count ?? 1), me: !!v?.me }))
      .filter((r) => r.count > 0);
  }
  if (!Array.isArray(raw)) return undefined;
  const out: Reaction[] = [];
  for (const r of raw) {
    const e = emojiOf(r.emoji ?? r.emoji_name ?? r.reaction ?? r.name ?? r);
    if (!e) continue;
    const users = Array.isArray(r.users ?? r.user_ids) ? (r.users ?? r.user_ids) : null;
    const count = Number(r.count ?? users?.length ?? 1);
    const me = !!(r.me ?? r.reacted ?? r.self ?? r.has_reacted ?? (meId && users?.some((u: any) => String(u?.id ?? u) === meId)));
    if (count > 0) out.push({ ...e, count, me });
  }
  return out;
}

/**
 * Only real edits count. Flackle sets updated_at on every message, so it's ignored unless an
 * explicit "edited" flag says the text changed.
 */
function editedTime(m: J): number | undefined {
  const explicit = first(toTime(m.edited_at), toTime(m.editedAt), toTime(m.edited_timestamp));
  if (explicit) return explicit;
  const flagged = m.edited === true || m.is_edited === true || m.isEdited === true;
  return flagged ? (toTime(m.updated_at) ?? Date.now()) : undefined;
}

/**
 * CONFIRMED (flackle.com/app): reply_to is { id, content, sender_id, sender_username,
 * sender_display_name, sender_avatar_url, has_attachments, media_only }. A nested sender object
 * is also understood.
 */
function toReplyRef(id: string, r: J | null): ReplyRef {
  if (!r) return { messageId: id };
  const nested = r.sender ?? r.author ?? r.user;
  const u = nested ? toUser(nested) : null;
  return {
    messageId: id,
    authorId: first(str(r.sender_id), u?.id),
    authorName: first(str(r.sender_display_name), str(r.sender_username), u?.displayName),
    authorAvatarUrl: first(str(r.sender_avatar_url), u?.avatarUrl),
    content: str(r.content),
    hasAttachments: !!(r.has_attachments || r.media_only || (Array.isArray(r.attachments) && r.attachments.length)),
  };
}

/** Flackle sends edit_history with messages; accepts a list of strings or of { content, edited_at }. */
function toEditHistory(h: unknown): { content: string; at?: number }[] | undefined {
  if (!Array.isArray(h) || !h.length) return undefined;
  const out = h
    .map((e: any) =>
      typeof e === "string"
        ? { content: e }
        : e && typeof e === "object" && typeof (e.content ?? e.old_content ?? e.previous_content) === "string"
          ? { content: String(e.content ?? e.old_content ?? e.previous_content), at: first(toTime(e.edited_at), toTime(e.created_at), toTime(e.at)) }
          : null
    )
    .filter((e): e is { content: string; at?: number } => !!e);
  return out.length ? out : undefined;
}

/** confirmed: id, content, sender{display_name, username}, is_deleted, channel_id / conversation_id. */
export function toMessage(m: J, scope: ScopeKey): Message {
  const id = String(m.id);
  const reply = m.reply_to ?? m.referenced_message ?? m.replied_to ?? m.reply;
  const replyId = first(str(m.reply_to_id), str(m.reply_to_message_id), str(reply?.id), typeof reply === "string" ? reply : undefined);
  return {
    id,
    scope,
    author: toUser(m.sender ?? m.author ?? m.user),
    content: typeof m.content === "string" ? m.content : "",
    createdAt: first(toTime(m.created_at), toTime(m.createdAt), toTime(m.timestamp), toTime(m.sent_at), timeFromId(id)) ?? Date.now(),
    editedAt: editedTime(m),
    attachments: toAttachments(m),
    reactions: toReactions(m.reactions ?? m.reaction_counts),
    replyTo: replyId ? toReplyRef(replyId, reply && typeof reply === "object" ? reply : null) : undefined,
    editHistory: toEditHistory(m.edit_history ?? m.editHistory),
    pinned: m.pinned === true || undefined,
    linkEmbeds: (() => {
      const e = toLinkEmbeds(m.embeds);
      return e.length ? e : undefined;
    })(),
    ...systemKind(m),
  };
}

const KINDS: Record<string, Message["kind"]> = { member_join: "join", pin: "pin", call: "call", system: "system" };
function systemKind(m: J): Pick<Message, "kind" | "call"> {
  const kind = typeof m.type === "string" ? KINDS[m.type] : undefined;
  if (!kind) return {};
  if (kind !== "call" || !m.call) return { kind };
  return {
    kind,
    call: {
      joined: Array.isArray(m.call.joined_user_ids) ? m.call.joined_user_ids.map(String) : [],
      durationMs: Number(m.call.duration_ms) || undefined,
      ended: !!m.call.ended,
    },
  };
}

/** Finds the uploaded file in an upload response: {id,url}, {attachment:{…}}, {data:[…]}, etc. */
export function toUploaded(json: any, fallback: { name: string; contentType: string; width?: number; height?: number }): Uploaded {
  const pick = (j: any): any => {
    if (!j || typeof j !== "object") return null;
    if (Array.isArray(j)) return pick(j[0]);
    if (j.id != null || j.url || j.upload_url || j.file_url) return j;
    for (const k of ["attachment", "file", "upload", "media", "data", "attachments", "files", "uploads"]) {
      const found = pick(j[k]);
      if (found) return found;
    }
    return null;
  };
  const a = pick(json) ?? {};
  return {
    id: str(a.id ?? a.attachment_id ?? a.file_id),
    url: first(str(a.url), str(a.file_url), str(a.cdn_url), str(a.proxy_url)),
    name: first(str(a.file_name), str(a.filename), str(a.name), fallback.name)!,
    contentType: first(str(a.content_type), str(a.mime_type), str(a.contentType), fallback.contentType)!,
    width: a.width ? Number(a.width) : fallback.width,
    height: a.height ? Number(a.height) : fallback.height,
    raw: a,
  };
}

/** Numeric ids compared as BigInt (they exceed 2^53); anything else sorts after, as text. */
export function compareIds(a: string, b: string): number {
  try {
    const x = BigInt(a), y = BigInt(b);
    return x < y ? -1 : x > y ? 1 : 0;
  } catch {
    const na = /^\d+$/.test(a), nb = /^\d+$/.test(b);
    if (na !== nb) return na ? -1 : 1;
    return a.localeCompare(b);
  }
}
