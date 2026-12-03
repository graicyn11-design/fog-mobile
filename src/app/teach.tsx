// Feature setup: do a few things once on flackle.com, and the app learns exactly which requests Flackle
// uses for them (reactions, uploads, voice). Only field names and kinds are recorded.

import { Stack, useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { Platform, Pressable, ScrollView, Text, View } from "react-native";
import WebView, { type WebViewMessageEvent } from "react-native-webview";

import { EmptyState, Icon } from "../components/ui";
import { SIGN_IN_URL } from "../lib/flackle/endpoints";
import { useLearned } from "../lib/flackle/learned";
import { CAPTURE_SCRIPT, type CaptureEvent } from "../lib/flackle/session";
import { useTheme } from "../lib/theme/useTheme";

const ONLY_FLACKLE = `if (/(^|\\.)flackle\\.com$/.test(location.hostname)) {${CAPTURE_SCRIPT}}; true;`;

function useSteps() {
  const frames = useLearned((s) => s.frames);
  const calls = useLearned((s) => s.calls);
  const voicePage = useLearned((s) => s.voicePage);
  const gifs = useLearned((s) => s.gifs);
  const rtcSeen = useLearned((s) => s.rtcSeen);
  const out = frames.filter((f) => f.dir === "out");
  const remove = (t: string) => /remove|delete|unreact|clear|undo/i.test(t);
  const react = out.some((f) => /react/i.test(f.type) && !remove(f.type)) || calls.some((c) => /react/i.test(c.path) && c.method !== "DELETE");
  const unreact = out.some((f) => /react/i.test(f.type) && remove(f.type)) || calls.some((c) => /react/i.test(c.path) && c.method === "DELETE");
  const upload = calls.some((c) => /multipart/i.test(c.contentType ?? "") || c.body?.__form || /upload|attach|file|media/i.test(c.path));
  return [
    { done: react, title: "React to any message", note: "Add an emoji reaction." },
    { done: unreact, title: "Remove that reaction", note: "Tap the same reaction again." },
    { done: upload, title: "Send a picture", note: "Any small image, in any chat." },
    { done: gifs.some((g) => g.kind === "search"), title: "Search for a GIF", note: "Open the GIF picker and search for anything." },
    { done: !!voicePage, partial: rtcSeen && !voicePage, title: "Join a voice channel, then leave", note: "Wait until it says you're connected." },
  ];
}

export default function Teach() {
  const t = useTheme();
  const router = useRouter();
  const apply = useLearned((s) => s.apply);
  const load = useLearned((s) => s.load);
  const steps = useSteps();
  const doneCount = steps.filter((s) => s.done).length;
  const [webKey, setWebKey] = useState(0);

  useEffect(() => {
    load();
  }, [load]);

  const onMessage = (e: WebViewMessageEvent) => {
    try {
      const msg = JSON.parse(e.nativeEvent.data) as { appCapture?: number } & CaptureEvent;
      if (msg?.appCapture === 1) apply(msg);
    } catch {}
  };

  if (Platform.OS === "web") return <EmptyState icon="phone-portrait-outline" title="Open the app on your phone to set this up" />;

  return (
    <View style={{ flex: 1, backgroundColor: t.c.bg }}>
      <Stack.Screen
        options={{
          headerRight: () => (
            <Pressable onPress={() => router.back()} hitSlop={10}>
              <Text style={{ color: t.c.accent, fontSize: t.f(16), fontWeight: "700" }}>Done</Text>
            </Pressable>
          ),
        }}
      />
      <View style={{ backgroundColor: t.c.surface, borderBottomWidth: 1, borderBottomColor: t.c.border, maxHeight: t.height * 0.34 }}>
        <ScrollView contentContainerStyle={{ padding: t.s(12), gap: t.s(6) }}>
          <Text style={{ color: t.c.textMuted, fontSize: t.f(12.5), lineHeight: t.f(17) }}>
            Do these once on Flackle below. The app records which requests Flackle makes (field names only, never what you write) so it can do the same natively. {doneCount}/{steps.length} done.
          </Text>
          {steps.map((s) => (
            <View key={s.title} style={{ flexDirection: "row", alignItems: "center", gap: t.s(10) }}>
              <Icon name={s.done ? "checkmark-circle" : s.partial ? "ellipsis-horizontal-circle" : "ellipse-outline"} size={20} color={s.done ? t.c.success : s.partial ? t.c.warning : t.c.textFaint} />
              <View style={{ flex: 1 }}>
                <Text style={{ color: s.done ? t.c.textMuted : t.c.text, fontSize: t.f(14.5), fontWeight: "600", textDecorationLine: s.done ? "line-through" : "none" }}>{s.title}</Text>
                <Text style={{ color: t.c.textFaint, fontSize: t.f(12) }}>{s.note}</Text>
              </View>
            </View>
          ))}
        </ScrollView>
      </View>
      <WebView
        source={{ uri: SIGN_IN_URL }}
        injectedJavaScriptBeforeContentLoaded={ONLY_FLACKLE}
        injectedJavaScriptBeforeContentLoadedForMainFrameOnly
        onMessage={onMessage}
        key={webKey}
        onRenderProcessGone={() => setWebKey((k) => k + 1)}
        onContentProcessDidTerminate={() => setWebKey((k) => k + 1)}
        sharedCookiesEnabled
        thirdPartyCookiesEnabled
        domStorageEnabled
        javaScriptEnabled
        allowsInlineMediaPlayback
        mediaPlaybackRequiresUserAction={false}
        mediaCapturePermissionGrantType="grantIfSameHostElsePrompt"
        setSupportMultipleWindows={false}
        style={{ flex: 1, backgroundColor: t.c.bg }}
      />
    </View>
  );
}
