# Push notifications: what Flackle's server needs

The app can already notify you in three ways:

- With a banner while the app is open.
- With a system notification while it's in the background and still connected.
- Through a background check every 15 minutes or so while it's closed. The phone decides the exact timing.

For instant notifications while the app is fully closed, Flackle's server has to send them. That takes two small additions on Flackle's side.

## 1. Accept device tokens

The app sends this right after sign-in, using the user's normal session:

```
POST /api/push/register
Content-Type: application/json

{ "token": "ExponentPushToken[xxxxxxxx]", "platform": "ios" | "android", "provider": "expo", "app": "flackle-mobile" }
```

- Store the token against the signed-in user, since one user can have several devices.
- Reply `200` or `204`.
- If you choose a different path, tell the app's developers. The app also tries `/api/push/subscribe`, `/api/devices`, `/api/notifications/devices` and `/api/users/me/devices`.
- Optional: `DELETE /api/push/register` with the same body when the user signs out.

## 2. Send a push when someone gets a DM or a mention

When a message is created, notify the recipients who should hear about it. That's everyone in a DM, and anyone mentioned in a server channel. Use Expo's push service, which forwards to Apple and Google, so no Apple or Firebase keys are needed for a basic setup:

```js
// Node 18+. Call after saving a message.
async function pushToUsers(tokens, { title, body, scope }) {
  const messages = tokens.map((to) => ({
    to,
    title,                 // e.g. "Marlowe" or "Marlowe · #general · Night Owls"
    body,                  // message text, or "📷 Photo"
    data: { scope },       // "d:<conversationId>" or "c:<serverId>:<channelId>" (the app opens that chat)
    sound: "default",
    channelId: "messages", // Android notification channel the app creates
    priority: "high",
  }));
  for (let i = 0; i < messages.length; i += 100) {
    const res = await fetch("https://exp.host/--/api/v2/push/send", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(messages.slice(i, i + 100)),
    });
    const { data } = await res.json();
    // Remove tokens Expo reports as DeviceNotRegistered.
    data?.forEach((r, j) => r.status === "error" && r.details?.error === "DeviceNotRegistered" && forgetToken(messages[i + j].to));
  }
}
```

The `data.scope` format matters: when the notification is tapped, the app opens the chat it names. Check the current request limits and receipt handling in Expo's push notification docs before going live.

## On the app side

Push needs a full app build, not Expo Go, plus an Expo project ID:

```sh
npx eas-cli@latest init      # writes the project id into app.json
npx eas-cli@latest build -p android --profile preview
```

After signing in, **You → Diagnostics → Notifications** shows whether the token was registered.
