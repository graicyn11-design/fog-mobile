// Flackle's social and account features, the same calls its web app makes:
// friends (list, requests, add, remove, block), the inbox (mentions and For You), pins, search,
// your status and custom status, profile editing and muting DMs.
// In demo mode they work on invented data so every screen can be tried.

import { create } from "zustand";

import { compareIds, listFrom, toMessage, toPresence, toUser } from "./flackle/normalize";
import type { Rest } from "./flackle/rest";
import { scopeKey, type Id, type Message, type Presence, type Scope, type User } from "./flackle/types";
import { usePeople } from "./members";
import { tapFrames, useChat } from "./store";

/** The REST client when signed in to Flackle, or null in demo mode. */
function rest(): Rest | null {
  const b: any = useChat.getState().backend;
  return b?.kind === "live" ? (b.rest as Rest) : null;
}
const json = (body: unknown) => ({ body: JSON.stringify(body) });

// ---------------------------------------------------------------- friends

export interface FriendRequest {
  id: Id;
  user: User;
}

interface FriendsStore {
  friends: (User & { dmId?: Id })[];
  incoming: FriendRequest[];
  outgoing: FriendRequest[];
  blocked: User[];
  loaded: boolean;
  load(): Promise<void>;
  /** Sends a request by username. Returns a message to show. */
  add(username: string): Promise<string>;
  accept(r: FriendRequest): Promise<void>;
  reject(r: FriendRequest): Promise<void>;
  cancel(r: FriendRequest): Promise<void>;
  remove(userId: Id): Promise<void>;
  block(userId: Id): Promise<void>;
  unblock(userId: Id): Promise<void>;
}

const DEMO_FRIENDS: (User & { dmId?: Id })[] = [
  { id: "1001", username: "marlowe", displayName: "Marlowe", status: "coding till sunrise 🌙", dmId: "4001" },
  { id: "1002", username: "juniper.k", displayName: "Juniper", status: "sketching", dmId: "4002" },
  { id: "1004", username: "ezra_q", displayName: "Ezra", dmId: "4004" },
];

export const useFriends = create<FriendsStore>()((set, get) => ({
  friends: [],
  incoming: [],
  outgoing: [],
  blocked: [],
  loaded: false,

  async load() {
    const r = rest();
    if (!r) {
      if (!get().loaded) {
        usePeople.setState((s) => ({ presence: { "1001": "online", "1002": "idle", "1004": "offline", ...s.presence } }));
        set({ friends: DEMO_FRIENDS, incoming: [{ id: "fr1", user: { id: "1003", username: "tovah", displayName: "Tovah" } }], loaded: true });
      }
      return;
    }
    const [friends, reqs, blocked] = await Promise.all([
      r.request("/api/friends").catch(() => null),
      r.request("/api/friends/requests").catch(() => null),
      r.request("/api/friends/blocked").catch(() => null),
    ]);
    const presence: Record<Id, Presence> = {};
    const list = (Array.isArray(friends) ? friends : listFrom(friends, "friends")).map((f: any) => {
      presence[String(f.id)] = toPresence(f.status) ?? (f.is_online ? "online" : "offline");
      return { ...toUser(f), dmId: f.dm_conversation_id ? String(f.dm_conversation_id) : undefined };
    });
    const req = (x: any, who: "sender" | "receiver"): FriendRequest => ({ id: String(x.id), user: toUser(x[who] ?? x.user ?? {}) });
    usePeople.setState((s) => ({ presence: { ...s.presence, ...presence } }));
    set({
      friends: friends ? list : get().friends,
      incoming: reqs ? listFrom(reqs, "incoming").map((x) => req(x, "sender")) : get().incoming,
      outgoing: reqs ? listFrom(reqs, "outgoing").map((x) => req(x, "receiver")) : get().outgoing,
      blocked: blocked ? (Array.isArray(blocked) ? blocked : listFrom(blocked, "blocked", "users")).map((u: any) => toUser(u.user ?? u)) : get().blocked,
      loaded: true,
    });
  },

  async add(username) {
    const name = username.trim().replace(/^@/, "");
    if (!name) return "Type a username first.";
    const r = rest();
    if (!r) return `Friend request sent to ${name} (demo).`;
    try {
      await r.request("/api/friends/requests", { method: "POST", ...json({ username: name }) });
      void get().load();
      return `Friend request sent to ${name}.`;
    } catch (e: any) {
      const text = String(e?.body ?? e?.message ?? "");
      if (/already_friends/.test(text)) return `You're already friends with ${name}.`;
      if (/already_pending/.test(text)) return `There's already a request with ${name}.`;
      if (/blocked/.test(text)) return `Unblock ${name} first.`;
      if (/404|not.found/i.test(text)) return `No one called ${name} on Flackle.`;
      return "Couldn't send the request.";
    }
  },

  async accept(q) {
    set((s) => ({ incoming: s.incoming.filter((x) => x.id !== q.id), friends: [...s.friends, q.user] }));
    await rest()?.call(`/api/friends/requests/${q.id}/accept`, { method: "POST" }).catch(() => {});
    void get().load();
  },
  async reject(q) {
    set((s) => ({ incoming: s.incoming.filter((x) => x.id !== q.id) }));
    await rest()?.call(`/api/friends/requests/${q.id}/reject`, { method: "POST" }).catch(() => {});
  },
  async cancel(q) {
    set((s) => ({ outgoing: s.outgoing.filter((x) => x.id !== q.id) }));
    await rest()?.call(`/api/friends/requests/${q.id}/cancel`, { method: "POST" }).catch(() => {});
  },
  async remove(userId) {
    set((s) => ({ friends: s.friends.filter((f) => f.id !== userId) }));
    await rest()?.call(`/api/friends/${userId}`, { method: "DELETE" }).catch(() => {});
  },
  async block(userId) {
    const who = get().friends.find((f) => f.id === userId) ?? usePeople.getState().profiles[userId];
    set((s) => ({ friends: s.friends.filter((f) => f.id !== userId), blocked: who ? [...s.blocked, { id: userId, username: "user", displayName: "Someone", ...who } as User] : s.blocked }));
    await rest()?.call("/api/friends/block", { method: "POST", ...json({ user_id: userId }) }).catch(() => {});
    void get().load();
  },
  async unblock(userId) {
    set((s) => ({ blocked: s.blocked.filter((u) => u.id !== userId) }));
    await rest()?.call(`/api/friends/block/${userId}`, { method: "DELETE" }).catch(() => {});
  },
}));

// ---------------------------------------------------------------- inbox

export interface InboxMention {
  id: Id;
  content: string;
  createdAt: number;
  author: User;
  serverId?: Id;
  serverName?: string;
  channelId?: Id;
  channelName?: string;
  unread: boolean;
}

export interface InboxEvent {
  id: Id;
  kind: string;
  user?: User;
  at: number;
}

interface InboxStore {
  mentions: InboxMention[];
  events: InboxEvent[];
  next?: string;
  loading: boolean;
  loaded: boolean;
  load(): Promise<void>;
  more(): Promise<void>;
}

const toMention = (m: any): InboxMention => ({
  id: String(m.id),
  content: String(m.content ?? ""),
  createdAt: Date.parse(m.created_at) || Date.now(),
  author: toUser({ id: m.sender_id, username: m.username, display_name: m.display_name, avatar_url: m.avatar_url }),
  serverId: m.server_id != null ? String(m.server_id) : undefined,
  serverName: m.server_name ?? undefined,
  channelId: m.channel_id != null ? String(m.channel_id) : undefined,
  channelName: m.channel_name ?? undefined,
  unread: !!m.unread,
});

export const useInbox = create<InboxStore>()((set, get) => ({
  mentions: [],
  events: [],
  loading: false,
  loaded: false,

  async load() {
    const r = rest();
    set({ loading: true });
    if (!r) {
      set({
        loading: false,
        loaded: true,
        mentions: [
          { id: "9001", content: "@you are you coming to the 7am meeting 😅", createdAt: Date.now() - 3600_000, author: { id: "1005", username: "pip", displayName: "Pip" }, serverId: "2001", serverName: "Night Owls", channelId: "3001", channelName: "general", unread: true },
        ],
        events: [{ id: "e1", kind: "friend_request_accepted", user: { id: "1001", username: "marlowe", displayName: "Marlowe" }, at: Date.now() - 7200_000 }],
      });
      return;
    }
    const [m, f] = await Promise.all([r.request("/api/inbox/mentions").catch(() => null), r.request("/api/inbox/for-you").catch(() => null)]);
    set({
      loading: false,
      loaded: true,
      mentions: m ? listFrom(m, "messages").map(toMention) : get().mentions,
      next: (m as any)?.next_before ?? undefined,
      events: f
        ? listFrom(f, "events").map((e: any) => ({ id: String(e.id), kind: String(e.kind ?? ""), user: e.user ? toUser(e.user) : undefined, at: Date.parse(e.at) || Date.now() }))
        : get().events,
    });
  },

  async more() {
    const r = rest();
    const before = get().next;
    if (!r || !before || get().loading) return;
    set({ loading: true });
    try {
      const m: any = await r.request(`/api/inbox/mentions?before=${encodeURIComponent(before)}`);
      set((s) => ({ mentions: [...s.mentions, ...listFrom(m, "messages").map(toMention)], next: m?.next_before ?? undefined, loading: false }));
    } catch {
      set({ loading: false });
    }
  },
}));

/** What a For You event says, in words. */
export function describeEvent(e: InboxEvent): string {
  const k = e.kind.toLowerCase();
  if (/request/.test(k) && /accept/.test(k)) return "accepted your friend request";
  if (/request/.test(k)) return "sent you a friend request";
  if (/friend/.test(k)) return "is now your friend";
  if (/mention/.test(k)) return "mentioned you";
  if (/reply/.test(k)) return "replied to you";
  if (/react/.test(k)) return "reacted to your message";
  if (/join/.test(k)) return "joined";
  if (/gift/.test(k)) return "sent you a gift";
  if (/lift/.test(k)) return "lifted a server";
  return k.replace(/_/g, " ");
}

// ---------------------------------------------------------------- pins and search

const scopeBase = (s: Scope) => (s.kind === "dm" ? `/api/conversations/${s.conversationId}` : `/api/servers/${s.serverId}/channels/${s.channelId}`);

export async function loadPins(scope: Scope): Promise<Message[]> {
  const r = rest();
  const key = scopeKey(scope);
  if (!r) return (useChat.getState().chats[key]?.messages ?? []).filter((m) => (m as any).pinned).reverse();
  const res = await r.request(`${scopeBase(scope)}/pins`);
  return listFrom(res, "messages").map((m) => toMessage(m, key));
}

/** Pins or unpins a message (Flackle's PUT/DELETE …/pins/{id}). */
export async function setPinned(scope: Scope, messageId: Id, on: boolean) {
  const r = rest();
  if (!r) return;
  await r.call(`${scopeBase(scope)}/pins/${messageId}`, { method: on ? "PUT" : "DELETE" });
}

/**
 * Searches a channel or DM. Flackle streams results as lines of JSON; each line can hold hits
 * (messages). Returns messages newest first and the cursor for older results.
 */
/** Who reacted with an emoji (Flackle's "View Reactions"). */
export async function loadReactionUsers(scope: Scope, messageId: Id, emoji: string): Promise<User[]> {
  const r = rest();
  if (!r) return [useChat.getState().me!, { id: "1001", username: "marlowe", displayName: "Marlowe" }].filter(Boolean) as User[];
  const res: any = await r.request(`${scopeBase(scope)}/messages/${messageId}/reactions/${encodeURIComponent(emoji)}?limit=100`);
  return listFrom(res, "users", "reactions").map((u: any) => toUser(u.user ?? u));
}

export async function searchMessages(scope: Scope, query: string, before?: string): Promise<{ messages: Message[]; cursor?: string }> {
  const key = scopeKey(scope);
  const r = rest();
  if (!r) {
    const q = query.toLowerCase();
    const all = useChat.getState().chats[key]?.messages ?? [];
    return { messages: all.filter((m) => m.content.toLowerCase().includes(q)).reverse() };
  }
  const res = await r.raw(`${scopeBase(scope)}/messages/search`, {
    method: "POST",
    headers: { Accept: "application/x-ndjson, application/json" },
    ...json(before ? { query, before } : { query }),
  });
  if (!res.ok) throw new Error(res.status === 429 ? "Searching too fast. Try again in a moment." : "Search isn't available right now.");
  const text = await res.text();
  const found: any[] = [];
  let cursor: string | undefined;
  const take = (j: any) => {
    if (!j || typeof j !== "object") return;
    if (Array.isArray(j)) return j.forEach(take);
    if (j.cursor) cursor = String(j.cursor);
    if (j.next_before) cursor = String(j.next_before);
    for (const k of ["hits", "messages", "results"]) if (Array.isArray(j[k])) j[k].forEach((h: any) => found.push(h.message ?? h));
    if (j.hit) found.push(j.hit.message ?? j.hit);
    if (j.message && j.message.id) found.push(j.message);
    if (j.id && typeof j.content === "string") found.push(j);
  };
  for (const line of text.split("\n")) {
    const l = line.trim();
    if (!l) continue;
    try {
      take(JSON.parse(l));
    } catch {}
  }
  const seen = new Set<string>();
  const messages = found
    .filter((m) => m?.id != null && !seen.has(String(m.id)) && seen.add(String(m.id)))
    .map((m) => toMessage(m, key))
    .sort((a, b) => compareIds(b.id, a.id));
  return { messages, cursor };
}

// ---------------------------------------------------------------- you

export type MyStatus = "online" | "idle" | "dnd" | "invisible";

export const useMyStatus = create<{ status: MyStatus; custom?: string; load(): Promise<void>; set(s: MyStatus): Promise<void>; setCustom(text: string | null): Promise<void> }>()(
  (set) => ({
    status: "online",
    async load() {
      const r = rest();
      if (!r) return;
      try {
        const res: any = await r.request("/api/status");
        const s = String(res?.status ?? "online");
        if (["online", "idle", "dnd", "invisible"].includes(s)) set({ status: s as MyStatus });
      } catch {}
      const me: any = useChat.getState().me;
      if (me?.status) set({ custom: me.status });
    },
    async set(status) {
      set({ status });
      await rest()?.request("/api/status", { method: "PATCH", ...json({ status }) }).catch(() => {});
    },
    async setCustom(text) {
      set({ custom: text ?? undefined });
      await rest()
        ?.request("/api/users/custom-status", { method: "PUT", ...json({ text: text || null, emoji: null, clear_after: null }) })
        .catch(() => {});
    },
  })
);

/** Saves your display name and bio (Flackle's PATCH /api/users/profile). */
export async function saveProfile(fields: { displayName?: string; bio?: string }) {
  const r = rest();
  const body: Record<string, string> = {};
  if (fields.displayName !== undefined) body.display_name = fields.displayName;
  if (fields.bio !== undefined) body.bio = fields.bio;
  if (r) await r.request("/api/users/profile", { method: "PATCH", ...json(body) });
  const me = useChat.getState().me;
  if (me) {
    useChat.setState({ me: { ...me, ...(fields.displayName ? { displayName: fields.displayName } : {}) } });
    usePeople.setState((s) => ({ profiles: { ...s.profiles, [me.id]: { ...s.profiles[me.id], ...(fields.displayName ? { displayName: fields.displayName } : {}), ...(fields.bio !== undefined ? { bio: fields.bio } : {}) } } }));
  }
}

/** Uploads a new profile picture. */
export async function uploadAvatar(file: { uri: string; name: string; mimeType: string }) {
  const r = rest();
  if (!r) return;
  let res: any;
  // Flackle's settings send the picture as "image".
  res = await r.uploadFile("/api/users/avatar", "POST", "image", file, () => {});
  const url = res?.avatar_url ?? res?.url ?? res?.user?.avatar_url;
  const me = useChat.getState().me;
  if (me && url) useChat.setState({ me: { ...me, avatarUrl: String(url) } });
}

/** Mutes or unmutes a DM on Flackle (no notifications from it). */
export async function setDmMuted(conversationId: Id, muted: boolean) {
  useChat.setState((s) => ({ conversations: s.conversations.map((c) => (c.id === conversationId ? { ...c, muted } : c)) }));
  await rest()?.call(`/api/conversations/${conversationId}/mute`, { method: muted ? "POST" : "DELETE" }).catch(() => {});
}

// Signed out or switched accounts: forget it all.
useChat.subscribe((s, prev) => {
  if (s.backend === prev.backend) return;
  useFriends.setState({ friends: [], incoming: [], outgoing: [], blocked: [], loaded: false });
  useInbox.setState({ mentions: [], events: [], next: undefined, loaded: false });
  useMyStatus.setState({ status: "online", custom: undefined });
  if (s.backend) setTimeout(() => {
    void useFriends.getState().load();
    void useMyStatus.getState().load();
    void useInbox.getState().load();
  }, 2500);
});

// Pinned or unpinned somewhere (another device or someone else): update the message here.
tapFrames.add((f) => {
  if (f.type !== "message_pin_update" && f.type !== "channel_message_pin_update") return;
  const p: any = f.payload ?? {};
  const id = p.message_id ?? p.message?.id ?? p.id;
  if (id == null) return;
  const pinned = p.pinned ?? p.message?.pinned ?? (p.action ? p.action === "pin" : undefined);
  if (typeof pinned !== "boolean") return;
  useChat.setState((s) => {
    const chats = { ...s.chats };
    let changed = false;
    for (const [k, c] of Object.entries(chats)) {
      if (!c.messages.some((m) => m.id === String(id))) continue;
      chats[k] = { ...c, messages: c.messages.map((m) => (m.id === String(id) ? { ...m, pinned } : m)) };
      changed = true;
    }
    return changed ? { chats } : {};
  });
});

// ---------------------------------------------------------------- servers

/** Marks every channel in a server read, here and on Flackle. */
export async function markServerRead(serverId: Id) {
  useChat.setState((s) => {
    const unread = { ...s.unread }, mentions = { ...s.mentions };
    for (const k of Object.keys(unread)) if (k.startsWith(`c:${serverId}:`)) unread[k] = 0;
    for (const k of Object.keys(mentions)) if (k.startsWith(`c:${serverId}:`)) mentions[k] = 0;
    return { unread, mentions };
  });
  await rest()?.call(`/api/servers/${serverId}/mark-read`, { method: "POST" }).catch(() => {});
}

const FOREVER = "9999-12-31T23:59:59.000Z";

/** Mutes a server for some minutes (or forever with Infinity), or unmutes it with null. */
export async function setServerMuted(serverId: Id, minutes: number | null) {
  const until = minutes === null ? null : minutes === Infinity ? FOREVER : new Date(Date.now() + minutes * 60_000).toISOString();
  useChat.setState((s) => ({ serverPrefs: { ...s.serverPrefs, [serverId]: { ...s.serverPrefs[serverId], mutedUntil: until ? Date.parse(until) : undefined } } }));
  await rest()?.request(`/api/servers/${serverId}/settings`, { method: "PATCH", ...json({ muted_until: until }) }).catch(() => {});
}

/** "all", "mentions" or "nothing", like Flackle's Notification Settings. */
export async function setServerLevel(serverId: Id, level: "all" | "mentions" | "nothing") {
  useChat.setState((s) => ({ serverPrefs: { ...s.serverPrefs, [serverId]: { ...s.serverPrefs[serverId], level } } }));
  await rest()?.request(`/api/servers/${serverId}/settings`, { method: "PATCH", ...json({ notification_level: level }) }).catch(() => {});
}

/** Makes an invite link for a server (never expires, unlimited uses). */
export async function createInvite(serverId: Id, channelId?: Id): Promise<string> {
  const r = rest();
  if (!r) return "https://flackle.com/invite/NIGHTOWLS";
  const res: any = await r.request(`/api/servers/${serverId}/invites`, { method: "POST", ...json({ channel_id: channelId ?? null, max_uses: 0, expires_at: null }) });
  const code = res?.code ?? res?.invite?.code;
  if (!code) throw new Error("Flackle didn't return an invite code");
  return `https://flackle.com/invite/${code}`;
}

/** Leaves a group DM (Flackle's DELETE …/members/@me). */
export async function leaveGroup(conversationId: Id) {
  const r = rest();
  if (r) await r.call(`/api/conversations/${conversationId}/members/@me`, { method: "DELETE" });
  useChat.setState((s) => ({ conversations: s.conversations.filter((c) => c.id !== conversationId) }));
}

/** Starts a group DM with several friends; returns its id. */
export async function createGroup(userIds: Id[]): Promise<Id> {
  const r = rest();
  if (!r) return "4003";
  const res: any = await r.request("/api/conversations", { method: "POST", ...json({ member_ids: userIds }) });
  const id = res?.id ?? res?.conversation?.id;
  if (id == null) throw new Error("Flackle didn't make the group");
  await useChat.getState().loadConversations();
  return String(id);
}

/** Marks one channel read, here and on Flackle. */
export async function markChannelRead(serverId: Id, channelId: Id) {
  const key = `c:${serverId}:${channelId}`;
  useChat.setState((s) => ({ unread: { ...s.unread, [key]: 0 }, mentions: { ...s.mentions, [key]: 0 } }));
  const b = useChat.getState().backend;
  if (!b) return;
  let newest = useChat.getState().chats[key]?.messages.filter((m) => !m.pending).slice(-1)[0]?.id;
  const r = rest();
  if (!newest && r) {
    try {
      const res: any = await r.request(`/api/servers/${serverId}/channels/${channelId}/latest-message-id`);
      newest = res?.message_id ?? res?.id ?? res?.latest_message_id;
    } catch {}
  }
  if (newest) b.markRead({ kind: "channel", serverId, channelId }, String(newest));
}

// ---------------------------------------------------------------- group DMs
// CONFIRMED from flackle.com/app: PATCH /api/conversations/{id} (name), POST …/members
// {member_ids} → {members}, DELETE …/members/{user}, POST …/icon (multipart image).

export async function renameGroup(conversationId: Id, name: string) {
  await rest()?.request(`/api/conversations/${conversationId}`, { method: "PATCH", ...json({ name }) });
  useChat.setState((s) => ({ conversations: s.conversations.map((c) => (c.id === conversationId ? { ...c, name } : c)) }));
}

export async function addGroupMembers(conversationId: Id, users: User[]) {
  const r = rest();
  if (r) {
    const res: any = await r.request(`/api/conversations/${conversationId}/members`, { method: "POST", ...json({ member_ids: users.map((u) => u.id) }) });
    const members = Array.isArray(res?.members) ? res.members.map((m: any) => toUser(m.user ?? m)) : null;
    if (members) return useChat.setState((s) => ({ conversations: s.conversations.map((c) => (c.id === conversationId ? { ...c, members } : c)) }));
  }
  useChat.setState((s) => ({ conversations: s.conversations.map((c) => (c.id === conversationId ? { ...c, members: [...c.members, ...users.filter((u) => !c.members.some((m) => m.id === u.id))] } : c)) }));
}

export async function removeGroupMember(conversationId: Id, userId: Id) {
  await rest()?.call(`/api/conversations/${conversationId}/members/${userId}`, { method: "DELETE" });
  useChat.setState((s) => ({ conversations: s.conversations.map((c) => (c.id === conversationId ? { ...c, members: c.members.filter((m) => m.id !== userId) } : c)) }));
}

export async function setGroupIcon(conversationId: Id, file: { uri: string; name: string; mimeType: string }) {
  const r = rest();
  let url: string | undefined = file.uri;
  if (r) {
    const res: any = await r.uploadFile(`/api/conversations/${conversationId}/icon`, "POST", "image", file, () => {});
    url = res?.icon_url ?? res?.url ?? res?.conversation?.icon_url;
  }
  if (url) useChat.setState((s) => ({ conversations: s.conversations.map((c) => (c.id === conversationId ? { ...c, avatarUrl: url } : c)) }));
}
