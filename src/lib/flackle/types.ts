// Shapes the app works with. Flackle's own objects are converted into these in normalize.ts,
// so a renamed field on Flackle's side only needs fixing in one place.

export type Id = string;

export interface User {
  id: Id;
  username: string;
  displayName: string;
  avatarUrl?: string;
  bannerUrl?: string;
  /** Custom status text, when set. */
  status?: string;
  /** When the account was made. */
  createdAt?: number;
  /** Flackle's custom typing indicator: the words shown instead of "is typing", and its emoji. */
  typingText?: string;
  typingEmojis?: string[];
}

/** online, idle, dnd (do not disturb) or offline. */
export type Presence = "online" | "idle" | "dnd" | "offline";

export interface Role {
  id: Id;
  name: string;
  /** "#rrggbb", or undefined for roles without a color. */
  color?: string;
  /** Higher is more important (shown first, and its color wins). */
  position: number;
  /** Members with it are listed under it in the member list. */
  hoist: boolean;
  iconUrl?: string;
  everyone: boolean;
}

export interface Member {
  user: User;
  nickname?: string;
  roleIds: Id[];
  presence?: Presence;
  joinedAt?: number;
}

/** The member list for a channel, grouped like Discord: hoisted roles, then online, then offline. */
export interface MemberList {
  sections: { key: string; label: string; count: number; memberIds: Id[]; roleId?: Id }[];
  members: Member[];
  roles: Role[];
  total: number;
}

export interface Server {
  id: Id;
  name: string;
  iconUrl?: string;
  /** Who owns it (owners can delete it or hand it over). */
  ownerId?: Id;
}

/** A folder in the server list, as arranged on Flackle. */
export interface ServerFolder {
  id: Id;
  name: string;
  color?: string;
  emoji?: string;
  serverIds: Id[];
}

/** One spot in the server list: a server on its own, or a folder of servers. */
export type RailItem = { kind: "server"; id: Id } | { kind: "folder"; folder: ServerFolder };

/** How servers are arranged on Flackle: folders, and each server's folder and position. */
export interface ServerLayout {
  folders: { id: Id; name: string; color?: string; emoji?: string; railPosition: number }[];
  placement: Record<Id, { folderId?: Id; position: number; notificationLevel?: string; mutedUntil?: number }>;
}

export type ChannelKind = "text" | "voice" | "category" | "stats" | "other";

export interface Channel {
  id: Id;
  serverId: Id;
  name: string;
  kind: ChannelKind;
  parentId?: Id;
  position: number;
  topic?: string;
  /** Flackle's channel icon (a Heroicons name like "FireIcon") and its color. */
  icon?: string;
  iconColor?: string;
  /** Seconds between messages for each person (0 = off). */
  slowmode?: number;
}

export interface Conversation {
  id: Id;
  name: string;
  avatarUrl?: string;
  members: User[];
  lastMessageId?: Id;
  lastMessagePreview?: string;
  lastActivity?: number;
  /** Unread messages according to Flackle (0 when it leaves the count out). */
  unreadCount?: number;
  muted?: boolean;
}

/** Unread state of one server channel, from Flackle. */
export interface ChannelUnread {
  serverId: Id;
  channelId: Id;
  unread: number;
  mentions: number;
}

export interface Attachment {
  url: string;
  name?: string;
  contentType?: string;
  width?: number;
  height?: number;
  /** Upload progress 0..1 while a local file is being sent. */
  progress?: number;
  /** For videos: a still picture to show before it plays. */
  poster?: string;
}

/** A file picked on the phone, not uploaded yet. */
export interface LocalFile {
  uri: string;
  name: string;
  mimeType: string;
  size?: number;
  width?: number;
  height?: number;
}

/** What Flackle returned for an upload, plus the original server object to pass back. */
export interface Uploaded {
  id?: string;
  url?: string;
  name: string;
  contentType: string;
  width?: number;
  height?: number;
  raw?: any;
}

export interface Reaction {
  /** Unicode emoji, or "name:id" for a custom one. */
  emoji: string;
  count: number;
  me: boolean;
  imageUrl?: string;
}

export interface ReplyRef {
  messageId: Id;
  authorId?: Id;
  authorName?: string;
  authorAvatarUrl?: string;
  content?: string;
  /** The replied-to message has attachments (and maybe no text). */
  hasAttachments?: boolean;
}

/** A link preview under a message (a Discord-style embed). */
export interface LinkEmbed {
  url: string;
  provider?: string;
  providerUrl?: string;
  title?: string;
  titleUrl?: string;
  description?: string;
  author?: string;
  authorUrl?: string;
  imageUrl?: string;
  thumbnailUrl?: string;
  videoUrl?: string;
  color?: string;
  /** Set for YouTube links: plays right in the chat. */
  youtubeId?: string;
}

export interface Message {
  id: Id;
  /** Temporary id ("pending-<nonce>") until the server acknowledges the send. */
  nonce?: string;
  scope: ScopeKey;
  author: User;
  content: string;
  createdAt: number;
  editedAt?: number;
  attachments: Attachment[];
  reactions?: Reaction[];
  replyTo?: ReplyRef;
  /** Files still to upload for a pending send (kept so a failed send can be retried). */
  localFiles?: LocalFile[];
  /** GIFs sent the way Flackle's picker sends them (kept for retries). */
  media?: MediaRef[];
  /** Message Logger (Fog Client): deleted on Flackle but kept on screen. */
  deleted?: boolean;
  /** Pinned in its channel or DM. */
  pinned?: boolean;
  /** Flackle system messages: someone joined, pinned a message, a call, or a group change. */
  kind?: "join" | "pin" | "call" | "system";
  /** For calls: whether you (or anyone) joined, and how long it lasted. */
  call?: { joined: Id[]; durationMs?: number; ended: boolean };
  /** Link previews Flackle attached to the message (others are loaded when shown). */
  linkEmbeds?: LinkEmbed[];
  /** Earlier versions of an edited message, oldest first. */
  editHistory?: { content: string; at?: number }[];
  pending?: boolean;
  failed?: boolean;
  failReason?: string;
}

/**
 * Where a message lives. DMs are "d:<conversationId>", server channels "c:<serverId>:<channelId>".
 * (Flackle's own web cache uses "g:<serverId>:<channelId>" for channels.)
 */
export type ScopeKey = string;

export type Scope =
  | { kind: "dm"; conversationId: Id }
  | { kind: "channel"; serverId: Id; channelId: Id };

export const scopeKey = (s: Scope): ScopeKey =>
  s.kind === "dm" ? `d:${s.conversationId}` : `c:${s.serverId}:${s.channelId}`;

export function parseScope(key: ScopeKey): Scope | null {
  const parts = key.split(":");
  if (parts[0] === "d" && parts[1]) return { kind: "dm", conversationId: parts[1] };
  if (parts[0] === "c" && parts[1] && parts[2]) return { kind: "channel", serverId: parts[1], channelId: parts[2] };
  return null;
}

/** A frame on Flackle's WebSocket: JSON { type, payload }. */
export interface Frame {
  type: string;
  payload?: any;
}

export type ConnectionState = "idle" | "connecting" | "open" | "reconnecting" | "offline" | "signed-out";

/** A live connection to Flackle: either Flackle's own page socket, or a direct one. */
export interface Transport {
  readonly kind: string;
  state: ConnectionState;
  /** Last few frame types, newest last (for Diagnostics). */
  readonly recent: { dir: "in" | "out"; type: string; at: number }[];
  lastClose?: { code: number; reason: string; at: number };
  start(): void;
  stop(): void;
  send(frame: Frame): void;
  reconnectNow(): void;
}

/** A GIF from Flackle's GIF search (or the demo). */
/** A GIF attached to a message the way Flackle's picker does it: { url, width, height, video_url }. */
export interface MediaRef {
  url: string;
  width?: number;
  height?: number;
  videoUrl?: string;
}

export interface InviteInfo {
  code: string;
  serverId: Id;
  name: string;
  iconUrl?: string;
  bannerUrl?: string;
  members?: number;
  online?: number;
}

export interface Gif {
  id: string;
  /** Full GIF, sent in the message. */
  url: string;
  /** Small version for the picker grid. */
  preview: string;
  width?: number;
  height?: number;
  /** For saved GIFs: the folder it's saved in (null = Favorites). */
  folderId?: string | null;
  /** MP4 version, when the provider has one. */
  videoUrl?: string;
}

export interface MessagePage {
  messages: Message[];
  hasMore: boolean;
}

/** Everything the screens need from a backend. Implemented for live Flackle and for demo mode. */
export interface Backend {
  readonly kind: "live" | "demo";
  me(): Promise<User | null>;
  listServers(): Promise<Server[]>;
  listChannels(serverId: Id): Promise<Channel[]>;
  listConversations(): Promise<Conversation[]>;
  loadMessages(scope: Scope, before?: Id): Promise<MessagePage>;
  send(scope: Scope, content: string, nonce: string, replyTo?: Id, attachments?: Uploaded[], media?: MediaRef[]): void;
  /** Looks up a server invite (flackle.com/invite/CODE). */
  inviteInfo(code: string): Promise<InviteInfo>;
  /** Joins the server an invite is for. */
  joinInvite(code: string): Promise<{ serverId: Id; channelId?: Id }>;
  edit(scope: Scope, messageId: Id, content: string): void;
  remove(scope: Scope, messageId: Id): void;
  typing(scope: Scope, on: boolean): void;
  /** Tells Flackle everything up to messageId has been read, so other devices clear it too. */
  markRead(scope: Scope, messageId: Id): void;
  /** Folders and the order of servers, if the backend knows them. */
  serverLayout?(): Promise<ServerLayout>;
  /** Roles of a server, for role colors. */
  roles?(serverId: Id): Promise<Role[]>;
  /** The member list shown next to a channel. */
  memberList?(serverId: Id, channelId: Id): Promise<MemberList>;
  /** More members, 50 at a time. */
  members?(serverId: Id, offset: number): Promise<Member[]>;
  /** One member (roles, nickname), for people not in the loaded list. */
  member?(serverId: Id, userId: Id): Promise<Member | null>;
  /** Opens (or starts) a DM with someone; returns the conversation id. */
  openDm?(userId: Id): Promise<Id>;
  /** Your custom emoji packs: id → image URL and name. */
  customEmojis?(): Promise<{ id: Id; name: string; url: string; pack: string }[]>;
  /** Server channels with unread messages or mentions. */
  unreadChannels(): Promise<ChannelUnread[]>;
  react(scope: Scope, messageId: Id, emoji: string, on: boolean): Promise<void>;
  upload(scope: Scope, file: LocalFile, onProgress: (p: number) => void): Promise<Uploaded>;
  /** Trending GIFs for an empty query, otherwise a search. */
  gifs(query: string): Promise<Gif[]>;
  /** Your saved (starred) GIFs, newest first. */
  savedGifs(): Promise<Gif[]>;
  saveGif(gif: Gif, on: boolean): Promise<void>;
  connect(onFrame: (f: Frame) => void, onState: (s: ConnectionState) => void): void;
  disconnect(): void;
}
