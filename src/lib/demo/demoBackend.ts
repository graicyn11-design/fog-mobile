// Demo mode: a pretend Flackle with invented servers, people and messages, so every screen can be
// tried without an account. It emits the same frame types as the real socket, so the live code
// paths (acks, edits, deletes, typing) get exercised too.

import { frames } from "../flackle/endpoints";
import type { Backend, Channel, ChannelUnread, ConnectionState, Conversation, Frame, Gif, Id, InviteInfo, LocalFile, Member, MemberList, MediaRef, Message, MessagePage, Presence, Role, Scope, Server, Uploaded, User } from "../flackle/types";
import { DEMO_GIFS } from "./demoGifs";
import { scopeKey } from "../flackle/types";

const me: User = { id: "1000", username: "you", displayName: "You" };
const people: User[] = [
  { id: "1001", username: "marlowe", displayName: "Marlowe" },
  { id: "1002", username: "juniper.k", displayName: "Juniper" },
  { id: "1003", username: "tovah", displayName: "Tovah" },
  { id: "1004", username: "ezra_q", displayName: "Ezra" },
  { id: "1005", username: "pip", displayName: "Pip" },
];

// Roles and members for the demo's first server, so role colors, profiles and the member list show.
const demoRoles: Role[] = [
  { id: "r0", name: "@everyone", position: 0, hoist: false, everyone: true },
  { id: "r1", name: "Regulars", color: "#5dade2", position: 1, hoist: false, everyone: false },
  { id: "r2", name: "Night Shift", color: "#af7ac5", position: 2, hoist: true, everyone: false },
  { id: "r3", name: "Owl in Chief", color: "#f5b041", position: 3, hoist: true, everyone: false },
];
const demoMembers: Member[] = [
  { user: { ...me, status: "trying the demo" }, roleIds: ["r1"], presence: "online", joinedAt: Date.UTC(2025, 9, 2) },
  { user: { ...people[0], status: "coding till sunrise 🌙", createdAt: Date.UTC(2023, 1, 14) }, roleIds: ["r3", "r1"], presence: "online", joinedAt: Date.UTC(2024, 0, 3) },
  { user: { ...people[1], status: "sketching", createdAt: Date.UTC(2024, 4, 1) }, roleIds: ["r2"], presence: "idle", joinedAt: Date.UTC(2024, 6, 9) },
  { user: { ...people[2], createdAt: Date.UTC(2022, 10, 20) }, roleIds: ["r1"], presence: "dnd", joinedAt: Date.UTC(2024, 2, 30) },
  { user: { ...people[3] }, roleIds: [], presence: "offline", joinedAt: Date.UTC(2025, 1, 11) },
  { user: { ...people[4], status: "brb snacks" }, roleIds: ["r2", "r1"], presence: "online", joinedAt: Date.UTC(2024, 8, 17) },
];

const servers: Server[] = [
  { id: "2001", name: "Night Owls", ownerId: me.id },
  { id: "2002", name: "Pixel Garden" },
  { id: "2003", name: "Trail Club" },
  { id: "2004", name: "Lofi Lounge" },
];

const channels: Record<string, Channel[]> = {
  "2001": [
    { id: "3000", serverId: "2001", name: "Text channels", kind: "category", position: 0 },
    { id: "3001", serverId: "2001", name: "general", kind: "text", position: 1, parentId: "3000", topic: "Say hi, stay a while" },
    { id: "3002", serverId: "2001", name: "late-night-thoughts", kind: "text", position: 2, parentId: "3000" },
    { id: "3003", serverId: "2001", name: "memes", kind: "text", position: 3, parentId: "3000" },
    { id: "3004", serverId: "2001", name: "Voice", kind: "category", position: 4 },
    { id: "3005", serverId: "2001", name: "hangout", kind: "voice", position: 5, parentId: "3004" },
    { id: "3006", serverId: "2001", name: "server-stats", kind: "stats", position: 6, parentId: "3004" },
  ],
  "2002": [
    { id: "3101", serverId: "2002", name: "showcase", kind: "text", position: 1 },
    { id: "3102", serverId: "2002", name: "feedback", kind: "text", position: 2 },
    { id: "3103", serverId: "2002", name: "resources", kind: "text", position: 3 },
  ],
  "2003": [
    { id: "3201", serverId: "2003", name: "trip-planning", kind: "text", position: 1 },
    { id: "3202", serverId: "2003", name: "photos", kind: "text", position: 2 },
  ],
  "2004": [{ id: "3301", serverId: "2004", name: "now-playing", kind: "text", position: 1 }],
};

const conversations: Conversation[] = [
  { id: "4001", name: "Marlowe", members: [me, people[0]] },
  { id: "4002", name: "Juniper", members: [me, people[1]] },
  { id: "4003", name: "Tovah, Ezra, Pip", members: [me, people[2], people[3], people[4]] },
  { id: "4004", name: "Ezra", members: [me, people[3]] },
];

const SCRIPT: Record<string, [number, string][]> = {
  "c:2001:3001": [
    [1, "anyone else up? 🌙"],
    [2, "always"],
    [3, "just finished a 6 hour coding session and my brain is soup"],
    [1, "what were you building"],
    [3, "a tiny weather widget. it says 'cloudy' for everything right now so... accurate"],
    [4, "lmao"],
    [0, "that's honestly the most realistic forecast"],
    [5, "can someone remind me why I said yes to a 7am meeting"],
    [2, "past you hates present you, classic"],
    [1, "drink water and go to bed pip"],
  ],
  "c:2001:3002": [
    [3, "do you think octopuses get bored"],
    [4, "they open jars for fun so probably yes"],
    [3, "# octopus facts\n> they have **three** hearts\n> and *blue* blood\n- nine brains (sort of)\n- can taste with their arms\n1. jars\n2. escapes\n-# source: trust me\n```js\nconst arms = 8;\n```\nending: ||they dream|| and __change color__ — [read more](https://example.com/octopus)"],
    [1, "<@1003> this is the octopus video for <#3003> https://www.youtube.com/watch?v=dQw4w9WgXcQ"],
    [2, "<@&r1> also see https://flackle.com/app/channels/2001/3001#message-123"],
  ],
  "c:2002:3101": [
    [2, "new pixel piece: a lighthouse in 32×32, took way too long on the waves"],
    [1, "the waves are SO good"],
    [2, "timelapse of it https://cdn.flackle.com/demo/lighthouse-timelapse.mp4"],
    [3, "<:pixelheart:381781416993624064> <:pixelheart:381781416993624064>"],
  ],
  "c:2003:3201": [[4, "saturday: ridge loop, 9 miles, leaving 7:30. who's in?"], [0, "in!"], [5, "in if there are snacks"]],
  "d:4001": [
    [1, "hey! did you get the playlist I sent"],
    [0, "yes!! the second track is stuck in my head"],
    [1, "that's the point 😌"],
  ],
  "d:4002": [[2, "lunch tomorrow?"], [0, "yes, 12:30?"], [2, "perfect"]],
  "d:4003": [[3, "group project check-in: slides by thursday?"], [4, "on it"], [5, "I'll do the conclusion"]],
  "d:4004": [[4, "sent you the trail map"], [4, "also come hang out here https://flackle.com/invite/STARGAZERS"]],
};

const REPLIES = ["haha", "true", "wait really?", "omg", "same", "ok that's amazing", "👀", "say more", "lol yes", "agreed"];

let nextId = 9_000_000_000_000_000n;
const newId = () => String(nextId++);
const store = new Map<string, Message[]>();

function seed(key: string): Message[] {
  if (store.has(key)) return store.get(key)!;
  const lines = SCRIPT[key] ?? [[1, "This is the start of the conversation."]];
  const now = Date.now();
  const list: Message[] = lines.map(([who, text], i) => ({
    id: newId(),
    scope: key,
    author: who === 0 ? me : people[who - 1],
    content: text,
    createdAt: now - (lines.length - i) * 4 * 60_000 - (i < 2 ? 26 * 3600_000 : 0),
    attachments: [],
  }));
  // Some older history so scrolling up loads another page.
  const older: Message[] = Array.from({ length: 30 }, (_, i) => ({
    id: String(1_000_000n + BigInt(i)),
    scope: key,
    author: people[i % people.length],
    content: `Older message ${i + 1}`,
    createdAt: now - 3 * 86400_000 + i * 60_000,
    attachments: [],
  }));
  const all = [...older, ...list];
  // A few reactions so the chips show up straight away.
  if (key === "c:2001:3001") {
    all[all.length - 7].reactions = [{ emoji: "😂", count: 3, me: false }, { emoji: "☁️", count: 1, me: true }];
    all[all.length - 1].reactions = [{ emoji: "💧", count: 2, me: false }];
  }
  if (key === "d:4001") all[all.length - 1].reactions = [{ emoji: "❤️", count: 1, me: true }];
  // Replies, so the "replying to" line shows up (and jumping to the original can be tried).
  const replyTo = (i: number, j: number) => {
    const o = all[j];
    all[i].replyTo = { messageId: o.id, authorId: o.author.id, authorName: o.author.displayName, authorAvatarUrl: o.author.avatarUrl, content: o.content };
  };
  if (key === "c:2001:3001") {
    replyTo(all.length - 1, all.length - 3); // "drink water…" → Pip's 7am meeting
    replyTo(all.length - 6, all.length - 7); // the weather widget → "what were you building"
  }
  store.set(key, all);
  return all;
}

export class DemoBackend implements Backend {
  readonly kind = "demo" as const;
  private emit: ((f: Frame) => void) | null = null;
  private timers: ReturnType<typeof setTimeout>[] = [];

  async me() {
    return me;
  }
  async listServers() {
    return this.joined.has("2099") ? [...servers, { id: "2099", name: "Stargazers" }] : servers;
  }
  async listChannels(serverId: Id) {
    if (serverId === "2099") return [{ id: "3901", serverId: "2099", name: "welcome", kind: "text" as const, position: 1 }];
    return channels[serverId] ?? [];
  }
  async listConversations() {
    return conversations.map((c) => {
      const msgs = seed(`d:${c.id}`);
      const last = msgs[msgs.length - 1];
      return { ...c, lastMessageId: last?.id, lastMessagePreview: last?.content, lastActivity: last?.createdAt };
    });
  }

  async loadMessages(scope: Scope, before?: Id): Promise<MessagePage> {
    await new Promise((r) => setTimeout(r, 250));
    const all = seed(scopeKey(scope));
    const end = before ? all.findIndex((m) => m.id === before) : all.length;
    const start = Math.max(0, end - 20);
    return { messages: all.slice(start, end), hasMore: start > 0 };
  }

  private later(ms: number, fn: () => void) {
    this.timers.push(setTimeout(fn, ms));
  }

  private toFrame(scope: Scope, msg: Message): Frame {
    const raw = { id: msg.id, content: msg.content, created_at: new Date(msg.createdAt).toISOString(), sender: { id: msg.author.id, username: msg.author.username, display_name: msg.author.displayName } };
    return scope.kind === "dm"
      ? { type: frames.newDm, payload: { ...raw, conversation_id: scope.conversationId } }
      : { type: frames.newChannel, payload: { channel_id: scope.channelId, server_id: scope.serverId, message: raw } };
  }

  markRead(_scope: Scope, _messageId: Id) {}

  async roles(serverId: Id): Promise<Role[]> {
    return serverId === "2001" ? demoRoles : [];
  }

  async memberList(serverId: Id, _channelId: Id): Promise<MemberList> {
    if (serverId !== "2001") return { sections: [], members: [], roles: [], total: 0 };
    const online = (p?: Presence) => p && p !== "offline";
    const hoisted = (m: Member) => demoRoles.filter((r) => r.hoist && m.roleIds.includes(r.id)).sort((a, b) => b.position - a.position)[0];
    const sections: MemberList["sections"] = [];
    for (const r of [...demoRoles].filter((x) => x.hoist).sort((a, b) => b.position - a.position)) {
      const ids = demoMembers.filter((m) => online(m.presence) && hoisted(m)?.id === r.id).map((m) => m.user.id);
      if (ids.length) sections.push({ key: `role:${r.id}`, label: r.name, count: ids.length, memberIds: ids, roleId: r.id });
    }
    const rest = demoMembers.filter((m) => online(m.presence) && !hoisted(m)).map((m) => m.user.id);
    sections.push({ key: "online", label: "Online", count: rest.length, memberIds: rest });
    const off = demoMembers.filter((m) => !online(m.presence)).map((m) => m.user.id);
    sections.push({ key: "offline", label: "Offline", count: off.length, memberIds: off });
    return { sections, members: demoMembers, roles: demoRoles, total: demoMembers.length };
  }

  async members(serverId: Id, offset: number): Promise<Member[]> {
    return serverId === "2001" ? demoMembers.slice(offset, offset + 50) : [];
  }

  async member(serverId: Id, userId: Id): Promise<Member | null> {
    return serverId === "2001" ? demoMembers.find((m) => m.user.id === userId) ?? null : null;
  }

  async openDm(userId: Id): Promise<Id> {
    return conversations.find((c) => c.members.length === 2 && c.members.some((u) => u.id === userId))?.id ?? "4001";
  }

  async customEmojis() {
    return [];
  }

  async serverLayout() {
    // A folder like the ones people make on Flackle, so the demo shows it.
    return {
      folders: [{ id: "f1", name: "Hobbies", color: "#3ba55d", railPosition: 1 }],
      placement: {
        "2001": { position: 0 },
        "2002": { folderId: "f1", position: 0 },
        "2003": { folderId: "f1", position: 1 },
        "2004": { position: 2 },
        "2099": { position: 3 },
      },
    };
  }

  async unreadChannels(): Promise<ChannelUnread[]> {
    // One unread channel with a mention, so the demo shows both kinds of badge.
    return [{ serverId: "2001", channelId: "3002", unread: 2, mentions: 1 }];
  }

  async react(scope: Scope, messageId: Id, emoji: string, on: boolean) {
    const m = seed(scopeKey(scope)).find((x) => x.id === messageId);
    if (!m) return;
    const list = (m.reactions ??= []);
    const r = list.find((x) => x.emoji === emoji);
    if (on) {
      if (!r) list.push({ emoji, count: 1, me: true });
      else if (!r.me) {
        r.count++;
        r.me = true;
      }
    } else if (r?.me) {
      r.count--;
      r.me = false;
    }
    m.reactions = list.filter((x) => x.count > 0);
    // Sometimes a friend piles on.
    if (on && Math.random() < 0.5) {
      const p = scope.kind === "dm" ? { conversation_id: scope.conversationId } : { channel_id: scope.channelId, server_id: scope.serverId };
      this.later(1400, () => this.emit?.({ type: scope.kind === "dm" ? "reaction_added" : "channel_reaction_added", payload: { ...p, message_id: messageId, emoji, user_id: people[1].id } }));
    }
  }

  private saved: Gif[] = [];
  private joined = new Set<string>();

  async inviteInfo(code: string): Promise<InviteInfo> {
    const c = code.toUpperCase();
    if (c === "STARGAZERS") return { code: c, serverId: "2099", name: "Stargazers", members: 1284, online: 312 };
    const s = servers.find((x) => x.name.replace(/\s+/g, "").toUpperCase() === c);
    if (s) return { code: c, serverId: s.id, name: s.name, members: 42, online: 9 };
    throw new Error("This invite is invalid or has expired.");
  }

  async joinInvite(code: string) {
    const info = await this.inviteInfo(code);
    this.joined.add(info.serverId);
    return { serverId: info.serverId };
  }

  async savedGifs(): Promise<Gif[]> {
    return [...this.saved];
  }

  async saveGif(gif: Gif, on: boolean) {
    this.saved = this.saved.filter((g) => g.url !== gif.url);
    if (on) this.saved.unshift({ ...gif, id: gif.url });
  }

  async gifs(query: string): Promise<Gif[]> {
    await new Promise((r) => setTimeout(r, 200));
    const q = query.trim().toLowerCase();
    const list = q ? DEMO_GIFS.filter((g) => g.tags.includes(q) || g.id.includes(q)) : DEMO_GIFS;
    return list.map((g) => ({ id: g.id, url: g.url, preview: g.url, width: 160, height: 120 }));
  }

  upload(_scope: Scope, file: LocalFile, onProgress: (p: number) => void): Promise<Uploaded> {
    // Pretend upload: progress over ~1.2s, then "the server" hands back the file.
    return new Promise((resolve) => {
      let p = 0;
      const tick = () => {
        p = Math.min(1, p + 0.2);
        onProgress(p);
        if (p < 1) this.later(220, tick);
        else resolve({ id: newId(), url: file.uri, name: file.name, contentType: file.mimeType, width: file.width, height: file.height });
      };
      this.later(150, tick);
    });
  }

  send(scope: Scope, content: string, nonce: string, replyTo?: Id, attachments?: Uploaded[], _media?: MediaRef[]) {
    const key = scopeKey(scope);
    const orig = replyTo ? seed(key).find((x) => x.id === replyTo) : undefined;
    const msg: Message = {
      id: newId(), scope: key, author: me, content, createdAt: Date.now(),
      replyTo: orig ? { messageId: orig.id, authorId: orig.author.id, authorName: orig.author.displayName, authorAvatarUrl: orig.author.avatarUrl, content: orig.content } : undefined,
      attachments: (attachments ?? []).map((a) => ({ url: a.url ?? "", name: a.name, contentType: a.contentType, width: a.width, height: a.height })),
    };
    seed(key).push(msg);
    this.later(350, () => this.emit?.({ type: frames.ack, payload: { nonce, message_id: msg.id } }));
    // Someone answers.
    const who = scope.kind === "dm" ? conversations.find((c) => c.id === scope.conversationId)?.members.find((m) => m.id !== me.id) ?? people[0] : people[Math.floor(Math.random() * people.length)];
    const typingFrame = scope.kind === "dm" ? { type: "typing_start", payload: { conversation_id: scope.conversationId, user_id: who.id, username: who.displayName } } : { type: "channel_typing_start", payload: { channel_id: scope.channelId, user_id: who.id, username: who.displayName } };
    this.later(900, () => this.emit?.(typingFrame));
    this.later(2600, () => {
      const reply: Message = { id: newId(), scope: key, author: who, content: REPLIES[Math.floor(Math.random() * REPLIES.length)], createdAt: Date.now(), attachments: [] };
      seed(key).push(reply);
      this.emit?.(this.toFrame(scope, reply));
    });
  }

  edit(scope: Scope, messageId: Id, content: string) {
    const m = seed(scopeKey(scope)).find((x) => x.id === messageId);
    if (m) m.content = content;
    const p = scope.kind === "dm" ? { conversation_id: scope.conversationId } : { channel_id: scope.channelId };
    this.later(200, () => this.emit?.({ type: scope.kind === "dm" ? frames.editedDm : frames.editedChannel, payload: { ...p, message_id: messageId, content } }));
  }

  remove(scope: Scope, messageId: Id) {
    const list = seed(scopeKey(scope));
    const i = list.findIndex((x) => x.id === messageId);
    if (i >= 0) list.splice(i, 1);
    const p = scope.kind === "dm" ? { conversation_id: scope.conversationId } : { channel_id: scope.channelId };
    this.later(200, () => this.emit?.({ type: scope.kind === "dm" ? frames.deletedDm : frames.deletedChannel, payload: { ...p, message_id: messageId } }));
  }

  typing() {}

  connect(onFrame: (f: Frame) => void, onState: (s: ConnectionState) => void) {
    this.emit = onFrame;
    onState("connecting");
    this.later(400, () => onState("open"));
    // Now and then someone else posts in #general, then deletes it, so the message logger has
    // something to show.
    this.later(12_000, () => {
      const scope: Scope = { kind: "channel", serverId: "2001", channelId: "3001" };
      const m: Message = { id: newId(), scope: scopeKey(scope), author: people[3], content: "oops wrong chat, ignore me", createdAt: Date.now(), attachments: [] };
      seed(m.scope).push(m);
      this.emit?.(this.toFrame(scope, m));
      this.later(5000, () => this.remove(scope, m.id));
    });
  }

  disconnect() {
    this.timers.forEach(clearTimeout);
    this.timers = [];
    this.emit = null;
  }
}
