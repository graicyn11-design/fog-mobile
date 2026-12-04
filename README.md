# Flackle for mobile

A native iPhone and Android app for Flackle, built with React Native (Expo SDK 58). Every screen uses real native components: lists, gestures, keyboard handling, haptics, bottom sheets and secure storage. It is not a website in a wrapper. Layouts scale to the screen, and on tablets or phones in landscape the list and the chat sit side by side.

## Downloads

Every push to `main` builds both apps on GitHub and, if the Android build opens correctly on an emulator, publishes them on the **Releases** page:

- **`Flackle.apk`**: on Android, open it and allow installs from your browser or Files app.
- **`Flackle-unsigned.ipa`**: on iPhone, install it with AltStore, SideStore or Sideloadly using your Apple ID. A free Apple ID needs a refresh every 7 days. A paid Apple Developer account would allow normal installs and TestFlight.

## Features

- **Chat:**
  - servers, channels, DMs and group DMs, with live messages
  - replies, edits, deletes, typing indicators, unread badges, and copying text or IDs
  - replies show who and what they answer. Tap that line to jump to the original message.
  - live messages use Flackle's own socket, opened the same way flackle.com/app opens it (a one-time ticket from your session). If that can't connect within 25 seconds, the app falls back to Flackle's web app running out of sight. **You → Diagnostics** shows which one is in use.
- **GIFs:** the smiley button in the message box opens Emoji and GIFs tabs with GIF search. GIF links in messages play inline. Tap the ☆ on any GIF to save it; your saved GIFs are under **Saved** in the picker and are the same list as on flackle.com.
- **Invites:** flackle.com/invite links show as cards with the server's picture, name and who's online. **Join** joins right in the app and opens the server. On Android, invite links from other apps can open in Flackle too.
- **Photos and GIFs full screen:** tap one to open it. Pinch or double-tap to zoom, drag to look around, swipe down to close.
- **Photos and files:** send from your library, the camera or Files, with a preview first and upload progress.
- **Reactions:** quick reactions on long press, a full emoji picker, and tap a reaction to add or remove yours.
- **Voice channels and calls:** see who's in each voice channel and join with one tap. Call anyone from a DM with the phone button. Incoming calls ring like a phone call: the ringtone and an Answer/Decline card in the app, and on Android a ringing call notification with Decline and Answer when the app is in the background. Echo and noise cancellation are always on for the mic. Mute, deafen and leave controls, speaking rings, and an in-call bar on every screen.
- **Profiles and members:** tap anyone's picture or name for their profile: banner, online status (online, idle, do not disturb, offline), custom status, bio, roles and dates, with Message and Call buttons. Each channel has a member list (the people button) grouped by role, online and offline, like Discord. Names in chat are colored by role. DMs show the other person's online status.
- **Friends:** Online, All, Pending and Blocked, add friends by username, accept or decline requests, remove and block, and message anyone from the list. Profiles have Add friend, Remove friend and Block too.
- **Inbox:** a tab with your mentions (tap to jump to the message) and For You updates, like Discord's notifications tab.
- **Search and pins:** search any channel or DM, see its pinned messages, and pin or unpin from a message's long-press menu. Results jump straight to the message.
- **You:** set Online, Idle, Do Not Disturb or Invisible, a custom status, your display name, about me and profile picture. Long-press a DM to mute it. People's Flackle custom typing indicators show in chats.
- **Everything else from Flackle:**
  - channels: long-press to mark read, mute, set notifications (default, all, mentions, nothing) or copy the ID; people who can manage channels can create, rename and delete them
  - servers: leave, see and lift with your lifts, and (with Ban Members) see bans and unban
  - moderation on profiles, if you have the permission: roles, nicknames, timeouts, kick and ban; moderators can delete others' messages
  - forward any message to DMs and channels with a note
  - group DMs: start one from Friends; long-press to leave
  - saved media, gifts (and gift links in chat), lifts
  - profiles show what people are listening to (Spotify, Apple Music, TIDAL, Deezer, Amazon Music) and their Flackle profile cards (about me, links, music, games, local time)
  - your own custom typing indicator in Edit profile
  - calls: turn your camera on, and watch cameras and screen shares in Flackle's call view
- **Videos, custom emoji and stickers:** videos play right in the chat with controls and full screen. GIF-style videos loop on their own. Flackle's custom and animated emoji show in messages and reactions (big when a message is only emoji), and your own emoji packs are in the composer's emoji tab. KLIPY stickers show without a box behind them.
- **Server folders:** the server list matches Flackle's order and folders. Tap a folder to open or close it. Servers joined, left or moved on another device show up when you come back to the app.
- **Notifications:**
  - banners while the app is open
  - on Android, instant notifications in the background and with the app swiped away ("Stay connected in the background", a foreground service in `modules/keep-alive`)
  - otherwise a background check about every 15 minutes (DMs and server pings)
  - read state syncs with Flackle: reading a chat on the phone marks it read on flackle.com and vice versa, and notifications for chats you've read go away
  - real push once Flackle's server supports it (`docs/PUSH.md`)
- **Settings:**
  - dark, black and light themes, following the phone's light or dark mode
  - text size and compact messages
  - 24-hour time
  - Return-to-send
  - haptics
- **Fog Client** (Settings → Fog Client), like Vencord in Discord's settings:
  - **Plugins:** 26 of Fog Client's plugins rebuilt for phones, each with an on/off switch and its own options. They include Message Logger, Silent Typing, Hide Typing Indicator, Double-Tap Actions, Jump to Present, Keyword Highlight, Jumbo Emoji, Mention Pills, Full Timestamps, Case Changer, Caps-Lock Guard, Clear URLs, Text Replace, Streamer Mode, Click to Reveal Images, Text-Only Mode, Pause GIFs, Accent Color, Square Avatars, Rounded Images, Extra Dim, Chat Background and Reduce Motion.
  - **Themes:** Fog Client's 26 themes, converted from its CSS.
- **Demo mode** lets you try everything with pretend data.

## Run it from source

```sh
npm install
npx expo start      # scan the QR code with the Expo Go app
```

## Signing in

**Sign in** opens flackle.com itself inside the app. The app never stores your password. It keeps only the session Flackle gives you, in the phone's Keychain or Keystore.

If you switch to your authenticator app for a code, sign-in picks up where you left off, even if the phone closed the app in the meantime. Copy the code, come back and tap **Paste code** to fill it in.

## Feature setup (once, after signing in)

Text messaging follows Flackle's known protocol. Reactions, uploads and voice start with sensible defaults. GIFs use Flackle's GIF search once the app has seen it. Open **You → Set up reactions, uploads, GIFs & voice** and, on flackle.com inside the app:

1. React to a message.
2. Remove that reaction.
3. Send a picture.
4. Search for a GIF.
5. Join a voice channel, then leave it.

The app records only field names and kinds, never message text, and then uses Flackle's exact requests. **You → Diagnostics** shows the connection status and what was learned. Its **Copy report** button copies them without secrets.

## How voice works

Flackle's own voice engine runs in an invisible copy of flackle.com/app, signed in with your session. The app starts and ends calls through the web app's own voice controls. The controls you see are native:

- **Mute and deafen** switch the real microphone and speaker audio on or off.
- **"Connected"** comes from the call connection itself.
- **If joining can't find the channel,** tap **Page** on the call screen and join there yourself.

On iPhone a call may pause when the app goes to the background.

## Project layout

```
src/app/                    screens (Expo Router)
src/components/             chat, composer, emoji picker, voice, banners, lists
src/lib/flackle/            endpoints, session, learned protocol, REST, socket, converters
src/lib/voice*.ts           call state + the bridge inside Flackle's page
src/lib/notify.ts           banners, notifications, push registration
src/lib/keepAlive.ts        Android background connection (with modules/keep-alive)
scripts/smoke-android.sh    the emulator launch test used by the build
```

`npm run typecheck` checks types. `npx expo export -p android -p ios` confirms both platforms bundle.
