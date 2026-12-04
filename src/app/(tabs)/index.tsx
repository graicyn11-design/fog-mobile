// Servers tab. Phones: server rail + channel list, tapping a channel opens it full screen.
// Tablets / landscape: rail + channels + the open channel side by side.

import { useRouter } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { ChatView } from "../../components/ChatView";
import { ChannelList, ServerRail } from "../../components/Lists";
import { EmptyState } from "../../components/ui";
import { VoiceBar } from "../../components/Voice";
import type { Channel } from "../../lib/flackle/types";
import { useChat } from "../../lib/store";
import { useTheme } from "../../lib/theme/useTheme";

export default function ServersTab() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const [open, setOpen] = useState<Channel | null>(null);
  const selectedServerId = useChat((s) => s.selectedServerId);
  const current = open && open.serverId === selectedServerId ? open : null;

  const onOpen = (c: Channel) => {
    if (c.kind === "voice") router.push({ pathname: "/voice/[serverId]/[channelId]", params: { serverId: c.serverId, channelId: c.id } });
    else if (c.kind === "stats") router.push({ pathname: "/stats/[serverId]/[channelId]", params: { serverId: c.serverId, channelId: c.id } });
    else if (t.wide) setOpen(c);
    else router.push({ pathname: "/channel/[serverId]/[channelId]", params: { serverId: c.serverId, channelId: c.id } });
  };

  return (
    <View style={{ flex: 1, backgroundColor: t.c.rail, paddingTop: insets.top }}>
    {t.wide ? null : <VoiceBar />}
    <View style={{ flex: 1, flexDirection: "row", paddingLeft: insets.left }}>
      <ServerRail />
      <View style={{ width: t.wide ? Math.min(320, t.width * 0.3) : undefined, flex: t.wide ? undefined : 1, borderTopLeftRadius: t.s(16), overflow: "hidden" }}>
        <ChannelList onOpen={onOpen} activeChannelId={current?.id} />
      </View>
      {t.wide ? (
        <View style={{ flex: 1, borderLeftWidth: 1, borderLeftColor: t.c.border, backgroundColor: t.c.bg, paddingRight: insets.right }}>
          {current ? (
            <ChatView
              scope={{ kind: "channel", serverId: current.serverId, channelId: current.id }}
              title={current.name}
              startLabel={current.topic ?? `This is the start of #${current.name}.`}
              atScreenBottom={false}
            />
          ) : (
            <>
              <VoiceBar />
              <EmptyState icon="chatbox-ellipses-outline" title="Pick a channel" body="Choose a channel on the left to start reading." />
            </>
          )}
        </View>
      ) : null}
    </View>
    </View>
  );
}
