// Invites: make one (how many uses, how long), see the server's invites and revoke them, and set
// the server's custom invite link (vanity).

import * as Clipboard from "expo-clipboard";
import { Stack, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, Share, Text, View } from "react-native";

import { ChoiceRow, Field, FormScreen, Pill, Row, Section, SwitchRow } from "../../components/Form";
import { Avatar, Button } from "../../components/ui";
import { errorText, loadInvites, makeInvite, pauseVanity, revokeInvite, setVanity, type ServerInvite } from "../../lib/admin";
import { can, loadPerms, PERM, usePerms } from "../../lib/extras";
import { useChat } from "../../lib/store";
import { useTheme } from "../../lib/theme/useTheme";
import { toast } from "../../lib/toast";

const link = (code: string) => `https://flackle.com/invite/${code}`;
const ago = (at?: number) => {
  if (!at) return "";
  const d = Math.floor((Date.now() - at) / 86400000);
  return d <= 0 ? "today" : d === 1 ? "yesterday" : `${d} days ago`;
};

export default function InvitesScreen() {
  const t = useTheme();
  const { serverId } = useLocalSearchParams<{ serverId: string }>();
  const server = useChat((s) => s.servers.find((x) => x.id === serverId));
  const me = useChat((s) => s.me);
  const perms = usePerms((s) => s.bySrv[serverId]);
  const owner = !!server?.ownerId && server.ownerId === me?.id;
  const manage = owner || can(perms, PERM.MANAGE_SERVER);
  const [list, setList] = useState<ServerInvite[] | null>(null);
  const [uses, setUses] = useState<"0" | "1" | "5" | "10" | "25" | "100">("0");
  const [expires, setExpires] = useState<"1800" | "3600" | "86400" | "604800" | "never">("604800");
  const [made, setMade] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [vanity, setVanityText] = useState("");
  const [vanityPaused, setVanityPaused] = useState(false);

  const reload = () => (manage ? loadInvites(serverId).then(setList).catch(() => setList([])) : Promise.resolve(setList([])));
  useEffect(() => {
    void loadPerms(serverId);
  }, [serverId]);
  useEffect(() => {
    void reload();
  }, [serverId, manage]);

  const create = async () => {
    setBusy(true);
    try {
      const code = await makeInvite(serverId, { maxUses: Number(uses), expiresIn: expires === "never" ? null : Number(expires) });
      setMade(code);
      void reload();
    } catch (e) {
      toast(errorText(e, "Couldn't make an invite."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <FormScreen>
      <Stack.Screen options={{ title: "Invites" }} />
      <Section title="New invite">
        <ChoiceRow icon="people-outline" label="How many uses" value={uses} options={[["0", "No limit"], ["1", "1"], ["5", "5"], ["10", "10"], ["25", "25"], ["100", "100"]]} onChange={setUses} />
        <ChoiceRow icon="time-outline" label="Expires after" value={expires} options={[["1800", "30 min"], ["3600", "1 hour"], ["86400", "1 day"], ["604800", "7 days"], ["never", "Never"]]} onChange={setExpires} />
        <View style={{ padding: t.s(12) }}>
          <Button title="Make invite" icon="link" onPress={create} loading={busy} />
        </View>
        {made ? (
          <View style={{ padding: t.s(14), gap: t.s(10), borderTopWidth: 1, borderTopColor: t.c.bg }}>
            <Text selectable style={{ color: t.c.text, fontSize: t.f(15), fontWeight: "700" }}>{link(made)}</Text>
            <View style={{ flexDirection: "row", gap: t.s(8) }}>
              <Pill label="Copy" icon="copy-outline" onPress={() => Clipboard.setStringAsync(link(made)).then(() => toast("Copied"))} />
              <Pill label="Share" icon="share-outline" kind="primary" onPress={() => Share.share({ message: link(made) }).catch(() => {})} />
            </View>
          </View>
        ) : null}
      </Section>

      {manage ? (
        <Section title="Custom invite link" note="A link like flackle.com/invite/yourname. Custom links may need the server to be lifted.">
          <Field label="Link name" value={vanity} onChangeText={(v) => setVanityText(v.replace(/[^a-zA-Z0-9-]/g, "").toLowerCase())} autoCapitalize="none" placeholder="night-owls" maxLength={32} />
          <View style={{ padding: t.s(12) }}>
            <Button
              title="Save custom link"
              kind="secondary"
              disabled={vanity.length < 2}
              onPress={() => setVanity(serverId, vanity).then(() => toast(`Saved: ${link(vanity)}`)).catch((e) => toast(errorText(e, "That link isn't available.")))}
            />
          </View>
          <SwitchRow
            label="Pause the custom link"
            note="Nobody can join with it while it's paused."
            value={vanityPaused}
            onChange={(v) => {
              setVanityPaused(v);
              pauseVanity(serverId, v).catch((e) => { setVanityPaused(!v); toast(errorText(e, "Couldn't change it.")); });
            }}
          />
        </Section>
      ) : null}

      {manage ? (
        <Section title="Active invites">
          {!list ? (
            <ActivityIndicator style={{ padding: t.s(16) }} color={t.c.accent} />
          ) : !list.length ? (
            <Text style={{ color: t.c.textFaint, padding: t.s(16) }}>No invites yet.</Text>
          ) : (
            list.map((i) => (
              <Row
                key={i.code}
                left={<Avatar name={i.creator?.displayName ?? "?"} url={i.creator?.avatarUrl} size={30} />}
                label={i.code}
                note={[`${i.uses}${i.maxUses ? ` / ${i.maxUses}` : ""} uses`, i.creator ? `by ${i.creator.displayName}` : null, ago(i.createdAt)].filter(Boolean).join(" · ")}
                onPress={() => Clipboard.setStringAsync(link(i.code)).then(() => toast("Copied"))}
                right={<Pill label="Revoke" kind="danger" onPress={() => revokeInvite(serverId, i.code).then(() => { toast("Invite revoked"); void reload(); }).catch((e) => toast(errorText(e, "Couldn't revoke it.")))} />}
              />
            ))
          )}
        </Section>
      ) : null}
    </FormScreen>
  );
}
