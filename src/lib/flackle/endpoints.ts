// Every Flackle URL and frame name the app uses, in one place.
//
// CONFIRMED = read from Fog Client's plugins, which were written against the live app.
// GUESS     = common patterns. The app tries each guess in order and remembers which one answered,
//             and paths seen while you signed in are tried first. Diagnostics shows the result.

export const ORIGIN = "https://flackle.com";
export const SIGN_IN_URL = "https://flackle.com/";
export const WS_URL = "wss://ws.flackle.com/ws"; // CONFIRMED

export const HISTORY_PAGE_SIZE = 50;

// CONFIRMED (Fog Client message-logger responseFilter): both return { messages: [...] }.
export const paths = {
  channelMessages: (serverId: string, channelId: string) => `/api/servers/${serverId}/channels/${channelId}/messages`,
  dmMessages: (conversationId: string) => `/api/conversations/${conversationId}/messages`,
};

// GUESS, tried in order. ":id" is replaced with the server id.
export const candidates = {
  me: ["/api/users/me", "/api/users/@me", "/api/me", "/api/auth/me", "/api/user", "/api/session"],
  servers: ["/api/servers", "/api/users/me/servers", "/api/users/@me/servers", "/api/me/servers", "/api/guilds"],
  channels: ["/api/servers/:id/channels", "/api/servers/:id"],
  conversations: ["/api/conversations", "/api/users/me/conversations", "/api/dms", "/api/users/@me/conversations"],
};

// Query used for older pages. Flackle's exact parameter name isn't known yet, so the request
// sends the common spellings together; servers ignore ones they don't use.
export const beforeQuery = (before: string, limit = HISTORY_PAGE_SIZE) =>
  `?before=${encodeURIComponent(before)}&before_id=${encodeURIComponent(before)}&limit=${limit}`;
export const firstPageQuery = (limit = HISTORY_PAGE_SIZE) => `?limit=${limit}`;

// WebSocket frames, all CONFIRMED from Fog Client.
export const frames = {
  // sent
  sendDm: "send_message", // { conversation_id, content, nonce }
  sendChannel: "send_channel_message", // { channel_id, content, nonce }
  editDm: "edit_message", // { message_id, conversation_id, content }
  editChannel: "edit_channel_message", // { message_id, channel_id, content }
  deleteDm: "delete_message", // { message_id, conversation_id }
  deleteChannel: "delete_channel_message", // { message_id, channel_id }
  typingStart: "typing_start",
  typingStop: "typing_stop",
  channelTypingStart: "channel_typing_start",
  channelTypingStop: "channel_typing_stop",
  // received
  newDm: "new_message", // payload is the message
  newChannel: "channel_message", // { message, channel_id }
  ack: "message_ack", // { nonce, message_id }
  editedDm: "message_edited", // { message_id, content, conversation_id }
  editedChannel: "channel_message_edited",
  deletedDm: "message_deleted", // { message_id, conversation_id }
  deletedChannel: "channel_message_deleted",
  bulkDeletedDm: "message_bulk_delete", // { message_ids, conversation_id }
  bulkDeletedChannel: "channel_messages_bulk_deleted",
} as const;

/** Turns /api/servers/123/channels/456 into /api/servers/:id/channels/:id for matching. */
export const templatePath = (p: string) => p.replace(/\/\d{3,}(?=\/|$)/g, "/:id");
