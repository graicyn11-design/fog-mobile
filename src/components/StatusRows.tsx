import { useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { Animated, Pressable, Text, View } from "react-native";

import { useAuth } from "../lib/auth";
import { useFog } from "../lib/fog";
import type { ScopeKey } from "../lib/flackle/types";
import { usePeople } from "../lib/members";
import { useChat } from "../lib/store";
import { useTheme } from "../lib/theme/useTheme";
import { Icon } from "./ui";

function Dots({ color }: { color: string }) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loop = Animated.loop(Animated.timing(v, { toValue: 3, duration: 1200, useNativeDriver: true }));
    loop.start();
    return () => loop.stop();
  }, [v]);
  return (
    <View style={{ flexDirection: "row", gap: 3, alignItems: "center" }}>
      {[0, 1, 2].map((i) => (
        <Animated.View
          key={i}
          style={{
            width: 5, height: 5, borderRadius: 3, backgroundColor: color,
            opacity: v.interpolate({ inputRange: [i, i + 0.5, i + 1, 3], outputRange: [0.3, 1, 0.3, 0.3], extrapolate: "clamp" }),
          }}
        />
      ))}
    </View>
  );
}

export function TypingRow({ scopeKey }: { scopeKey: ScopeKey }) {
  const t = useTheme();
  const typing = useChat((s) => s.typing[scopeKey]);
  const hidden = useFog((s) => !!s.enabled.hideTyping); // Fog Client: Hide Typing Indicator
  const anonymous = useFog((s) => !!s.enabled.privacy && s.options.privacy?.names !== false);
  const [now, setNow] = useState(Date.now());
  const profiles = usePeople((s) => s.profiles);
  const active = Object.entries(typing ?? {}).filter(([, u]) => u.until > now);
  // Names from profiles when the typing frame only had an id; custom indicators from either.
  const people = active.map(([id, u]) => ({
    name: u.name !== "Someone" ? u.name : profiles[id]?.displayName ?? u.name,
    text: u.text ?? profiles[id]?.typingText,
    emojis: u.emojis ?? profiles[id]?.typingEmojis,
  }));
  const names = people.map((p) => p.name);

  // Indicators expire on their own if a stop frame never comes.
  useEffect(() => {
    if (!names.length) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [names.length]);

  if (!names.length || hidden) return null;
  const who = anonymous ? names.map(() => "Someone") : names;
  // One person with a Flackle custom typing indicator: show their words and emoji instead.
  const solo = people.length === 1 && !anonymous ? people[0] : null;
  const label =
    solo?.text ? `${who[0]} ${solo.text}` : who.length === 1 ? `${who[0]} is typing` : who.length === 2 ? `${who[0]} and ${who[1]} are typing` : "Several people are typing";
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: t.s(8), paddingHorizontal: t.s(16), paddingVertical: t.s(4), backgroundColor: t.c.bg }}>
      {solo?.emojis?.length ? <Text style={{ fontSize: t.f(13) }}>{solo.emojis.slice(0, 3).join("")}</Text> : <Dots color={t.c.textMuted} />}
      <Text style={{ color: t.c.textMuted, fontSize: t.f(12.5) }} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

export function ConnectionBanner() {
  const t = useTheme();
  const router = useRouter();
  const state = useChat((s) => s.connection);
  const backend = useChat((s) => s.backend);
  const signOut = useAuth((s) => s.signOut);
  if (state === "open" || state === "idle") return null;
  const map = {
    connecting: { text: "Connecting…", color: t.c.textMuted, icon: "sync" as const },
    reconnecting: { text: "Reconnecting…", color: t.c.warning, icon: "sync" as const },
    offline: { text: "Can't reach Flackle. Tap to retry.", color: t.c.danger, icon: "cloud-offline-outline" as const },
    "signed-out": { text: "Your session ended. Tap to sign in again.", color: t.c.danger, icon: "log-in-outline" as const },
  };
  const m = map[state];
  return (
    <Pressable
      onPress={() => {
        if (state === "signed-out") {
          signOut().then(() => router.replace("/sign-in"));
        } else if (backend?.kind === "live") {
          (backend as any).gateway?.reconnectNow();
        }
      }}
      style={{ flexDirection: "row", alignItems: "center", justifyContent: "center", gap: t.s(6), paddingVertical: t.s(6), backgroundColor: t.c.surfaceAlt }}
    >
      <Icon name={m.icon} size={14} color={m.color} />
      <Text style={{ color: m.color, fontSize: t.f(12.5), fontWeight: "600" }}>{m.text}</Text>
    </Pressable>
  );
}
