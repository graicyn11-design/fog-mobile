// Voice UI: the hidden host that runs Flackle's own voice engine, the in-call bar, and the call
// screen's participant tiles and controls.

import { useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { Platform, Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import WebView, { type WebViewMessageEvent } from "react-native-webview";

import { useChat } from "../lib/store";
import { useTheme } from "../lib/theme/useTheme";
import { useVoice, type VoiceParticipant } from "../lib/voice";
import { VOICE_BRIDGE } from "../lib/voiceBridge";
import { Avatar, Icon, type IconName } from "./ui";

const ONLY_FLACKLE = `if (/(^|\\.)flackle\\.com$/.test(location.hostname)) {${VOICE_BRIDGE}}; true;`;

/**
 * Mounted once at the root. While a live call is active it keeps Flackle's page loaded in a tiny,
 * invisible web view (its audio still plays). "Show Flackle's page" expands it so you can tap
 * things yourself if the automatic join can't find the channel.
 */
export function VoiceHost() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const status = useVoice((s) => s.status);
  const demo = useVoice((s) => s.demo);
  const pageUrl = useVoice((s) => s.pageUrl);
  const session = useVoice((s) => s.session);
  const showPage = useVoice((s) => s.showPage);
  const setShowPage = useVoice((s) => s.setShowPage);
  const command = useVoice((s) => s.command);
  const onBridge = useVoice((s) => s.onBridge);
  // react-native-webview types it as a plain function component, so React 19's types don't list
  // `ref`; it is still forwarded at runtime. Typed to the one method used.
  const web = useRef<{ injectJavaScript(js: string): void }>(null);
  const [crashes, setCrashes] = useState(0);

  useEffect(() => {
    if (command) web.current?.injectJavaScript(command.js);
  }, [command]);

  if (status === "idle" || demo || Platform.OS === "web") return null;

  // The system can stop the page's process while you're in another app: reload instead of crashing.
  const recover = () => setCrashes((n) => n + 1);

  const onMessage = (e: WebViewMessageEvent) => {
    try {
      const m = JSON.parse(e.nativeEvent.data);
      if (m?.appVoice === 1) onBridge(m.type, m.data);
    } catch {}
  };

  return (
    <View
      pointerEvents={showPage ? "auto" : "none"}
      style={
        showPage
          ? { position: "absolute", left: 0, right: 0, top: 0, bottom: 0, backgroundColor: t.c.bg, paddingTop: insets.top, zIndex: 50 }
          : { position: "absolute", width: 2, height: 2, left: 0, bottom: 0, opacity: 0.01 }
      }
    >
      {showPage ? (
        <View style={{ flexDirection: "row", alignItems: "center", gap: t.s(10), paddingHorizontal: t.s(14), paddingVertical: t.s(10), backgroundColor: t.c.surface }}>
          <Text style={{ flex: 1, color: t.c.text, fontSize: t.f(15), fontWeight: "700" }}>Call video</Text>
          <Pressable onPress={() => setShowPage(false)} hitSlop={10} accessibilityLabel="Hide Flackle's page">
            <Text style={{ color: t.c.accent, fontSize: t.f(15), fontWeight: "700" }}>Hide</Text>
          </Pressable>
        </View>
      ) : null}
      <WebView
        {...({ ref: web } as object)}
        source={{ uri: pageUrl }}
        injectedJavaScriptBeforeContentLoaded={ONLY_FLACKLE}
        injectedJavaScriptBeforeContentLoadedForMainFrameOnly
        onMessage={onMessage}
        onRenderProcessGone={recover}
        onContentProcessDidTerminate={recover}
        key={`${session}-${crashes}`}
        sharedCookiesEnabled
        thirdPartyCookiesEnabled
        domStorageEnabled
        javaScriptEnabled
        allowsInlineMediaPlayback
        mediaPlaybackRequiresUserAction={false}
        mediaCapturePermissionGrantType="grant"
        // Screen sharing reads its frames from this phone (127.0.0.1); allow that from the page.
        mixedContentMode="always"
        setSupportMultipleWindows={false}
        androidLayerType="hardware"
        style={{ flex: 1, backgroundColor: t.c.bg }}
      />
    </View>
  );
}

function useElapsed(startedAt?: number) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!startedAt) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [startedAt]);
  if (!startedAt) return "";
  const s = Math.max(0, Math.floor((now - startedAt) / 1000));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  return `${h ? `${h}:` : ""}${h ? String(m).padStart(2, "0") : m}:${String(sec).padStart(2, "0")}`;
}

/** Slim bar shown at the top of screens while you're in (or joining) a call. */
export function VoiceBar() {
  const t = useTheme();
  const router = useRouter();
  const status = useVoice((s) => s.status);
  const channelName = useVoice((s) => s.channelName);
  const serverId = useVoice((s) => s.serverId);
  const channelId = useVoice((s) => s.channelId);
  const kind = useVoice((s) => s.kind);
  const muted = useVoice((s) => s.muted);
  const startedAt = useVoice((s) => s.startedAt);
  const toggleMute = useVoice((s) => s.toggleMute);
  const leave = useVoice((s) => s.leave);
  const elapsed = useElapsed(startedAt);
  if (status === "idle") return null;
  const color = status === "connected" ? t.c.success : status === "failed" ? t.c.danger : t.c.warning;
  const label = status === "connected" ? elapsed : status === "failed" ? "Couldn't connect" : status === "leaving" ? "Leaving…" : "Connecting…";
  return (
    <Pressable
      onPress={() => channelId && router.push({ pathname: "/voice/[serverId]/[channelId]", params: { serverId: kind === "dm" ? "dm" : serverId ?? "", channelId } })}
      accessibilityLabel={`Voice call in ${channelName}. Open call`}
      style={{ flexDirection: "row", alignItems: "center", gap: t.s(10), paddingHorizontal: t.s(14), paddingVertical: t.s(8), backgroundColor: t.c.surfaceAlt, borderBottomWidth: 1, borderBottomColor: t.c.border }}
    >
      <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: color }} />
      <Icon name="volume-high" size={16} color={color} />
      <View style={{ flex: 1 }}>
        <Text style={{ color: t.c.text, fontSize: t.f(13.5), fontWeight: "700" }} numberOfLines={1}>
          {channelName}
        </Text>
        <Text style={{ color, fontSize: t.f(11.5), fontWeight: "600" }}>{label}</Text>
      </View>
      <Pressable onPress={toggleMute} hitSlop={8} accessibilityLabel={muted ? "Unmute" : "Mute"} style={{ padding: t.s(6) }}>
        <Icon name={muted ? "mic-off" : "mic"} size={20} color={muted ? t.c.danger : t.c.text} />
      </Pressable>
      <Pressable onPress={leave} hitSlop={8} accessibilityLabel="Leave call" style={{ padding: t.s(6), backgroundColor: t.c.danger, borderRadius: t.s(16) }}>
        <Icon name="call" size={16} color="#fff" style={{ transform: [{ rotate: "135deg" }] }} />
      </Pressable>
    </Pressable>
  );
}

export function ParticipantTile({ p, size, onLongPress }: { p: VoiceParticipant; size: number; onLongPress?: () => void }) {
  const t = useTheme();
  return (
    <Pressable onLongPress={onLongPress} onPress={onLongPress} delayLongPress={300} disabled={!onLongPress} accessibilityHint={onLongPress ? "Opens options for this person" : undefined} style={{ width: size, alignItems: "center", gap: t.s(8) }}>
      <View style={{ padding: 3, borderRadius: 999, borderWidth: 3, borderColor: p.speaking ? t.c.success : "transparent" }}>
        <Avatar name={p.name} url={p.avatarUrl} size={Math.min(84, size * 0.62) / (t.s(1) || 1)} />
        {p.muted || p.deafened ? (
          <View style={{ position: "absolute", right: -2, bottom: -2, backgroundColor: t.c.danger, borderRadius: 12, padding: 4, borderWidth: 2, borderColor: t.c.bg }}>
            <Icon name={p.deafened ? "volume-mute" : "mic-off"} size={12} color="#fff" />
          </View>
        ) : null}
      </View>
      <Text style={{ color: t.c.text, fontSize: t.f(13.5), fontWeight: "600" }} numberOfLines={1}>
        {p.name}
      </Text>
      {/* Camera or screen share on: tap to watch it in Flackle's call view. */}
      {p.video || p.sharing ? (
        <Pressable
          onPress={() => useVoice.getState().watchVideo(p.sharing ? p.id : undefined)}
          accessibilityRole="button"
          accessibilityLabel={p.sharing ? `Watch ${p.name}'s screen` : `See ${p.name}'s camera`}
          style={{ flexDirection: "row", alignItems: "center", gap: t.s(4), paddingHorizontal: t.s(8), paddingVertical: t.s(3), borderRadius: t.s(10), backgroundColor: t.c.danger }}
        >
          <Icon name={p.sharing ? "desktop-outline" : "videocam"} size={12} color="#fff" />
          <Text style={{ color: "#fff", fontSize: t.f(11), fontWeight: "800" }}>{p.sharing ? "LIVE" : "VIDEO"}</Text>
        </Pressable>
      ) : null}
    </Pressable>
  );
}

export function CallButton({ icon, label, onPress, active, danger }: { icon: IconName; label: string; onPress: () => void; active?: boolean; danger?: boolean }) {
  const t = useTheme();
  const bg = danger ? t.c.danger : active ? t.c.text : t.c.surfaceAlt;
  const fg = danger ? "#fff" : active ? t.c.bg : t.c.text;
  return (
    <View style={{ alignItems: "center", gap: t.s(6) }}>
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ selected: !!active }}
        style={({ pressed }) => ({ width: t.s(56), height: t.s(56), borderRadius: t.s(28), backgroundColor: bg, alignItems: "center", justifyContent: "center", opacity: pressed ? 0.8 : 1 })}
      >
        <Icon name={icon} size={26} color={fg} style={danger ? { transform: [{ rotate: "135deg" }] } : undefined} />
      </Pressable>
      <Text style={{ color: t.c.textMuted, fontSize: t.f(12) }}>{label}</Text>
    </View>
  );
}

export function useMe() {
  return useChat((s) => s.me);
}

/**
 * Someone is calling you in a DM: a card at the top of every screen with Decline and Answer.
 * It goes away on its own when the caller hangs up or the ring times out.
 */
export function IncomingCallCard() {
  const t = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const incoming = useVoice((s) => s.incoming);
  const answer = useVoice((s) => s.answer);
  const decline = useVoice((s) => s.decline);
  if (!incoming) return null;
  const take = () => {
    const id = incoming.conversationId;
    answer();
    router.push({ pathname: "/voice/[serverId]/[channelId]", params: { serverId: "dm", channelId: id } });
  };
  return (
    <View
      style={{
        position: "absolute", left: t.s(10), right: t.s(10), top: insets.top + t.s(8), zIndex: 60,
        flexDirection: "row", alignItems: "center", gap: t.s(12), padding: t.s(12), borderRadius: t.s(18),
        backgroundColor: t.c.surface, borderWidth: 1, borderColor: t.c.border,
        shadowColor: "#000", shadowOpacity: 0.35, shadowRadius: 16, shadowOffset: { width: 0, height: 6 }, elevation: 12,
      }}
      accessibilityLiveRegion="assertive"
    >
      <Avatar name={incoming.name} url={incoming.avatarUrl} size={44} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={{ color: t.c.text, fontSize: t.f(15.5), fontWeight: "800" }} numberOfLines={1}>
          {incoming.name}
        </Text>
        <Text style={{ color: t.c.success, fontSize: t.f(12.5), fontWeight: "600" }}>Incoming call…</Text>
      </View>
      <Pressable
        onPress={decline}
        accessibilityLabel={`Decline call from ${incoming.name}`}
        style={({ pressed }) => ({ width: t.s(46), height: t.s(46), borderRadius: t.s(23), backgroundColor: t.c.danger, alignItems: "center", justifyContent: "center", opacity: pressed ? 0.8 : 1 })}
      >
        <Icon name="call" size={22} color="#fff" style={{ transform: [{ rotate: "135deg" }] }} />
      </Pressable>
      <Pressable
        onPress={take}
        accessibilityLabel={`Answer call from ${incoming.name}`}
        style={({ pressed }) => ({ width: t.s(46), height: t.s(46), borderRadius: t.s(23), backgroundColor: t.c.success, alignItems: "center", justifyContent: "center", opacity: pressed ? 0.8 : 1 })}
      >
        <Icon name="call" size={22} color="#fff" />
      </Pressable>
    </View>
  );
}
