// A small dialog that asks for one line of text (a folder name, a category name…).

import { useEffect, useState } from "react";
import { Modal, Pressable, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { pluginOn } from "../lib/fog";
import { useTheme } from "../lib/theme/useTheme";
import { Button } from "./ui";

export function Prompt({
  visible, title, initial = "", placeholder, submitLabel = "Save", onSubmit, onClose, children,
}: { visible: boolean; title: string; initial?: string; placeholder?: string; submitLabel?: string; onSubmit: (v: string) => void; onClose: () => void; children?: React.ReactNode }) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const [value, setValue] = useState(initial);
  useEffect(() => {
    if (visible) setValue(initial);
  }, [visible, initial]);
  const go = () => {
    if (!value.trim()) return;
    onClose();
    onSubmit(value.trim());
  };
  return (
    <Modal visible={visible} transparent animationType={pluginOn("reduceMotion") ? "none" : "fade"} onRequestClose={onClose} statusBarTranslucent>
      <Pressable style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.5)" }} onPress={onClose} accessibilityLabel="Close" />
      <View style={{ backgroundColor: t.c.surface, borderTopLeftRadius: t.s(18), borderTopRightRadius: t.s(18), padding: t.s(18), paddingBottom: insets.bottom + t.s(18), gap: t.s(12), width: "100%", maxWidth: 560, alignSelf: "center" }}>
        <Text style={{ color: t.c.text, fontSize: t.f(18), fontWeight: "800" }}>{title}</Text>
        <TextInput
          value={value}
          onChangeText={setValue}
          placeholder={placeholder}
          placeholderTextColor={t.c.textFaint}
          autoFocus
          onSubmitEditing={go}
          returnKeyType="done"
          accessibilityLabel={title}
          style={{ color: t.c.text, fontSize: t.f(15), backgroundColor: t.c.surfaceAlt, borderRadius: t.s(10), paddingHorizontal: t.s(12), height: t.s(44) }}
        />
        {children}
        <Button title={submitLabel} icon="checkmark" onPress={go} disabled={!value.trim()} />
      </View>
    </Modal>
  );
}
