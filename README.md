# Fog: a mobile client for Flackle

A native iPhone and Android app for Flackle, from the Fog Client team. It's built with React Native (Expo SDK 58). Every screen uses real native components: lists, gestures, keyboard handling, haptics, bottom sheets and secure storage. It is not a website in a wrapper. Layouts scale with the screen. Small phones shrink slightly and large phones grow slightly. Tablets and phones in landscape (720pt and wider) show the list and the chat side by side.

## What's in it

- **Chat**
  - Servers, channels, DMs and group DMs, with live messages.
  - Replies, edits, deletes, typing indicators, unread badges, and copying text or IDs.
- **Photos and files:** send from your library, the camera, or Files. You get a preview before sending, upload progress on the message, and **Try again** if it fails.
- **Reactions:** tap a reaction to add or remove yours. A long press gives quick reactions and a full emoji picker that remembers your recent picks.
- **Voice channels:** see who's in each channel and join with one tap. Native mute, deafen and leave controls, speaking rings, and an in-call bar on every screen. See [How voice works](#how-voice-works).
- **Notifications:**
  - banners while Fog is open
  - system notifications while it's in the background
  - a background check while it's closed
  - real push once Flackle's server supports it (`docs/PUSH.md`)

  You choose all, mentions only, or no notifications for server messages, and whether message text is shown.
- **Fog plugins, built in:**
  - Message Logger (keeps deleted messages, shows edit history, with a log you can search)
  - Silent Typing and Hide Typing
  - Clear URLs
  - Compact Mode and 24-hour time
  - Blur Images
  - Confirm Destructive Clicks
  - Jumbo Emoji
  - nine themes
- **Demo mode** lets you try every feature, including voice, with pretend data.

## Try it on your phone (no build needed)

1. Install **Expo Go** from the App Store or Google Play.
2. On your computer (Node 20 or newer):
   ```sh
   npm install
   npx expo start
   ```
3. Scan the QR code. On iPhone use the Camera app; on Android use Expo Go. Phone and computer must be on the same Wi-Fi, or run `npx expo start --tunnel`.
4. Tap **Try the demo**, or **Sign in with Flackle**.

Everything works in Expo Go except real push notifications and voice continuing while Fog is in the background. Both need a full build.

## Make an installable app

Uses Expo's cloud builds, so you don't need Android Studio or Xcode. You need a free Expo account.

```sh
npx eas-cli@latest login
npx eas-cli@latest init                                  # one time: links the project (needed for push)
npx eas-cli@latest build -p android --profile preview   # gives you an .apk link to install
npx eas-cli@latest build -p ios                         # needs an Apple Developer account
```

## How signing in works

Tapping **Sign in with Flackle** opens flackle.com itself in an in-app browser, the same way "Sign in with Google" works in other apps. Fog never reads the password field. It keeps only the session Flackle gives you, in the phone's Keychain or Keystore.

## Teach Fog (do this once after signing in)

Fog Client's code confirmed how Flackle handles text messages. It doesn't show how Flackle does reactions, uploads or voice. Until Fog learns them, it uses sensible defaults in Flackle's naming style.

To make them exact, go to **You → Teach Fog** and do four things once on flackle.com inside the app:

1. React to a message.
2. Remove that reaction.
3. Send a picture.
4. Join a voice channel, then leave it.

A checklist ticks off as Fog sees each one. Fog records only field names and kinds, never message text or names. **You → Diagnostics** shows what was learned and can copy a report with no secrets in it to share.

## How voice works

Fog runs **Flackle's own voice engine** in an invisible web view that's signed in with your session. The calling, audio and voice servers are all Flackle's. The controls you see are Fog's native ones:

- **Mute and deafen** switch the actual microphone and speaker audio on or off. This works whatever Flackle's page looks like. Other people may not see a muted icon next to you.
- **"Connected"** comes from the call connection itself.
- **Joining** opens the voice channel on Flackle's page, by its address if Teach Fog learned it, or otherwise by finding the channel's name. If that ever fails, tap **Page** on the call screen to see Flackle's page and tap join yourself. Fog's controls keep working either way.
- **Who's in a channel** comes from Flackle's voice events, so people show up under voice channels in the list.

Limits: on iPhone, a call can pause when Fog goes to the background (a full build keeps audio running better than Expo Go). Screen share and video aren't shown.

## Making Flackle's endpoints exact

- **Confirmed from Fog Client** (see `docs/PROTOCOL.md`): the socket, the text-message frames, message history, and message shapes.
- **Discovered automatically:** the lists of servers, channels, DMs and your profile.
- **Learned with Teach Fog:** reactions, uploads and voice.

If something doesn't load, open **You → Diagnostics → Copy report**. Most fixes are one line in `src/lib/flackle/endpoints.ts` or `normalize.ts`.

## Project layout

```
src/app/                    screens (Expo Router)
  (tabs)/                   Servers, Messages, You
  channel/…, dm/[id]        chats
  voice/[serverId]/[id]     call screen
  sign-in.tsx, teach.tsx    in-app Flackle sign-in and Teach Fog
  diagnostics.tsx           connection, endpoints, learned protocol, notifications
src/components/             ChatView, MessageRow, Composer, EmojiPicker, Voice, Banner, lists, sheet
src/lib/flackle/            endpoints, session capture, learned protocol, REST, socket, converters
src/lib/voice*.ts           call state + the bridge that runs inside Flackle's page
src/lib/notify.ts           banners, system notifications, push registration
src/lib/backgroundCheck.ts  closed-app DM check
src/lib/demo/               demo-mode backend
src/lib/store.ts            chat state: sends, uploads, acks, reactions, edits, deletes, typing, logger
```

`npm run typecheck` checks types. `npx expo export -p android -p ios` confirms both platforms bundle.
