// A group DM's settings: its picture and name, who's in it (add or remove people), and leaving.

import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { Alert, Platform, Pressable, Text, View } from "react-native";

import { Field, FormScreen, Pill, Row, Section } from "../../components/Form";
import { useProfile } from "../../components/ProfileSheet";
import { Sheet } from "../../components/Sheet";
import { Avatar, Button, Icon } from "../../components/ui";
import { errorText } from "../../lib/admin";
import { addGroupMembers, leaveGroup, removeGroupMember, renameGroup, setGroupIcon, useFriends } from "../../lib/social";
import { useChat } from "../../lib/store";
import { useTheme } from "../../lib/theme/useTheme";
import { toast } from "../../lib/toast";
import { pickImage } from "../../lib/util/pickImage";

export default function GroupSettings() {
  const t = useTheme();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const conv = useChat((s) => s.conversations.find((c) => c.id === id));
  const me = useChat((s) => s.me);
  const friends = useFriends((s) => s.friends);
  const [name, setName] = useState(conv?.name ?? "");
  const [adding, setAdding] = useState(false);

  if (!conv) return <FormScreen><Text style={{ color: t.c.textMuted, margin: 20 }}>This group isn't loaded.</Text></FormScreen>;
  const others = conv.members.filter((m) => m.id !== me?.id);
  const canAdd = friends.filter((f) => !conv.members.some((m) => m.id === f.id));

  const confirm = (title: string, body: string, ok: string, go: () => void) => {
    if (Platform.OS === "web") return go();
    Alert.alert(title, body, [{ text: "Cancel", style: "cancel" }, { text: ok, style: "destructive", onPress: go }]);
  };

  return (
    <FormScreen>
      <Stack.Screen options={{ title: conv.name }} />
      <View style={{ alignItems: "center", marginTop: t.s(20) }}>
        <Pressable
          onPress={() => pickImage([1, 1]).then((f) => f && setGroupIcon(id, f).then(() => toast("Picture changed")).catch((e) => toast(errorText(e, "Couldn't change the picture."))))}
          accessibilityLabel="Change the group picture"
        >
          <Avatar name={conv.name} url={conv.avatarUrl} size={84} />
          <View style={{ position: "absolute", right: -2, bottom: -2, width: t.s(28), height: t.s(28), borderRadius: t.s(14), backgroundColor: t.c.accent, alignItems: "center", justifyContent: "center" }}>
            <Icon name="camera" size={15} color="#fff" />
          </View>
        </Pressable>
      </View>
      <Section title="Name">
        <Field label="Group name" value={name} onChangeText={setName} maxLength={100} placeholder={others.map((m) => m.displayName).join(", ")} />
        {name.trim() && name.trim() !== conv.name ? (
          <View style={{ padding: t.s(12) }}>
            <Button title="Save name" onPress={() => renameGroup(id, name.trim()).then(() => toast("Renamed")).catch((e) => toast(errorText(e, "Couldn't rename it.")))} />
          </View>
        ) : null}
      </Section>
      <Section title={`${conv.members.length} members`}>
        {conv.members.map((m) => (
          <Row
            key={m.id}
            left={<Avatar name={m.displayName} url={m.avatarUrl} size={32} />}
            label={m.id === me?.id ? `${m.displayName} (you)` : m.displayName}
            note={`@${m.username}`}
            onPress={() => useProfile.getState().show({ userId: m.id, user: m })}
            right={
              m.id === me?.id ? <></> : (
                <Pill label="Remove" kind="danger" onPress={() => confirm(`Remove ${m.displayName}?`, "They leave the group.", "Remove", () => void removeGroupMember(id, m.id).catch((e) => toast(errorText(e, "Couldn't remove them. Only the group's owner can."))))} />
              )
            }
          />
        ))}
        <Row icon="person-add-outline" label="Add people" note={canAdd.length ? undefined : "All your friends are here"} onPress={canAdd.length ? () => setAdding(true) : undefined} />
      </Section>
      <Section>
        <Row icon="exit-outline" danger label="Leave group" onPress={() => confirm("Leave this group?", "You won't get its messages anymore.", "Leave", () => void leaveGroup(id).then(() => router.dismissTo?.("/(tabs)/messages")).catch(() => toast("Couldn't leave.")))} />
      </Section>
      <Sheet
        visible={adding}
        onClose={() => setAdding(false)}
        header={<Text style={{ color: t.c.text, fontSize: t.f(16), fontWeight: "800" }}>Add a friend</Text>}
        actions={canAdd.slice(0, 80).map((f) => ({ label: f.displayName, icon: "person-add-outline" as const, onPress: () => addGroupMembers(id, [f]).then(() => toast(`Added ${f.displayName}`)).catch((e) => toast(errorText(e, "Couldn't add them."))) }))}
      />
    </FormScreen>
  );
}
