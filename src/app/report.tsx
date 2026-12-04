// Report a message or a person to Flackle's moderators, with the same choices Flackle offers.

import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";

import { Field, FormScreen, Section, SwitchRow } from "../components/Form";
import { Button, Icon } from "../components/ui";
import { REPORT_CATEGORIES, sendReport, type ReportTarget } from "../lib/account";
import { errorText } from "../lib/admin";
import { useTheme } from "../lib/theme/useTheme";
import { toast } from "../lib/toast";

export default function Report() {
  const t = useTheme();
  const router = useRouter();
  const p = useLocalSearchParams<{ kind: "user" | "message"; userId?: string; messageId?: string; serverId?: string; channelId?: string; conversationId?: string; name?: string }>();
  const [category, setCategory] = useState<string | null>(null);
  const [details, setDetails] = useState("");
  const [ongoing, setOngoing] = useState(false);
  const [danger, setDanger] = useState(false);
  const [busy, setBusy] = useState(false);

  const target: ReportTarget =
    p.kind === "message"
      ? { kind: "message", messageId: String(p.messageId), userId: p.userId, serverId: p.serverId, channelId: p.channelId, conversationId: p.conversationId }
      : { kind: "user", userId: String(p.userId) };

  const send = async () => {
    if (!category) return;
    setBusy(true);
    try {
      await sendReport(target, { category, details, ongoing, danger });
      toast("Thanks. Flackle's moderators will look at it.");
      router.back();
    } catch (e) {
      toast(errorText(e, "Couldn't send the report."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <FormScreen footer={<Button title="Send report" icon="flag" kind="danger" onPress={send} loading={busy} disabled={!category} />}>
      <Stack.Screen options={{ title: p.kind === "message" ? "Report message" : `Report ${p.name ?? "user"}` }} />
      <Section title="What's wrong?">
        {REPORT_CATEGORIES.map((c) => (
          <Pressable
            key={c.id}
            onPress={() => setCategory(c.id)}
            accessibilityRole="radio"
            accessibilityState={{ selected: category === c.id }}
            style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: t.s(12), paddingHorizontal: t.s(16), minHeight: t.s(48), backgroundColor: pressed ? t.c.surfaceAlt : "transparent", borderBottomWidth: 1, borderBottomColor: t.c.bg })}
          >
            <Icon name={category === c.id ? "radio-button-on" : "radio-button-off"} size={20} color={category === c.id ? t.c.accent : t.c.textFaint} />
            <Text style={{ color: t.c.text, fontSize: t.f(15.5) }}>{c.label}</Text>
          </Pressable>
        ))}
      </Section>
      <Section>
        <Field label="Anything else moderators should know? (optional)" value={details} onChangeText={setDetails} multiline maxLength={1000} />
        <SwitchRow label="This is still happening" value={ongoing} onChange={setOngoing} />
        <SwitchRow label="Someone is in immediate danger" value={danger} onChange={setDanger} />
      </Section>
      {danger ? (
        <View style={{ margin: t.s(14), padding: t.s(14), borderRadius: t.s(12), backgroundColor: t.c.danger + "22", gap: t.s(6) }}>
          <Text style={{ color: t.c.text, fontSize: t.f(14), fontWeight: "700" }}>If someone's life is in danger, contact your local emergency services now.</Text>
        </View>
      ) : null}
    </FormScreen>
  );
}
