# Flackle protocol notes

These notes come from Fog Client's injected scripts (`core.js`, `message-logger.js`, `silent-typing.js`). Those scripts were written against the live Flackle web app.

## App

- Next.js / React app at `https://flackle.com`. The desktop app is a WebView2 window on the same site.
- Messages live in a zustand store, `useMessageStore`, under `cache[chatKey].messages`, sorted by id.
  - DMs are keyed by conversation id.
  - Server channels are keyed as `g:<serverId>:<channelId>`.
  - `hasMore` and `hasNewer` flag older and newer pages.
- Message ids are numeric strings larger than 2^53, so compare them as BigInt. Your own unsent messages use ids like `pending-…`.

## REST

| Path | Returns |
|---|---|
| `GET /api/servers/{serverId}/channels/{channelId}/messages` | `{ messages: [...] }` |
| `GET /api/conversations/{conversationId}/messages` | `{ messages: [...] }` |

- The server leaves deleted messages out of history.
- Message fields: `id`, `content`, `sender { display_name, username }`, `is_deleted`, `channel_id` or `conversation_id`.

## WebSocket: `wss://ws.flackle.com/ws`

Frames are JSON `{ type, payload }`.

**Sent**

| type | payload |
|---|---|
| `send_message` | `conversation_id, content, nonce` |
| `send_channel_message` | `channel_id, content, nonce` |
| `edit_message` / `edit_channel_message` | `message_id, content`, plus scope id |
| `delete_message` / `delete_channel_message` | `message_id`, plus scope id |
| `typing_start` / `typing_stop` | DMs |
| `channel_typing_start` / `channel_typing_stop` | server channels |

**Received**

| type | payload |
|---|---|
| `new_message` | the message, with `conversation_id` |
| `channel_message` | `{ message, channel_id }` |
| `message_ack` | `{ nonce, message_id }` |
| `message_edited` / `channel_message_edited` | `{ message_id, content, … }` |
| `message_deleted` / `channel_message_deleted` | `{ message_id, … }` |
| `message_bulk_delete` / `channel_messages_bulk_deleted` | `{ message_ids, … }` |

## Learned at runtime (Teach Fog)

Reactions, uploads and voice don't appear in Fog Client. The app watches flackle.com once and records only field names and kinds (see `src/lib/flackle/learned.ts`). Until then it uses these defaults:

- **Reactions:**
  - DMs: `add_reaction` / `remove_reaction` with `{ message_id, emoji, conversation_id }`.
  - Channels: `add_channel_reaction` / `remove_channel_reaction` with `{ …, channel_id, server_id }`.
  - Incoming: any frame type containing "reaction" is handled. It may carry a full `reactions` list or a single `emoji` and `user_id` change.
- **Uploads:**
  - Sent as multipart `file` to the first of `/api/attachments`, `/api/upload`, `/api/uploads`, `/api/files`, `/api/media`, then the per-scope `…/attachments` paths. The app keeps going past 404/405 answers and remembers the path that worked.
  - The send frame then carries both `attachments: [{ id, url, filename, content_type, … }]` and `attachment_ids`.
- **Voice:**
  - Flackle's own page runs the call. Fog joins by the learned page address or by the channel's name.
  - Frames whose type contains "voice", "participant", "speaking" or "call" are read for who's in each channel.

## Not confirmed yet

The app discovers these at runtime (see `src/lib/flackle/endpoints.ts`):

- How sessions are carried (cookie, bearer token, or a socket auth frame). Fog captures all three at sign-in.
- The paths that list servers, channels, conversations and the current user.
- The parameter name for paging back through history. The app sends `before` and `before_id` together.
- The exact type and fields of incoming typing frames. The app handles any frame type containing "typing".
