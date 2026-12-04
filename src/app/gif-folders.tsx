// GIF folders, like Flackle's: make, rename and delete folders for your saved GIFs. Saving a GIF
// into a folder happens from the GIF picker (hold a GIF there).

import { Stack } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, Alert, Platform, Text, View } from "react-native";

import { Field, FormScreen, Pill, Row, Section } from "../components/Form";
import { Button } from "../components/ui";
import { createGifFolder, deleteGifFolder, loadGifFolders, renameGifFolder, type GifFolder } from "../lib/account";
import { errorText } from "../lib/admin";
import { useTheme } from "../lib/theme/useTheme";
import { toast } from "../lib/toast";

export default function GifFolders() {
  const t = useTheme();
  const [folders, setFolders] = useState<GifFolder[] | null>(null);
  const [name, setName] = useState("");
  const [renaming, setRenaming] = useState<GifFolder | null>(null);
  const [renameTo, setRenameTo] = useState("");

  const reload = () => loadGifFolders().then(setFolders).catch(() => setFolders([]));
  useEffect(() => {
    void reload();
  }, []);

  const create = () => {
    const n = name.trim();
    if (!n) return;
    createGifFolder(n).then(() => { setName(""); void reload(); }).catch((e) => toast(errorText(e, "Couldn't make the folder.")));
  };

  const remove = (f: GifFolder) => {
    const go = () => deleteGifFolder(f.id).then(reload).catch((e) => toast(errorText(e, "Couldn't delete it.")));
    if (Platform.OS === "web") return void go();
    Alert.alert(`Delete ${f.name}?`, "The GIFs in it are unsaved from it.", [{ text: "Cancel", style: "cancel" }, { text: "Delete", style: "destructive", onPress: go }]);
  };

  return (
    <FormScreen>
      <Stack.Screen options={{ title: "GIF folders" }} />
      <Section title="New folder">
        <Field label="Folder name" value={name} onChangeText={setName} placeholder="reactions" onSubmitEditing={create} returnKeyType="done" maxLength={40} />
        <View style={{ padding: t.s(12) }}>
          <Button title="Create folder" icon="folder-outline" kind="secondary" onPress={create} disabled={!name.trim()} />
        </View>
      </Section>
      {renaming ? (
        <Section title={`Rename ${renaming.name}`}>
          <Field label="New name" value={renameTo} onChangeText={setRenameTo} autoFocus maxLength={40} />
          <View style={{ flexDirection: "row", gap: t.s(8), padding: t.s(12) }}>
            <Button title="Cancel" kind="secondary" style={{ flex: 1 }} onPress={() => setRenaming(null)} />
            <Button
              title="Rename"
              style={{ flex: 1 }}
              disabled={!renameTo.trim()}
              onPress={() => {
                const f = renaming;
                setRenaming(null);
                renameGifFolder(f.id, renameTo.trim()).then(reload).catch((e) => toast(errorText(e, "Couldn't rename it.")));
              }}
            />
          </View>
        </Section>
      ) : null}
      <Section title="Your folders">
        {!folders ? (
          <ActivityIndicator style={{ padding: t.s(16) }} color={t.c.accent} />
        ) : !folders.length ? (
          <Text style={{ color: t.c.textFaint, padding: t.s(16) }}>No folders yet.</Text>
        ) : (
          folders.map((f) => (
            <Row
              key={f.id}
              icon="folder-outline"
              label={f.name}
              note={f.count != null ? `${f.count} GIF${f.count === 1 ? "" : "s"}` : undefined}
              right={
                <View style={{ flexDirection: "row", gap: t.s(6) }}>
                  <Pill label="Rename" onPress={() => { setRenaming(f); setRenameTo(f.name); }} />
                  <Pill label="Delete" kind="danger" onPress={() => remove(f)} />
                </View>
              }
            />
          ))
        )}
      </Section>
    </FormScreen>
  );
}
