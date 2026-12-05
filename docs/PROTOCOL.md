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

## Confirmed from flackle.com/app (December 2026)

- The web app lives at `/app`; `/` is a landing page.
- Auth is cookie-based. When a call answers 401, `POST /api/auth/refresh` (with `X-Requested-With: XMLHttpRequest`) renews the access cookie, then the call is retried.
- `GET /api/entry?locale=…` bootstraps `me`, `conversations`, `servers.servers`, `social.friends`. `GET /api/auth/me`, `GET /api/servers` (`{ servers }`), `GET /api/conversations` (array) and `GET /api/servers/{id}/channels` (`{ categories, channels, permissions }`) also work.
- **Socket:** `GET /api/ws/url` → `{ url, ticket }`. Connect to `url?ticket=…&sendq=1&tab=<uuid>`. Each ticket is good for one connection.
  - The server sends `hello` first, with `v`, `session_id`, `presences`, `activities`, `queued_sends`, `released_sends`.
  - Send `subscribe_servers { server_ids }` after opening, or server channel events don't arrive.
- **Server list:** `GET /api/servers/@me/settings` → `{ folders: [{ id, name, color, emoji, position, rail_position }], server_settings: [{ server_id, folder_id, position, notification_level, muted_until, … }] }`. Servers outside folders are ordered by `position`, and folders by `rail_position`, in the same list. `server_rail_updated` arrives when that changes.
- **People:**
  - Roles: `GET /api/servers/{id}/roles` → `{ roles: [{ id, name, color "#rrggbb", position (higher wins), hoist, is_everyone, icon_url }] }`.
  - Members: `GET /api/servers/{id}/members?limit=50&offset=N` (50 at most) → `{ members: [{ user, nickname, role_ids, presence, joined_at }] }`; one member: `GET /api/servers/{id}/members/{userId}`.
  - Member list: `GET /api/servers/{s}/channels/{c}/member-list-snapshot?locale=en` → `{ members, roles, sections: [{ key, label, count, member_ids, role_id? }], total }`.
  - Friends: `GET /api/friends` → `[{ id, username, display_name, avatar_url, banner_url, status, is_online, custom_status, dm_conversation_id }]`.
  - Live: `presence_update { user_id, status }`, `user_update { user_id, display_name, avatar_url, banner_url, custom_status, bio, … }`.
  - Profile card: `GET /api/users/{id}/card?server_id=` (answered 500 when tried; the app uses it when it works). Start a DM: `POST /api/conversations { member_ids: [userId] }`.
- **Friends:** `GET /api/friends`, `GET /api/friends/requests` → `{ incoming: [{ id, sender }], outgoing: [{ id, receiver }] }`, `GET /api/friends/blocked`. Add: `POST /api/friends/requests { username }`. `POST /api/friends/requests/{id}/accept`, `/reject`, `/cancel`. Remove: `DELETE /api/friends/{userId}`. Block: `POST /api/friends/block { user_id }`; unblock `DELETE /api/friends/block/{userId}`.
- **Inbox:** `GET /api/inbox/mentions` → `{ messages: [{ id, content, sender_id, username, display_name, avatar_url, server_id, server_name, channel_id, channel_name, unread, … }], next_before }`; `GET /api/inbox/for-you` → `{ events: [{ id, kind, user, at }] }`.
- **Pins:** `GET {chat}/pins` → `{ messages }`; pin `PUT {chat}/pins/{messageId}`, unpin `DELETE`. `{chat}` is `/api/servers/{s}/channels/{c}` or `/api/conversations/{id}`. Live: `message_pin_update`, `channel_message_pin_update`.
- **Search:** `POST {chat}/messages/search { query, before? }` with `Accept: application/x-ndjson`; results stream as lines of JSON.
- **You:** `GET`/`PATCH /api/status { status: online|idle|dnd|invisible }`; `PUT /api/users/custom-status { text, emoji, clear_after }`; `PATCH /api/users/profile { display_name, bio }`; `POST /api/users/avatar` (upload). Mute a DM: `POST`/`DELETE /api/conversations/{id}/mute`.
- **Channels:** settings `GET /api/servers/{s}/channel-settings` → `{ channel_settings: [{ channel_id, notification_level, muted_until }] }`; change with `PATCH /api/servers/{s}/channels/{c}/settings { notification_level | muted_until | clear_muted_until }`. Create `POST /api/servers/{s}/channels { name, type, category_id }`, edit `PATCH /api/servers/{s}/channels/{c}`, delete `DELETE`. Latest message: `GET …/channels/{c}/latest-message-id`.
- **Servers:** leave `DELETE /api/servers/{id}/members/@me`; mark read `POST /api/servers/{id}/mark-read`; settings `PATCH /api/servers/{id}/settings { notification_level | muted_until }` (mute forever is `9999-12-31T23:59:59.000Z`); invite `POST /api/servers/{id}/invites { channel_id, max_uses, expires_at }`; your permissions `GET /api/servers/{id}/permissions/@me` → `{ permissions }` (a bit field: kick 64, ban 128, manage channels 256, manage roles 512, manage server 1024, manage nicknames 4096, administrator 8192, timeout 2^27, manage messages 8).
- **Moderation:** kick `DELETE /api/servers/{s}/members/{u}`; ban `POST /api/servers/{s}/bans { user_id }`, list `GET …/bans`, unban `DELETE …/bans/{u}`; timeout `PUT /api/servers/{s}/members/{u}/timeout { duration_seconds }`, remove `DELETE`; roles `PATCH /api/servers/{s}/members/{u}/roles { role_ids }`; nickname `PATCH /api/servers/{s}/members/{u}`.
- **Forward:** `POST /api/messages/forward { message_id, destinations, note }`.
- **Saved media:** `GET /api/media/saved?cursor=` → `{ items, used, budget, count }`; `POST /api/media/unsave`.
- **Lifts and gifts:** `GET /api/lifts`, `POST /api/lifts/assign { lift_id, server_id }`, `POST /api/lifts/remove`; `GET /api/gifts`, `GET /api/gifts/{code}`, `POST /api/gifts/{code}/claim|reactivate|deactivate`.
- **Profile cards:** `GET /api/users/{id}/bento` → `{ layout: { cards, desktop, mobile } }` with card types aboutme, text, link, image, music, game, time, weather, social, header.
- **Activities:** `activity_update { user_id, activity: { app, title, artist, album, playing, duration_ms, position_ms, art_key } }`; album art at `/api/users/by-id/{id}/activity-art?k={art_key}`.
- **Typing indicator:** `PATCH /api/users/typing-indicator { enabled, text, style: dots|emojis, emojis }`.
- **Calls:** participants carry `cameraOn` and `screenSharing`; the voice store has `setCameraDesired`, `startWatchingScreenshare`, `setVoiceStageVisible`.
- **Custom emoji:** written `<:name:id>` in text; the picture is `https://cdn.flackle.com/emojis/{id}`. Your packs: `GET /api/emoji` → `{ packs: [{ id, name, emojis: [{ id, name, url }] }], favourites }`.
- **Messages** also carry `embeds: [{ type, url, video_url, width, height }]`, `media`, `mention_ids` and `mention_everyone`. Video attachments are `video/mp4` or `video/quicktime`.
- **Calls:** `call_ring { conversation_id, initiator, participants, video, expires_in_ms }` and `call_ring_cancel`. Decline is `POST /api/conversations/{id}/voice/decline`. Flackle's default voice settings have `echoCancellation: false`; the app forces it on.
- **Read state:**
  - DMs: conversations carry `unread_count`, which is left out when it's 0.
  - Channels: `GET /api/servers/@me/unread-summary` → `{ channels: [{ server_id, channel_id, unread_count, mention_count, blocked_unread_count, blocked_mention_count }] }`. `/api/entry` has the same list as `servers.unread_channels`.
  - Mark read on the socket: `mark_read { conversation_id, message_id }` and `mark_channel_read_channel { server_id, channel_id, message_id }`.
  - Read elsewhere arrives as `conversation_read { conversation_id, message_id }`, `channel_read { server_id, channel_id, message_id }` and `server_read { server_id }`.
  - Heartbeat: `ping { idle }` every 45 s → `pong`. The web app gives up after 20 s with no pong.
  - One socket message can hold several frames separated by `\n`.
  - Close codes: 1000 and 4001 (session ended) aren't retried, 4003 means taken over, 1012 means the server is restarting.
- `message_ack { nonce, status, message_id, error?, retry_after? }`, where status is `sent`, `edit_ok`, `delete_ok`, `slowmode`, `timeout`, `not_friends` or `pending_deletion`.
- Channel frames carry `server_id` as well as `channel_id`. Edits and deletes carry a `nonce`. Replies use `reply_to_message_id`.
- Typing comes in as `typing { conversation_id, user_id, is_typing }` and `channel_typing { server_id, channel_id, user_id, is_typing }`.
- **Reactions:** `PUT` adds and `DELETE` removes, on these paths:
  - channels: `/api/servers/{s}/channels/{c}/messages/{m}/reactions/{emoji}/@me`
  - DMs: `/api/conversations/{id}/messages/{m}/reactions/{emoji}`
- **Uploads:** multipart `file` to `/api/servers/{s}/channels/{c}/attachments` or `/api/conversations/{id}/attachments`.
  - The answer is `{ attachments: [{ url, file_name, file_size, content_type, width, height, expires_at }] }`, and those objects go in the send frame's `attachments`.
  - Video, audio, PDF and zip files use a multipart upload through `…/attachments/direct` instead.
- **GIFs:** `GET /api/gifs` → `{ klipy: { app_key, customer_id }, folders, saved }`. The picker then calls `https://api.klipy.com/api/v1/{app_key}/gifs/search` (or `trending`) with `q`, `page`, `per_page=24`, `customer_id`, `content_filter=medium` and `format_filter`.

### Server admin, account and safety (confirmed December 4, 2026)

- **Servers:** `POST /api/servers {name}`; `GET|PATCH /api/servers/{s}` (`name`, `description`, `default_notification_level`, `system_messages { join_channel_id, lift_channel_id }`); `DELETE /api/servers/{s} {confirm_name, password}`.
- **Icon and banner:** `POST|DELETE /api/servers/{s}/icon` and `/banner`, multipart `image`. Your avatar and banner: `POST /api/users/avatar` and `/api/users/banner`, multipart `image`.
- **Channels:** `GET /api/servers/{s}/channels` → `{ categories, channels, permissions }`. Channel types are `text`, `voice` and `stats` (`GET /api/channel-kinds/creatable`).
- **Categories:** `POST /api/servers/{s}/categories {name}`, `PATCH|DELETE /api/servers/{s}/categories/{id}`, `PUT …/categories/positions {categories}`.
- **Roles:** `GET /api/servers/{s}/roles` → `{ roles: [{ id, name, color, position, is_everyone, hoist, mentionable, icon_emoji, permissions, updated_at }] }`. Saving is one `PATCH /api/servers/{s}/roles/batch` (multipart `changes` = `{ updates: [{ id, expected_updated_at, …fields }], creates: [{ id: "draft:…", … }], deletes: [{ id, expected_updated_at }], order }`). A member's roles: `PATCH /api/servers/{s}/members/{u}/roles {add, remove}`.
- **Invites:** `GET /api/servers/{s}/invites` → `{ invites: [{ code, uses, max_uses, created_at, creator_* }] }`; `POST … {max_uses, expires_at, channel_id, force_new}`; `DELETE …/invites/{code}`. Custom link: `PUT /api/servers/{s}/vanity {code}`, `PUT …/vanity/pause {paused}`, `GET …/vanity/check?code=`.
- **Ownership:** `POST /api/servers/{s}/transfer {new_owner_user_id, confirm_name, password}`, then `…/transfer/accept|deny|cancel`.
- **Audit log:** `GET /api/servers/{s}/audit-log?limit&before&action_type&actor_id&target_id` → `{ entries: [{ id, action_type, actor, target_user, target_id, target_kind, options { target_name }, changes: [{ key, old, new }], created_at }], has_more }`.
- **Stats channels:** `GET /api/servers/{s}/channels/{c}/analytics/bundle` → `{ live { member_count, presence_count, voice_count }, scopes { 1h|6h|day|week|month|6months|year|all: { bucket_seconds, series: [{ at, member_count, presence_count, voice_peak }] } }, active_users { live { dau, wau, mau }, scopes } }`; `…/analytics/calendar?year=` → `{ year, days: [{ date, count }] }`; `…/analytics/punchcard?days=` → `{ days, cells: [{ date, hour, count }] }`.
- **Voice moderation:** `POST /api/servers/{s}/channels/{c}/voice/members/{u}/server-mute {muted}`, `/server-deafen {deafened}`, `/disconnect`; moving someone is `POST /api/servers/{s}/channels/{target}/voice/members/{u}/move`.
- **Server folders:** `POST /api/servers/@me/folders {name, color}`, `PATCH|DELETE /api/servers/@me/folders/{id} {name, color, emoji}`, `PUT /api/servers/@me/folders/positions {order}`; where each server sits: `PUT /api/servers/@me/settings { servers: [{ server_id, position, folder_id | clear_folder }] }`.
- **Profile cards:** `PUT /api/users/bento { layout: { version, cards: [{ id, type, data }], desktop: [{ id, w, h }], mobile: [{ id, w, h }] } }`. Card data: `text {content}`, `section {title}`, `link|image|music {url}`, `game {games}`, `time {timezone}`, `weather {location}`, `aboutme { blocks: [{ id, type: markdown|header|link|image|social, content, url, platform, username, order }] }`. Card colors: `PUT /api/users/card-colors {top, bottom}`.
- **Activity privacy:** `GET|PUT /api/users/activity-settings {sharing, hidden_apps}`. Blocked message visibility and group DM warnings are local settings on Flackle too.
- **Emoji:** `GET /api/emoji` → `{ packs, favourites, auto_subscribe, auto_subscribe_new, personal_pack_limit }`; `PUT /api/emoji/favourites {emojis}`; `PUT /api/emoji/settings`; `PUT|DELETE /api/emoji-packs/{id}/subscription`; `POST /api/emoji-packs/{id}/emojis` (multipart `image`, `name`); `DELETE …/emojis/{id}`.
- **GIF folders:** `POST /api/gifs/folders {name}`, `PATCH|DELETE /api/gifs/folders/{id}`, `POST …/{id}/icon`.
- **Account:** `GET /api/moderation/warnings` → `{ warnings }`, `POST …/warnings/seen`; `GET|POST /api/gdpr {type: "data" | "delete"}`, `POST /api/gdpr/cancel-deletion`; `/api/auth/me` has `deletion_pending`.
- **Reports:** `POST /api/reports { report_type: "user" | "message", category, subcategory, additional_info, reported_user_id, reported_message_id, reported_channel_id, reported_conversation_id, is_ongoing_issue, is_immediate_danger }`. Categories: harassment, sexual_content, threats, child_safety, scam_fraud, privacy_doxing, illegal, self_harm, other.
- **Message links:** `https://flackle.com/app/channels/{s}/{c}#message-{id}` and `/app/conversations/{id}#message-{id}`. "Mark as Unread" is local in the web app.
- **Voice store:** `setVoiceSettings({ inputMode: "voice_activity" | "push_to_talk", noiseCancellation: "on" | "off", inputDeviceId })`, `setPttTransmitting(bool)`, and screen sharing through `mediaSession.startScreenshare()` / `stopScreenshare()` (which call `getDisplayMedia`).

### Security, permissions and the rest (confirmed December 4, 2026)

- **Password and email:** `POST /api/auth/change-password {current_password, new_password}`; `POST /api/auth/change-email {new_email, password}`.
- **Two-factor:** `GET /api/auth/2fa` → `{available, enabled, pending, backup_codes_remaining}`; `POST …/2fa/setup {password}` → `{secret, qr_svg}`; `POST …/2fa/confirm {code}` → `{backup_codes}`; `POST …/2fa/disable {password, code | backup_code}`; `POST …/2fa/backup-codes {password, code}`.
- **Sessions:** `GET /api/auth/sessions` → `{sessions: [{id, ip_address, user_agent, location, created_at, last_used_at, current}]}`; `DELETE /api/auth/sessions/{id}`. Events: `GET /api/auth/security-events` → `{events: [{event_type, user_agent, created_at}]}`, `POST …/clear`.
- **Permission overrides:** `GET|PUT /api/servers/{s}/channels/{c}/permissions` (or `/categories/{k}/permissions`) → `{role_overrides: [{role_id, role_name, allow, deny}], user_overrides: [{user_id, allow, deny}], version, permission_synced}`; PUT sends the same lists, `version`, and for channels `permission_synced`.
- **Order:** `PUT /api/servers/{s}/channels/positions {channels: [{id, position, category_id}]}`, `PUT …/categories/positions {categories: [{id, position}]}`; roles in the batch's `order` (lowest first).
- **Channel look:** `PATCH /api/servers/{s}/channels/{c} {icon, icon_color, slowmode_seconds}`; icons are Heroicons names ("FireIcon"). Category pictures: `POST|DELETE /api/servers/{s}/categories/{k}/image` (multipart `image`), `PATCH` the same path `{opacity, enabled}`.
- **Emoji packs:** `GET|POST /api/servers/{s}/emoji-packs {name}` → `{packs, pack_limit}`; personal: `POST /api/emoji-packs {name}`; `PATCH|DELETE /api/emoji-packs/{id}`.
- **Bulk delete:** `POST /api/servers/{s}/channels/{c}/messages/bulk-delete {count, reason}`.
- **Lifts:** `GET /api/servers/{s}/lifts` → `{level, count, next_level_at, levels, supporter_role_id, invite_style}`; `PUT …/lifts/supporter-role {role_id}`; `GET …/lifts/supporters`. Invite page look: `/api/servers/{s}/invite-style` (tagline, accent color, background and banner).
- **Reactions list:** `GET {chat}/messages/{m}/reactions/{emoji}?limit=`.
- **Saved media:** `POST /api/media/save {url}` and `/api/media/unsave {url}` → `{used, budget}`.
- **Group DMs:** `PATCH /api/conversations/{id} {name}`, `POST …/members {member_ids}` → `{members}`, `DELETE …/members/{user}`, `POST …/icon`.
- **Calls:** per-person volume (0–300, 100 normal), "mute for me" and screen share volume live in the web app's local preferences store (`setUserVolume`, `setUserLocallyMuted`, `setScreenshareVolume`, `setVoiceSettings`), found by method name since its export name is minified.
- **Closed beta:** `GET /api/invites` → `{access {can_invite, invites_paused, quota, reserved, is_admin}, invites, joined}`; `POST /api/invites {max_uses, grants_root}`; `DELETE /api/invites/{code}`. Profile links: `https://flackle.com/u/{username}`.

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
| `mark_read` | `conversation_id, message_id` |
| `mark_channel_read_channel` | `server_id, channel_id, message_id` |

**Received**

| type | payload |
|---|---|
| `new_message` | the message, with `conversation_id` |
| `channel_message` | `{ message, channel_id }` |
| `message_ack` | `{ nonce, message_id }` |
| `message_edited` / `channel_message_edited` | `{ message_id, content, … }` |
| `message_deleted` / `channel_message_deleted` | `{ message_id, … }` |
| `message_bulk_delete` / `channel_messages_bulk_deleted` | `{ message_ids, … }` |
| `conversation_read` / `channel_read` / `server_read` | read on another device: scope ids and `message_id` |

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
