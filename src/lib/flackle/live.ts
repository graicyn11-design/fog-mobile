// The real Flackle backend: REST for lists and history, the socket for everything live.

import AsyncStorage from "@react-native-async-storage/async-storage";

import { beforeQuery, firstPageQuery, frames, HISTORY_PAGE_SIZE, paths } from "./endpoints";
import { LiveTransport } from "./pageSocket";
import { liveGifs } from "./gifs";
import { fillPath, reactionProtocol, uploadProtocol } from "./learned";
import { compareIds, listFrom, toChannel, toConversation, toMessage, toServer, toUploaded, toUser } from "./normalize";
import { HttpError, Rest } from "./rest";
import type { Session } from "./session";
import {
  scopeKey,
  type Backend,
  type Channel,
  type ConnectionState,
  type Frame,
  type Gif,
  type Id,
  type LocalFile,
  type MessagePage,
  type Scope,
  type Uploaded,
  type User,
} from "./types";

const UPLOAD_PATH_KEY = "flackle.uploadPath.v1";
const scopeIds = (scope: Scope) => (scope.kind === "dm" ? [scope.conversationId] : [scope.serverId, scope.channelId]);
const scopeFields = (scope: Scope) =>
  scope.kind === "dm" ? { conversation_id: scope.conversationId } : { server_id: scope.serverId, channel_id: scope.channelId };

export class LiveBackend implements Backend {
  readonly kind = "live" as const;
  readonly rest: Rest;
  gateway: LiveTransport | null = null;
  private meCache: User | null = null;

  constructor(private session: Session) {
    this.rest = new Rest(session);
  }

  async me() {
    try {
      const { json } = await this.rest.discover("me");
      this.meCache = toUser(json?.user ?? json?.data ?? json);
    } catch {
      this.meCache = null;
    }
    return this.meCache;
  }

  async listServers() {
    const { json } = await this.rest.discover("servers");
    return listFrom(json, "servers", "guilds").map(toServer);
  }

  async listChannels(serverId: Id): Promise<Channel[]> {
    const { json } = await this.rest.discover("channels", serverId);
    // Either a channel list, or a server object that contains one.
    const direct = listFrom(json, "channels");
    const list = direct.length ? direct : listFrom(json?.server ?? json?.data, "channels");
    return list.map((c) => toChannel(c, serverId)).sort((a, b) => a.position - b.position || compareIds(a.id, b.id));
  }

  async listConversations() {
    const { json } = await this.rest.discover("conversations");
    return listFrom(json, "conversations", "dms", "channels")
      .map((c) => toConversation(c, this.meCache?.id))
      .sort((a, b) => (b.lastActivity ?? 0) - (a.lastActivity ?? 0));
  }

  async loadMessages(scope: Scope, before?: Id): Promise<MessagePage> {
    const base = scope.kind === "dm" ? paths.dmMessages(scope.conversationId) : paths.channelMessages(scope.serverId, scope.channelId);
    const json = await this.rest.request(base + (before ? beforeQuery(before) : firstPageQuery()));
    const key = scopeKey(scope);
    // CONFIRMED: { messages: [...] }. The server leaves deleted messages out.
    const raw = listFrom(json, "messages");
    let messages = raw.filter((m) => !m.is_deleted).map((m) => toMessage(m, key));
    if (before) messages = messages.filter((m) => compareIds(m.id, before) < 0); // in case "before" was ignored
    messages.sort((a, b) => compareIds(a.id, b.id));
    const hasMore =
      typeof json?.has_more === "boolean" ? json.has_more : typeof json?.hasMore === "boolean" ? json.hasMore : raw.length >= HISTORY_PAGE_SIZE;
    return { messages, hasMore };
  }

  send(scope: Scope, content: string, nonce: string, replyTo?: Id, attachments?: Uploaded[]) {
    const extra: Record<string, unknown> = replyTo ? { reply_to_id: replyTo } : {};
    if (attachments?.length) {
      const p = uploadProtocol();
      const objects = attachments.map((a) => a.raw ?? { id: a.id, url: a.url, filename: a.name, content_type: a.contentType, width: a.width, height: a.height });
      const ids = attachments.map((a) => a.id).filter(Boolean);
      if (p.learned) extra[p.sendKey] = p.sendAs === "ids" ? ids : objects;
      else Object.assign(extra, { attachments: objects, attachment_ids: ids }); // unlearned: send both common forms
    }
    const type = scope.kind === "dm" ? frames.sendDm : frames.sendChannel;
    this.gateway?.send({ type, payload: { ...scopeFields(scope), content, nonce, ...extra } });
  }

  edit(scope: Scope, messageId: Id, content: string) {
    this.gateway?.send({ type: scope.kind === "dm" ? frames.editDm : frames.editChannel, payload: { ...scopeFields(scope), message_id: messageId, content } });
  }

  remove(scope: Scope, messageId: Id) {
    this.gateway?.send({ type: scope.kind === "dm" ? frames.deleteDm : frames.deleteChannel, payload: { ...scopeFields(scope), message_id: messageId } });
  }

  typing(scope: Scope, on: boolean) {
    const type = scope.kind === "dm" ? (on ? frames.typingStart : frames.typingStop) : on ? frames.channelTypingStart : frames.channelTypingStop;
    this.gateway?.send({ type, payload: scopeFields(scope) });
  }

  async react(scope: Scope, messageId: Id, emoji: string, on: boolean) {
    const p = reactionProtocol();
    if (p.mode === "frame") {
      const type = on ? p.add[scope.kind === "dm" ? "dm" : "channel"] : p.remove[scope.kind === "dm" ? "dm" : "channel"];
      this.gateway?.send({ type, payload: { ...scopeFields(scope), message_id: messageId, [p.emojiKey]: emoji } });
      return;
    }
    const step = on ? p.add : p.remove;
    const path = fillPath(step.path, [...scopeIds(scope), messageId], emoji);
    await this.rest.request(path, { method: step.method, body: step.path.includes(":emoji") ? undefined : JSON.stringify({ emoji }) });
  }

  async upload(scope: Scope, file: LocalFile, onProgress: (p: number) => void): Promise<Uploaded> {
    const p = uploadProtocol();
    const remembered = await AsyncStorage.getItem(UPLOAD_PATH_KEY).catch(() => null);
    const order = [...new Set([remembered, ...p.paths].filter(Boolean) as string[])];
    let lastErr: unknown;
    for (const tpl of order) {
      const path = fillPath(tpl, scopeIds(scope));
      try {
        const json = await this.rest.uploadFile(path, p.method, p.fileField, file, onProgress);
        if (tpl !== remembered) AsyncStorage.setItem(UPLOAD_PATH_KEY, tpl).catch(() => {});
        return toUploaded(json, { name: file.name, contentType: file.mimeType, width: file.width, height: file.height });
      } catch (e) {
        lastErr = e;
        // Only keep guessing on "no such endpoint" answers.
        if (!(e instanceof HttpError) || ![404, 405].includes(e.status)) break;
      }
    }
    throw lastErr ?? new Error("Upload failed");
  }

  gifs(query: string): Promise<Gif[]> {
    return liveGifs(this.rest, query);
  }

  connect(onFrame: (f: Frame) => void, onState: (s: ConnectionState) => void) {
    this.gateway?.stop();
    this.gateway = new LiveTransport(this.session, onFrame, onState);
    this.gateway.start();
  }

  disconnect() {
    this.gateway?.stop();
    this.gateway = null;
  }
}
