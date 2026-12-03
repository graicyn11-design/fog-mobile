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
  - live messages use Flackle's own socket, opened the same way flackle.com/app opens it (a one-time ticket from your session). If that can't connect within 25 seconds, the app falls back to Flackle's web app running out of sight. **You → Diagnostics** shows which one is in use.
- **GIFs:** the smiley button in the message box opens Emoji and GIFs tabs with GIF search. GIF links in messages play inline.
- **Photos and files:** send from your library, the camera or Files, with a preview first and upload progress.
- **Reactions:** quick reactions on long press, a full emoji picker, and tap a reaction to add or remove yours.
- **Voice channels:** see who's in each one and join with one tap. Mute, deafen and leave controls, speaking rings, and an in-call bar on every screen.
- **Notifications:**
  - banners while the app is open
  - system notifications in the background
  - a background check while it's closed
  - real push once Flackle's server supports it (`docs/PUSH.md`)
- **Settings:**
  - dark, black and light themes, following the phone's light or dark mode
  - text size and compact messages
  - 24-hour time
  - Return-to-send
  - haptics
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

Flackle's own voice engine runs in an invisible web view signed in with your session. The controls you see are native:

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
scripts/smoke-android.sh    the emulator launch test used by the build
```

`npm run typecheck` checks types. `npx expo export -p android -p ios` confirms both platforms bundle.
