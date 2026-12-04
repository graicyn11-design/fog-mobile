// The member list for a channel, like Discord's: hoisted roles first, then Online, then Offline,
// with role colors, online status and custom status. Tap someone for their profile.

import { Stack, useLocalSearchParams } from "expo-router";
import { useEffect, useMemo } from "react";
import { ActivityIndicator, Pressable, SectionList, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useProfile } from "../../../components/ProfileSheet";
import { EmptyState, PresenceAvatar } from "../../../components/ui";
import type { Id, Member } from "../../../lib/flackle/types";
import { roleColorOf, usePeople } from "../../../lib/members";
import { useChat } from "../../../lib/store";
import { useTheme } from "../../../lib/theme/useTheme";

interface Section {
  key: string;
  title: string;
  count: number;
  data: Member[];
}

export default function MembersScreen() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { serverId, channelId } = useLocalSearchParams<{ serverId: string; channelId: string }>();
  const sp = usePeople((s) => s.byServer[serverId]);
  const presence = usePeople((s) => s.presence);
  const profiles = usePeople((s) => s.profiles);
  const activities = usePeople((s) => s.activities);
  const server = useChat((s) => s.servers.find((x) => x.id === serverId));
  const show = useProfile((s) => s.show);

  useEffect(() => {
    void usePeople.getState().loadList(serverId, channelId);
  }, [serverId, channelId]);

  const sections = useMemo<Section[]>(() => {
    if (!sp) return [];
    const statusOf = (m: Member) => presence[m.user.id] ?? m.presence ?? "offline";
    const hoistOf = (m: Member) =>
      m.roleIds.map((id) => sp.roles[id]).filter((r) => r && r.hoist && !r.everyone).sort((a, b) => b.position - a.position)[0];
    const byName = (a: Member, b: Member) => (a.nickname ?? a.user.displayName).localeCompare(b.nickname ?? b.user.displayName);
    const all = Object.values(sp.members);
    const placed = new Set<Id>();
    const out: Section[] = [];
    const base = sp.list?.sections ?? [];
    // Flackle's own sections (with its counts), filled with everyone loaded so far.
    for (const s of base) {
      let data: Member[];
      if (s.roleId) data = all.filter((m) => statusOf(m) !== "offline" && hoistOf(m)?.id === s.roleId);
      else if (s.key === "online") data = all.filter((m) => statusOf(m) !== "offline" && !hoistOf(m));
      else if (s.key === "offline") data = all.filter((m) => statusOf(m) === "offline");
      else data = s.memberIds.map((id) => sp.members[id]).filter((m): m is Member => !!m);
      data = data.filter((m) => !placed.has(m.user.id)).sort(byName);
      data.forEach((m) => placed.add(m.user.id));
      out.push({ key: s.key, title: s.label, count: Math.max(s.count, data.length), data });
    }
    if (!base.length) {
      const online = all.filter((m) => statusOf(m) !== "offline").sort(byName);
      const offline = all.filter((m) => statusOf(m) === "offline").sort(byName);
      if (online.length) out.push({ key: "online", title: "Online", count: online.length, data: online });
      if (offline.length) out.push({ key: "offline", title: "Offline", count: offline.length, data: offline });
    }
    return out.filter((s) => s.count > 0);
  }, [sp, presence]);

  const loaded = sp ? Object.keys(sp.members).length : 0;
  const total = sp?.list?.total ?? 0;
  const more = !!sp && sp.nextOffset >= 0 && (total === 0 || loaded < total);

  return (
    <View style={{ flex: 1, backgroundColor: t.c.bg }}>
      <Stack.Screen options={{ title: total ? `Members — ${total.toLocaleString()}` : "Members", headerBackTitle: server?.name }} />
      {!sp ? (
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
          <ActivityIndicator color={t.c.accent} />
        </View>
      ) : !sections.length ? (
        <EmptyState icon="people-outline" title="No members to show" body="Flackle didn't send a member list for this channel." />
      ) : (
        <SectionList
          sections={sections}
          keyExtractor={(m) => m.user.id}
          stickySectionHeadersEnabled={false}
          contentContainerStyle={{ paddingBottom: insets.bottom + t.s(24) }}
          onEndReachedThreshold={0.6}
          onEndReached={() => more && usePeople.getState().loadMore(serverId)}
          renderSectionHeader={({ section }) => (
            <Text style={{ color: t.c.textFaint, fontSize: t.f(12), fontWeight: "800", letterSpacing: 0.4, paddingHorizontal: t.s(16), paddingTop: t.s(18), paddingBottom: t.s(6) }}>
              {section.title.toUpperCase()} — {section.count.toLocaleString()}
            </Text>
          )}
          renderItem={({ item: m }) => {
            const st = presence[m.user.id] ?? m.presence ?? "offline";
            const act = activities[m.user.id];
            const status = profiles[m.user.id]?.status ?? m.user.status ?? (act?.playing ? `Listening to ${act.title}` : undefined);
            const color = roleColorOf(sp, m.user.id);
            const name = m.nickname ?? m.user.displayName;
            return (
              <Pressable
                onPress={() => show({ userId: m.user.id, serverId, user: m.user })}
                accessibilityRole="button"
                accessibilityLabel={`${name}, ${st}${status ? `, ${status}` : ""}`}
                style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: t.s(12), paddingHorizontal: t.s(16), paddingVertical: t.s(7), backgroundColor: pressed ? t.c.surfaceAlt : "transparent", opacity: st === "offline" ? 0.55 : 1 })}
              >
                <PresenceAvatar name={m.user.displayName} url={m.user.avatarUrl} size={36} presence={st} ring={t.c.bg} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={{ color: color ?? t.c.text, fontSize: t.f(15), fontWeight: "600" }} numberOfLines={1}>
                    {name}
                  </Text>
                  {status ? (
                    <Text style={{ color: t.c.textMuted, fontSize: t.f(12.5) }} numberOfLines={1}>
                      {status}
                    </Text>
                  ) : null}
                </View>
              </Pressable>
            );
          }}
          ListFooterComponent={
            more ? (
              <Pressable onPress={() => usePeople.getState().loadMore(serverId)} style={{ padding: t.s(16), alignItems: "center" }} accessibilityRole="button">
                {sp.loadingMore ? <ActivityIndicator color={t.c.accent} /> : <Text style={{ color: t.c.accent, fontSize: t.f(14), fontWeight: "700" }}>Show more members</Text>}
              </Pressable>
            ) : undefined
          }
        />
      )}
    </View>
  );
}
