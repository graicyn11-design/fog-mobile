// Sign in on flackle.com in an in-app browser, the way apps do "Sign in with …". The page is
// Flackle's own; the app only watches how the signed-in web app talks to its API (see session.ts).

import { Stack, useRouter } from "expo-router";
import { useRef, useState } from "react";
import { ActivityIndicator, Alert, Platform, Pressable, Text, View } from "react-native";
import WebView, { type WebViewMessageEvent } from "react-native-webview";

import { EmptyState } from "../components/ui";
import { useAuth } from "../lib/auth";
import { SIGN_IN_URL } from "../lib/flackle/endpoints";
import { useLearned } from "../lib/flackle/learned";
import { applyCapture, CAPTURE_SCRIPT, emptySession, looksSignedIn, type CaptureEvent, type Session } from "../lib/flackle/session";
import { useTheme } from "../lib/theme/useTheme";

const ONLY_FLACKLE = `if (/(^|\\.)flackle\\.com$/.test(location.hostname)) {${CAPTURE_SCRIPT}}; true;`;

export default function SignIn() {
  const t = useTheme();
  const router = useRouter();
  const signIn = useAuth((s) => s.signIn);
  const session = useRef<Session>(emptySession());
  const [href, setHref] = useState(SIGN_IN_URL);
  const [ready, setReady] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const onMessage = (e: WebViewMessageEvent) => {
    let msg: { appCapture?: number } & CaptureEvent;
    try {
      msg = JSON.parse(e.nativeEvent.data);
    } catch {
      return;
    }
    if (msg?.appCapture !== 1) return;
    useLearned.getState().apply(msg);
    session.current = applyCapture(session.current, msg);
    const url = msg.kind === "storage" ? msg.data.href : href;
    if (msg.kind === "storage") setHref(url);
    setReady(looksSignedIn(session.current, url));
  };

  const finish = async () => {
    if (!ready) {
      const go = await new Promise<boolean>((res) =>
        Alert.alert("Finish signing in?", "Flackle hasn't loaded your chats yet. If you're signed in, you can continue anyway.", [
          { text: "Keep waiting", style: "cancel", onPress: () => res(false) },
          { text: "Continue", onPress: () => res(true) },
        ])
      );
      if (!go) return;
    }
    setSaving(true);
    await signIn({ ...session.current, capturedAt: Date.now() });
    router.dismissAll();
    router.replace("/(tabs)");
  };

  if (Platform.OS === "web") {
    return <EmptyState icon="phone-portrait-outline" title="Open the app on your phone to sign in" body="The in-app sign-in uses the phone's browser engine." />;
  }

  return (
    <View style={{ flex: 1, backgroundColor: t.c.bg }}>
      <Stack.Screen
        options={{
          headerRight: () => (
            <Pressable onPress={finish} disabled={saving} hitSlop={10} accessibilityRole="button">
              {saving ? (
                <ActivityIndicator color={t.c.accent} />
              ) : (
                <Text style={{ color: ready ? t.c.accent : t.c.textMuted, fontSize: t.f(16), fontWeight: "700" }}>{ready ? "Continue" : "Done"}</Text>
              )}
            </Pressable>
          ),
        }}
      />
      <View style={{ flexDirection: "row", alignItems: "center", gap: t.s(8), paddingHorizontal: t.s(14), paddingVertical: t.s(8), backgroundColor: t.c.surface, borderBottomWidth: 1, borderBottomColor: t.c.border }}>
        <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: ready ? t.c.success : t.c.warning }} />
        <Text style={{ flex: 1, color: t.c.textMuted, fontSize: t.f(13) }} numberOfLines={1}>
          {ready ? "Signed in. Tap Continue." : "Sign in to Flackle as usual."}
        </Text>
        {loading ? <ActivityIndicator size="small" color={t.c.textMuted} /> : null}
      </View>
      <WebView
        source={{ uri: SIGN_IN_URL }}
        injectedJavaScriptBeforeContentLoaded={ONLY_FLACKLE}
        injectedJavaScriptBeforeContentLoadedForMainFrameOnly
        onMessage={onMessage}
        onLoadStart={() => setLoading(true)}
        onLoadEnd={() => setLoading(false)}
        onNavigationStateChange={(n) => setHref(n.url)}
        sharedCookiesEnabled
        thirdPartyCookiesEnabled
        domStorageEnabled
        javaScriptEnabled
        setSupportMultipleWindows={false}
        style={{ flex: 1, backgroundColor: t.c.bg }}
      />
    </View>
  );
}
