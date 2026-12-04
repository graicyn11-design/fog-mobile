// The inbox, like Discord's notifications tab: messages that mention you, and For You (friend
// requests accepted and other things that happened to you). Tap a mention to jump to it.

import { useEffect, useState } from "react";
import { ActivityIndicator, FlatList, Pressable, RefreshControl, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { ResultRow } from "../../components/MessageResults";
import { useProfile } from "../../components/ProfileSheet";
import { Avatar, EmptyState } from "../../components/ui";
import { VoiceBar } from "../../components/Voice";
import type { Message } from "../../lib/flackle/types";
import { openScope } from "../../lib/nav";
import { describeEvent, useInbox, type InboxMention } from "../../lib/social";
import { useSettings } from "../../lib/settings";
import { useTheme } from "../../lib/theme/useTheme";
import { dayLabel, timeOf } from "../../lib/util/format";

const asMessage = (m: InboxMention): Message => ({
  id: m.id,
  scope: m.serverId && m.channelId ? `c:${m.serverId}:${m.channelId}` : "",
  author: m.author,
  content: m.content,
  createdAt: m.createdAt,
  attachments: [],
});

export default function InboxTab() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const inbox = useInbox();
  const clock24 = useSettings((s) => s.clock24);
  const show = useProfile((s) => s.show);
  const [tab, setTab] = useState<"mentions" | "foryou">("mentions");

  useEffect(() => {
    void inbox.load();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const seg = (k: "mentions" | "foryou", label: string) => (
    <Pressable
      onPress={() => setTab(k)}
      accessibilityRole="tab"
      accessibilityState={{ selected: tab === k }}
      style={{ flex: 1, height: t.s(36), borderRadius: t.s(10), alignItems: "center", justifyContent: "center", backgroundColor: tab === k ? t.c.surfaceAlt : "transparent" }}
    >
      <Text style={{ color: tab === k ? t.c.text : t.c.textMuted, fontSize: t.f(14), fontWeight: "700" }}>{label}</Text>
    </Pressable>
  );

  return (
    <View style={{ flex: 1, backgroundColor: t.c.bg, paddingTop: insets.top }}>
      <VoiceBar />
      <Text style={{ color: t.c.text, fontSize: t.f(26), fontWeight: "800", paddingHorizontal: t.s(16), paddingTop: t.s(10) }}>Inbox</Text>
      <View style={{ flexDirection: "row", gap: t.s(6), margin: t.s(12), padding: t.s(4), borderRadius: t.s(12), backgroundColor: t.c.surface }}>
        {seg("mentions", "Mentions")}
        {seg("foryou", "For You")}
      </View>
      {tab === "mentions" ? (
        <FlatList
          data={inbox.mentions}
          keyExtractor={(m) => m.id}
          refreshControl={<RefreshControl refreshing={inbox.loading && inbox.loaded} onRefresh={() => inbox.load()} tintColor={t.c.textMuted} />}
          contentContainerStyle={{ paddingBottom: t.s(16), flexGrow: 1 }}
          onEndReached={() => inbox.more()}
          onEndReachedThreshold={0.5}
          ListEmptyComponent={
            inbox.loaded ? <EmptyState icon="at-outline" title="No mentions" body="When someone @mentions you, it shows up here." /> : <ActivityIndicator style={{ marginTop: t.s(40) }} color={t.c.accent} />
          }
          renderItem={({ item }) => (
            <View>
              <ResultRow
                m={asMessage(item)}
                t={t}
                context={`${item.unread ? "● " : ""}${item.channelName ? `#${item.channelName}` : ""}${item.serverName ? ` · ${item.serverName}` : ""}`}
                onPress={() => item.serverId && item.channelId && openScope(`c:${item.serverId}:${item.channelId}`, item.id)}
              />
            </View>
          )}
        />
      ) : (
        <FlatList
          data={inbox.events}
          keyExtractor={(e) => e.id}
          refreshControl={<RefreshControl refreshing={inbox.loading && inbox.loaded} onRefresh={() => inbox.load()} tintColor={t.c.textMuted} />}
          contentContainerStyle={{ paddingBottom: t.s(16), flexGrow: 1 }}
          ListEmptyComponent={inbox.loaded ? <EmptyState icon="sparkles-outline" title="Nothing new" body="Friend requests and other updates show up here." /> : undefined}
          renderItem={({ item: e }) => (
            <Pressable
              onPress={() => e.user && show({ userId: e.user.id, user: e.user })}
              style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: t.s(12), paddingHorizontal: t.s(16), paddingVertical: t.s(10), backgroundColor: pressed ? t.c.surfaceAlt : "transparent" })}
              accessibilityRole="button"
            >
              <Avatar name={e.user?.displayName ?? "Flackle"} url={e.user?.avatarUrl} size={40} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={{ color: t.c.text, fontSize: t.f(14.5) }} numberOfLines={2}>
                  <Text style={{ fontWeight: "800" }}>{e.user?.displayName ?? "Someone"}</Text> {describeEvent(e)}
                </Text>
                <Text style={{ color: t.c.textFaint, fontSize: t.f(12) }}>{dayLabel(e.at)} {timeOf(e.at, clock24)}</Text>
              </View>
            </Pressable>
          )}
        />
      )}
    </View>
  );
}
