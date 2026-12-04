// All chat state in one store. Screens read slices of it; socket frames and REST pages are
// folded in here. Sends are optimistic: a "pending-<nonce>" row shows at once and is swapped for
// the real message when Flackle's message_ack (or the echo) arrives.

import { AppState } from "react-native";
import { create } from "zustand";

import { frames } from "./flackle/endpoints";
import { compareIds, emojiOf, listFrom, toChannel, toConversation, toMessage, toReactions, toServer, toUser } from "./flackle/normalize";
import {
  parseScope,
  scopeKey,
  type Backend,
  type Channel,
  type ConnectionState,
  type Conversation,
  type Frame,
  type Id,
  type LocalFile,
  type MediaRef,
  type Message,
  type RailItem,
  type Reaction,
  type Scope,
  type ScopeKey,
  type Server,
  type ServerLayout,
  type Uploaded,
  type User,
} from "./flackle/types";
import { opt, pluginOn, transformOutgoing } from "./fog";
import { toast } from "./toast";
import { isPendingId, newNonce, pendingId } from "./util/ids";

/**
 * Orders the server list like Flackle: servers and folders by their spot in the list, servers in
 * each folder by their spot in the folder. Servers Flackle hasn't placed yet (just joined) go on
 * top, the way new servers appear on PC.
 */
export function buildRail(servers: Server[], layout?: ServerLayout): RailItem[] {
  if (!layout) return servers.map((s) => ({ kind: "server", id: s.id }));
  const order = new Map(servers.map((s, i) => [s.id, i]));
  const known = new Map(layout.folders.map((f) => [f.id, f]));
  const inFolder = new Map<Id, Id[]>();
  const top: { pos: number; order: number; item: RailItem }[] = [];
  for (const s of servers) {
    const place = layout.placement[s.id];
    if (place?.folderId && known.has(place.folderId)) {
      const list = inFolder.get(place.folderId) ?? [];
      list.push(s.id);
      inFolder.set(place.folderId, list);
    } else top.push({ pos: place ? place.position : -1, order: order.get(s.id) ?? 0, item: { kind: "server", id: s.id } });
  }
  for (const f of layout.folders) {
    const ids = (inFolder.get(f.id) ?? []).sort(
      (a, b) => (layout.placement[a]?.position ?? 0) - (layout.placement[b]?.position ?? 0) || (order.get(a) ?? 0) - (order.get(b) ?? 0)
    );
    if (!ids.length) continue; // empty folders aren't shown
    top.push({ pos: f.railPosition, order: servers.length, item: { kind: "folder", folder: { id: f.id, name: f.name, color: f.color, emoji: f.emoji, serverIds: ids } } });
  }
  return top.sort((a, b) => a.pos - b.pos || a.order - b.order).map((x) => x.item);
}

/** Other modules (notifications, voice) listen here instead of importing back into the store. */
export const tapFrames = new Set<(f: Frame) => void>();
let appStateSub: { remove(): void } | null = null;
export const tapIncoming = new Set<(m: Message, key: ScopeKey) => void>();

/** Whether a message pings you: @you, @everyone/@here, or a reply to one of your messages. */
export function mentionsMe(msg: Message, me: User | null): boolean {
  if (/@(everyone|here)\b/i.test(msg.content)) return true;
  if (!me) return false;
  if (msg.replyTo?.authorId && msg.replyTo.authorId === me.id) return true;
  return new RegExp(`@${me.username.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(msg.content);
}

/** Adds or removes one reaction; "mine" guards against double-counting our own echo. */
export function bumpReaction(list: Reaction[] | undefined, emoji: string, add: boolean, mine: boolean, imageUrl?: string): Reaction[] {
  const out = (list ?? []).map((r) => ({ ...r }));
  let r = out.find((x) => x.emoji === emoji);
  if (add) {
    if (mine && r?.me) return out;
    if (!r) {
      r = { emoji, count: 0, me: false, imageUrl };
      out.push(r);
    }
    r.count++;
    if (mine) r.me = true;
  } else {
    if (!r || (mine && !r.me)) return out;
    r.count--;
    if (mine) r.me = false;
  }
  return out.filter((x) => x.count > 0);
}

type Status = "idle" | "loading" | "ready" | "error";

export interface ChatState {
  messages: Message[]; // oldest first
  hasMore: boolean;
  loading: boolean;
  loadedOnce: boolean;
  error?: string;
}

export interface TypingUser {
  name: string;
  until: number;
  /** Their Flackle custom typing indicator, if they set one. */
  text?: string;
  emojis?: string[];
}

interface Store {
  backend: Backend | null;
  me: User | null;
  connection: ConnectionState;
  servers: Server[];
  /** The server list in Flackle's order, with folders. */
  rail: RailItem[];
  /** Per-server notification level ("all", "mentions", "nothing") and mute, as set on Flackle. */
  serverPrefs: Record<Id, { level?: string; mutedUntil?: number }>;
  serversStatus: Status;
  serversError?: string;
  channels: Record<Id, Channel[]>;
  channelsStatus: Record<Id, Status>;
  conversations: Conversation[];
  conversationsStatus: Status;
  conversationsError?: string;
  chats: Record<ScopeKey, ChatState>;
  typing: Record<ScopeKey, Record<Id, TypingUser>>;
  /** Unread messages per chat. Comes from Flackle on load, then counts up live. */
  unread: Record<ScopeKey, number>;
  /** Pings per server channel (@you, @everyone, replies to you). */
  mentions: Record<ScopeKey, number>;
  /** Flackle's read state has been loaded at least once since signing in. */
  readSynced: boolean;
  activeScope: ScopeKey | null;
  selectedServerId: Id | null;

  start(backend: Backend): Promise<void>;
  stop(): void;
  /** quiet: refresh in place, without a loading state (and keep the list if it fails). */
  loadServers(quiet?: boolean): Promise<void>;
  loadChannels(serverId: Id, force?: boolean): Promise<void>;
  loadConversations(): Promise<void>;
  /** Loads which server channels are unread or have pings. */
  loadUnread(): Promise<void>;
  /** Marks the open chat as read, here and on Flackle (so other devices clear it too). */
  markSeen(key: ScopeKey): void;
  selectServer(id: Id): void;
  openChat(scope: Scope): void;
  closeChat(key: ScopeKey): void;
  loadOlder(key: ScopeKey): Promise<void>;
  reloadChat(key: ScopeKey): Promise<void>;
  /** Fetches the newest messages and merges them in, keeping older pages already loaded. */
  refreshChat(key: ScopeKey): Promise<void>;
  /** Catches up on everything missed while the app was away (or the connection was down). */
  resync(): void;
  send(scope: Scope, text: string, replyTo?: Message, files?: LocalFile[], media?: MediaRef[]): void;
  toggleReaction(scope: Scope, msg: Message, emoji: string): void;
  retry(msg: Message): void;
  discard(msg: Message): void;
  edit(scope: Scope, id: Id, text: string): void;
  remove(scope: Scope, msg: Message): void;
  typingPing(scope: Scope, on: boolean): void;
  handleFrame(f: Frame): void;
}

const ACK_TIMEOUT = 15_000;
const emptyChat = (): ChatState => ({ messages: [], hasMore: true, loading: false, loadedOnce: false });
const ackTimers = new Map<string, ReturnType<typeof setTimeout>>();
const uploadedFor = new Map<string, Uploaded[]>(); // nonce -> finished uploads (reused on retry)
let convReloadTimer: ReturnType<typeof setTimeout> | null = null;
let serverReloadTimer: ReturnType<typeof setTimeout> | null = null;
let lastLayout: ServerLayout | undefined;
/** Newest message id reported to Flackle as read, per chat. */
const lastMarked = new Map<ScopeKey, Id>();
const markTimers = new Map<ScopeKey, ReturnType<typeof setTimeout>>();
const isViewing = (key: ScopeKey) => AppState.currentState === "active" && useChat.getState().activeScope === key;

const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** Insert or replace by id, keeping the list sorted (pending sends stay at the bottom). */
function upsert(list: Message[], msg: Message): Message[] {
  const i = list.findIndex((m) => m.id === msg.id);
  if (i >= 0) {
    const out = list.slice();
    out[i] = { ...list[i], ...msg };
    return out;
  }
  const out = list.slice();
  if (isPendingId(msg.id)) {
    out.push(msg);
    return out;
  }
  let at = out.length;
  while (at > 0 && (isPendingId(out[at - 1].id) || compareIds(out[at - 1].id, msg.id) > 0)) at--;
  out.splice(at, 0, msg);
  return out;
}

export const useChat = create<Store>()((set, get) => {
  const patchChat = (key: ScopeKey, fn: (c: ChatState) => Partial<ChatState>) =>
    set((s) => {
      const cur = s.chats[key] ?? emptyChat();
      return { chats: { ...s.chats, [key]: { ...cur, ...fn(cur) } } };
    });

  /** A channel frame may omit server_id; find the scope from what's loaded. */
  const channelScope = (channelId: string, serverId?: string): ScopeKey | null => {
    if (serverId) return `c:${serverId}:${channelId}`;
    for (const [sid, list] of Object.entries(get().channels)) if (list.some((c) => c.id === channelId)) return `c:${sid}:${channelId}`;
    return Object.keys(get().chats).find((k) => k.startsWith("c:") && k.endsWith(`:${channelId}`)) ?? null;
  };

  const scopeOfPayload = (p: any, channelFrame: boolean): ScopeKey | null => {
    if (channelFrame || p?.channel_id != null) {
      const ch = p?.channel_id ?? p?.message?.channel_id;
      return ch != null ? channelScope(String(ch), p?.server_id != null ? String(p.server_id) : p?.message?.server_id != null ? String(p.message.server_id) : undefined) : null;
    }
    const conv = p?.conversation_id ?? p?.message?.conversation_id;
    return conv != null ? `d:${conv}` : null;
  };

  const isMine = (m: Message) => {
    const me = get().me;
    return !!me && (m.author.id === me.id || m.author.username === me.username);
  };

  const receive = (key: ScopeKey, raw: any) => {
    const msg = toMessage(raw, key);
    const nonce = raw?.nonce != null ? String(raw.nonce) : undefined;
    patchChat(key, (c) => {
      let list = c.messages;
      // Our own send coming back: replace the pending row.
      const pIdx = nonce ? list.findIndex((m) => m.id === pendingId(nonce)) : -1;
      if (pIdx >= 0) {
        if (!get().me) set({ me: msg.author });
        list = list.filter((_, i) => i !== pIdx);
        const t = ackTimers.get(nonce!);
        if (t) clearTimeout(t);
      }
      return { messages: upsert(list, msg) };
    });
    // Someone who was typing just sent: clear their indicator.
    set((s) => {
      const t = s.typing[key];
      if (!t || !t[msg.author.id]) return {};
      const { [msg.author.id]: _, ...rest } = t;
      return { typing: { ...s.typing, [key]: rest } };
    });
    const mine = isMine(msg);
    if (!mine) {
      if (isViewing(key)) get().markSeen(key);
      else {
        const ping = key.startsWith("c:") && mentionsMe(msg, get().me);
        set((s) => ({
          unread: { ...s.unread, [key]: (s.unread[key] ?? 0) + 1 },
          mentions: ping ? { ...s.mentions, [key]: (s.mentions[key] ?? 0) + 1 } : s.mentions,
        }));
      }
    }
    if (!mine) for (const fn of tapIncoming) try { fn(msg, key); } catch {}
    if (key.startsWith("d:")) {
      const id = key.slice(2);
      const known = get().conversations.some((c) => c.id === id);
      if (!known) {
        if (convReloadTimer) clearTimeout(convReloadTimer);
        convReloadTimer = setTimeout(() => get().loadConversations(), 800);
      } else {
        set((s) => {
          const list = s.conversations.map((c) => (c.id === id ? { ...c, lastMessageId: msg.id, lastMessagePreview: msg.content, lastActivity: msg.createdAt } : c));
          list.sort((a, b) => (b.lastActivity ?? 0) - (a.lastActivity ?? 0));
          return { conversations: list };
        });
      }
    }
  };

  const applyEdit = (key: ScopeKey | null, id: Id, content: string) => {
    const keys = key ? [key] : Object.keys(get().chats);
    for (const k of keys) {
      const old = get().chats[k]?.messages.find((m) => m.id === id);
      if (!old || old.content === content) continue;
      // Message Logger keeps what it said before.
      const keep = pluginOn("messageLogger") && opt<boolean>("messageLogger", "edits");
      patchChat(k, (c) => ({
        messages: c.messages.map((m) =>
          m.id === id ? { ...m, content, editedAt: Date.now(), editHistory: keep ? [...(m.editHistory ?? []), { content: m.content, at: m.editedAt ?? m.createdAt }] : m.editHistory } : m
        ),
      }));
    }
  };

  const applyDelete = (key: ScopeKey | null, ids: Id[]) => {
    const keys = key ? [key] : Object.keys(get().chats);
    for (const k of keys) {
      const chat = get().chats[k];
      if (!chat || !chat.messages.some((m) => ids.includes(m.id))) continue;
      // Message Logger keeps deleted messages on screen, marked as deleted.
      if (pluginOn("messageLogger") && opt<boolean>("messageLogger", "deleted"))
        patchChat(k, (c) => ({ messages: c.messages.map((m) => (ids.includes(m.id) && !isPendingId(m.id) ? { ...m, deleted: true } : m)) }));
      else patchChat(k, (c) => ({ messages: c.messages.filter((m) => !ids.includes(m.id)) }));
    }
  };

  const applyTyping = (type: string, p: any) => {
    const key = scopeOfPayload(p, type.startsWith("channel"));
    if (!key) return;
    const user = p?.user ? toUser(p.user) : null;
    const uid = String(p?.user_id ?? user?.id ?? p?.username ?? "someone");
    const me = get().me;
    if (me && (uid === me.id || p?.username === me.username)) return;
    const name = user?.displayName ?? String(p?.display_name ?? p?.username ?? "Someone");
    set((s) => {
      const cur = { ...(s.typing[key] ?? {}) };
      if (/stop/.test(type) || p?.is_typing === false) delete cur[uid];
      else cur[uid] = { name, until: Date.now() + 8000, text: user?.typingText, emojis: user?.typingEmojis };
      return { typing: { ...s.typing, [key]: cur } };
    });
  };

  /** Some gateways send a "ready"-style frame with everything; take what's there. */
  const ingestSnapshot = (p: any) => {
    if (!p || typeof p !== "object") return;
    const meRaw = p.user ?? p.me;
    if (meRaw && !get().me) set({ me: toUser(meRaw) });
    const servers = listFrom(p.servers ?? p.guilds ?? [], "servers");
    if (servers.length) {
      const list = servers.map(toServer);
      set({ servers: list, rail: buildRail(list, lastLayout), serversStatus: "ready" });
      for (const s of servers) {
        const chans = listFrom(s.channels ?? [], "channels");
        if (chans.length) {
          const id = String(s.id);
          set((st) => ({ channels: { ...st.channels, [id]: chans.map((c) => toChannel(c, id)) }, channelsStatus: { ...st.channelsStatus, [id]: "ready" } }));
        }
      }
    }
    const convs = listFrom(p.conversations ?? p.dms ?? p.private_channels ?? [], "conversations");
    if (convs.length) set({ conversations: convs.map((c) => toConversation(c, get().me?.id)), conversationsStatus: "ready" });
  };

  const patchMessage = (key: ScopeKey, id: Id, fn: (m: Message) => Message) =>
    patchChat(key, (c) => ({ messages: c.messages.map((m) => (m.id === id ? fn(m) : m)) }));

  /** Reaction frames: full lists, single adds/removes, or clears. Names vary, so match loosely. */
  const applyReactionFrame = (type: string, p: any) => {
    const id = p?.message_id ?? p?.message?.id;
    if (id == null) return;
    const msgId = String(id);
    const key = scopeOfPayload(p, /channel/i.test(type)) ?? Object.keys(get().chats).find((k) => get().chats[k].messages.some((m) => m.id === msgId));
    if (!key || !get().chats[key]) return;
    const me = get().me;
    const full = p.reactions ?? p.message?.reactions;
    if (full) return patchMessage(key, msgId, (m) => ({ ...m, reactions: toReactions(full, me?.id) }));
    const e = emojiOf(p.emoji ?? p.emoji_name ?? p.reaction ?? p.name);
    if (/clear|remove_all|removed_all/i.test(type)) {
      return patchMessage(key, msgId, (m) => ({ ...m, reactions: e ? m.reactions?.filter((r) => r.emoji !== e.emoji) : [] }));
    }
    if (!e) return;
    const uid = String(p.user_id ?? p.user?.id ?? "");
    const mine = !!me && !!uid && uid === me.id;
    const add = !/remove|delete|unreact/i.test(type);
    patchMessage(key, msgId, (m) => ({ ...m, reactions: bumpReaction(m.reactions, e.emoji, add, mine, e.imageUrl) }));
  };

  /** Uploads any files (with progress on the pending row), then sends. */
  const deliver = async (scope: Scope, msg: Message) => {
    const b = get().backend;
    const nonce = msg.nonce;
    if (!b || !nonce) return;
    const key = msg.scope;
    const files = msg.localFiles ?? [];
    const done = uploadedFor.get(nonce) ?? [];
    try {
      for (let i = done.length; i < files.length; i++) {
        const up = await b.upload(scope, files[i], (p) =>
          patchMessage(key, msg.id, (m) => ({ ...m, attachments: m.attachments.map((a, j) => (j === i ? { ...a, progress: p } : a)) }))
        );
        done.push(up);
        uploadedFor.set(nonce, done);
      }
    } catch (e) {
      patchMessage(key, msg.id, (m) => ({ ...m, pending: false, failed: true, failReason: errText(e) }));
      return;
    }
    scheduleAckTimeout(key, nonce);
    b.send(scope, msg.content, nonce, msg.replyTo?.messageId, done, msg.media);
  };

  const scheduleAckTimeout = (key: ScopeKey, nonce: string) => {
    ackTimers.set(
      nonce,
      setTimeout(() => {
        ackTimers.delete(nonce);
        patchChat(key, (c) => ({ messages: c.messages.map((m) => (m.id === pendingId(nonce) ? { ...m, pending: false, failed: true } : m)) }));
      }, ACK_TIMEOUT)
    );
  };

  return {
    backend: null,
    me: null,
    connection: "idle",
    servers: [],
    rail: [],
    serverPrefs: {},
    serversStatus: "idle",
    channels: {},
    channelsStatus: {},
    conversations: [],
    conversationsStatus: "idle",
    chats: {},
    typing: {},
    unread: {},
    mentions: {},
    readSynced: false,
    activeScope: null,
    selectedServerId: null,

    async start(backend) {
      get().stop();
      set({ backend, connection: "connecting" });
      let wasOpen = false;
      // Phones pause the app (and its connection) when it's in the background or the screen is
      // off. Coming back, fetch what was missed right away instead of showing the old copy.
      let awaySince = 0;
      appStateSub?.remove();
      appStateSub = AppState.addEventListener("change", (st) => {
        if (st === "active") {
          if (awaySince && Date.now() - awaySince > 2000) get().resync();
          else if (get().activeScope) get().markSeen(get().activeScope!);
          awaySince = 0;
        } else if (!awaySince) awaySince = Date.now();
      });
      backend.connect(
        (f) => get().handleFrame(f),
        (connection) => {
          const before = get().connection;
          set({ connection });
          if (connection !== "open") return;
          if (wasOpen && before !== "open") get().resync();
          wasOpen = true;
        }
      );
      const me = await backend.me().catch(() => null);
      if (get().backend !== backend) return;
      if (me) set({ me });
      await Promise.all([get().loadServers(), get().loadConversations(), get().loadUnread()]);
      if (get().backend === backend) set({ readSynced: true });
    },

    stop() {
      appStateSub?.remove();
      appStateSub = null;
      markTimers.forEach(clearTimeout);
      markTimers.clear();
      lastMarked.clear();
      if (serverReloadTimer) clearTimeout(serverReloadTimer);
      serverReloadTimer = null;
      lastLayout = undefined;
      get().backend?.disconnect();
      ackTimers.forEach(clearTimeout);
      ackTimers.clear();
      set({
        backend: null, me: null, connection: "idle", servers: [], rail: [], serversStatus: "idle", serversError: undefined,
        channels: {}, channelsStatus: {}, conversations: [], conversationsStatus: "idle", conversationsError: undefined,
        chats: {}, typing: {}, unread: {}, mentions: {}, readSynced: false, activeScope: null, selectedServerId: null,
      });
    },

    async loadServers(quiet = false) {
      const b = get().backend;
      if (!b) return;
      if (!quiet || get().serversStatus !== "ready") set({ serversStatus: "loading", serversError: undefined });
      try {
        const [servers, layout] = await Promise.all([b.listServers(), b.serverLayout ? b.serverLayout().catch(() => lastLayout) : undefined]);
        if (get().backend !== b) return;
        lastLayout = layout;
        const rail = buildRail(servers, layout);
        const serverPrefs: Record<Id, { level?: string; mutedUntil?: number }> = {};
        for (const [id, p] of Object.entries(layout?.placement ?? {})) serverPrefs[id] = { level: p.notificationLevel, mutedUntil: p.mutedUntil };
        set({ servers, rail, serversStatus: "ready", ...(layout ? { serverPrefs } : {}) });
        const sel = get().selectedServerId;
        if (servers.length && (!sel || !servers.some((s) => s.id === sel))) {
          const first = rail[0];
          get().selectServer(first?.kind === "folder" ? first.folder.serverIds[0] : first?.id ?? servers[0].id);
        }
      } catch (e) {
        if (get().backend === b && !(quiet && get().serversStatus === "ready")) set({ serversStatus: "error", serversError: errText(e) });
      }
    },

    async loadChannels(serverId, force) {
      const b = get().backend;
      if (!b) return;
      if (!force && (get().channelsStatus[serverId] === "ready" || get().channelsStatus[serverId] === "loading")) return;
      set((s) => ({ channelsStatus: { ...s.channelsStatus, [serverId]: "loading" } }));
      try {
        const list = await b.listChannels(serverId);
        if (get().backend !== b) return;
        set((s) => ({ channels: { ...s.channels, [serverId]: list }, channelsStatus: { ...s.channelsStatus, [serverId]: "ready" } }));
      } catch {
        if (get().backend === b) set((s) => ({ channelsStatus: { ...s.channelsStatus, [serverId]: "error" } }));
      }
    },

    async loadConversations() {
      const b = get().backend;
      if (!b) return;
      set({ conversationsStatus: "loading", conversationsError: undefined });
      try {
        const conversations = await b.listConversations();
        if (get().backend !== b) return;
        // Flackle's counts win, so chats read on another device don't show as unread here.
        set((s) => {
          const unread = { ...s.unread };
          for (const c of conversations) {
            const k: ScopeKey = `d:${c.id}`;
            unread[k] = isViewing(k) ? 0 : c.unreadCount ?? 0;
          }
          return { conversations, conversationsStatus: "ready", unread };
        });
      } catch (e) {
        if (get().backend === b) set({ conversationsStatus: "error", conversationsError: errText(e) });
      }
    },

    async loadUnread() {
      const b = get().backend;
      if (!b) return;
      try {
        const list = await b.unreadChannels();
        if (get().backend !== b) return;
        set((s) => {
          const unread: Record<ScopeKey, number> = {};
          const mentions: Record<ScopeKey, number> = {};
          for (const [k, v] of Object.entries(s.unread)) if (!k.startsWith("c:")) unread[k] = v;
          for (const [k, v] of Object.entries(s.mentions)) if (!k.startsWith("c:")) mentions[k] = v;
          for (const c of list) {
            const k: ScopeKey = `c:${c.serverId}:${c.channelId}`;
            if (isViewing(k)) continue;
            if (c.unread > 0) unread[k] = c.unread;
            if (c.mentions > 0) mentions[k] = c.mentions;
          }
          return { unread, mentions };
        });
      } catch {
        // Keep the counts we have.
      }
    },

    markSeen(key) {
      if (!isViewing(key)) return;
      if (get().unread[key] || get().mentions[key]) set((s) => ({ unread: { ...s.unread, [key]: 0 }, mentions: { ...s.mentions, [key]: 0 } }));
      const t = markTimers.get(key);
      if (t) clearTimeout(t);
      // Batched, so a burst of messages sends one read receipt.
      markTimers.set(
        key,
        setTimeout(() => {
          markTimers.delete(key);
          const b = get().backend, scope = parseScope(key);
          if (!b || !scope || !isViewing(key)) return;
          const list = get().chats[key]?.messages ?? [];
          let newest: Id | undefined;
          for (let i = list.length - 1; i >= 0 && !newest; i--) if (!isPendingId(list[i].id) && !list[i].deleted) newest = list[i].id;
          if (!newest && scope.kind === "dm") newest = get().conversations.find((c) => c.id === scope.conversationId)?.lastMessageId;
          if (!newest) return;
          const prev = lastMarked.get(key);
          if (prev && compareIds(newest, prev) <= 0) return;
          lastMarked.set(key, newest);
          b.markRead(scope, newest);
        }, 700)
      );
    },

    selectServer(id) {
      set({ selectedServerId: id });
      get().loadChannels(id);
    },

    openChat(scope) {
      const key = scopeKey(scope);
      set((s) => ({ activeScope: key, unread: { ...s.unread, [key]: 0 }, mentions: { ...s.mentions, [key]: 0 } }));
      get().markSeen(key);
      const c = get().chats[key];
      // A chat opened before may be out of date (new messages while it was closed or the app was
      // away), so it's always refreshed; the saved copy shows in the meantime.
      if (!c?.loadedOnce) {
        if (!c?.loading) get().reloadChat(key);
      } else get().refreshChat(key);
    },

    resync() {
      if (!get().backend) return;
      get().loadConversations();
      get().loadUnread();
      get().loadServers(true); // servers joined, left or rearranged on another device
      const key = get().activeScope;
      if (key) get().refreshChat(key);
    },

    async refreshChat(key) {
      const b = get().backend, scope = parseScope(key), c = get().chats[key];
      if (!b || !scope) return;
      if (!c?.loadedOnce) return get().reloadChat(key);
      try {
        const page = await b.loadMessages(scope);
        if (get().backend !== b) return;
        patchChat(key, (cur) => {
          const pageIds = new Set(page.messages.map((m) => m.id));
          const oldestOnPage = page.messages[0]?.id;
          const newestOnPage = page.messages[page.messages.length - 1]?.id;
          const real = cur.messages.filter((m) => !isPendingId(m.id));
          const newestCached = real[real.length - 1]?.id;
          // If more arrived than one page holds, the saved copy no longer connects to the new
          // page: start over from the page so there's no hole in the middle.
          const connects = !oldestOnPage || (!!newestCached && compareIds(newestCached, oldestOnPage) >= 0);
          let merged: Message[] = connects && oldestOnPage ? real.filter((m) => compareIds(m.id, oldestOnPage) < 0) : [];
          for (const m of page.messages) merged = upsert(merged, m);
          // Message Logger: messages that vanished from the page while the app was away were deleted.
          if (connects && oldestOnPage && newestOnPage && pluginOn("messageLogger") && opt<boolean>("messageLogger", "deleted")) {
            for (const m of real) {
              if (!pageIds.has(m.id) && compareIds(m.id, oldestOnPage) >= 0 && compareIds(m.id, newestOnPage) <= 0) merged = upsert(merged, { ...m, deleted: true });
            }
          }
          // Keep live arrivals newer than the page, and sends still on their way.
          for (const m of cur.messages) {
            if (isPendingId(m.id) || (!pageIds.has(m.id) && (m.deleted || (newestOnPage && compareIds(m.id, newestOnPage) > 0)))) merged = upsert(merged, m);
          }
          return { messages: merged, hasMore: connects ? cur.hasMore || page.hasMore : page.hasMore, error: undefined };
        });
        if (get().activeScope === key) get().markSeen(key);
      } catch {
        // Keep showing the saved copy; the connection banner says if something is wrong.
      }
    },

    closeChat(key) {
      if (get().activeScope === key) set({ activeScope: null });
    },

    async reloadChat(key) {
      const b = get().backend, scope = parseScope(key);
      if (!b || !scope) return;
      patchChat(key, () => ({ loading: true, error: undefined }));
      try {
        const page = await b.loadMessages(scope);
        patchChat(key, (c) => {
          // Keep pending sends, live arrivals newer than the page, and logger-kept deletes.
          const pageIds = new Set(page.messages.map((m) => m.id));
          const newest = page.messages[page.messages.length - 1]?.id;
          const extra = c.messages.filter((m) => !pageIds.has(m.id) && (isPendingId(m.id) || m.deleted || (newest && compareIds(m.id, newest) > 0)));
          let merged = page.messages;
          for (const m of extra) merged = upsert(merged, m);
          return { messages: merged, hasMore: page.hasMore, loading: false, loadedOnce: true };
        });
        if (get().activeScope === key) get().markSeen(key);
      } catch (e) {
        patchChat(key, () => ({ loading: false, loadedOnce: true, error: errText(e) }));
      }
    },

    async loadOlder(key) {
      const b = get().backend, scope = parseScope(key), c = get().chats[key];
      if (!b || !scope || !c || c.loading || !c.hasMore) return;
      const oldest = c.messages.find((m) => !isPendingId(m.id));
      if (!oldest) return get().reloadChat(key);
      patchChat(key, () => ({ loading: true }));
      try {
        const page = await b.loadMessages(scope, oldest.id);
        patchChat(key, (cur) => {
          let merged = cur.messages;
          for (const m of page.messages) merged = upsert(merged, m);
          return { messages: merged, hasMore: page.hasMore && page.messages.length > 0, loading: false };
        });
      } catch (e) {
        patchChat(key, () => ({ loading: false, error: errText(e) }));
      }
    },

    send(scope, text, replyTo, files, media) {
      const b = get().backend;
      if (!b) return;
      // Fog Client's sending plugins (Case Changer, Clear URLs, Text Replace); a GIF is left as is.
      const content = media?.length ? text : transformOutgoing(text);
      const nonce = newNonce();
      const key = scopeKey(scope);
      const me = get().me ?? { id: "me", username: "you", displayName: "You" };
      const msg: Message = {
        id: pendingId(nonce), nonce, scope: key, author: me, content, createdAt: Date.now(), pending: true,
        attachments: (files ?? []).map((f) => ({ url: f.uri, name: f.name, contentType: f.mimeType, width: f.width, height: f.height, progress: 0 })),
        localFiles: files?.length ? files : undefined,
        media: media?.length ? media : undefined,
        replyTo: replyTo
          ? {
              messageId: replyTo.id, authorId: replyTo.author.id, authorName: replyTo.author.displayName, authorAvatarUrl: replyTo.author.avatarUrl,
              content: replyTo.content, hasAttachments: replyTo.attachments.length > 0,
            }
          : undefined,
      };
      patchChat(key, (c) => ({ messages: upsert(c.messages, msg) }));
      deliver(scope, msg);
    },

    retry(msg) {
      const scope = parseScope(msg.scope);
      if (!scope || !msg.nonce || !get().backend) return;
      patchMessage(msg.scope, msg.id, (m) => ({ ...m, failed: false, failReason: undefined, pending: true }));
      deliver(scope, msg);
    },

    discard(msg) {
      if (msg.nonce) uploadedFor.delete(msg.nonce);
      patchChat(msg.scope, (c) => ({ messages: c.messages.filter((m) => m.id !== msg.id) }));
    },

    toggleReaction(scope, msg, emoji) {
      const b = get().backend;
      if (!b || isPendingId(msg.id)) return;
      const key = scopeKey(scope);
      const on = !msg.reactions?.find((r) => r.emoji === emoji)?.me;
      patchMessage(key, msg.id, (m) => ({ ...m, reactions: bumpReaction(m.reactions, emoji, on, true) }));
      b.react(scope, msg.id, emoji, on).catch(() => {
        patchMessage(key, msg.id, (m) => ({ ...m, reactions: bumpReaction(m.reactions, emoji, !on, true) }));
        toast("Couldn't update the reaction");
      });
    },

    edit(scope, id, text) {
      const content = transformOutgoing(text);
      const key = scopeKey(scope);
      patchChat(key, (c) => ({ messages: c.messages.map((m) => (m.id === id ? { ...m, content, editedAt: Date.now() } : m)) }));
      get().backend?.edit(scope, id, content);
    },

    remove(scope, msg) {
      const key = scopeKey(scope);
      if (isPendingId(msg.id)) return get().discard(msg);
      patchChat(key, (c) => ({ messages: c.messages.filter((m) => m.id !== msg.id) }));
      get().backend?.remove(scope, msg.id);
    },

    typingPing(scope, on) {
      if (pluginOn("silentTyping")) return; // Fog Client: Silent Typing
      get().backend?.typing(scope, on);
    },

    handleFrame(f) {
      const p = f.payload ?? {};
      for (const fn of tapFrames) try { fn(f); } catch {}
      if (/reaction/i.test(f.type)) return applyReactionFrame(f.type, p);
      switch (f.type) {
        case frames.newDm: {
          const key = scopeOfPayload(p, false);
          if (key) receive(key, p.message ?? p);
          return;
        }
        case frames.newChannel: {
          const key = scopeOfPayload(p, true);
          if (key) receive(key, p.message ?? p);
          return;
        }
        case frames.ack: {
          const nonce = p.nonce != null ? String(p.nonce) : null;
          if (!nonce) return;
          const status = typeof p.status === "string" ? p.status : "sent";
          if (status === "edit_ok" || status === "delete_ok") return;
          if (/queue|hold|pending/i.test(status)) return; // still on its way
          if (status !== "sent") {
            // Flackle refused it (slowmode, timed out, not friends, …).
            const t = ackTimers.get(nonce);
            if (t) clearTimeout(t);
            ackTimers.delete(nonce);
            const reason =
              typeof p.error === "string" && p.error
                ? p.error
                : status === "slowmode"
                  ? `Slowmode is on${p.retry_after ? `: wait ${Math.ceil(Number(p.retry_after))}s` : ""}`
                  : status === "timeout"
                    ? "You're timed out in this server"
                    : status === "not_friends"
                      ? "You can only message friends"
                      : `Not sent (${status.replace(/_/g, " ")})`;
            for (const [key, c] of Object.entries(get().chats)) {
              if (!c.messages.some((m) => m.id === pendingId(nonce))) continue;
              patchMessage(key, pendingId(nonce), (m) => ({ ...m, pending: false, failed: true, failReason: reason }));
            }
            return;
          }
          const t = ackTimers.get(nonce);
          if (t) clearTimeout(t);
          ackTimers.delete(nonce);
          const realId = p.message_id != null ? String(p.message_id) : null;
          for (const [key, c] of Object.entries(get().chats)) {
            const pend = c.messages.find((m) => m.id === pendingId(nonce));
            if (!pend) continue;
            const echo = realId ? c.messages.find((m) => m.id === realId) : undefined;
            if (echo && !get().me) set({ me: echo.author });
            uploadedFor.delete(nonce);
            patchChat(key, (cur) => ({
              messages: echo
                ? cur.messages.filter((m) => m.id !== pend.id)
                : upsert(cur.messages.filter((m) => m.id !== pend.id), {
                    ...pend, id: realId ?? pend.id, pending: false, failed: false, localFiles: undefined,
                    attachments: pend.attachments.map(({ progress: _p, ...a }) => a),
                  }),
            }));
          }
          return;
        }
        case frames.editedDm:
        case frames.editedChannel:
          if (p.message_id != null && typeof p.content === "string") applyEdit(scopeOfPayload(p, f.type === frames.editedChannel), String(p.message_id), p.content);
          return;
        case frames.deletedDm:
        case frames.deletedChannel:
          if (p.message_id != null) applyDelete(scopeOfPayload(p, f.type === frames.deletedChannel), [String(p.message_id)]);
          return;
        case "server_rail_updated":
        case "folder":
        case "folder_deleted":
        case "guild_removed":
        case "server_updated":
        case "server_update":
        case "guild_member_added": {
          // Servers joined, left, renamed or moved into folders elsewhere (another device).
          if (f.type === "guild_member_added" && String(p.user_id ?? p.member?.user_id ?? "") !== get().me?.id) return;
          if (serverReloadTimer) clearTimeout(serverReloadTimer);
          serverReloadTimer = setTimeout(() => {
            serverReloadTimer = null;
            get().loadServers(true);
          }, 800);
          return;
        }
        case frames.readDm:
        case frames.readChannel:
        case frames.readServer: {
          // Read on another device (or our own read echoed back): clear the counts here too.
          const keys: ScopeKey[] =
            f.type === frames.readServer
              ? p.server_id != null
                ? [...Object.keys(get().unread), ...Object.keys(get().mentions)].filter((k) => k.startsWith(`c:${p.server_id}:`))
                : []
              : [scopeOfPayload(p, f.type === frames.readChannel)].filter((k): k is ScopeKey => !!k);
          if (!keys.length) return;
          if (p.message_id != null) for (const k of keys) {
            const prev = lastMarked.get(k);
            if (!prev || compareIds(String(p.message_id), prev) > 0) lastMarked.set(k, String(p.message_id));
          }
          set((s) => {
            const unread = { ...s.unread }, mentions = { ...s.mentions };
            for (const k of keys) {
              // A newer message than the one read elsewhere stays unread.
              const newest = s.chats[k]?.messages.filter((m) => !isPendingId(m.id)).slice(-1)[0];
              if (p.message_id != null && newest && compareIds(newest.id, String(p.message_id)) > 0 && !isMine(newest)) continue;
              unread[k] = 0;
              mentions[k] = 0;
            }
            return { unread, mentions };
          });
          return;
        }
        case frames.bulkDeletedDm:
        case frames.bulkDeletedChannel:
          if (Array.isArray(p.message_ids)) applyDelete(scopeOfPayload(p, f.type === frames.bulkDeletedChannel), p.message_ids.map(String));
          return;
      }
      if (/typing/.test(f.type)) return applyTyping(f.type, p);
      if (/ready|hello|init|snapshot|session/i.test(f.type)) ingestSnapshot(p);
    },
  };
});

/** Total unread for a server (sum of its channels). */
export const serverUnread = (unread: Record<ScopeKey, number>, serverId: Id) =>
  Object.entries(unread).reduce((n, [k, v]) => (k.startsWith(`c:${serverId}:`) ? n + v : n), 0);

export { findMessageById };
function findMessageById(id: Id): Message | undefined {
  for (const c of Object.values(useChat.getState().chats)) {
    const m = c.messages.find((x) => x.id === id);
    if (m) return m;
  }
}
