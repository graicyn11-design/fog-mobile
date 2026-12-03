// Sign in on flackle.com in an in-app browser, the way apps do "Sign in with …". The page is
// Flackle's own; the app only watches how the signed-in web app talks to its API (see session.ts).
//
// Built to survive leaving for an authenticator app: progress is saved as you go (a restart comes
// back here, on the same page), a stopped page process is reloaded instead of crashing, and
// "Paste code" fills the code box from the clipboard.

import * as Clipboard from "expo-clipboard";
import { Stack, useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Alert, Platform, Pressable, Text, View } from "react-native";
import WebView, { type WebViewMessageEvent } from "react-native-webview";

import { EmptyState, Icon } from "../components/ui";
import { useAuth } from "../lib/auth";
import { SIGN_IN_URL } from "../lib/flackle/endpoints";
import { useLearned } from "../lib/flackle/learned";
import {
  applyCapture,
  CAPTURE_SCRIPT,
  clearPendingSignIn,
  emptySession,
  fillCodeScript,
  loadPendingSignIn,
  looksSignedIn,
  savePendingSignIn,
  type CaptureEvent,
  type Session,
} from "../lib/flackle/session";
import { useTheme } from "../lib/theme/useTheme";
import { toast } from "../lib/toast";

const ONLY_FLACKLE = `if (/(^|\\.)flackle\\.com$/.test(location.hostname)) {${CAPTURE_SCRIPT}}; true;`;

/** Pulls a code out of what was copied: 4-10 digits, or a short backup code. */
function codeFrom(text: string): string | null {
  const t = text.trim();
  const digits = t.replace(/[\s-]/g, "").match(/^\d{4,10}$/) ?? t.match(/\b\d{6,8}\b/);
  if (digits) return digits[0];
  return /^[A-Za-z0-9-]{4,32}$/.test(t) ? t : null;
}

export default function SignIn() {
  const t = useTheme();
  const router = useRouter();
  const signIn = useAuth((s) => s.signIn);
  const session = useRef<Session>(emptySession());
  const href = useRef(SIGN_IN_URL);
  const finished = useRef(false);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // react-native-webview types it as a plain function component, so React 19's types don't list
  // `ref`; it is still forwarded at runtime. Typed to the one method used.
  const web = useRef<{ injectJavaScript(js: string): void }>(null);
  const [startUrl, setStartUrl] = useState<string | null>(null);
  const [webKey, setWebKey] = useState(0);
  const [ready, setReady] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  // Continue a sign-in that was interrupted (for example, the phone closed the app while you were
  // in your authenticator).
  useEffect(() => {
    loadPendingSignIn().then((p) => {
      if (p) {
        session.current = p.session;
        href.current = p.href || SIGN_IN_URL;
        setReady(looksSignedIn(p.session, href.current));
      }
      setStartUrl(/^https:\/\/([\w-]+\.)*flackle\.com\//.test(href.current) ? href.current : SIGN_IN_URL);
    });
    return () => {
      if (saveTimer.current) clearTimeout(saveTimer.current);
      // Left the screen on purpose: forget the half-finished sign-in.
      if (!finished.current) clearPendingSignIn();
    };
  }, []);

  const persist = () => {
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => savePendingSignIn({ session: session.current, href: href.current }).catch(() => {}), 400);
  };

  const onMessage = (e: WebViewMessageEvent) => {
    let msg: ({ appCapture?: number } & CaptureEvent) | { appOtp: number; filled: number };
    try {
      msg = JSON.parse(e.nativeEvent.data);
    } catch {
      return;
    }
    if ("appOtp" in msg) {
      toast(msg.filled ? "Code pasted" : "Tap the code box first, then Paste code");
      return;
    }
    if (msg?.appCapture !== 1) return;
    useLearned.getState().apply(msg);
    session.current = applyCapture(session.current, msg);
    if (msg.kind === "storage") href.current = msg.data.href;
    setReady(looksSignedIn(session.current, href.current));
    persist();
  };

  const pasteCode = async () => {
    const text = await Clipboard.getStringAsync().catch(() => "");
    const code = codeFrom(text || "");
    if (!code) return toast("Copy the code from your authenticator first");
    web.current?.injectJavaScript(fillCodeScript(code));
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
    finished.current = true;
    await signIn({ ...session.current, capturedAt: Date.now() });
    await clearPendingSignIn();
    router.dismissAll();
    router.replace("/(tabs)");
  };

  // The system can stop the page's process while you're in another app: reload where you were.
  const recover = () => {
    setStartUrl(href.current);
    setWebKey((k) => k + 1);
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
      <View style={{ flexDirection: "row", alignItems: "center", gap: t.s(8), paddingHorizontal: t.s(14), paddingVertical: t.s(6), backgroundColor: t.c.surface, borderBottomWidth: 1, borderBottomColor: t.c.border }}>
        <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: ready ? t.c.success : t.c.warning }} />
        <Text style={{ flex: 1, color: t.c.textMuted, fontSize: t.f(13) }} numberOfLines={1}>
          {ready ? "Signed in. Tap Continue." : "Sign in to Flackle as usual."}
        </Text>
        {loading ? <ActivityIndicator size="small" color={t.c.textMuted} /> : null}
        <Pressable
          onPress={pasteCode}
          accessibilityRole="button"
          accessibilityLabel="Paste code from clipboard"
          style={({ pressed }) => ({
            flexDirection: "row", alignItems: "center", gap: t.s(5), paddingHorizontal: t.s(10), paddingVertical: t.s(6),
            borderRadius: t.s(14), backgroundColor: pressed ? t.c.border : t.c.surfaceAlt,
          })}
        >
          <Icon name="clipboard-outline" size={15} color={t.c.text} />
          <Text style={{ color: t.c.text, fontSize: t.f(12.5), fontWeight: "700" }}>Paste code</Text>
        </Pressable>
      </View>
      {startUrl ? (
        <WebView
          key={webKey}
          {...({ ref: web } as object)}
          source={{ uri: startUrl }}
          injectedJavaScriptBeforeContentLoaded={ONLY_FLACKLE}
          injectedJavaScriptBeforeContentLoadedForMainFrameOnly
          onMessage={onMessage}
          onLoadStart={() => setLoading(true)}
          onLoadEnd={() => setLoading(false)}
          onNavigationStateChange={(n) => {
            href.current = n.url;
            persist();
          }}
          onRenderProcessGone={recover}
          onContentProcessDidTerminate={recover}
          sharedCookiesEnabled
          thirdPartyCookiesEnabled
          domStorageEnabled
          javaScriptEnabled
          setSupportMultipleWindows={false}
          style={{ flex: 1, backgroundColor: t.c.bg }}
        />
      ) : null}
    </View>
  );
}
