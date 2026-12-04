import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useEffect } from "react";
import { ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Button, EmptyState } from "../../../components/ui";
import { CallButton, ParticipantTile } from "../../../components/Voice";
import { useChat } from "../../../lib/store";
import { useTheme } from "../../../lib/theme/useTheme";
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
      <Stack.Screen options={{ title: name }} />
      <View style={{ alignItems: "center", paddingTop: t.s(18), gap: t.s(4) }}>
        <Text style={{ color: t.c.textFaint, fontSize: t.f(13) }}>{isDm ? (conv && conv.members.length > 2 ? "Group call" : "Call") : server?.name ?? v.serverName ?? ""}</Text>
        {status ? (
          <Text style={{ color: v.status === "connected" ? t.c.success : v.status === "failed" ? t.c.danger : t.c.warning, fontSize: t.f(14), fontWeight: "700" }}>{status}</Text>
        ) : null}
      </View>

      {people.length ? (
        <ScrollView contentContainerStyle={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "center", rowGap: t.s(22), padding: t.s(16), paddingTop: t.s(28) }}>
          {people.map((p) => (
            <ParticipantTile key={p.id} p={p} size={tile} />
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

      <View style={{ flexDirection: "row", justifyContent: "center", gap: t.s(22), paddingTop: t.s(14), paddingBottom: insets.bottom + t.s(18), backgroundColor: t.c.surface, borderTopWidth: 1, borderTopColor: t.c.border }}>
        {here ? (
          <>
            <CallButton icon={v.muted ? "mic-off" : "mic"} label={v.muted ? "Unmute" : "Mute"} active={v.muted} onPress={v.toggleMute} />
            <CallButton icon={v.deafened ? "volume-mute" : "headset"} label={v.deafened ? "Undeafen" : "Deafen"} active={v.deafened} onPress={v.toggleDeafen} />
            <CallButton icon={v.camera ? "videocam" : "videocam-outline"} label={v.camera ? "Camera on" : "Camera"} active={v.camera} onPress={() => void v.toggleCamera()} />
            {!v.demo ? <CallButton icon="tv-outline" label="Video" onPress={() => v.watchVideo()} /> : null}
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
    </View>
  );
}
