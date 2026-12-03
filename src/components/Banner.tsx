// In-app message banner (shown while the app is open, for chats you aren't looking at), and the
// handler that opens the right chat when a system notification is tapped.

import * as Notifications from "expo-notifications";
import { useEffect, useRef } from "react";
import { Animated, Platform, Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { openScope } from "../lib/nav";
import { useBanner } from "../lib/notify";
import { useTheme } from "../lib/theme/useTheme";
import { Avatar } from "./ui";

export function InAppBanner() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const banner = useBanner((s) => s.banner);
  const seq = useBanner((s) => s.seq);
  const hide = useBanner((s) => s.hide);
  const y = useRef(new Animated.Value(-140)).current;

  useEffect(() => {
    Animated.spring(y, { toValue: banner ? 0 : -140, useNativeDriver: true, damping: 20, stiffness: 220 }).start();
  }, [banner, seq, y]);

  if (!banner) return null;
  return (
    <Animated.View style={{ position: "absolute", left: 0, right: 0, top: insets.top + t.s(6), alignItems: "center", transform: [{ translateY: y }] }}>
      <Pressable
        onPress={() => {
          hide();
          openScope(banner.key);
        }}
        accessibilityRole="button"
        accessibilityLabel={`New message from ${banner.title}. Open chat`}
        style={{
          width: "94%", maxWidth: 520, flexDirection: "row", alignItems: "center", gap: t.s(10), padding: t.s(10), borderRadius: t.s(16),
          backgroundColor: t.c.surfaceAlt, borderWidth: 1, borderColor: t.c.border,
          shadowColor: "#000", shadowOpacity: 0.3, shadowRadius: 12, shadowOffset: { width: 0, height: 6 }, elevation: 8,
        }}
      >
        <Avatar name={banner.avatarName} url={banner.avatarUrl} size={36} />
        <View style={{ flex: 1 }}>
          <Text style={{ color: t.c.text, fontSize: t.f(14), fontWeight: "700" }} numberOfLines={1}>
            {banner.title}
          </Text>
          <Text style={{ color: t.c.textMuted, fontSize: t.f(13.5) }} numberOfLines={2}>
            {banner.body}
          </Text>
        </View>
      </Pressable>
    </Animated.View>
  );
}

/** Opens the chat for a tapped notification, including one that launched the app. */
export function NotificationRouter() {
  const last = Notifications.useLastNotificationResponse();
  const handled = useRef<string | null>(null);
  useEffect(() => {
    if (Platform.OS === "web" || !last) return;
    const id = last.notification.request.identifier;
    if (handled.current === id || last.actionIdentifier !== Notifications.DEFAULT_ACTION_IDENTIFIER) return;
    handled.current = id;
    const key = last.notification.request.content.data?.scope;
    if (typeof key === "string") setTimeout(() => openScope(key), 300);
  }, [last]);
  return null;
}
