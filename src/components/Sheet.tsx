// Bottom action sheet (long-press menu on a message).

import { useEffect, useRef, type ReactNode } from "react";
import { Animated, Modal, Pressable, ScrollView, Text, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useTheme } from "../lib/theme/useTheme";
import { Icon, type IconName } from "./ui";
import { pluginOn } from "../lib/fog";

export interface SheetAction {
  label: string;
  icon: IconName;
  danger?: boolean;
  onPress: () => void;
}

export function Sheet({ visible, onClose, header, actions }: { visible: boolean; onClose: () => void; header?: ReactNode; actions: SheetAction[] }) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const y = useRef(new Animated.Value(400)).current;
  const { height } = useWindowDimensions();

  useEffect(() => {
    if (visible) {
      y.setValue(400);
      Animated.spring(y, { toValue: 0, useNativeDriver: true, damping: 22, stiffness: 240, mass: 0.8 }).start();
    }
  }, [visible, y]);

  return (
    <Modal visible={visible} transparent animationType={pluginOn("reduceMotion") ? "none" : "fade"} onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      <Pressable style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.45)" }} onPress={onClose} accessibilityLabel="Close menu" />
      <Animated.View
        style={{
          transform: [{ translateY: y }],
          backgroundColor: t.c.surface,
          borderTopLeftRadius: t.s(18),
          borderTopRightRadius: t.s(18),
          paddingBottom: insets.bottom + t.s(8),
          paddingTop: t.s(8),
          width: "100%",
          maxWidth: 560,
          alignSelf: "center",
        }}
      >
        <View style={{ alignSelf: "center", width: t.s(38), height: 4, borderRadius: 2, backgroundColor: t.c.border, marginBottom: t.s(8) }} />
        {header ? <View style={{ paddingHorizontal: t.s(18), paddingBottom: t.s(8) }}>{header}</View> : null}
        <ScrollView style={{ maxHeight: height * 0.7 }} bounces={false}>
        {actions.map((a, i) => (
          <Pressable
            key={a.label + i}
            onPress={() => {
              onClose();
              a.onPress();
            }}
            style={({ pressed }) => ({
              flexDirection: "row", alignItems: "center", gap: t.s(14), paddingHorizontal: t.s(20), minHeight: t.s(52),
              backgroundColor: pressed ? t.c.surfaceAlt : "transparent",
            })}
            accessibilityRole="button"
          >
            <Icon name={a.icon} size={21} color={a.danger ? t.c.danger : t.c.textMuted} />
            <Text style={{ flex: 1, fontSize: t.f(16), color: a.danger ? t.c.danger : t.c.text, fontWeight: "500" }} numberOfLines={2}>{a.label}</Text>
          </Pressable>
        ))}
        </ScrollView>
      </Animated.View>
    </Modal>
  );
}
