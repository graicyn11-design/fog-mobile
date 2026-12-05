// Flackle's closed beta: invite codes you can give people so they can sign up.

import * as Clipboard from "expo-clipboard";
import { Stack } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, Share, Text, View } from "react-native";

import { ChoiceRow, FormScreen, Pill, Row, Section } from "../components/Form";
import { Button, EmptyState } from "../components/ui";
import { errorText } from "../lib/admin";
import { createBetaInvite, deleteBetaInvite, loadBetaInvites, type BetaInvites } from "../lib/security";
import { useTheme } from "../lib/theme/useTheme";
import { toast } from "../lib/toast";

export default function BetaInvitesScreen() {
  const t = useTheme();
  const [data, setData] = useState<BetaInvites | null>(null);
  const [uses, setUses] = useState<"1" | "3" | "5">("1");
  const [busy, setBusy] = useState(false);
  const reload = () => loadBetaInvites().then(setData).catch(() => setData({ canInvite: false, paused: false, admin: false, invites: [], joined: [] }));
  useEffect(() => {
    void reload();
  }, []);

  if (!data) return <ActivityIndicator style={{ marginTop: 40 }} color={t.c.accent} />;
  const left = data.quota != null ? Math.max(0, data.quota - (data.reserved ?? 0)) : undefined;

  return (
    <FormScreen>
      <Stack.Screen options={{ title: "Beta invites" }} />
      {!data.canInvite && !data.invites.length ? (
        <EmptyState icon="ticket-outline" title={data.paused ? "Invites are paused" : "No invites to give yet"} body="Flackle is invite-only right now. When you have invites to give, they show up here." />
      ) : (
        <>
          <Section title="New invite code" note={left != null ? `${left} invite${left === 1 ? "" : "s"} left to give.` : undefined}>
            <ChoiceRow icon="people-outline" label="How many people can use it" value={uses} options={[["1", "1"], ["3", "3"], ["5", "5"]]} onChange={setUses} />
            <View style={{ padding: t.s(12) }}>
              <Button
                title="Make a code"
                icon="ticket-outline"
                loading={busy}
                disabled={!data.canInvite || data.paused || left === 0}
                onPress={async () => {
                  setBusy(true);
                  try {
                    const code = await createBetaInvite(Number(uses));
                    toast("Code made");
                    await Clipboard.setStringAsync(code);
                    void reload();
                  } catch (e) {
                    toast(errorText(e, "Couldn't make a code."));
                  } finally {
                    setBusy(false);
                  }
                }}
              />
            </View>
          </Section>
          <Section title="Your codes">
            {!data.invites.length ? (
              <Text style={{ color: t.c.textFaint, padding: t.s(16) }}>No codes yet.</Text>
            ) : (
              data.invites.map((i) => (
                <Row
                  key={i.code}
                  icon="ticket-outline"
                  label={i.code}
                  note={`${i.uses}${i.maxUses ? ` of ${i.maxUses}` : ""} used`}
                  onPress={() => Share.share({ message: `Join me on Flackle! Sign up at https://flackle.com with the invite code ${i.code}` }).catch(() => {})}
                  right={
                    <View style={{ flexDirection: "row", gap: t.s(6) }}>
                      <Pill label="Copy" onPress={() => Clipboard.setStringAsync(i.code).then(() => toast("Copied"))} />
                      <Pill label="Delete" kind="danger" onPress={() => deleteBetaInvite(i.code).then(reload).catch((e) => toast(errorText(e, "Couldn't delete it.")))} />
                    </View>
                  }
                />
              ))
            )}
          </Section>
          {data.joined.length ? (
            <Section title="Joined with your codes">
              {data.joined.map((j, n) => (
                <Row key={n} icon="person-outline" label={j.name} note={j.at ? new Date(j.at).toLocaleDateString() : undefined} />
              ))}
            </Section>
          ) : null}
        </>
      )}
    </FormScreen>
  );
}
