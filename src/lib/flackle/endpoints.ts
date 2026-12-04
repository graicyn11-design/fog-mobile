// Every Flackle URL and frame name the app uses, in one place.
//
// CONFIRMED = read from Fog Client's plugins, which were written against the live app.
// GUESS     = common patterns. The app tries each guess in order and remembers which one answered,
//             and paths seen while you signed in are tried first. Diagnostics shows the result.

export const ORIGIN = "https://flackle.com";
export const SIGN_IN_URL = "https://flackle.com/";
/** Flackle's web app itself (the site's home page is a landing page). CONFIRMED */
export const APP_URL = "https://flackle.com/app";
export const WS_URL = "wss://ws.flackle.com/ws"; // CONFIRMED
/** Returns { url, ticket }. The socket is opened at url?ticket=…&sendq=1&tab=<uuid>. CONFIRMED */
export const WS_TICKET_PATH = "/api/ws/url";
/** POST with the refresh cookie for a new access cookie. CONFIRMED */
export const REFRESH_PATH = "/api/auth/refresh";
/** Heartbeat Flackle's web app uses: ping every 45 s, give up after 20 s without a pong. CONFIRMED */
export const HEARTBEAT_MS = 45_000;
export const HEARTBEAT_TIMEOUT_MS = 20_000;

export const HISTORY_PAGE_SIZE = 50;

// CONFIRMED (Fog Client message-logger responseFilter): both return { messages: [...] }.
export const paths = {
  channelMessages: (serverId: string, channelId: string) => `/api/servers/${serverId}/channels/${channelId}/messages`,
  dmMessages: (conversationId: string) => `/api/conversations/${conversationId}/messages`,
  // CONFIRMED from flackle.com/app: PUT adds your reaction, DELETE removes it.
  channelReaction: (serverId: string, channelId: string, messageId: string, emoji: string) =>
    `/api/servers/${serverId}/channels/${channelId}/messages/${messageId}/reactions/${encodeURIComponent(emoji)}/@me`,
  dmReaction: (conversationId: string, messageId: string, emoji: string) =>
    `/api/conversations/${conversationId}/messages/${messageId}/reactions/${encodeURIComponent(emoji)}`,
  // CONFIRMED: multipart "file" → { attachments: [{ url, file_name, file_size, content_type, width, height, expires_at }] }
  channelAttachments: "/api/servers/:id/channels/:id/attachments",
  dmAttachments: "/api/conversations/:id/attachments",
  // CONFIRMED: { klipy: { app_key, customer_id }, folders, saved }
  gifConfig: "/api/gifs",
  /** { folders: [{ id, name, color, emoji, position, rail_position }], server_settings: [{ server_id, folder_id, position, … }] }. CONFIRMED */
  serverSettings: "/api/servers/@me/settings",
  /** { can_view_role_permissions, roles: [{ id, name, color, position, hoist, is_everyone, icon_url }] }. CONFIRMED */
  roles: (serverId: string) => `/api/servers/${serverId}/roles`,
  /** { members: [{ user, nickname, role_ids, presence, joined_at }] }, 50 at most per page. CONFIRMED */
  members: (serverId: string, offset: number) => `/api/servers/${serverId}/members?limit=50&offset=${offset}`,
  /** { joined_at, user, role_ids?, nickname? }. CONFIRMED */
  member: (serverId: string, userId: string) => `/api/servers/${serverId}/members/${userId}`,
  /** { members, roles, sections: [{ key, label, count, member_ids, role_id? }], total }. CONFIRMED */
  memberList: (serverId: string, channelId: string) => `/api/servers/${serverId}/channels/${channelId}/member-list-snapshot?locale=en`,
  /** POST { member_ids: [userId] } starts a DM (Flackle's createDM). */
  createDm: "/api/conversations",
  /** { packs: [{ id, name, emojis: [{ id, name, url }] }], favourites }. CONFIRMED */
  emoji: "/api/emoji",
  /** { channels: [{ server_id, channel_id, unread_count, mention_count, … }] }. CONFIRMED */
  unreadSummary: "/api/servers/@me/unread-summary",
};

/** CONFIRMED: Flackle's GIF picker searches KLIPY directly with the key from /api/gifs. */
export const klipyUrl = (appKey: string, customerId: string, q: string, page = 1) => {
  const kind = q ? "search" : "trending";
  let u = `https://api.klipy.com/api/v1/${encodeURIComponent(appKey)}/gifs/${kind}?page=${page}&per_page=24&customer_id=${encodeURIComponent(customerId)}&content_filter=medium&format_filter=gif,webp`;
  if (q) u += `&q=${encodeURIComponent(q)}`;
  return u;
};

// GUESS, tried in order. ":id" is replaced with the server id.
export const candidates = {
  // The first entry of each is CONFIRMED from flackle.com/app; the rest are older guesses.
  me: ["/api/auth/me", "/api/users/@me", "/api/me", "/api/user", "/api/session"],
  servers: ["/api/servers", "/api/users/me/servers", "/api/users/@me/servers", "/api/me/servers", "/api/guilds"],
  channels: ["/api/servers/:id/channels", "/api/servers/:id"],
  conversations: ["/api/conversations", "/api/users/me/conversations", "/api/dms", "/api/users/@me/conversations"],
};

// Query used for older pages. Flackle's exact parameter name isn't known yet, so the request
// sends the common spellings together; servers ignore ones they don't use.
export const beforeQuery = (before: string, limit = HISTORY_PAGE_SIZE) =>
  `?before=${encodeURIComponent(before)}&before_id=${encodeURIComponent(before)}&limit=${limit}`;
export const firstPageQuery = (limit = HISTORY_PAGE_SIZE) => `?limit=${limit}`;

// WebSocket frames, all CONFIRMED from flackle.com/app. A socket message can hold several
// frames separated by newlines.
export const frames = {
  // sent
  sendDm: "send_message", // { conversation_id, content, nonce, attachments?, reply_to_message_id? }
  sendChannel: "send_channel_message", // { server_id, channel_id, content, nonce, attachments?, reply_to_message_id? }
  editDm: "edit_message", // { conversation_id, message_id, content, nonce }
  editChannel: "edit_channel_message", // { server_id, channel_id, message_id, content, nonce }
  deleteDm: "delete_message", // { conversation_id, message_id, nonce }
  deleteChannel: "delete_channel_message", // { server_id, channel_id, message_id, nonce }
  typingStart: "typing_start", // { conversation_id }
  typingStop: "typing_stop",
  channelTypingStart: "channel_typing_start", // { server_id, channel_id }
  channelTypingStop: "channel_typing_stop",
  subscribeServers: "subscribe_servers", // { server_ids } — needed to receive server channel messages
  markReadDm: "mark_read", // { conversation_id, message_id } CONFIRMED
  markReadChannel: "mark_channel_read_channel", // { server_id, channel_id, message_id } CONFIRMED
  ping: "ping", // { idle } → "pong"
  hello: "hello", // first frame from the server
  // received
  newDm: "new_message", // payload is the message
  newChannel: "channel_message", // { message, channel_id }
  ack: "message_ack", // { nonce, status: "sent" | "edit_ok" | "delete_ok" | "slowmode" | "timeout" | …, message_id, error? }
  editedDm: "message_edited", // { message_id, content, conversation_id }
  editedChannel: "channel_message_edited",
  deletedDm: "message_deleted", // { message_id, conversation_id }
  deletedChannel: "channel_message_deleted",
  bulkDeletedDm: "message_bulk_delete", // { message_ids, conversation_id }
  bulkDeletedChannel: "channel_messages_bulk_deleted",
  // Read somewhere (another device, or this one echoed back). CONFIRMED from flackle.com/app.
  readDm: "conversation_read", // { conversation_id, message_id }
  readChannel: "channel_read", // { server_id, channel_id, message_id }
  readServer: "server_read", // { server_id }
} as const;

/** Turns /api/servers/123/channels/456 into /api/servers/:id/channels/:id for matching. */
export const templatePath = (p: string) => p.replace(/\/\d{3,}(?=\/|$)/g, "/:id");
