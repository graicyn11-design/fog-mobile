// Edit your Flackle profile: picture, display name, about me and custom status.

import * as ImagePicker from "expo-image-picker";
import { Stack, useRouter } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Avatar, Button, Icon } from "../components/ui";
import { usePeople } from "../lib/members";
import { saveProfile, uploadAvatar, useMyStatus } from "../lib/social";
import { useChat } from "../lib/store";
import { useTheme } from "../lib/theme/useTheme";
import { toast } from "../lib/toast";

export default function EditProfile() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const me = useChat((s) => s.me);
  const known = usePeople((s) => (me ? s.profiles[me.id] : undefined));
  const custom = useMyStatus((s) => s.custom);
  const [name, setName] = useState(me?.displayName ?? "");
  const [bio, setBio] = useState(known?.bio ?? "");
  const [status, setStatus] = useState(custom ?? me?.status ?? "");
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);

  const pickAvatar = async () => {
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], allowsEditing: true, aspect: [1, 1], quality: 0.9 });
    if (res.canceled || !res.assets?.[0]) return;
    const a = res.assets[0];
    setUploading(true);
    try {
      await uploadAvatar({ uri: a.uri, name: a.fileName ?? "avatar.jpg", mimeType: a.mimeType ?? "image/jpeg" });
      toast("Profile picture updated");
    } catch {
      toast("Couldn't change your picture.");
    } finally {
      setUploading(false);
    }
  };

  const save = async () => {
    setSaving(true);
    try {
      await saveProfile({ displayName: name.trim() || undefined, bio });
      if ((status.trim() || null) !== (custom ?? null)) await useMyStatus.getState().setCustom(status.trim() || null);
      toast("Profile saved");
      router.back();
    } catch {
      toast("Couldn't save your profile.");
    } finally {
      setSaving(false);
    }
  };

  const field = (label: string, value: string, set: (v: string) => void, opts: { placeholder?: string; multiline?: boolean; max?: number } = {}) => (
    <View style={{ gap: t.s(6) }}>
      <Text style={{ color: t.c.textFaint, fontSize: t.f(12), fontWeight: "800", letterSpacing: 0.4 }}>{label.toUpperCase()}</Text>
      <TextInput
        value={value}
        onChangeText={set}
        placeholder={opts.placeholder}
        placeholderTextColor={t.c.textFaint}
        multiline={opts.multiline}
        maxLength={opts.max}
        style={{ color: t.c.text, fontSize: t.f(15), backgroundColor: t.c.surface, borderRadius: t.s(12), paddingHorizontal: t.s(12), paddingVertical: t.s(10), minHeight: opts.multiline ? t.s(110) : t.s(46), textAlignVertical: opts.multiline ? "top" : "center" }}
        accessibilityLabel={label}
      />
      {opts.max ? <Text style={{ color: t.c.textFaint, fontSize: t.f(11), alignSelf: "flex-end" }}>{value.length}/{opts.max}</Text> : null}
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: t.c.bg }}>
      <Stack.Screen options={{ title: "Edit profile" }} />
      <ScrollView contentContainerStyle={{ padding: t.s(18), gap: t.s(18), paddingBottom: insets.bottom + t.s(30) }} keyboardShouldPersistTaps="handled">
        <Pressable onPress={pickAvatar} accessibilityRole="button" accessibilityLabel="Change profile picture" style={{ alignSelf: "center" }}>
          <Avatar name={name || "You"} url={me?.avatarUrl} size={96} />
          <View style={{ position: "absolute", right: 0, bottom: 0, width: t.s(32), height: t.s(32), borderRadius: t.s(16), backgroundColor: t.c.accent, alignItems: "center", justifyContent: "center", borderWidth: 3, borderColor: t.c.bg }}>
            {uploading ? <ActivityIndicator color="#fff" size="small" /> : <Icon name="camera" size={16} color="#fff" />}
          </View>
        </Pressable>
        {field("Display name", name, setName, { placeholder: me?.username, max: 32 })}
        {field("Custom status", status, setStatus, { placeholder: "What are you up to?", max: 128 })}
        {field("About me", bio, setBio, { placeholder: "Tell people a bit about you", multiline: true, max: 190 })}
        <Button title={saving ? "Saving…" : "Save"} icon="checkmark" onPress={save} disabled={saving} />
      </ScrollView>
    </View>
  );
}
