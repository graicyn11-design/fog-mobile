// Make a new server: a name and, if you like, an icon.

import { Stack, useRouter } from "expo-router";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";

import { Field, FormScreen, Section } from "../components/Form";
import { Avatar, Button, Icon } from "../components/ui";
import { createServer, errorText } from "../lib/admin";
import { useChat } from "../lib/store";
import { useTheme } from "../lib/theme/useTheme";
import { toast } from "../lib/toast";
import { pickImage, type PickedFile } from "../lib/util/pickImage";

export default function CreateServer() {
  const t = useTheme();
  const router = useRouter();
  const me = useChat((s) => s.me);
  const [name, setName] = useState(me ? `${me.username}'s server` : "");
  const [icon, setIcon] = useState<PickedFile | null>(null);
  const [busy, setBusy] = useState(false);

  const go = async () => {
    setBusy(true);
    try {
      await createServer(name.trim(), icon ?? undefined);
      toast(`Created ${name.trim()}`);
      router.back();
    } catch (e) {
      toast(errorText(e, "Couldn't create the server."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <FormScreen footer={<Button title="Create server" icon="add" onPress={go} loading={busy} disabled={!name.trim()} />}>
      <Stack.Screen options={{ title: "Create a server" }} />
      <View style={{ alignItems: "center", marginTop: t.s(24), gap: t.s(10) }}>
        <Pressable onPress={() => pickImage([1, 1]).then((f) => f && setIcon(f))} accessibilityLabel="Pick a server icon">
          {icon ? (
            <Avatar name={name || "S"} url={icon.uri} size={92} square />
          ) : (
            <View style={{ width: t.s(92), height: t.s(92), borderRadius: t.s(28), borderWidth: 2, borderStyle: "dashed", borderColor: t.c.textFaint, alignItems: "center", justifyContent: "center", gap: 2 }}>
              <Icon name="camera-outline" size={26} color={t.c.textMuted} />
              <Text style={{ color: t.c.textMuted, fontSize: t.f(11), fontWeight: "700" }}>ICON</Text>
            </View>
          )}
        </Pressable>
        <Text style={{ color: t.c.textMuted, fontSize: t.f(13.5), textAlign: "center", marginHorizontal: t.s(30) }}>Your server is where you and your friends hang out. You can change all of this later.</Text>
      </View>
      <Section>
        <Field label="Server name" value={name} onChangeText={setName} maxLength={100} autoFocus />
      </Section>
    </FormScreen>
  );
}
