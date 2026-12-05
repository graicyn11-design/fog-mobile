import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { Platform, Pressable, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Sheet, type SheetAction } from "../../../components/Sheet";
import { useProfile } from "../../../components/ProfileSheet";
import { Button, EmptyState, Icon } from "../../../components/ui";
import { CallButton, ParticipantTile } from "../../../components/Voice";
import { disconnectVoiceMember, errorText, moveVoiceMember, serverDeafen, serverMute } from "../../../lib/admin";
import { can, loadPerms, PERM, usePerms } from "../../../lib/extras";
import type { VoiceParticipant } from "../../../lib/voice";
import { useSettings } from "../../../lib/settings";
import { useChat } from "../../../lib/store";
import { useTheme } from "../../../lib/theme/useTheme";
import { toast } from "../../../lib/toast";
import { callParticipants, useVoice } from "../../../lib/voice";

export default function VoiceScreen() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { serverId, channelId, answer } = useLocalSearchParams<{ serverId: string; channelId: string; answer?: string }>();
  // serverId "dm" means a call in a DM or group DM; channelId is then the conversation id.
  const isDm = serverId === "dm";
  const channel = useChat((s) => (isDm ? undefined : s.channels[serverId]?.find((c) => c.id === channelId)));
  const server = useChat((s) => (isDm ? undefined : s.servers.find((x) => x.id === serverId)));
  const conv = useChat((s) => (isDm ? s.conversations.find((c) => c.id === channelId) : undefined));
  const me = useChat((s) => s.me);
  const v = useVoice();
  const here = v.channelId === channelId && v.status !== "idle";
  const others = Object.values(v.channelStates[channelId] ?? {});
  const people = here ? callParticipants(v, me?.id, me?.displayName) : others;
  const name = (isDm ? conv?.name : channel?.name) ?? v.channelName ?? (isDm ? "Call" : "Voice");
  const alone = here && v.status === "connected" && isDm && people.length <= 1;
  const ptt = useSettings((st) => st.voiceInputMode) === "ptt";
  const perms = usePerms((st) => (isDm ? undefined : st.bySrv[serverId]));
  const serverChannels = useChat((st) => (isDm ? undefined : st.channels[serverId]));
  const voiceChannels = useMemo(() => (serverChannels ?? []).filter((c) => c.kind === "voice" && c.id !== channelId), [serverChannels, channelId]);
  const showProfile = useProfile((st) => st.show);
  const [menuFor, setMenuFor] = useState<VoiceParticipant | null>(null);
  const [moveFor, setMoveFor] = useState<VoiceParticipant | null>(null);
  useEffect(() => {
    if (!isDm) void loadPerms(serverId);
  }, [isDm, serverId]);

  const [menuPage, setMenuPage] = useState<"main" | "volume" | "screen">("main");
  const PRESETS = [0, 25, 50, 75, 100, 125, 150, 200, 300];
  const menu = (p: VoiceParticipant): SheetAction[] => {
    if (menuPage === "volume" || menuPage === "screen") {
      const cur = menuPage === "volume" ? v.userVolumes[p.id] ?? 100 : v.screenVolumes[p.id] ?? 100;
      return PRESETS.map((n) => ({
        label: `${n}%${n === 100 ? " (normal)" : ""}${cur === n ? "  ✓" : ""}`,
        icon: (n === 0 ? "volume-mute-outline" : n < 100 ? "volume-low-outline" : n === 100 ? "volume-medium-outline" : "volume-high-outline") as SheetAction["icon"],
        onPress: () => (menuPage === "volume" ? v.setUserVolume(p.id, n) : v.setScreenVolume(p.id, n)),
      }));
    }
    const acts: SheetAction[] = [{ label: "View profile", icon: "person-circle-outline", onPress: () => showProfile({ userId: p.id, serverId: isDm ? undefined : serverId, user: { id: p.id, username: p.name, displayName: p.name, avatarUrl: p.avatarUrl } }) }];
    if (p.id !== me?.id && here) {
      const mutedForMe = v.localMuted.includes(p.id);
      acts.push({ label: `Volume: ${v.userVolumes[p.id] ?? 100}%`, icon: "volume-medium-outline", onPress: () => setTimeout(() => { setMenuFor(p); setMenuPage("volume"); }, 250) });
      acts.push({ label: mutedForMe ? "Unmute for me" : "Mute for me", icon: mutedForMe ? "mic-outline" : "mic-off-outline", onPress: () => v.setLocalMute(p.id, !mutedForMe) });
      if (p.sharing) acts.push({ label: `Screen share volume: ${v.screenVolumes[p.id] ?? 100}%`, icon: "desktop-outline", onPress: () => setTimeout(() => { setMenuFor(p); setMenuPage("screen"); }, 250) });
    }
    if (isDm || p.id === me?.id) return acts;
    const fail = (e: unknown) => toast(errorText(e, "Couldn't do that. You may not have permission."));
    if (can(perms, PERM.MUTE_MEMBERS)) {
      acts.push({ label: "Mute for everyone", icon: "mic-off-outline", onPress: () => serverMute(serverId, channelId, p.id, true).then(() => toast(`Muted ${p.name}`)).catch(fail) });
      acts.push({ label: "Unmute for everyone", icon: "mic-outline", onPress: () => serverMute(serverId, channelId, p.id, false).then(() => toast(`Unmuted ${p.name}`)).catch(fail) });
    }
    if (can(perms, PERM.DEAFEN_MEMBERS)) {
      acts.push({ label: "Deafen for everyone", icon: "volume-mute-outline", onPress: () => serverDeafen(serverId, channelId, p.id, true).then(() => toast(`Deafened ${p.name}`)).catch(fail) });
      acts.push({ label: "Undeafen", icon: "volume-high-outline", onPress: () => serverDeafen(serverId, channelId, p.id, false).catch(fail) });
    }
    if (can(perms, PERM.MOVE_MEMBERS)) {
      if (voiceChannels.length) acts.push({ label: "Move to another channel", icon: "swap-horizontal-outline", onPress: () => setMoveFor(p) });
      acts.push({ label: "Disconnect", icon: "exit-outline", danger: true, onPress: () => disconnectVoiceMember(serverId, channelId, p.id).then(() => toast(`Disconnected ${p.name}`)).catch(fail) });
    }
    return acts;
  };
  // "Answer" on the call notification opens this screen with answer=1.
  useEffect(() => {
    if (!isDm || answer !== "1") return;
    router.setParams({ answer: undefined });
    const cur = useVoice.getState();
    if (cur.incoming?.conversationId === channelId) cur.answer();
    else if (cur.status === "idle" || cur.channelId !== channelId) cur.callDm({ id: channelId, name: conv?.name ?? cur.channelName ?? "Call" }, false);
    // Only when opened from the notification.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [answer, channelId, isDm]);

  const join = () => {
    if (isDm) v.callDm({ id: channelId, name });
    else if (channel) v.join(server, channel);
  };

  // Tiles fill the width: 2 per row on a phone, more on wider screens.
  const perRow = t.width >= 900 ? 5 : t.width >= 600 ? 4 : t.width >= 380 ? 3 : 2;
  const tile = Math.floor((Math.min(t.width, 900) - t.s(32)) / perRow);

  const status =
    alone ? "Calling…" :
    v.status === "connected" && here ? "Connected" : v.status === "joining" && here ? "Connecting…" : v.status === "failed" && here ? "Couldn't connect" : v.status === "leaving" && here ? "Leaving…" : null;

  return (
    <View style={{ flex: 1, backgroundColor: t.c.bg }}>
      <Stack.Screen
        options={{
          title: name,
          headerRight: () => (
            <View style={{ flexDirection: "row", gap: t.s(16) }}>
              {here && !v.demo ? (
                <Pressable onPress={() => v.watchVideo()} hitSlop={8} accessibilityLabel="See cameras and screens">
                  <Icon name="tv-outline" size={22} color={t.c.text} />
                </Pressable>
              ) : null}
              <Pressable onPress={() => router.push("/voice-settings")} hitSlop={8} accessibilityLabel="Voice settings">
                <Icon name="settings-outline" size={22} color={t.c.text} />
              </Pressable>
            </View>
          ),
        }}
      />
      <View style={{ alignItems: "center", paddingTop: t.s(18), gap: t.s(4) }}>
        <Text style={{ color: t.c.textFaint, fontSize: t.f(13) }}>{isDm ? (conv && conv.members.length > 2 ? "Group call" : "Call") : server?.name ?? v.serverName ?? ""}</Text>
        {status ? (
          <Text style={{ color: v.status === "connected" ? t.c.success : v.status === "failed" ? t.c.danger : t.c.warning, fontSize: t.f(14), fontWeight: "700" }}>{status}</Text>
        ) : null}
      </View>

      {people.length ? (
        <ScrollView contentContainerStyle={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "center", rowGap: t.s(22), padding: t.s(16), paddingTop: t.s(28) }}>
          {people.map((p) => (
            <ParticipantTile key={p.id} p={p} size={tile} onLongPress={() => { setMenuPage("main"); setMenuFor(p); }} />
          ))}
        </ScrollView>
      ) : (
        <EmptyState
          icon={isDm ? "call-outline" : "mic-outline"}
          title={here ? "Waiting for Flackle…" : isDm ? "No call right now" : "No one's here yet"}
          body={here ? undefined : isDm ? `Start a call to ring ${name}.` : "Join to start talking."}
        />
      )}

      {here && v.status === "failed" && v.error ? (
        <View style={{ marginHorizontal: t.s(20), marginBottom: t.s(12), padding: t.s(12), borderRadius: t.s(12), backgroundColor: t.c.surface, gap: t.s(10) }}>
          <Text style={{ color: t.c.text, fontSize: t.f(14), lineHeight: t.f(20) }}>{v.error}</Text>
          <View style={{ flexDirection: "row", gap: t.s(10) }}>
            <Button title="Try again" icon="refresh" kind="secondary" onPress={v.retry} style={{ flex: 1 }} />
            {!v.demo ? <Button title="Open page" icon="open-outline" kind="secondary" onPress={() => v.setShowPage(true)} style={{ flex: 1 }} /> : null}
          </View>
        </View>
      ) : null}

      {here && ptt && v.status === "connected" ? (
        <View style={{ alignItems: "center", paddingVertical: t.s(10) }}>
          <Pressable
            onPressIn={() => v.setTalking(true)}
            onPressOut={() => v.setTalking(false)}
            accessibilityRole="button"
            accessibilityLabel="Hold to talk"
            style={{ width: t.s(220), height: t.s(64), borderRadius: t.s(32), backgroundColor: v.talking ? t.c.success : t.c.surfaceAlt, alignItems: "center", justifyContent: "center", flexDirection: "row", gap: t.s(10) }}
          >
            <Icon name="mic" size={24} color={v.talking ? "#fff" : t.c.text} />
            <Text style={{ color: v.talking ? "#fff" : t.c.text, fontSize: t.f(16), fontWeight: "800" }}>{v.talking ? "Talking…" : "Hold to talk"}</Text>
          </Pressable>
        </View>
      ) : null}

      <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "center", columnGap: t.s(14), rowGap: t.s(10), paddingTop: t.s(14), paddingHorizontal: t.s(8), paddingBottom: insets.bottom + t.s(18), backgroundColor: t.c.surface, borderTopWidth: 1, borderTopColor: t.c.border }}>
        {here ? (
          <>
            <CallButton icon={v.muted ? "mic-off" : "mic"} label={v.muted ? "Unmute" : "Mute"} active={v.muted} onPress={v.toggleMute} />
            <CallButton icon={v.deafened ? "volume-mute" : "headset"} label={v.deafened ? "Undeafen" : "Deafen"} active={v.deafened} onPress={v.toggleDeafen} />
            <CallButton icon={v.camera ? "videocam" : "videocam-outline"} label={v.camera ? "Camera on" : "Camera"} active={v.camera} onPress={() => void v.toggleCamera()} />
            {Platform.OS === "android" || v.demo ? (
              <CallButton icon={v.sharing ? "stop-circle-outline" : "phone-portrait-outline"} label={v.sharing ? "Stop share" : "Share screen"} active={v.sharing} onPress={v.toggleScreenShare} />
            ) : null}
            <CallButton icon="call" label="Leave" danger onPress={v.leave} />
          </>
        ) : (
          <Button
            title={v.status !== "idle" ? `Switch to ${name}` : isDm ? (others.length ? "Join call" : "Start call") : "Join voice"}
            icon={isDm ? "call" : "mic"}
            onPress={join}
            disabled={!isDm && !channel}
            style={{ minWidth: t.s(220) }}
          />
        )}
      </View>
      <Sheet
        visible={!!menuFor}
        onClose={() => { setMenuFor(null); setMenuPage("main"); }}
        header={<Text style={{ color: t.c.text, fontSize: t.f(16), fontWeight: "800" }}>{menuPage === "volume" ? `${menuFor?.name}'s volume (just for you)` : menuPage === "screen" ? `${menuFor?.name}'s screen share volume` : menuFor?.name}</Text>}
        actions={menuFor ? menu(menuFor) : []}
      />
      <Sheet
        visible={!!moveFor}
        onClose={() => setMoveFor(null)}
        header={<Text style={{ color: t.c.text, fontSize: t.f(16), fontWeight: "800" }}>Move {moveFor?.name} to</Text>}
        actions={voiceChannels.map((c) => ({
          label: c.name,
          icon: "volume-medium-outline" as const,
          onPress: () => moveFor && moveVoiceMember(serverId, c.id, moveFor.id).then(() => toast(`Moved ${moveFor.name} to ${c.name}`)).catch((e) => toast(errorText(e, "Couldn't move them."))),
        }))}
      />
    </View>
  );
}
