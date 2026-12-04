// Voice settings: push to talk, echo cancellation, noise suppression, automatic volume, which
// microphone, and where call sound plays (Android).

import { Stack } from "expo-router";
import { useEffect, useState } from "react";
import { Platform, Text } from "react-native";

import { ChoiceRow, FormScreen, Row, Section, SwitchRow } from "../components/Form";
import { Icon } from "../components/ui";
import { keepAliveNative } from "../lib/keepAlive";
import { useSettings, type Settings } from "../lib/settings";
import { useTheme } from "../lib/theme/useTheme";
import { useVoice } from "../lib/voice";

const ROUTE_LABEL: Record<string, string> = { auto: "Automatic", speaker: "Speaker", earpiece: "Earpiece", bluetooth: "Bluetooth", wired: "Headphones" };

export default function VoiceSettings() {
  const t = useTheme();
  const s = useSettings();
  const inCall = useVoice((v) => v.status === "connected");
  const mics = useVoice((v) => v.mics);
  const [routes, setRoutes] = useState<string[]>([]);

  useEffect(() => {
    try {
      setRoutes(keepAliveNative?.audioRoutes() ?? []);
    } catch {}
    if (useVoice.getState().status === "connected") useVoice.getState().loadMics();
  }, [inCall]);

  // Changes apply to a call right away.
  const change = <K extends keyof Settings>(k: K, v: Settings[K]) => {
    s.set(k, v);
    setTimeout(() => useVoice.getState().applyOptions(), 0);
  };

  return (
    <FormScreen>
      <Stack.Screen options={{ title: "Voice" }} />
      <Section title="Input mode" note={s.voiceInputMode === "ptt" ? "In a call, hold the Talk button to speak." : "Your mic sends whenever you speak."}>
        <ChoiceRow icon="mic-outline" label="Talk" value={s.voiceInputMode} options={[["voice", "When I speak"], ["ptt", "Push to talk"]]} onChange={(v) => change("voiceInputMode", v)} />
      </Section>

      <Section title="Microphone" note="Phones play calls right next to the mic, so echo cancellation stops others hearing themselves back. Leave it on unless you use headphones.">
        <SwitchRow icon="repeat-outline" label="Echo cancellation" value={s.voiceEchoCancellation} onChange={(v) => change("voiceEchoCancellation", v)} />
        <SwitchRow icon="leaf-outline" label="Noise suppression" note="Filters out background noise like fans and traffic." value={s.voiceNoiseSuppression} onChange={(v) => change("voiceNoiseSuppression", v)} />
        <SwitchRow icon="pulse-outline" label="Automatic volume" note="Keeps your voice at an even volume." value={s.voiceAutoGain} onChange={(v) => change("voiceAutoGain", v)} />
        {inCall && mics.length > 1 ? (
          <>
            <Row icon="radio-button-on-outline" label="Default microphone" onPress={() => change("voiceInputDevice", "")} right={!s.voiceInputDevice ? <Icon name="checkmark" size={20} color={t.c.accent} /> : <></>} />
            {mics.map((m) => (
              <Row key={m.id} icon="mic-circle-outline" label={m.label} onPress={() => change("voiceInputDevice", m.id)} right={s.voiceInputDevice === m.id ? <Icon name="checkmark" size={20} color={t.c.accent} /> : <></>} />
            ))}
          </>
        ) : (
          <Text style={{ color: t.c.textFaint, fontSize: t.f(12.5), padding: t.s(16) }}>{inCall ? "Only one microphone found." : "Join a call to pick a different microphone."}</Text>
        )}
      </Section>

      {Platform.OS === "android" && keepAliveNative ? (
        <Section title="Call sound" note="Where you hear calls. Automatic lets Android choose (headphones or Bluetooth when connected).">
          <ChoiceRow
            icon="volume-high-outline"
            label="Play calls through"
            value={s.voiceOutput}
            options={(["auto", "speaker", "earpiece", "bluetooth"] as const).filter((r) => r === "auto" || routes.includes(r) || s.voiceOutput === r).map((r) => [r, ROUTE_LABEL[r]] as [typeof r, string])}
            onChange={(v) => change("voiceOutput", v)}
          />
        </Section>
      ) : null}
    </FormScreen>
  );
}
