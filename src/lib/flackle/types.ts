// Shapes the app works with. Flackle's own objects are converted into these in normalize.ts,
// so a renamed field on Flackle's side only needs fixing in one place.

export type Id = string;

export interface User {
  id: Id;
  username: string;
  displayName: string;
  avatarUrl?: string;
}

export interface Server {
  id: Id;
  name: string;
  iconUrl?: string;
}

export type ChannelKind = "text" | "voice" | "category" | "other";

export interface Channel {
  id: Id;
  serverId: Id;
  name: string;
  kind: ChannelKind;
  parentId?: Id;
  position: number;
  topic?: string;
}

export interface Conversation {
  id: Id;
  name: string;
  avatarUrl?: string;
  members: User[];
  lastMessageId?: Id;
  lastMessagePreview?: string;
  lastActivity?: number;
}

export interface Attachment {
  url: string;
  name?: string;
  contentType?: string;
  width?: number;
  height?: number;
  /** Upload progress 0..1 while a local file is being sent. */
  progress?: number;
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
  authorName?: string;
  content?: string;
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
  pending?: boolean;
  failed?: boolean;
  failReason?: string;
  /** Deleted on the server but kept on screen by the message logger. */
  deletedKept?: boolean;
  /** Older versions of the text, oldest first (message logger). */
  editHistory?: string[];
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
  send(scope: Scope, content: string, nonce: string, replyTo?: Id, attachments?: Uploaded[]): void;
  edit(scope: Scope, messageId: Id, content: string): void;
  remove(scope: Scope, messageId: Id): void;
  typing(scope: Scope, on: boolean): void;
  react(scope: Scope, messageId: Id, emoji: string, on: boolean): Promise<void>;
  upload(scope: Scope, file: LocalFile, onProgress: (p: number) => void): Promise<Uploaded>;
  connect(onFrame: (f: Frame) => void, onState: (s: ConnectionState) => void): void;
  disconnect(): void;
}
