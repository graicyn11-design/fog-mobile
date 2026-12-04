import { Redirect } from "expo-router";
import { Tabs } from "expo-router/js-tabs";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Icon } from "../../components/ui";
import { useAuth } from "../../lib/auth";
import { useInbox } from "../../lib/social";
import { useChat } from "../../lib/store";
import { useTheme } from "../../lib/theme/useTheme";

export default function TabsLayout() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const mode = useAuth((s) => s.mode);
  const dmUnread = useChat((s) => Object.entries(s.unread).reduce((n, [k, v]) => (k.startsWith("d:") ? n + v : n), 0));
  const pings = useChat((s) => Object.values(s.mentions).reduce((n, v) => n + v, 0));
  const inboxUnread = useInbox((s) => s.mentions.filter((m) => m.unread).length);

  if (!mode) return <Redirect href="/welcome" />;

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: t.c.accent,
        tabBarInactiveTintColor: t.c.textFaint,
        // Explicit height so labels never clip, plus the home-indicator / gesture-bar inset.
        tabBarStyle: {
          backgroundColor: t.c.surface,
          borderTopColor: t.c.border,
          // Each tab needs ~28pt icon slot + ~14pt label + 10pt item padding.
          height: t.s(60) + insets.bottom,
          paddingTop: 0,
          paddingBottom: insets.bottom,
        },
        tabBarLabelStyle: { fontSize: t.f(11), fontWeight: "600", lineHeight: t.f(14) },
        sceneStyle: { backgroundColor: t.c.bg },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: "Servers",
          tabBarBadge: pings ? (pings > 99 ? "99+" : pings) : undefined,
          tabBarBadgeStyle: { backgroundColor: t.c.danger, color: "#fff" },
          tabBarIcon: ({ color, focused }) => <Icon name={focused ? "planet" : "planet-outline"} size={24} color={color as string} />,
        }}
      />
      <Tabs.Screen
        name="messages"
        options={{
          title: "Messages",
          tabBarBadge: dmUnread ? (dmUnread > 99 ? "99+" : dmUnread) : undefined,
          tabBarBadgeStyle: { backgroundColor: t.c.danger, color: "#fff" },
          tabBarIcon: ({ color, focused }) => <Icon name={focused ? "chatbubbles" : "chatbubbles-outline"} size={24} color={color as string} />,
        }}
      />
      <Tabs.Screen
        name="inbox"
        options={{
          title: "Inbox",
          tabBarBadge: inboxUnread ? (inboxUnread > 99 ? "99+" : inboxUnread) : undefined,
          tabBarBadgeStyle: { backgroundColor: t.c.danger, color: "#fff" },
          tabBarIcon: ({ color, focused }) => <Icon name={focused ? "notifications" : "notifications-outline"} size={24} color={color as string} />,
        }}
      />
      <Tabs.Screen
        name="you"
        options={{ title: "You", tabBarIcon: ({ color, focused }) => <Icon name={focused ? "person-circle" : "person-circle-outline"} size={25} color={color as string} /> }}
      />
    </Tabs>
  );
}
