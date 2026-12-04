// Friends, like Discord's: Online, All, Pending (incoming and outgoing requests) and Blocked,
// plus Add Friend by username. Tap someone for their profile; the chat button opens your DM.

import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { Alert, Platform, Pressable, ScrollView, SectionList, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useProfile } from "../components/ProfileSheet";
import { EmptyState, Icon, PresenceAvatar, type IconName } from "../components/ui";
import type { User } from "../lib/flackle/types";
import { PRESENCE_LABEL, usePeople } from "../lib/members";
import { createGroup, useFriends, type FriendRequest } from "../lib/social";
import { useChat } from "../lib/store";
import { useTheme } from "../lib/theme/useTheme";
import { toast } from "../lib/toast";

type Tab = "online" | "all" | "pending" | "blocked";

export default function FriendsScreen() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const f = useFriends();
  const presence = usePeople((s) => s.presence);
  const profiles = usePeople((s) => s.profiles);
  const activities = usePeople((s) => s.activities);
  const show = useProfile((s) => s.show);
  const params = useLocalSearchParams<{ tab?: string; pick?: string }>();
  const [tab, setTab] = useState<Tab>(params.tab === "blocked" || params.tab === "pending" || params.tab === "all" ? params.tab : "online");
  const [name, setName] = useState("");
  const [sending, setSending] = useState(false);
  // New group DM: pick friends, then create.
  const [picking, setPicking] = useState<Set<string> | null>(null);
  const togglePick = (id: string) =>
    setPicking((cur) => {
      const next = new Set(cur ?? []);
      if (next.has(id)) next.delete(id);
      else if (next.size < 9) next.add(id);
      return next;
    });
  const makeGroup = async () => {
    if (!picking?.size) return;
    try {
      const id = await createGroup([...picking]);
      setPicking(null);
      router.push({ pathname: "/dm/[id]", params: { id } });
    } catch {
      toast("Couldn't make the group.");
    }
  };

  useEffect(() => {
    void f.load();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const statusOf = (u: User) => presence[u.id] ?? "offline";
  const sections = useMemo(() => {
    const byName = (a: User, b: User) => a.displayName.localeCompare(b.displayName);
    if (tab === "pending")
      return [
        { title: "Incoming", data: f.incoming.map((r) => ({ kind: "in" as const, r })) },
        { title: "Outgoing", data: f.outgoing.map((r) => ({ kind: "out" as const, r })) },
      ].filter((s) => s.data.length);
    if (tab === "blocked") return f.blocked.length ? [{ title: "Blocked", data: f.blocked.map((u) => ({ kind: "blocked" as const, u })) }] : [];
    const list = [...f.friends].sort(byName).filter((u) => tab === "all" || statusOf(u) !== "offline");
    return list.length ? [{ title: tab === "all" ? "All friends" : "Online", data: list.map((u) => ({ kind: "friend" as const, u })) }] : [];
  }, [tab, f.friends, f.incoming, f.outgoing, f.blocked, presence]); // eslint-disable-line react-hooks/exhaustive-deps

  const message = async (u: User & { dmId?: string }) => {
    try {
      let id = u.dmId ?? useChat.getState().conversations.find((c) => c.members.length === 2 && c.members.some((m) => m.id === u.id))?.id;
      const b = useChat.getState().backend;
      if (!id && b?.openDm) {
        id = await b.openDm(u.id);
        await useChat.getState().loadConversations();
      }
      if (id) router.push({ pathname: "/dm/[id]", params: { id } });
    } catch {
      toast("Couldn't open the DM.");
    }
  };

  const confirm = (title: string, body: string, ok: string, run: () => void) => {
    if (Platform.OS === "web") return run();
    Alert.alert(title, body, [{ text: "Cancel", style: "cancel" }, { text: ok, style: "destructive", onPress: run }]);
  };

  const add = async () => {
    setSending(true);
    const msg = await f.add(name);
    setSending(false);
    toast(msg);
    if (/sent/.test(msg)) setName("");
  };

  const chip = (k: Tab, label: string, count?: number) => (
    <Pressable
      key={k}
      onPress={() => setTab(k)}
      accessibilityRole="tab"
      accessibilityState={{ selected: tab === k }}
      style={{ paddingHorizontal: t.s(14), height: t.s(34), borderRadius: t.s(17), justifyContent: "center", backgroundColor: tab === k ? t.c.accent : t.c.surfaceAlt, flexDirection: "row", alignItems: "center", gap: t.s(6) }}
    >
      <Text style={{ color: tab === k ? "#fff" : t.c.text, fontSize: t.f(13.5), fontWeight: "700" }}>{label}</Text>
      {count ? (
        <View style={{ minWidth: t.s(18), height: t.s(18), borderRadius: t.s(9), backgroundColor: t.c.danger, alignItems: "center", justifyContent: "center", paddingHorizontal: 4 }}>
          <Text style={{ color: "#fff", fontSize: t.f(11), fontWeight: "800" }}>{count}</Text>
        </View>
      ) : null}
    </Pressable>
  );

  const roundButton = (icon: IconName, label: string, onPress: () => void, color?: string) => (
    <Pressable
      onPress={onPress}
      hitSlop={6}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => ({ width: t.s(38), height: t.s(38), borderRadius: t.s(19), backgroundColor: t.c.surfaceAlt, alignItems: "center", justifyContent: "center", opacity: pressed ? 0.7 : 1 })}
    >
      <Icon name={icon} size={19} color={color ?? t.c.text} />
    </Pressable>
  );

  const person = (u: User, right: React.ReactNode, sub?: string) => (
    <Pressable
      onPress={() => (picking && tab !== "pending" && tab !== "blocked" ? togglePick(u.id) : show({ userId: u.id, user: u }))}
      style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: t.s(12), paddingHorizontal: t.s(16), paddingVertical: t.s(9), backgroundColor: pressed ? t.c.surfaceAlt : "transparent" })}
      accessibilityRole="button"
    >
      <PresenceAvatar name={u.displayName} url={u.avatarUrl} size={40} presence={tab === "blocked" ? undefined : statusOf(u)} ring={t.c.bg} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={{ color: t.c.text, fontSize: t.f(15.5), fontWeight: "700" }} numberOfLines={1}>{u.displayName}</Text>
        <Text style={{ color: t.c.textMuted, fontSize: t.f(12.5) }} numberOfLines={1}>
          {sub ?? profiles[u.id]?.status ?? u.status ?? (activities[u.id]?.playing ? `Listening to ${activities[u.id].title}` : `@${u.username}`)}
        </Text>
      </View>
      <View style={{ flexDirection: "row", gap: t.s(8) }}>{right}</View>
    </Pressable>
  );

  return (
    <View style={{ flex: 1, backgroundColor: t.c.bg }}>
      <Stack.Screen
        options={{
          title: picking ? `New group (${picking.size})` : "Friends",
          headerRight: () =>
            picking ? (
              <View style={{ flexDirection: "row", gap: t.s(16), alignItems: "center" }}>
                <Pressable onPress={() => setPicking(null)} hitSlop={8} accessibilityRole="button">
                  <Text style={{ color: t.c.textMuted, fontSize: t.f(15), fontWeight: "600" }}>Cancel</Text>
                </Pressable>
                <Pressable onPress={makeGroup} disabled={!picking.size} hitSlop={8} accessibilityRole="button">
                  <Text style={{ color: picking.size ? t.c.accent : t.c.textFaint, fontSize: t.f(15), fontWeight: "800" }}>Create</Text>
                </Pressable>
              </View>
            ) : (
              <Pressable onPress={() => { setPicking(new Set()); setTab("all"); }} hitSlop={8} accessibilityRole="button" accessibilityLabel="New group DM">
                <Icon name="people-circle-outline" size={24} color={t.c.text} />
              </Pressable>
            ),
        }}
      />
      {/* Add Friend */}
      <View style={{ padding: t.s(12), gap: t.s(8) }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: t.s(8), paddingLeft: t.s(12), height: t.s(46), borderRadius: t.s(12), backgroundColor: t.c.surface }}>
          <Icon name="person-add-outline" size={18} color={t.c.textFaint} />
          <TextInput
            value={name}
            onChangeText={setName}
            onSubmitEditing={add}
            placeholder="Add a friend by username"
            placeholderTextColor={t.c.textFaint}
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType="send"
            style={{ flex: 1, color: t.c.text, fontSize: t.f(15) }}
            accessibilityLabel="Username to add"
          />
          <Pressable
            onPress={add}
            disabled={!name.trim() || sending}
            accessibilityRole="button"
            style={{ height: t.s(46), paddingHorizontal: t.s(14), justifyContent: "center", borderTopRightRadius: t.s(12), borderBottomRightRadius: t.s(12), backgroundColor: name.trim() ? t.c.accent : t.c.surfaceAlt }}
          >
            <Text style={{ color: name.trim() ? "#fff" : t.c.textFaint, fontSize: t.f(14), fontWeight: "700" }}>{sending ? "Sending…" : "Send"}</Text>
          </Pressable>
        </View>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }} contentContainerStyle={{ gap: t.s(8), paddingHorizontal: t.s(12), paddingBottom: t.s(8) }}>
        {chip("online", "Online")}
        {chip("all", "All")}
        {chip("pending", "Pending", f.incoming.length)}
        {chip("blocked", "Blocked")}
      </ScrollView>
      {!sections.length ? (
        <EmptyState
          icon={tab === "pending" ? "mail-open-outline" : tab === "blocked" ? "ban-outline" : "people-outline"}
          title={tab === "pending" ? "No pending requests" : tab === "blocked" ? "No one blocked" : tab === "online" ? "No friends online" : f.loaded ? "No friends yet" : "Loading friends…"}
          body={tab === "online" || tab === "all" ? "Add friends by their Flackle username above." : undefined}
        />
      ) : (
        <SectionList
          sections={sections as any}
          keyExtractor={(x: any) => x.r?.id ?? x.u.id}
          stickySectionHeadersEnabled={false}
          contentContainerStyle={{ paddingBottom: insets.bottom + t.s(16) }}
          renderSectionHeader={({ section }) => (
            <Text style={{ color: t.c.textFaint, fontSize: t.f(12), fontWeight: "800", letterSpacing: 0.4, paddingHorizontal: t.s(16), paddingTop: t.s(12), paddingBottom: t.s(4) }}>
              {String(section.title).toUpperCase()} — {section.data.length}
            </Text>
          )}
          renderItem={({ item }: { item: any }) => {
            if (item.kind === "in") {
              const r: FriendRequest = item.r;
              return person(r.user, [
                <View key="a">{roundButton("checkmark", `Accept ${r.user.displayName}`, () => f.accept(r), t.c.success)}</View>,
                <View key="b">{roundButton("close", `Decline ${r.user.displayName}`, () => f.reject(r), t.c.danger)}</View>,
              ], "Incoming friend request");
            }
            if (item.kind === "out") {
              const r: FriendRequest = item.r;
              return person(r.user, roundButton("close", `Cancel request to ${r.user.displayName}`, () => f.cancel(r)), "Outgoing friend request");
            }
            if (item.kind === "blocked") {
              const u: User = item.u;
              return person(u, roundButton("lock-open-outline", `Unblock ${u.displayName}`, () => confirm(`Unblock ${u.displayName}?`, "They'll be able to message you again.", "Unblock", () => f.unblock(u.id))), "Blocked");
            }
            const u: User = item.u;
            if (picking) {
              const on = picking.has(u.id);
              return person(
                u,
                <Pressable onPress={() => togglePick(u.id)} accessibilityRole="checkbox" accessibilityState={{ checked: on }} hitSlop={8}>
                  <Icon name={on ? "checkmark-circle" : "ellipse-outline"} size={26} color={on ? t.c.accent : t.c.textFaint} />
                </Pressable>
              );
            }
            return person(
              u,
              [
                <View key="m">{roundButton("chatbubble", `Message ${u.displayName}`, () => message(u))}</View>,
                <View key="r">{roundButton("ellipsis-vertical", `More for ${u.displayName}`, () =>
                  Platform.OS === "web"
                    ? f.remove(u.id)
                    : Alert.alert(u.displayName, undefined, [
                        { text: "Remove friend", style: "destructive", onPress: () => confirm(`Remove ${u.displayName}?`, "You can add them again later.", "Remove", () => f.remove(u.id)) },
                        { text: "Block", style: "destructive", onPress: () => confirm(`Block ${u.displayName}?`, "They won't be able to message you.", "Block", () => f.block(u.id)) },
                        { text: "Cancel", style: "cancel" },
                      ])
                )}</View>,
              ],
              statusOf(u) !== "offline" && !(profiles[u.id]?.status ?? u.status) ? PRESENCE_LABEL[statusOf(u)] : undefined
            );
          }}
        />
      )}
    </View>
  );
}
