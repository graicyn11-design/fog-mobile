// Password and security, like Flackle's: change your password or email, two-factor login (with
// your authenticator app on this phone), backup codes, the devices you're signed in on, and
// recent security events.

import * as Clipboard from "expo-clipboard";
import { Stack } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, Alert, Linking, Platform, Text, View } from "react-native";

import { Field, FormScreen, Pill, Row, Section } from "../components/Form";
import { Button } from "../components/ui";
import { errorText } from "../lib/admin";
import {
  changeEmail, changePassword, clearSecurityEvents, confirmTwoFactor, disableTwoFactor, endSession, eventLabel, loadSecurityEvents, loadSessions,
  loadTwoFactor, newBackupCodes, otpauthLink, setupTwoFactor, type SecurityEvent, type Session, type TwoFactor,
} from "../lib/security";
import { useChat } from "../lib/store";
import { useTheme } from "../lib/theme/useTheme";
import { toast } from "../lib/toast";

const when = (at?: number) => (at ? new Date(at).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "");

function confirm(title: string, body: string, ok: string, go: () => void) {
  if (Platform.OS === "web") return go();
  Alert.alert(title, body, [{ text: "Cancel", style: "cancel" }, { text: ok, style: "destructive", onPress: go }]);
}

export default function Security() {
  const t = useTheme();
  const me = useChat((s) => s.me);
  const [page, setPage] = useState<"" | "password" | "email" | "2fa-on" | "2fa-off" | "codes">("");
  const [cur, setCur] = useState("");
  const [next, setNext] = useState("");
  const [again, setAgain] = useState("");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [tfa, setTfa] = useState<TwoFactor | null>(null);
  const [secret, setSecret] = useState<{ secret: string; uri?: string } | null>(null);
  const [codes, setCodes] = useState<string[] | null>(null);
  const [sessions, setSessions] = useState<Session[] | null>(null);
  const [events, setEvents] = useState<SecurityEvent[] | null>(null);

  const reload = () => {
    loadTwoFactor().then(setTfa).catch(() => setTfa(null));
    loadSessions().then(setSessions).catch(() => setSessions([]));
    loadSecurityEvents().then(setEvents).catch(() => setEvents([]));
  };
  useEffect(reload, []);

  const open = (p: typeof page) => {
    setPage(page === p ? "" : p);
    setCur("");
    setNext("");
    setAgain("");
    setEmail("");
    setCode("");
    setSecret(null);
  };

  const run = async (fn: () => Promise<void>, fail: string) => {
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      toast(errorText(e, fail));
    } finally {
      setBusy(false);
    }
  };

  const strong = next.length >= 8 && /[A-Za-z]/.test(next) && /\d/.test(next);

  return (
    <FormScreen>
      <Stack.Screen options={{ title: "Password and security" }} />
      <Section title="Sign-in">
        <Row icon="key-outline" label="Change password" onPress={() => open("password")} />
        {page === "password" ? (
          <View>
            <Field label="Current password" value={cur} onChangeText={setCur} secureTextEntry autoCapitalize="none" />
            <Field label="New password" value={next} onChangeText={setNext} secureTextEntry autoCapitalize="none" note="At least 8 characters, with letters and numbers." />
            <Field label="New password again" value={again} onChangeText={setAgain} secureTextEntry autoCapitalize="none" />
            <View style={{ padding: t.s(12) }}>
              <Button
                title="Change password"
                loading={busy}
                disabled={!cur || !strong || next !== again}
                onPress={() => run(async () => { await changePassword(cur, next); toast("Password changed"); open(""); }, "Couldn't change your password. Check your current password.")}
              />
            </View>
          </View>
        ) : null}
        <Row icon="mail-outline" label="Change email" onPress={() => open("email")} />
        {page === "email" ? (
          <View>
            <Field label="New email" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" />
            <Field label="Your password" value={cur} onChangeText={setCur} secureTextEntry autoCapitalize="none" />
            <View style={{ padding: t.s(12) }}>
              <Button
                title="Change email"
                loading={busy}
                disabled={!/^\S+@\S+\.\S+$/.test(email) || !cur}
                onPress={() => run(async () => { await changeEmail(email.trim(), cur); toast("Check your new email to confirm it."); open(""); }, "Couldn't change your email.")}
              />
            </View>
          </View>
        ) : null}
      </Section>

      <Section title="Two-factor login" note="Asks for a code from an authenticator app (like Google Authenticator or 1Password) when you sign in.">
        {!tfa ? (
          <ActivityIndicator style={{ padding: t.s(16) }} color={t.c.accent} />
        ) : tfa.enabled ? (
          <>
            <Row icon="shield-checkmark" label="On" note={`${tfa.backupCodesLeft} backup code${tfa.backupCodesLeft === 1 ? "" : "s"} left`} />
            <Row icon="refresh-outline" label="Make new backup codes" onPress={() => open("codes")} />
            {page === "codes" ? (
              <View>
                <Field label="Your password" value={cur} onChangeText={setCur} secureTextEntry autoCapitalize="none" />
                <Field label="Code from your app" value={code} onChangeText={setCode} keyboardType="number-pad" maxLength={6} />
                <View style={{ padding: t.s(12) }}>
                  <Button title="Make new codes" loading={busy} disabled={!cur || code.length < 6} onPress={() => run(async () => { setCodes(await newBackupCodes(cur, code)); open(""); reload(); }, "Couldn't make new codes.")} />
                </View>
              </View>
            ) : null}
            <Row icon="close-circle-outline" danger label="Turn off two-factor login" onPress={() => open("2fa-off")} />
            {page === "2fa-off" ? (
              <View>
                <Field label="Your password" value={cur} onChangeText={setCur} secureTextEntry autoCapitalize="none" />
                <Field label="Code from your app (or a backup code)" value={code} onChangeText={setCode} autoCapitalize="none" />
                <View style={{ padding: t.s(12) }}>
                  <Button title="Turn off" kind="danger" loading={busy} disabled={!cur || code.trim().length < 6} onPress={() => run(async () => { await disableTwoFactor(cur, code); toast("Two-factor login is off"); open(""); reload(); }, "Couldn't turn it off. Check the code.")} />
                </View>
              </View>
            ) : null}
          </>
        ) : !tfa.available ? (
          <Row icon="shield-outline" label="Not available for your account yet" />
        ) : (
          <>
            <Row icon="shield-outline" label="Turn on two-factor login" onPress={() => open("2fa-on")} />
            {page === "2fa-on" ? (
              !secret ? (
                <View>
                  <Field label="Your password" value={cur} onChangeText={setCur} secureTextEntry autoCapitalize="none" />
                  <View style={{ padding: t.s(12) }}>
                    <Button title="Continue" loading={busy} disabled={!cur} onPress={() => run(async () => setSecret(await setupTwoFactor(cur)), "Couldn't start. Check your password.")} />
                  </View>
                </View>
              ) : (
                <View style={{ padding: t.s(14), gap: t.s(10) }}>
                  <Text style={{ color: t.c.text, fontSize: t.f(14), lineHeight: t.f(20) }}>
                    1. Add Flackle to your authenticator app: tap the button, or type this key into the app.
                  </Text>
                  <Text selectable style={{ color: t.c.text, fontFamily: "monospace", fontSize: t.f(15), backgroundColor: t.c.surfaceAlt, padding: t.s(10), borderRadius: t.s(8) }}>{secret.secret}</Text>
                  <View style={{ flexDirection: "row", gap: t.s(8), flexWrap: "wrap" }}>
                    <Pill label="Open authenticator app" kind="primary" icon="open-outline" onPress={() => Linking.openURL(otpauthLink(secret.secret, me?.username ?? "account", secret.uri)).catch(() => toast("No authenticator app found. Type the key in instead."))} />
                    <Pill label="Copy key" icon="copy-outline" onPress={() => Clipboard.setStringAsync(secret.secret).then(() => toast("Copied"))} />
                  </View>
                  <Text style={{ color: t.c.text, fontSize: t.f(14) }}>2. Type the 6-digit code it shows.</Text>
                  <Field label="Code" value={code} onChangeText={setCode} keyboardType="number-pad" maxLength={6} />
                  <Button title="Turn on" loading={busy} disabled={code.length < 6} onPress={() => run(async () => { setCodes(await confirmTwoFactor(code)); open(""); reload(); toast("Two-factor login is on"); }, "That code didn't work. Try the newest one.")} />
                </View>
              )
            ) : null}
          </>
        )}
        {codes?.length ? (
          <View style={{ padding: t.s(14), gap: t.s(8), borderTopWidth: 1, borderTopColor: t.c.bg }}>
            <Text style={{ color: t.c.warning, fontSize: t.f(14), fontWeight: "700" }}>Save these backup codes somewhere safe. Each one works once if you lose your phone.</Text>
            <Text selectable style={{ color: t.c.text, fontFamily: "monospace", fontSize: t.f(15), lineHeight: t.f(24) }}>{codes.join("\n")}</Text>
            <Pill label="Copy all" icon="copy-outline" onPress={() => Clipboard.setStringAsync(codes.join("\n")).then(() => toast("Copied"))} />
          </View>
        ) : null}
      </Section>

      <Section title="Where you're signed in">
        {!sessions ? (
          <ActivityIndicator style={{ padding: t.s(16) }} color={t.c.accent} />
        ) : (
          <>
            {sessions.map((s) => (
              <Row
                key={s.id}
                icon={/Android|iPhone/.test(s.device) ? "phone-portrait-outline" : "desktop-outline"}
                label={`${s.device}${s.current ? " (this device)" : ""}`}
                note={[s.location, s.lastUsedAt ? `active ${when(s.lastUsedAt)}` : null].filter(Boolean).join(" · ")}
                right={s.current ? <></> : <Pill label="Sign out" kind="danger" onPress={() => endSession(s.id).then(() => { toast("Signed out there"); reload(); }).catch((e) => toast(errorText(e, "Couldn't sign it out.")))} />}
              />
            ))}
            {sessions.filter((s) => !s.current).length > 1 ? (
              <Row
                icon="log-out-outline"
                danger
                label="Sign out everywhere else"
                onPress={() =>
                  confirm("Sign out everywhere else?", "Every other device and browser is signed out.", "Sign out", () =>
                    void Promise.all(sessions.filter((s) => !s.current).map((s) => endSession(s.id).catch(() => {}))).then(() => { toast("Signed out everywhere else"); reload(); })
                  )
                }
              />
            ) : null}
          </>
        )}
      </Section>

      <Section title="Recent security events">
        {!events ? (
          <ActivityIndicator style={{ padding: t.s(16) }} color={t.c.accent} />
        ) : !events.length ? (
          <Text style={{ color: t.c.textFaint, padding: t.s(16) }}>Nothing recent.</Text>
        ) : (
          <>
            {events.slice(0, 30).map((e, i) => (
              <Row key={i} icon="finger-print-outline" label={eventLabel(e.type)} note={[e.device, when(e.at)].filter(Boolean).join(" · ")} />
            ))}
            <Row icon="trash-outline" label="Clear the list" onPress={() => clearSecurityEvents().then(() => setEvents([])).catch(() => toast("Couldn't clear it."))} />
          </>
        )}
      </Section>
    </FormScreen>
  );
}
