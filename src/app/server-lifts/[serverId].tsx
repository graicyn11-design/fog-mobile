// What lifts give a server: its level, the role lifters get, and the invite page's look.

import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, Text, View } from "react-native";

import { ColorDots, Field, FormScreen, Pill, Row, Section } from "../../components/Form";
import { Sheet } from "../../components/Sheet";
import { Button } from "../../components/ui";
import { errorText, loadLiftInfo, loadRolesFull, saveInviteStyle, setInviteStyleImage, setSupporterRole, type LiftInfo, type RoleFull } from "../../lib/admin";
import { useTheme } from "../../lib/theme/useTheme";
import { toast } from "../../lib/toast";
import { pickImage } from "../../lib/util/pickImage";

export default function ServerLifts() {
  const t = useTheme();
  const router = useRouter();
  const { serverId } = useLocalSearchParams<{ serverId: string }>();
  const [info, setInfo] = useState<LiftInfo | null>(null);
  const [roles, setRoles] = useState<RoleFull[]>([]);
  const [picking, setPicking] = useState(false);
  const [tagline, setTagline] = useState("");
  const [accent, setAccent] = useState<string | null>(null);

  const reload = () =>
    loadLiftInfo(serverId)
      .then((i) => {
        setInfo(i);
        setTagline(i.inviteStyle?.tagline ?? "");
        setAccent(i.inviteStyle?.accentColor ?? null);
      })
      .catch(() => setInfo({ level: 0, count: 0 }));
  useEffect(() => {
    void reload();
    loadRolesFull(serverId).then(setRoles).catch(() => {});
  }, [serverId]);

  if (!info) return <ActivityIndicator style={{ marginTop: 40 }} color={t.c.accent} />;
  const supporter = roles.find((r) => r.id === info.supporterRoleId);

  const image = (kind: "background" | "banner", remove = false) =>
    (remove ? Promise.resolve(null) : pickImage(kind === "banner" ? [3, 1] : [16, 9])).then((f) => {
      if (!remove && !f) return;
      return setInviteStyleImage(serverId, kind, f)
        .then(() => toast(remove ? "Removed" : "Saved"))
        .then(reload)
        .catch((e) => toast(errorText(e, "Couldn't save it. The invite page look needs a higher lift level.")));
    });

  return (
    <FormScreen>
      <Stack.Screen options={{ title: "Lifts" }} />
      <Section title="This server">
        <Row icon="rocket" label={`Level ${info.level}`} note={`${info.count} lift${info.count === 1 ? "" : "s"}${info.nextLevelAt ? ` · ${Math.max(0, info.nextLevelAt - info.count)} more for the next level` : ""}`} />
        <Row icon="add-circle-outline" label="Lift this server" onPress={() => router.push({ pathname: "/lifts", params: { server: serverId } })} />
      </Section>
      <Section title="Lifter role" note="People get this role automatically while they lift the server.">
        <Row icon="ribbon-outline" label={supporter ? supporter.name : "None"} onPress={() => setPicking(true)} />
      </Section>
      <Section title="Invite page" note="How this server's invite link looks. Needs a higher lift level.">
        <Field label="Tagline" value={tagline} onChangeText={setTagline} maxLength={120} placeholder="A cozy place for night owls" />
        <View style={{ paddingHorizontal: t.s(16), paddingTop: t.s(10) }}>
          <Text style={{ color: t.c.textMuted, fontSize: t.f(12.5), fontWeight: "700" }}>Accent color</Text>
        </View>
        <ColorDots value={accent} onChange={setAccent} allowNone />
        <View style={{ padding: t.s(12) }}>
          <Button
            title="Save invite page"
            kind="secondary"
            onPress={() => saveInviteStyle(serverId, { tagline: tagline.trim() || null, accentColor: accent }).then(() => toast("Saved")).catch((e) => toast(errorText(e, "Couldn't save it. The invite page look needs a higher lift level.")))}
          />
        </View>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: t.s(8), padding: t.s(14) }}>
          <Pill label={info.inviteStyle?.backgroundUrl ? "Change background" : "Add background"} icon="image-outline" onPress={() => void image("background")} />
          {info.inviteStyle?.backgroundUrl ? <Pill label="Remove background" kind="danger" onPress={() => void image("background", true)} /> : null}
          <Pill label={info.inviteStyle?.bannerUrl ? "Change banner" : "Add banner"} icon="image-outline" onPress={() => void image("banner")} />
          {info.inviteStyle?.bannerUrl ? <Pill label="Remove banner" kind="danger" onPress={() => void image("banner", true)} /> : null}
        </View>
      </Section>
      <Sheet
        visible={picking}
        onClose={() => setPicking(false)}
        header={<Text style={{ color: t.c.text, fontSize: t.f(16), fontWeight: "800" }}>Role for lifters</Text>}
        actions={[
          { label: "None", icon: "close-circle-outline", onPress: () => setSupporterRole(serverId, null).then(reload).catch((e) => toast(errorText(e, "Couldn't change it."))) },
          ...roles.filter((r) => !r.everyone).map((r) => ({ label: r.name, icon: "ribbon-outline" as const, onPress: () => setSupporterRole(serverId, r.id).then(reload).catch((e) => toast(errorText(e, "Couldn't change it."))) })),
        ]}
      />
    </FormScreen>
  );
}
