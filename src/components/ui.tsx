// Small shared building blocks.

import Ionicons from "@expo/vector-icons/Ionicons";
import { Image } from "expo-image";
import type { ComponentProps, ReactNode } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";

import { useFog } from "../lib/fog";
import { useTheme } from "../lib/theme/useTheme";
import { hueColor, initials } from "../lib/util/format";

export type IconName = ComponentProps<typeof Ionicons>["name"];

export function Icon({ name, size = 22, color, style }: { name: IconName; size?: number; color?: string; style?: any }) {
  const t = useTheme();
  return <Ionicons name={name} size={t.s(size)} color={color ?? t.c.textMuted} style={style} />;
}

export function Avatar({ name, url, size = 40, square = false }: { name: string; url?: string; size?: number; square?: boolean }) {
  const t = useTheme();
  const px = t.s(size);
  // Fog Client: Square Avatars and Monochrome Letter Avatars.
  const squareOn = useFog((s) => !!s.enabled.squareAvatars);
  const squarePct = useFog((s) => Number(s.options.squareAvatars?.radius ?? 28));
  const mono = useFog((s) => !!s.enabled.monoAvatars);
  const radius = square ? px * 0.3 : squareOn ? (px * squarePct) / 100 : px / 2;
  if (url) {
    return <Image source={{ uri: url }} style={{ width: px, height: px, borderRadius: radius, backgroundColor: t.c.surfaceAlt }} contentFit="cover" transition={120} />;
  }
  return (
    <View style={{ width: px, height: px, borderRadius: radius, backgroundColor: mono ? t.c.surfaceAlt : hueColor(name, t.c.dark), alignItems: "center", justifyContent: "center" }}>
      <Text style={{ color: mono ? t.c.textMuted : "#fff", fontWeight: "700", fontSize: px * 0.38 }} allowFontScaling={false}>
        {initials(name)}
      </Text>
    </View>
  );
}

/** Online status colors, like Discord. */
export const PRESENCE_COLOR: Record<string, string> = { online: "#23a55a", idle: "#f0b232", dnd: "#f23f43", offline: "#80848e" };

/** A small status dot: green online, yellow moon idle, red do-not-disturb, grey ring offline. */
export function PresenceDot({ presence, size, ring }: { presence?: string; size: number; ring: string }) {
  if (!presence) return null;
  const color = PRESENCE_COLOR[presence] ?? PRESENCE_COLOR.offline;
  const border = Math.max(2, Math.round(size * 0.18));
  const d = size - border * 2; // the colored dot inside the ring
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: ring, alignItems: "center", justifyContent: "center" }}>
      <View style={{ width: d, height: d, borderRadius: d / 2, backgroundColor: color, alignItems: "center", justifyContent: "center", overflow: "hidden" }}>
        {presence === "idle" ? (
          // A crescent moon: a ring-colored bite out of the top left.
          <View style={{ position: "absolute", width: d * 0.62, height: d * 0.62, borderRadius: d, backgroundColor: ring, top: -d * 0.08, left: -d * 0.08 }} />
        ) : presence === "dnd" ? (
          <View style={{ width: d * 0.62, height: Math.max(2, d * 0.22), borderRadius: 2, backgroundColor: ring }} />
        ) : presence === "offline" ? (
          <View style={{ width: d * 0.5, height: d * 0.5, borderRadius: d, backgroundColor: ring }} />
        ) : null}
      </View>
    </View>
  );
}

/** An avatar with its online status in the corner. */
export function PresenceAvatar({ name, url, size = 40, presence, ring }: { name: string; url?: string; size?: number; presence?: string; ring: string }) {
  const t = useTheme();
  const dot = Math.max(14, t.s(size) * 0.4);
  return (
    <View style={{ width: t.s(size), height: t.s(size) }}>
      <Avatar name={name} url={url} size={size} />
      {presence ? (
        <View style={{ position: "absolute", right: -dot * 0.12, bottom: -dot * 0.12 }}>
          <PresenceDot presence={presence} size={dot} ring={ring} />
        </View>
      ) : null}
    </View>
  );
}

/** The app icon (same artwork as the launcher icon). */
export function AppIcon({ size = 64 }: { size?: number }) {
  const t = useTheme();
  const px = t.s(size);
  return <Image source={require("../../assets/icon.png")} style={{ width: px, height: px, borderRadius: px * 0.23 }} contentFit="cover" />;
}

export function Button({
  title, onPress, kind = "primary", icon, disabled, loading, style,
}: {
  title: string;
  onPress: () => void;
  kind?: "primary" | "secondary" | "danger" | "ghost";
  icon?: IconName;
  disabled?: boolean;
  loading?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const t = useTheme();
  const bg = kind === "primary" ? t.c.accent : kind === "danger" ? t.c.danger : kind === "secondary" ? t.c.surfaceAlt : "transparent";
  const fg = kind === "primary" ? t.c.onAccent : kind === "danger" ? "#fff" : kind === "ghost" ? t.c.accent : t.c.text;
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      disabled={disabled || loading}
      style={({ pressed }) => [
        {
          backgroundColor: bg, borderRadius: t.s(12), minHeight: t.s(48), paddingHorizontal: t.s(18),
          flexDirection: "row", alignItems: "center", justifyContent: "center", gap: t.s(8),
          opacity: disabled ? 0.45 : pressed ? 0.8 : 1,
        },
        style,
      ]}
    >
      {loading ? <ActivityIndicator color={fg} /> : icon ? <Icon name={icon} size={19} color={fg} /> : null}
      <Text style={{ color: fg, fontSize: t.f(16), fontWeight: "600" }}>{title}</Text>
    </Pressable>
  );
}

export function Badge({ count }: { count: number }) {
  const t = useTheme();
  if (!count) return null;
  return (
    <View style={{ minWidth: t.s(20), height: t.s(20), borderRadius: t.s(10), paddingHorizontal: t.s(6), backgroundColor: t.c.danger, alignItems: "center", justifyContent: "center" }}>
      <Text style={{ color: "#fff", fontSize: t.f(11), fontWeight: "700" }} allowFontScaling={false}>
        {count > 99 ? "99+" : count}
      </Text>
    </View>
  );
}

export function EmptyState({ icon, title, body, children }: { icon: IconName; title: string; body?: string; children?: ReactNode }) {
  const t = useTheme();
  return (
    <View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: t.s(32), gap: t.s(10) }}>
      <Icon name={icon} size={44} color={t.c.textFaint} />
      <Text style={{ color: t.c.text, fontSize: t.f(18), fontWeight: "700", textAlign: "center" }}>{title}</Text>
      {body ? <Text style={{ color: t.c.textMuted, fontSize: t.f(14), textAlign: "center", lineHeight: t.f(20) }}>{body}</Text> : null}
      {children ? <View style={{ marginTop: t.s(8), gap: t.s(8), alignSelf: "stretch", maxWidth: 360, width: "100%", marginHorizontal: "auto" }}>{children}</View> : null}
    </View>
  );
}

export function Loading() {
  const t = useTheme();
  return (
    <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
      <ActivityIndicator color={t.c.textMuted} />
    </View>
  );
}

export function Divider() {
  const t = useTheme();
  return <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: t.c.border }} />;
}
