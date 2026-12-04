// The real Flackle backend: REST for lists and history, the socket for everything live.

import AsyncStorage from "@react-native-async-storage/async-storage";

import { beforeQuery, firstPageQuery, frames, HISTORY_PAGE_SIZE, paths } from "./endpoints";
import { LiveTransport } from "./pageSocket";
import { liveGifs } from "./gifs";
import { fillPath, uploadProtocol } from "./learned";
import { compareIds, listFrom, toChannel, toConversation, toMember, toMessage, toRole, toServer, toUploaded, toUser } from "./normalize";
import { HttpError, Rest } from "./rest";
import type { Session } from "./session";
import {
  scopeKey,
  type Backend,
  type Channel,
  type ChannelUnread,
  type ConnectionState,
  type Member,
  type MemberList,
  type Role,
  type ServerLayout,
  type Frame,
  type Gif,
  type Id,
  type InviteInfo,
  type LocalFile,
  type MediaRef,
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
  /** Servers to subscribe to on the socket, so their channel messages arrive. */
  private serverIds: string[] = [];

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
    const servers = listFrom(json, "servers", "guilds").map(toServer);
    const ids = servers.map((s) => s.id);
    if (ids.join() !== this.serverIds.join()) {
      this.serverIds = ids;
      this.gateway?.subscribe();
    }
    return servers;
  }

  async listChannels(serverId: Id): Promise<Channel[]> {
    const { json } = await this.rest.discover("channels", serverId);
    // Either a channel list, or a server object that contains one.
    const direct = listFrom(json, "channels");
    const list = direct.length ? direct : listFrom(json?.server ?? json?.data, "channels");
    // Flackle sends categories in their own list next to the channels.
    const cats = listFrom(json, "categories").map((c) => ({ ...toChannel(c, serverId), kind: "category" as const, parentId: undefined }));
    return [...cats, ...list.map((c) => toChannel(c, serverId))].sort((a, b) => a.position - b.position || compareIds(a.id, b.id));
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

  send(scope: Scope, content: string, nonce: string, replyTo?: Id, attachments?: Uploaded[], media?: MediaRef[]) {
    // CONFIRMED payload shape from flackle.com/app.
    const extra: Record<string, unknown> = replyTo ? { reply_to_message_id: replyTo } : {};
    // A GIF from the picker: the link as the text plus media: [{ url, width, height, video_url }],
    // which is what makes Flackle show it as a GIF instead of a link.
    if (media?.length) {
      extra.media = media.map((g) => ({ url: g.url, width: g.width, height: g.height, ...(g.videoUrl ? { video_url: g.videoUrl } : {}) }));
    }
    if (attachments?.length) {
      extra.attachments = attachments.map((a) => {
        const r: any = a.raw ?? {};
        return {
          url: r.url ?? a.url,
          file_name: r.file_name ?? r.filename ?? a.name,
          file_size: r.file_size ?? r.size,
          content_type: r.content_type ?? a.contentType,
          width: r.width ?? a.width,
          height: r.height ?? a.height,
          expires_at: r.expires_at,
        };
      });
    }
    const type = scope.kind === "dm" ? frames.sendDm : frames.sendChannel;
    this.gateway?.send({ type, payload: { ...scopeFields(scope), content, nonce, ...extra } });
  }

  edit(scope: Scope, messageId: Id, content: string) {
    const nonce = `e${Date.now()}${Math.random().toString(36).slice(2, 8)}`;
    this.gateway?.send({ type: scope.kind === "dm" ? frames.editDm : frames.editChannel, payload: { ...scopeFields(scope), message_id: messageId, content, nonce } });
  }

  remove(scope: Scope, messageId: Id) {
    const nonce = `d${Date.now()}${Math.random().toString(36).slice(2, 8)}`;
    this.gateway?.send({ type: scope.kind === "dm" ? frames.deleteDm : frames.deleteChannel, payload: { ...scopeFields(scope), message_id: messageId, nonce } });
  }

  typing(scope: Scope, on: boolean) {
    const type = scope.kind === "dm" ? (on ? frames.typingStart : frames.typingStop) : on ? frames.channelTypingStart : frames.channelTypingStop;
    this.gateway?.send({ type, payload: scopeFields(scope) });
  }

  markRead(scope: Scope, messageId: Id) {
    const type = scope.kind === "dm" ? frames.markReadDm : frames.markReadChannel;
    this.gateway?.send({ type, payload: { ...scopeFields(scope), message_id: messageId } });
  }

  async serverLayout(): Promise<ServerLayout> {
    const json = await this.rest.request(paths.serverSettings);
    const folders = listFrom(json, "folders")
      .filter((f) => f?.id != null)
      .map((f) => ({
        id: String(f.id),
        name: String(f.name ?? ""),
        color: typeof f.color === "string" && f.color ? f.color : undefined,
        emoji: typeof f.emoji === "string" && f.emoji ? f.emoji : undefined,
        railPosition: Number(f.rail_position ?? f.position ?? 0) || 0,
      }));
    const placement: ServerLayout["placement"] = {};
    for (const s of listFrom(json, "server_settings")) {
      if (s?.server_id == null) continue;
      placement[String(s.server_id)] = {
        folderId: s.folder_id ? String(s.folder_id) : undefined,
        position: Number(s.position ?? 0) || 0,
        notificationLevel: typeof s.notification_level === "string" ? s.notification_level : undefined,
        mutedUntil: s.muted_until ? Date.parse(s.muted_until) || undefined : undefined,
      };
    }
    return { folders, placement };
  }

  async roles(serverId: Id): Promise<Role[]> {
    return listFrom(await this.rest.request(paths.roles(serverId)), "roles").map(toRole);
  }

  async memberList(serverId: Id, channelId: Id): Promise<MemberList> {
    const json: any = await this.rest.request(paths.memberList(serverId, channelId));
    return {
      members: listFrom(json, "members").map(toMember),
      roles: listFrom(json, "roles").map(toRole),
      sections: (Array.isArray(json?.sections) ? json.sections : []).map((s: any) => ({
        key: String(s.key ?? s.label ?? ""),
        label: String(s.label ?? s.key ?? ""),
        count: Number(s.count ?? 0) || 0,
        memberIds: Array.isArray(s.member_ids) ? s.member_ids.map(String) : [],
        roleId: s.role_id != null ? String(s.role_id) : undefined,
      })),
      total: Number(json?.total ?? 0) || 0,
    };
  }

  async members(serverId: Id, offset: number): Promise<Member[]> {
    return listFrom(await this.rest.request(paths.members(serverId, offset)), "members").map(toMember);
  }

  async member(serverId: Id, userId: Id): Promise<Member | null> {
    try {
      const json: any = await this.rest.request(paths.member(serverId, userId));
      return json && (json.user || json.id) ? toMember(json.member ?? json) : null;
    } catch {
      return null; // not in the server any more
    }
  }

  async openDm(userId: Id): Promise<Id> {
    const json: any = await this.rest.request(paths.createDm, { method: "POST", body: JSON.stringify({ member_ids: [userId] }) });
    const id = json?.id ?? json?.conversation?.id ?? json?.conversation_id;
    if (id == null) throw new Error("Flackle didn't open the DM");
    return String(id);
  }

  async customEmojis() {
    const json: any = await this.rest.request(paths.emoji);
    const out: { id: Id; name: string; url: string; pack: string }[] = [];
    for (const p of Array.isArray(json?.packs) ? json.packs : [])
      for (const e of Array.isArray(p?.emojis) ? p.emojis : [])
        if (e?.id != null && e?.url) out.push({ id: String(e.id), name: String(e.name ?? "emoji"), url: String(e.url), pack: String(p.name ?? "Emoji") });
    return out;
  }

  async unreadChannels(): Promise<ChannelUnread[]> {
    const json = await this.rest.request(paths.unreadSummary);
    return listFrom(json, "channels", "unread_channels")
      .filter((c) => c?.server_id != null && c?.channel_id != null)
      .map((c) => ({
        serverId: String(c.server_id),
        channelId: String(c.channel_id),
        unread: Number(c.unread_count ?? 0) || 0,
        mentions: Number(c.mention_count ?? 0) || 0,
      }));
  }

  async react(scope: Scope, messageId: Id, emoji: string, on: boolean) {
    // CONFIRMED from flackle.com/app: PUT adds, DELETE removes.
    const path =
      scope.kind === "dm"
        ? paths.dmReaction(scope.conversationId, messageId, emoji)
        : paths.channelReaction(scope.serverId, scope.channelId, messageId, emoji);
    await this.rest.call(path, { method: on ? "PUT" : "DELETE" });
  }

  async upload(scope: Scope, file: LocalFile, onProgress: (p: number) => void): Promise<Uploaded> {
    const p = uploadProtocol();
    const remembered = await AsyncStorage.getItem(UPLOAD_PATH_KEY).catch(() => null);
    // CONFIRMED: the chat's own attachments path, multipart "file".
    const confirmed = scope.kind === "dm" ? paths.dmAttachments : paths.channelAttachments;
    const order = [...new Set([confirmed, remembered, ...p.paths].filter(Boolean) as string[])];
    let lastErr: unknown;
    for (const tpl of order) {
      const path = fillPath(tpl, scopeIds(scope));
      try {
        const json = await this.rest.uploadFile(path, tpl === confirmed ? "POST" : p.method, tpl === confirmed ? "file" : p.fileField, file, onProgress);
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

  // CONFIRMED from flackle.com/app: GET /api/server-invites/{code} → { code, server_id,
  // server_name, server_icon_url, server_banner_url, approx_member_count, approx_presence_count };
  // POST …/accept joins → { server: { id }, landing_channel_id }.
  async inviteInfo(code: string): Promise<InviteInfo> {
    const j: any = await this.rest.request(`/api/server-invites/${encodeURIComponent(code)}`);
    return {
      code: String(j.code ?? code),
      serverId: String(j.server_id ?? j.server?.id ?? ""),
      name: String(j.server_name ?? j.server?.name ?? "A Flackle server"),
      iconUrl: j.server_icon_url ?? j.server?.icon_url ?? undefined,
      bannerUrl: j.server_banner_url ?? j.invite_style?.banner_url ?? undefined,
      members: typeof j.approx_member_count === "number" ? j.approx_member_count : undefined,
      online: typeof j.approx_presence_count === "number" ? j.approx_presence_count : undefined,
    };
  }

  async joinInvite(code: string) {
    const res = await this.rest.raw(`/api/server-invites/${encodeURIComponent(code)}/accept`, { method: "POST" });
    const j: any = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(j?.error || (res.status === 404 || res.status === 410 ? "This invite is invalid or has expired." : "Couldn't join this server."));
    return { serverId: String(j?.server?.id ?? j?.server_id ?? ""), channelId: j?.landing_channel_id != null ? String(j.landing_channel_id) : undefined };
  }

  // CONFIRMED from flackle.com/app: GET /api/gifs → { saved: [...] }; POST /api/gifs/save with
  // the GIF and folder_id; POST /api/gifs/unsave with { folder_id, url }.
  async savedGifs(): Promise<Gif[]> {
    const json: any = await this.rest.request(paths.gifConfig, { cache: "no-store" } as RequestInit);
    const list: any[] = Array.isArray(json?.saved) ? json.saved : [];
    return list
      .filter((g) => typeof g?.url === "string")
      .map((g) => ({
        id: g.url,
        url: g.url,
        preview: g.preview_url ?? g.previewUrl ?? g.url,
        videoUrl: g.video_url ?? g.videoUrl,
        width: typeof g.width === "number" ? g.width : undefined,
        height: typeof g.height === "number" ? g.height : undefined,
        folderId: g.folder_id ?? null,
      }));
  }

  async saveGif(gif: Gif, on: boolean) {
    if (on) {
      await this.rest.call("/api/gifs/save", {
        method: "POST",
        body: JSON.stringify({
          url: gif.url, preview_url: gif.preview || gif.url, video_url: gif.videoUrl, width: gif.width, height: gif.height, folder_id: gif.folderId ?? null,
        }),
      });
    } else {
      await this.rest.call("/api/gifs/unsave", { method: "POST", body: JSON.stringify({ folder_id: gif.folderId ?? null, url: gif.url }) });
    }
  }

  connect(onFrame: (f: Frame) => void, onState: (s: ConnectionState) => void) {
    this.gateway?.stop();
    this.gateway = new LiveTransport(this.rest, () => this.serverIds, onFrame, onState);
    this.gateway.start();
  }

  disconnect() {
    this.gateway?.stop();
    this.gateway = null;
  }
}
