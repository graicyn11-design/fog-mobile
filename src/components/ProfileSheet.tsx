// Someone's profile, Discord-style: banner, avatar with online status, names, custom status, bio,
// roles in this server, dates, and buttons to message or call them. Opens from avatars and names.

import { Image } from "expo-image";
import { router } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, Modal, Pressable, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { create } from "zustand";

import type { Id, User } from "../lib/flackle/types";
import { pluginOn } from "../lib/fog";
import { fetchProfileCard, PRESENCE_LABEL, roleColorOf, rolesOf, usePeople } from "../lib/members";
import { useFriends } from "../lib/social";
import { useChat } from "../lib/store";
import { useTheme } from "../lib/theme/useTheme";
import { toast } from "../lib/toast";
import { hueColor } from "../lib/util/format";
import { useVoice } from "../lib/voice";
import { Avatar, Icon, PresenceDot } from "./ui";

interface Target {
  userId: Id;
  /** The server it was opened from, for roles and nickname. */
  serverId?: Id;
  /** What's already known (from the message), shown right away. */
  user?: User;
}

export const useProfile = create<{ target: Target | null; show(t: Target): void; close(): void }>()((set) => ({
  target: null,
  show: (target) => set({ target }),
  close: () => set({ target: null }),
}));

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const dateOf = (t?: number) => {
  if (!t) return null;
  const d = new Date(t);
  return `${MONTHS[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`;
};

function SmallAction({ icon, label, onPress, danger }: { icon: React.ComponentProps<typeof Icon>["name"]; label: string; onPress: () => void; danger?: boolean }) {
  const t = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: t.s(6), paddingHorizontal: t.s(12), height: t.s(34), borderRadius: t.s(10), backgroundColor: t.c.surfaceAlt, opacity: pressed ? 0.75 : 1 })}
    >
      <Icon name={icon} size={16} color={danger ? t.c.danger : t.c.text} />
      <Text style={{ color: danger ? t.c.danger : t.c.text, fontSize: t.f(13.5), fontWeight: "600" }}>{label}</Text>
    </Pressable>
  );
}

/** Mounted once at the root. */
export function ProfileSheet() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const target = useProfile((s) => s.target);
  const close = useProfile((s) => s.close);
  const uid = target?.userId ?? "";
  const sid = target?.serverId;
  const sp = usePeople((s) => (sid ? s.byServer[sid] : undefined));
  const known = usePeople((s) => s.profiles[uid]);
  const presence = usePeople((s) => s.presence[uid]);
  const me = useChat((s) => s.me);
  const conversations = useChat((s) => s.conversations);
  const [busy, setBusy] = useState<"" | "message" | "call">("");
  const friends = useFriends();

  useEffect(() => {
    if (!target) return;
    if (target.serverId) usePeople.getState().want(target.serverId, [target.userId]);
    void fetchProfileCard(target.userId, target.serverId);
  }, [target]);

  if (!target) return null;
  const member = sp?.members[uid];
  const user: User & { bio?: string } = { ...(target.user ?? { id: uid, username: "unknown", displayName: "Someone" }), ...(member?.user ?? {}), ...(known ?? {}) } as any;
  const isMe = !!me && me.id === uid;
  const status = presence ?? member?.presence;
  const roles = rolesOf(sp, uid);
  const nameColor = roleColorOf(sp, uid);
  const banner = user.bannerUrl;
  const avatarSize = 84;
  const conv = conversations.find((c) => c.members.length === 2 && c.members.some((m) => m.id === uid));

  const openDm = async (call: boolean) => {
    const b = useChat.getState().backend;
    setBusy(call ? "call" : "message");
    try {
      let id = conv?.id;
      if (!id) {
        if (!b?.openDm) throw new Error("Can't start a DM here");
        id = await b.openDm(uid);
        await useChat.getState().loadConversations();
      }
      close();
      if (call) {
        useVoice.getState().callDm({ id, name: user.displayName }, true);
        router.push({ pathname: "/voice/[serverId]/[channelId]", params: { serverId: "dm", channelId: id } });
      } else router.push({ pathname: "/dm/[id]", params: { id } });
    } catch (e) {
      toast(e instanceof Error ? e.message : "Couldn't open the DM");
    } finally {
      setBusy("");
    }
  };

  const Row = ({ label, children }: { label: string; children: React.ReactNode }) => (
    <View style={{ gap: t.s(6) }}>
      <Text style={{ color: t.c.textFaint, fontSize: t.f(12), fontWeight: "800", letterSpacing: 0.4 }}>{label.toUpperCase()}</Text>
      {children}
    </View>
  );

  return (
    <Modal visible transparent animationType={pluginOn("reduceMotion") ? "none" : "slide"} onRequestClose={close} statusBarTranslucent navigationBarTranslucent>
      <Pressable style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.5)" }} onPress={close} accessibilityLabel="Close profile" />
      <View style={{ maxHeight: "86%", backgroundColor: t.c.surface, borderTopLeftRadius: t.s(20), borderTopRightRadius: t.s(20), overflow: "hidden", width: "100%", maxWidth: 560, alignSelf: "center" }}>
        <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + t.s(20) }} bounces={false}>
          {/* Banner */}
          {banner ? (
            <Image source={{ uri: banner }} style={{ height: t.s(120), width: "100%" }} contentFit="cover" />
          ) : (
            <View style={{ height: t.s(96), backgroundColor: nameColor ?? hueColor(user.displayName, t.c.dark) }} />
          )}
          {/* Avatar over the banner, with status */}
          <View style={{ paddingHorizontal: t.s(18), marginTop: -t.s(avatarSize / 2) }}>
            <View style={{ alignSelf: "flex-start", borderRadius: t.s(avatarSize), borderWidth: 6, borderColor: t.c.surface }}>
              <Avatar name={user.displayName} url={user.avatarUrl} size={avatarSize} />
              {status ? (
                <View style={{ position: "absolute", right: -2, bottom: -2 }}>
                  <PresenceDot presence={status} size={t.s(26)} ring={t.c.surface} />
                </View>
              ) : null}
            </View>
          </View>

          <View style={{ paddingHorizontal: t.s(18), gap: t.s(16), marginTop: t.s(8) }}>
            <View style={{ gap: t.s(2) }}>
              <Text style={{ color: nameColor ?? t.c.text, fontSize: t.f(22), fontWeight: "800" }} selectable>
                {member?.nickname ?? user.displayName}
              </Text>
              <Text style={{ color: t.c.textMuted, fontSize: t.f(14) }} selectable>
                {user.username !== "unknown" ? `@${user.username}` : ""}
                {status ? `  ·  ${PRESENCE_LABEL[status]}` : ""}
              </Text>
              {user.status ? (
                <View style={{ flexDirection: "row", alignItems: "center", gap: t.s(6), marginTop: t.s(8), padding: t.s(10), borderRadius: t.s(12), backgroundColor: t.c.surfaceAlt, alignSelf: "flex-start", maxWidth: "100%" }}>
                  <Icon name="chatbubble-ellipses-outline" size={15} color={t.c.textMuted} />
                  <Text style={{ color: t.c.text, fontSize: t.f(14), flexShrink: 1 }} selectable>{user.status}</Text>
                </View>
              ) : null}
            </View>

            {!isMe ? (
              <View style={{ flexDirection: "row", gap: t.s(10) }}>
                <Pressable
                  onPress={() => openDm(false)}
                  disabled={!!busy}
                  accessibilityRole="button"
                  style={({ pressed }) => ({ flex: 1, flexDirection: "row", gap: t.s(8), alignItems: "center", justifyContent: "center", height: t.s(44), borderRadius: t.s(12), backgroundColor: t.c.accent, opacity: pressed ? 0.85 : 1 })}
                >
                  {busy === "message" ? <ActivityIndicator color="#fff" /> : <Icon name="chatbubble" size={18} color="#fff" />}
                  <Text style={{ color: "#fff", fontSize: t.f(15), fontWeight: "700" }}>Message</Text>
                </Pressable>
                <Pressable
                  onPress={() => openDm(true)}
                  disabled={!!busy}
                  accessibilityRole="button"
                  accessibilityLabel={`Call ${user.displayName}`}
                  style={({ pressed }) => ({ width: t.s(52), alignItems: "center", justifyContent: "center", height: t.s(44), borderRadius: t.s(12), backgroundColor: t.c.surfaceAlt, opacity: pressed ? 0.85 : 1 })}
                >
                  {busy === "call" ? <ActivityIndicator color={t.c.text} /> : <Icon name="call" size={18} color={t.c.text} />}
                </Pressable>
              </View>
            ) : null}

            {!isMe ? (
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: t.s(8) }}>
                {friends.blocked.some((u) => u.id === uid) ? (
                  <SmallAction icon="lock-open-outline" label="Unblock" onPress={() => friends.unblock(uid)} />
                ) : friends.friends.some((u) => u.id === uid) ? (
                  <SmallAction icon="person-remove-outline" label="Remove friend" onPress={() => friends.remove(uid)} />
                ) : friends.incoming.some((r) => r.user.id === uid) ? (
                  <SmallAction icon="checkmark" label="Accept request" onPress={() => friends.accept(friends.incoming.find((r) => r.user.id === uid)!)} />
                ) : friends.outgoing.some((r) => r.user.id === uid) ? (
                  <SmallAction icon="time-outline" label="Request sent" onPress={() => {}} />
                ) : user.username !== "unknown" ? (
                  <SmallAction icon="person-add-outline" label="Add friend" onPress={() => friends.add(user.username).then(toast)} />
                ) : null}
                {!friends.blocked.some((u) => u.id === uid) ? <SmallAction icon="ban-outline" label="Block" danger onPress={() => friends.block(uid).then(() => toast(`Blocked ${user.displayName}`))} /> : null}
              </View>
            ) : null}

            {user.bio ? (
              <Row label="About me">
                <Text style={{ color: t.c.text, fontSize: t.f(14.5), lineHeight: t.f(20) }} selectable>{user.bio}</Text>
              </Row>
            ) : null}

            {roles.length ? (
              <Row label={roles.length === 1 ? "Role" : "Roles"}>
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: t.s(6) }}>
                  {roles.map((r) => (
                    <View key={r.id} style={{ flexDirection: "row", alignItems: "center", gap: t.s(6), paddingHorizontal: t.s(10), paddingVertical: t.s(5), borderRadius: t.s(8), backgroundColor: t.c.surfaceAlt }}>
                      {r.iconUrl ? <Image source={{ uri: r.iconUrl }} style={{ width: t.s(14), height: t.s(14) }} contentFit="contain" /> : <View style={{ width: t.s(10), height: t.s(10), borderRadius: t.s(5), backgroundColor: r.color ?? t.c.textFaint }} />}
                      <Text style={{ color: t.c.text, fontSize: t.f(13), fontWeight: "600" }}>{r.name}</Text>
                    </View>
                  ))}
                </View>
              </Row>
            ) : null}

            {dateOf(user.createdAt) || dateOf(member?.joinedAt) ? (
              <Row label="Member since">
                <View style={{ gap: t.s(4) }}>
                  {dateOf(user.createdAt) ? <Text style={{ color: t.c.text, fontSize: t.f(14) }}>Flackle: {dateOf(user.createdAt)}</Text> : null}
                  {dateOf(member?.joinedAt) ? <Text style={{ color: t.c.text, fontSize: t.f(14) }}>This server: {dateOf(member?.joinedAt)}</Text> : null}
                </View>
              </Row>
            ) : null}
          </View>
        </ScrollView>
      </View>
    </Modal>
  );
}
