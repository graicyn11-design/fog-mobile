// A Flackle invite link shown as a card, like Discord: server picture, name, who's online, and a
// Join button that joins right here in the app and opens the server.

import { Image } from "expo-image";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, Text, View } from "react-native";

import { landingChannel, useInvites } from "../lib/invites";
import { useChat } from "../lib/store";
import type { Theme } from "../lib/theme/useTheme";
import { toast } from "../lib/toast";
import { Avatar } from "./ui";

export function useJoinInvite() {
  const router = useRouter();
  const join = useInvites((s) => s.join);
  const [busy, setBusy] = useState(false);
  const go = async (code: string) => {
    if (busy) return;
    setBusy(true);
    try {
      const r = await join(code);
      const ch = landingChannel(r.serverId, r.channelId);
      if (ch) router.push({ pathname: "/channel/[serverId]/[channelId]", params: { serverId: r.serverId, channelId: ch } });
      else router.push("/(tabs)");
    } catch (e) {
      toast(e instanceof Error ? e.message : "Couldn't join this server");
    } finally {
      setBusy(false);
    }
  };
  return { go, busy };
}

export function InviteCard({ code, t, width }: { code: string; t: Theme; width: number }) {
  const entry = useInvites((s) => s.byCode[code]);
  const load = useInvites((s) => s.load);
  const isMember = useChat((s) => !!entry?.info && s.servers.some((x) => x.id === entry.info!.serverId));
  const { go, busy } = useJoinInvite();

  useEffect(() => {
    load(code);
  }, [code]); // eslint-disable-line react-hooks/exhaustive-deps

  const info = entry?.info;
  const invalid = entry?.status === "invalid";
  return (
    <View
      style={{
        width, marginTop: t.s(6), borderRadius: t.s(12), backgroundColor: t.c.surface, borderWidth: 1, borderColor: t.c.border, overflow: "hidden",
      }}
      accessibilityLabel={info ? `Invite to ${info.name}` : "Server invite"}
    >
      {info?.bannerUrl ? <Image source={{ uri: info.bannerUrl }} style={{ width: "100%", height: t.s(64) }} contentFit="cover" /> : null}
      <View style={{ padding: t.s(12), gap: t.s(10) }}>
        <Text style={{ color: t.c.textFaint, fontSize: t.f(11.5), fontWeight: "800", letterSpacing: 0.4 }}>
          {invalid ? "INVITE" : isMember ? "YOU'RE A MEMBER OF THIS SERVER" : "YOU'VE BEEN INVITED TO JOIN A SERVER"}
        </Text>
        <View style={{ flexDirection: "row", alignItems: "center", gap: t.s(12) }}>
          {info ? (
            <Avatar name={info.name} url={info.iconUrl} size={48} />
          ) : (
            <View style={{ width: t.s(48), height: t.s(48), borderRadius: t.s(14), backgroundColor: t.c.surfaceAlt, alignItems: "center", justifyContent: "center" }}>
              {invalid ? null : <ActivityIndicator color={t.c.textMuted} />}
            </View>
          )}
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={{ color: invalid ? t.c.danger : t.c.text, fontSize: t.f(16), fontWeight: "800" }} numberOfLines={1}>
              {invalid ? "Invalid invite" : info?.name ?? "Loading invite…"}
            </Text>
            {invalid ? (
              <Text style={{ color: t.c.textMuted, fontSize: t.f(12.5) }} numberOfLines={2}>
                {entry?.error ?? "This invite is invalid or has expired."}
              </Text>
            ) : info && (info.online != null || info.members != null) ? (
              <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", columnGap: t.s(10), rowGap: t.s(2), marginTop: t.s(2) }}>
                {info.online != null ? (
                  <View style={{ flexDirection: "row", alignItems: "center", gap: t.s(4) }}>
                    <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: t.c.success }} />
                    <Text style={{ color: t.c.textMuted, fontSize: t.f(12.5) }}>{info.online.toLocaleString()} online</Text>
                  </View>
                ) : null}
                {info.members != null ? (
                  <View style={{ flexDirection: "row", alignItems: "center", gap: t.s(4) }}>
                    <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: t.c.textFaint }} />
                    <Text style={{ color: t.c.textMuted, fontSize: t.f(12.5) }}>{info.members.toLocaleString()} members</Text>
                  </View>
                ) : null}
              </View>
            ) : null}
          </View>
          {info && !invalid ? (
            <Pressable
              onPress={() => go(code)}
              disabled={busy}
              accessibilityRole="button"
              accessibilityLabel={isMember ? `Open ${info.name}` : `Join ${info.name}`}
              style={({ pressed }) => ({
                paddingHorizontal: t.s(16), height: t.s(38), borderRadius: t.s(10), alignItems: "center", justifyContent: "center",
                backgroundColor: isMember ? t.c.surfaceAlt : t.c.success, opacity: pressed || busy ? 0.75 : 1,
              })}
            >
              {busy ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Text style={{ color: isMember ? t.c.text : "#fff", fontSize: t.f(14), fontWeight: "800" }}>{isMember ? "Open" : "Join"}</Text>
              )}
            </Pressable>
          ) : null}
        </View>
      </View>
    </View>
  );
}
