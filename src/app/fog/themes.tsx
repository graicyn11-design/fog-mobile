// Settings → Fog Client → Themes: Fog Client's themes, converted to the app's colors.

import { Stack } from "expo-router";
import { Pressable, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Icon } from "../../components/ui";
import { useFog } from "../../lib/fog";
import { useSettings } from "../../lib/settings";
import { fogThemes } from "../../lib/theme/fogThemes";
import { themes, type Palette } from "../../lib/theme/themes";
import { useTheme } from "../../lib/theme/useTheme";

function Swatch({ p, size }: { p: Palette; size: number }) {
  return (
    <View style={{ width: "100%", height: size, borderRadius: 12, backgroundColor: p.bg, overflow: "hidden" }}>
      <View style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: size * 0.2, backgroundColor: p.rail }} />
      <View style={{ position: "absolute", left: size * 0.26, right: 0, top: 0, height: size * 0.22, backgroundColor: p.surface }} />
      <View style={{ position: "absolute", left: size * 0.3, top: size * 0.36, width: "45%", height: 6, borderRadius: 3, backgroundColor: p.text, opacity: 0.85 }} />
      <View style={{ position: "absolute", left: size * 0.3, top: size * 0.52, width: "32%", height: 6, borderRadius: 3, backgroundColor: p.textMuted, opacity: 0.75 }} />
      <View style={{ position: "absolute", left: size * 0.3, bottom: size * 0.12, width: "50%", height: size * 0.16, borderRadius: 6, backgroundColor: p.surfaceAlt }} />
      <View style={{ position: "absolute", right: 10, bottom: 10, width: 18, height: 18, borderRadius: 9, backgroundColor: p.accent }} />
    </View>
  );
}

export default function FogThemes() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const current = useFog((s) => s.theme);
  const setTheme = useFog((s) => s.setTheme);
  const appTheme = useSettings((s) => s.theme);
  const followSystem = useSettings((s) => s.followSystem);
  const cols = t.width >= 700 ? 4 : t.width >= 480 ? 3 : 2;
  const gap = t.s(10);
  const cell = (Math.min(t.width, 900) - t.s(28) - gap * (cols - 1)) / cols;
  const items = [{ id: null as string | null, description: "The app's own theme from Appearance", palette: themes[appTheme] ?? themes.dark }, ...fogThemes];

  return (
    <ScrollView style={{ flex: 1, backgroundColor: t.c.bg }} contentContainerStyle={{ padding: t.s(14), paddingBottom: insets.bottom + t.s(30) }}>
      <Stack.Screen options={{ title: "Themes" }} />
      <Text style={{ color: t.c.textMuted, fontSize: t.f(13), lineHeight: t.f(18), marginBottom: t.s(12) }}>
        Fog Client's {fogThemes.length} themes, the same colors as on desktop.
        {followSystem ? " While your phone is in light mode, the app's light theme is used instead." : ""}
      </Text>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap }}>
        {items.map((it) => {
          const on = current === it.id;
          return (
            <Pressable
              key={it.id ?? "default"}
              onPress={() => setTheme(it.id)}
              accessibilityRole="button"
              accessibilityLabel={`${it.id ? it.palette.name : "Default"} theme`}
              accessibilityState={{ selected: on }}
              style={({ pressed }) => ({
                width: cell, padding: t.s(8), borderRadius: t.s(16), backgroundColor: t.c.surface, gap: t.s(8),
                borderWidth: 2, borderColor: on ? t.c.accent : "transparent", opacity: pressed ? 0.85 : 1,
              })}
            >
              <Swatch p={it.palette} size={cell * 0.55} />
              <View style={{ flexDirection: "row", alignItems: "center", gap: t.s(6) }}>
                <Text style={{ flex: 1, color: t.c.text, fontSize: t.f(14), fontWeight: "700" }} numberOfLines={1}>
                  {it.id ? it.palette.name : "Default"}
                </Text>
                {on ? <Icon name="checkmark-circle" size={18} color={t.c.accent} /> : null}
              </View>
              <Text style={{ color: t.c.textFaint, fontSize: t.f(11.5), lineHeight: t.f(15) }} numberOfLines={2}>
                {it.description}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </ScrollView>
  );
}
