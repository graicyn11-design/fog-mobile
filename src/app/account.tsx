// Account: standing (warnings from Flackle's moderators), your data (ask for a copy), deleting
// your account (and taking that back), and Flackle membership.

import { Stack } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, Alert, Linking, Platform, Text, View } from "react-native";

import { FormScreen, Row, Section } from "../components/Form";
import { Icon } from "../components/ui";
import { cancelDeletion, deletionPending, loadDataRequests, loadWarnings, markWarningsSeen, requestData, type DataRequest, type Warning } from "../lib/account";
import { errorText } from "../lib/admin";
import { useTheme } from "../lib/theme/useTheme";
import { toast } from "../lib/toast";

const day = (at?: number) => (at ? new Date(at).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }) : "");

function openFlackle(path: string) {
  Linking.openURL(`https://flackle.com${path}`).catch(() => {});
}

export default function Account() {
  const t = useTheme();
  const [warnings, setWarnings] = useState<Warning[] | null>(null);
  const [requests, setRequests] = useState<DataRequest[] | null>(null);
  const [pending, setPending] = useState(false);

  const reload = () => {
    loadWarnings().then((w) => { setWarnings(w); if (w.some((x) => !x.seen)) void markWarningsSeen().catch(() => {}); }).catch(() => setWarnings([]));
    loadDataRequests().then(setRequests).catch(() => setRequests([]));
    deletionPending().then(setPending).catch(() => {});
  };
  useEffect(reload, []);

  const ask = (type: "data" | "delete") => {
    const go = () =>
      requestData(type)
        .then(() => { toast(type === "data" ? "Requested. Flackle emails you when it's ready." : "Your account will be deleted. You can take it back here until then."); reload(); })
        .catch((e) => toast(errorText(e, "Couldn't send the request.")));
    if (Platform.OS === "web") return void go();
    if (type === "data") Alert.alert("Request your data?", "Flackle prepares a copy of everything it has on you and emails you a link.", [{ text: "Cancel", style: "cancel" }, { text: "Request", onPress: go }]);
    else Alert.alert("Delete your account?", "Your account, messages and servers you own are removed for good once Flackle processes this. You can cancel until then.", [{ text: "Cancel", style: "cancel" }, { text: "Delete my account", style: "destructive", onPress: go }]);
  };

  const open = (requests ?? []).filter((r) => !r.fulfilledAt && !r.cancelledAt);

  return (
    <FormScreen>
      <Stack.Screen options={{ title: "Account" }} />
      <Section title="Account standing">
        {!warnings ? (
          <ActivityIndicator style={{ padding: t.s(16) }} color={t.c.accent} />
        ) : !warnings.length ? (
          <View style={{ flexDirection: "row", alignItems: "center", gap: t.s(12), padding: t.s(16) }}>
            <Icon name="shield-checkmark" size={26} color={t.c.success} />
            <Text style={{ flex: 1, color: t.c.text, fontSize: t.f(15) }}>All good. You have no warnings.</Text>
          </View>
        ) : (
          warnings.map((w) => (
            <Row key={w.id} icon="warning-outline" danger label={w.reason} note={[w.serverName, w.severity, day(w.at)].filter(Boolean).join(" · ")} />
          ))
        )}
      </Section>

      <Section title="Your data" note="A copy of your account, messages and uploads, emailed to you. Requests can take up to 30 days.">
        <Row icon="download-outline" label="Request my data" onPress={() => ask("data")} />
        {open.map((r) => (
          <Row key={r.id} icon="hourglass-outline" label={r.type === "delete" ? "Account deletion requested" : "Data copy requested"} note={`Asked ${day(r.submittedAt)}${r.dueAt ? ` · due by ${day(r.dueAt)}` : ""}`} />
        ))}
      </Section>

      <Section title="Membership">
        <Row icon="star-outline" label="Flackle membership" note="Lifts, bigger uploads, animated profile, card colors and more. Opens flackle.com." onPress={() => openFlackle("/app")} />
      </Section>

      <Section title="Delete account">
        {pending ? (
          <Row icon="arrow-undo-outline" label="Cancel account deletion" note="Your account is waiting to be deleted." onPress={() => cancelDeletion().then(() => { toast("Deletion cancelled"); reload(); }).catch((e) => toast(errorText(e, "Couldn't cancel it.")))} />
        ) : (
          <Row icon="trash-outline" danger label="Delete my account" onPress={() => ask("delete")} />
        )}
      </Section>
    </FormScreen>
  );
}
