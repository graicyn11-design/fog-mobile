import * as DocumentPicker from "expo-document-picker";
import { Image } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import { useEffect, useRef, useState } from "react";
import { Alert, Platform, Pressable, ScrollView, Text, TextInput, View, type TextInputInstance } from "react-native";

import type { Gif, LocalFile, Message, Scope } from "../lib/flackle/types";
import { looksLikeShouting } from "../lib/fog";
import { useSettings } from "../lib/settings";
import { useChat } from "../lib/store";
import { useTheme } from "../lib/theme/useTheme";
import { toast } from "../lib/toast";
import { ExpressionSheet, type ExpressionTab } from "./ExpressionSheet";
import { Sheet } from "./Sheet";
import { Icon } from "./ui";

const TYPING_EVERY = 6000; // re-announce typing at most this often
const TYPING_IDLE = 7000; // stop after this long without a keystroke
const MAX_FILES = 10;

export type ComposerMode = { kind: "reply"; target: Message } | { kind: "edit"; target: Message } | null;

const fromAsset = (a: ImagePicker.ImagePickerAsset, i: number): LocalFile => ({
  uri: a.uri,
  name: a.fileName ?? `photo-${Date.now()}-${i}.${(a.mimeType ?? "image/jpeg").split("/")[1] ?? "jpg"}`,
  mimeType: a.mimeType ?? (a.type === "video" ? "video/mp4" : "image/jpeg"),
  size: a.fileSize,
  width: a.width,
  height: a.height,
});

export function Composer({
  scope, placeholder, mode, onCancelMode, bottomPad,
}: {
  scope: Scope;
  placeholder: string;
  mode: ComposerMode;
  onCancelMode: () => void;
  bottomPad: number;
}) {
  const t = useTheme();
  const enterSends = useSettings((s) => s.enterSends);
  const send = useChat((s) => s.send);
  const edit = useChat((s) => s.edit);
  const typingPing = useChat((s) => s.typingPing);
  const [text, setText] = useState("");
  const [files, setFiles] = useState<LocalFile[]>([]);
  const [picking, setPicking] = useState(false);
  const [expr, setExpr] = useState<ExpressionTab | null>(null);
  // Cursor position, when the text box has reported one since the last change.
  const selection = useRef<{ start: number; end: number } | null>(null);
  const input = useRef<TextInputInstance>(null);
  const lastPing = useRef(0);
  const idle = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Entering edit mode fills the box with the message; leaving it clears.
  useEffect(() => {
    if (mode?.kind === "edit") setText(mode.target.content);
    if (mode) setTimeout(() => input.current?.focus(), 50);
  }, [mode]);

  const stopTyping = () => {
    if (idle.current) clearTimeout(idle.current);
    idle.current = null;
    if (lastPing.current) typingPing(scope, false);
    lastPing.current = 0;
  };

  useEffect(() => stopTyping, []); // eslint-disable-line react-hooks/exhaustive-deps

  const onChange = (v: string) => {
    setText(v);
    selection.current = null;
    if (mode?.kind === "edit" || !v.trim()) return;
    const now = Date.now();
    if (now - lastPing.current > TYPING_EVERY) {
      lastPing.current = now;
      typingPing(scope, true);
    }
    if (idle.current) clearTimeout(idle.current);
    idle.current = setTimeout(stopTyping, TYPING_IDLE);
  };

  const addFiles = (more: LocalFile[]) => {
    setFiles((cur) => {
      const next = [...cur, ...more];
      if (next.length > MAX_FILES) toast(`Up to ${MAX_FILES} files per message`);
      return next.slice(0, MAX_FILES);
    });
  };

  const pickPhotos = async () => {
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images", "videos"],
      allowsMultipleSelection: true,
      selectionLimit: MAX_FILES,
      quality: 1,
      // Keep files as they are, so GIFs stay animated.
      preferredAssetRepresentationMode: ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Current,
    });
    if (!res.canceled) addFiles(res.assets.map(fromAsset));
  };

  const takePhoto = async () => {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) return toast("Camera access is off for Flackle in Settings");
    const res = await ImagePicker.launchCameraAsync({ quality: 0.85 });
    if (!res.canceled) addFiles(res.assets.map(fromAsset));
  };

  const pickFile = async () => {
    const res = await DocumentPicker.getDocumentAsync({ multiple: true, copyToCacheDirectory: true });
    if (!res.canceled) addFiles(res.assets.map((a) => ({ uri: a.uri, name: a.name, mimeType: a.mimeType ?? "application/octet-stream", size: a.size })));
  };

  const insertEmoji = (e: string) => {
    const sel = selection.current;
    const start = sel ? Math.min(sel.start, text.length) : text.length;
    const end = sel ? Math.min(sel.end, text.length) : text.length;
    onChange(text.slice(0, start) + e + text.slice(end));
    selection.current = { start: start + e.length, end: start + e.length };
  };

  const sendGif = (g: Gif) => {
    // Sent like Flackle's own picker: the link, plus the GIF's size so everyone sees a GIF.
    send(scope, g.url, mode?.kind === "reply" ? mode.target : undefined, undefined, [{ url: g.url, width: g.width, height: g.height, videoUrl: g.videoUrl }]);
    onCancelMode();
  };

  const submit = (confirmed = false) => {
    const v = text.trim();
    // Fog Client: Caps-Lock Guard.
    if (!confirmed && looksLikeShouting(v)) {
      Alert.alert("Send in all caps?", "This whole message is in capital letters.", [
        { text: "Keep editing", style: "cancel" },
        { text: "Send", onPress: () => submit(true) },
      ]);
      return;
    }
    if (mode?.kind === "edit") {
      if (v && v !== mode.target.content) edit(scope, mode.target.id, v);
    } else {
      if (!v && !files.length) return;
      send(scope, v, mode?.kind === "reply" ? mode.target : undefined, files);
      setFiles([]);
    }
    stopTyping();
    setText("");
    onCancelMode();
  };

  const canSend = mode?.kind === "edit" ? text.trim().length > 0 : text.trim().length > 0 || files.length > 0;
  const thumb = t.s(64);

  return (
    <View style={{ backgroundColor: t.c.surface, borderTopWidth: 1, borderTopColor: t.c.border, paddingBottom: bottomPad }}>
      {mode ? (
        <View style={{ flexDirection: "row", alignItems: "center", gap: t.s(8), paddingHorizontal: t.s(14), paddingTop: t.s(8) }}>
          <Icon name={mode.kind === "edit" ? "create-outline" : "return-up-forward"} size={16} color={t.c.accent} />
          <Text style={{ flex: 1, color: t.c.textMuted, fontSize: t.f(13) }} numberOfLines={1}>
            {mode.kind === "edit" ? "Editing message" : (
              <>
                Replying to <Text style={{ fontWeight: "700", color: t.c.text }}>{mode.target.author.displayName}</Text>
              </>
            )}
          </Text>
          <Pressable
            onPress={() => {
              if (mode.kind === "edit") setText("");
              onCancelMode();
            }}
            hitSlop={12}
            accessibilityLabel="Cancel"
          >
            <Icon name="close-circle" size={20} color={t.c.textFaint} />
          </Pressable>
        </View>
      ) : null}
      {files.length ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: t.s(8), paddingHorizontal: t.s(12), paddingTop: t.s(10) }}>
          {files.map((f, i) => (
            <View key={f.uri + i} style={{ width: thumb, height: thumb }}>
              {f.mimeType.startsWith("image") ? (
                <Image source={{ uri: f.uri }} style={{ width: thumb, height: thumb, borderRadius: t.s(10), backgroundColor: t.c.surfaceAlt }} contentFit="cover" />
              ) : (
                <View style={{ width: thumb, height: thumb, borderRadius: t.s(10), backgroundColor: t.c.surfaceAlt, alignItems: "center", justifyContent: "center", padding: t.s(4) }}>
                  <Icon name={f.mimeType.startsWith("video") ? "videocam-outline" : "document-outline"} size={22} color={t.c.textMuted} />
                  <Text style={{ color: t.c.textFaint, fontSize: t.f(9.5) }} numberOfLines={1}>
                    {f.name}
                  </Text>
                </View>
              )}
              <Pressable
                onPress={() => setFiles((cur) => cur.filter((_, j) => j !== i))}
                hitSlop={8}
                accessibilityLabel={`Remove ${f.name}`}
                style={{ position: "absolute", top: -t.s(5), right: -t.s(5), backgroundColor: t.c.surface, borderRadius: 12 }}
              >
                <Icon name="close-circle" size={20} color={t.c.text} />
              </Pressable>
            </View>
          ))}
        </ScrollView>
      ) : null}
      <View style={{ flexDirection: "row", alignItems: "flex-end", gap: t.s(8), paddingHorizontal: t.s(10), paddingVertical: t.s(8) }}>
        {mode?.kind !== "edit" ? (
          <Pressable
            onPress={() => setPicking(true)}
            accessibilityLabel="Add photos or files"
            style={({ pressed }) => ({ width: t.s(42), height: t.s(42), borderRadius: t.s(21), backgroundColor: t.c.surfaceAlt, alignItems: "center", justifyContent: "center", opacity: pressed ? 0.7 : 1 })}
          >
            <Icon name="add" size={24} color={t.c.textMuted} />
          </Pressable>
        ) : null}
        <View style={{ flex: 1, flexDirection: "row", alignItems: "flex-end", backgroundColor: t.c.surfaceAlt, borderRadius: t.s(21) }}>
        <TextInput
          ref={input}
          value={text}
          onChangeText={onChange}
          onSelectionChange={(e) => (selection.current = e.nativeEvent.selection)}
          placeholder={placeholder}
          placeholderTextColor={t.c.textFaint}
          multiline
          submitBehavior={enterSends ? "submit" : "newline"}
          onSubmitEditing={enterSends ? () => submit() : undefined}
          returnKeyType={enterSends ? "send" : "default"}
          style={{
            flex: 1,
            minHeight: t.s(42),
            maxHeight: t.s(140),
            color: t.c.text,
            paddingLeft: t.s(16),
            paddingRight: t.s(4),
            paddingTop: Platform.OS === "ios" ? t.s(11) : t.s(8),
            paddingBottom: Platform.OS === "ios" ? t.s(11) : t.s(8),
            fontSize: t.f(15.5, true),
            textAlignVertical: "center",
          }}
          accessibilityLabel="Message"
        />
        {mode?.kind !== "edit" ? (
          <Pressable
            onPress={() => setExpr("emoji")}
            hitSlop={6}
            accessibilityLabel="Emoji and GIFs"
            style={{ width: t.s(40), height: t.s(42), alignItems: "center", justifyContent: "center" }}
          >
            <Icon name="happy-outline" size={23} color={t.c.textMuted} />
          </Pressable>
        ) : null}
        </View>
        <Pressable
          onPress={() => submit()}
          disabled={!canSend}
          accessibilityLabel={mode?.kind === "edit" ? "Save edit" : "Send"}
          style={({ pressed }) => ({
            width: t.s(42), height: t.s(42), borderRadius: t.s(21),
            backgroundColor: canSend ? t.c.accent : t.c.surfaceAlt,
            alignItems: "center", justifyContent: "center",
            opacity: pressed ? 0.8 : 1,
          })}
        >
          <Icon name={mode?.kind === "edit" ? "checkmark" : "arrow-up"} size={22} color={canSend ? t.c.onAccent : t.c.textFaint} />
        </Pressable>
      </View>
      <Sheet
        visible={picking}
        onClose={() => setPicking(false)}
        actions={[
          { label: "GIF", icon: "film-outline", onPress: () => setTimeout(() => setExpr("gif"), 250) },
          { label: "Photo library", icon: "images-outline", onPress: () => pickPhotos().catch(() => toast("Couldn't open your photos")) },
          ...(Platform.OS === "web" ? [] : [{ label: "Take a photo", icon: "camera-outline" as const, onPress: () => takePhoto().catch(() => toast("Couldn't open the camera")) }]),
          { label: "File", icon: "document-attach-outline", onPress: () => pickFile().catch(() => toast("Couldn't open files")) },
        ]}
      />
      <ExpressionSheet
        visible={!!expr}
        initialTab={expr ?? "emoji"}
        onClose={() => setExpr(null)}
        onEmoji={insertEmoji}
        onGif={(g) => sendGif(g)}
      />
    </View>
  );
}
