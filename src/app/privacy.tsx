// Privacy & safety, like Flackle's: whether people see what you're listening to or playing (and
// which apps never show), how messages from people you've blocked look, warnings in group DMs,
// and your blocked list.

import { Stack, useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, Text, View } from "react-native";

import { ChoiceRow, Field, FormScreen, Pill, Row, Section, SwitchRow } from "../components/Form";
import { loadActivitySettings, saveActivitySettings } from "../lib/account";
import { errorText } from "../lib/admin";
import { appName, usePeople } from "../lib/members";
import { useSettings } from "../lib/settings";
import { useChat } from "../lib/store";
import { useTheme } from "../lib/theme/useTheme";
import { toast } from "../lib/toast";

export default function Privacy() {
  const t = useTheme();
  const router = useRouter();
  const blockedMessages = useSettings((s) => s.blockedMessages);
  const groupWarn = useSettings((s) => s.groupDmBlockedWarnings);
  const set = useSettings((s) => s.set);
  const me = useChat((s) => s.me);
  const myActivity = usePeople((s) => (me ? s.activities[me.id] : undefined));
  const [activity, setActivity] = useState<{ sharing: boolean; hiddenApps: string[] } | null>(null);
  const [newApp, setNewApp] = useState("");

  useEffect(() => {
    loadActivitySettings().then(setActivity).catch(() => setActivity({ sharing: true, hiddenApps: [] }));
  }, []);

  const saveActivity = (v: { sharing: boolean; hiddenApps: string[] }) => {
    const before = activity;
    setActivity(v);
    saveActivitySettings(v).catch((e) => { setActivity(before); toast(errorText(e, "Couldn't save.")); });
  };

  const current = myActivity ? appName(myActivity.app) : null;

  return (
    <FormScreen>
      <Stack.Screen options={{ title: "Privacy & safety" }} />
      <Section title="Activity" note="Your activity is the music or game Flackle's desktop app sees you using.">
        {!activity ? (
          <ActivityIndicator style={{ padding: t.s(16) }} color={t.c.accent} />
        ) : (
          <>
            <SwitchRow icon="musical-notes-outline" label="Share my activity" note="Show what you're listening to or playing on your profile." value={activity.sharing} onChange={(v) => saveActivity({ ...activity, sharing: v })} />
            {activity.sharing ? (
              <>
                <View style={{ paddingHorizontal: t.s(16), paddingTop: t.s(12) }}>
                  <Text style={{ color: t.c.textMuted, fontSize: t.f(12.5), fontWeight: "700" }}>Never show these apps</Text>
                </View>
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: t.s(8), padding: t.s(16) }}>
                  {activity.hiddenApps.length ? (
                    activity.hiddenApps.map((a) => <Pill key={a} label={`${appName(a)}  ✕`} onPress={() => saveActivity({ ...activity, hiddenApps: activity.hiddenApps.filter((x) => x !== a) })} />)
                  ) : (
                    <Text style={{ color: t.c.textFaint }}>None hidden</Text>
                  )}
                </View>
                {current && myActivity?.app && !activity.hiddenApps.includes(myActivity.app) ? (
                  <Row icon="eye-off-outline" label={`Hide ${current}`} note="What you're using right now" onPress={() => saveActivity({ ...activity, hiddenApps: [...activity.hiddenApps, myActivity.app!] })} />
                ) : null}
                <Field
                  label="Hide another app"
                  value={newApp}
                  onChangeText={setNewApp}
                  autoCapitalize="none"
                  placeholder="spotify"
                  returnKeyType="done"
                  onSubmitEditing={() => {
                    const a = newApp.trim().toLowerCase();
                    if (a && !activity.hiddenApps.includes(a)) saveActivity({ ...activity, hiddenApps: [...activity.hiddenApps, a] });
                    setNewApp("");
                  }}
                />
              </>
            ) : null}
          </>
        )}
      </Section>

      <Section title="Blocking">
        <ChoiceRow
          icon="eye-outline"
          label="Messages from people you've blocked"
          value={blockedMessages}
          options={[["hide", "Hide"], ["collapsed", "Collapsed"], ["normal", "Show"]]}
          onChange={(v) => set("blockedMessages", v)}
        />
        <SwitchRow icon="warning-outline" label="Group DM warnings" note="Warn me when I open a group chat with someone I've blocked." value={groupWarn} onChange={(v) => set("groupDmBlockedWarnings", v)} />
        <Row icon="ban-outline" label="Blocked people" onPress={() => router.push({ pathname: "/friends", params: { tab: "blocked" } })} />
      </Section>
    </FormScreen>
  );
}
