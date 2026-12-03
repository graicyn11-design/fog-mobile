// Settings → Fog Client → Plugins: like Vencord's plugin list, inside the app's own settings.

import { Stack } from "expo-router";
import { useMemo, useState } from "react";
import { Alert, Platform, Pressable, ScrollView, Switch, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Icon } from "../../components/ui";
import { PLUGINS, useFog, type OptionDef, type PluginCategory, type PluginDef } from "../../lib/fog";
import { useTheme, type Theme } from "../../lib/theme/useTheme";

const CATEGORIES: PluginCategory[] = ["Chat", "Sending", "Privacy", "Look"];

function OptionRow({ plugin, k, def, t }: { plugin: string; k: string; def: OptionDef; t: Theme }) {
  const value = useFog((s) => s.options[plugin]?.[k] ?? def.default);
  const setOption = useFog((s) => s.setOption);
  const set = (v: unknown) => setOption(plugin, k, v);
  const label = <Text style={{ color: t.c.textMuted, fontSize: t.f(13), fontWeight: "700" }}>{def.label}</Text>;
  switch (def.type) {
    case "switch":
      return (
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
          {label}
          <Switch value={!!value} onValueChange={set} trackColor={{ true: t.c.accent, false: t.c.border }} thumbColor="#fff" ios_backgroundColor={t.c.border} />
        </View>
      );
    case "choice":
      return (
        <View style={{ gap: t.s(6) }}>
          {label}
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: t.s(6) }}>
            {def.choices.map(([v, l]) => (
              <Pressable
                key={v}
                onPress={() => set(v)}
                accessibilityRole="button"
                accessibilityState={{ selected: v === value }}
                style={{ paddingHorizontal: t.s(12), paddingVertical: t.s(6), borderRadius: t.s(14), backgroundColor: v === value ? t.c.accent : t.c.surfaceAlt }}
              >
                <Text style={{ color: v === value ? t.c.onAccent : t.c.textMuted, fontSize: t.f(13), fontWeight: "700" }}>{l}</Text>
              </Pressable>
            ))}
          </View>
        </View>
      );
    case "number": {
      const n = Number(value);
      const step = (d: number) => set(Math.round(Math.max(def.min, Math.min(def.max, n + d)) * 100) / 100);
      const btn = (icon: "remove" | "add", d: number) => (
        <Pressable
          onPress={() => step(d)}
          hitSlop={6}
          accessibilityLabel={`${icon === "add" ? "More" : "Less"} ${def.label}`}
          style={({ pressed }) => ({ width: t.s(34), height: t.s(34), borderRadius: t.s(17), backgroundColor: pressed ? t.c.border : t.c.surfaceAlt, alignItems: "center", justifyContent: "center" })}
        >
          <Icon name={icon} size={18} color={t.c.text} />
        </Pressable>
      );
      return (
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
          {label}
          <View style={{ flexDirection: "row", alignItems: "center", gap: t.s(10) }}>
            {btn("remove", -def.step)}
            <Text style={{ color: t.c.text, fontSize: t.f(14), fontWeight: "700", minWidth: t.s(52), textAlign: "center" }}>
              {Number.isInteger(n) ? n : n.toFixed(1)}
              {def.unit ?? ""}
            </Text>
            {btn("add", def.step)}
          </View>
        </View>
      );
    }
    case "text":
      return (
        <View style={{ gap: t.s(6) }}>
          {label}
          <TextInput
            value={String(value ?? "")}
            onChangeText={set}
            placeholder={def.placeholder}
            placeholderTextColor={t.c.textFaint}
            multiline={def.multiline}
            autoCapitalize="none"
            autoCorrect={false}
            style={{
              color: t.c.text, backgroundColor: t.c.surfaceAlt, borderRadius: t.s(10), paddingHorizontal: t.s(12), paddingVertical: t.s(10),
              fontSize: t.f(14), minHeight: def.multiline ? t.s(90) : undefined, textAlignVertical: def.multiline ? "top" : "center",
              fontFamily: def.multiline ? (Platform.OS === "ios" ? "Menlo" : "monospace") : undefined,
            }}
          />
          {def.hint ? <Text style={{ color: t.c.textFaint, fontSize: t.f(12) }}>{def.hint}</Text> : null}
        </View>
      );
    case "color":
      return (
        <View style={{ gap: t.s(6) }}>
          {label}
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: t.s(8) }}>
            {def.swatches.map((c) => (
              <Pressable
                key={c || "default"}
                onPress={() => set(c)}
                accessibilityLabel={c ? `Color ${c}` : "Default color"}
                accessibilityState={{ selected: c === value }}
                style={{
                  width: t.s(32), height: t.s(32), borderRadius: t.s(16), backgroundColor: c || t.c.surfaceAlt, alignItems: "center", justifyContent: "center",
                  borderWidth: 2, borderColor: c === value ? t.c.text : "transparent",
                }}
              >
                {!c ? <Text style={{ color: t.c.textMuted, fontSize: t.f(10), fontWeight: "800" }}>Auto</Text> : null}
              </Pressable>
            ))}
          </View>
        </View>
      );
  }
}

function PluginCard({ p, t }: { p: PluginDef; t: Theme }) {
  const on = useFog((s) => !!s.enabled[p.id]);
  const toggle = useFog((s) => s.toggle);
  const options = Object.entries(p.options ?? {});
  return (
    <View style={{ backgroundColor: t.c.surface, borderRadius: t.s(14), padding: t.s(14), gap: t.s(12), borderWidth: 1, borderColor: on ? t.c.accent + "66" : "transparent" }}>
      <Pressable onPress={() => toggle(p.id)} style={{ flexDirection: "row", alignItems: "center", gap: t.s(12) }} accessibilityRole="switch" accessibilityState={{ checked: on }}>
        <View style={{ flex: 1 }}>
          <Text style={{ color: t.c.text, fontSize: t.f(15.5), fontWeight: "700" }}>{p.name}</Text>
          <Text style={{ color: t.c.textMuted, fontSize: t.f(13), lineHeight: t.f(18), marginTop: 2 }}>{p.description}</Text>
        </View>
        <Switch value={on} onValueChange={(v) => toggle(p.id, v)} trackColor={{ true: t.c.accent, false: t.c.border }} thumbColor="#fff" ios_backgroundColor={t.c.border} />
      </Pressable>
      {on && options.length ? (
        <View style={{ gap: t.s(12), paddingTop: t.s(10), borderTopWidth: 1, borderTopColor: t.c.border }}>
          {options.map(([k, def]) => (
            <OptionRow key={k} plugin={p.id} k={k} def={def} t={t} />
          ))}
        </View>
      ) : null}
    </View>
  );
}

export default function FogPlugins() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<"all" | "on" | PluginCategory>("all");
  const enabled = useFog((s) => s.enabled);
  const resetAll = useFog((s) => s.resetAll);
  const count = PLUGINS.filter((p) => enabled[p.id]).length;

  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return PLUGINS.filter(
      (p) =>
        (filter === "all" || (filter === "on" ? enabled[p.id] : p.category === filter)) &&
        (!needle || p.name.toLowerCase().includes(needle) || p.description.toLowerCase().includes(needle))
    );
  }, [q, filter, enabled]);

  const chips: ["all" | "on" | PluginCategory, string][] = [["all", "All"], ["on", `On · ${count}`], ...CATEGORIES.map((c) => [c, c] as [PluginCategory, string])];

  return (
    <ScrollView style={{ flex: 1, backgroundColor: t.c.bg }} contentContainerStyle={{ padding: t.s(14), gap: t.s(10), paddingBottom: insets.bottom + t.s(30) }} keyboardShouldPersistTaps="handled">
      <Stack.Screen options={{ title: "Plugins" }} />
      <View style={{ flexDirection: "row", alignItems: "center", gap: t.s(8), backgroundColor: t.c.surface, borderRadius: t.s(12), paddingHorizontal: t.s(12) }}>
        <Icon name="search" size={17} color={t.c.textFaint} />
        <TextInput
          value={q}
          onChangeText={setQ}
          placeholder={`Search ${PLUGINS.length} plugins`}
          placeholderTextColor={t.c.textFaint}
          style={{ flex: 1, color: t.c.text, fontSize: t.f(15), paddingVertical: t.s(10) }}
          autoCorrect={false}
        />
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: t.s(6) }}>
        {chips.map(([id, label]) => (
          <Pressable
            key={id}
            onPress={() => setFilter(id)}
            accessibilityRole="tab"
            accessibilityState={{ selected: filter === id }}
            style={{ paddingHorizontal: t.s(12), height: t.s(30), borderRadius: t.s(15), justifyContent: "center", backgroundColor: filter === id ? t.c.accent : t.c.surface }}
          >
            <Text style={{ color: filter === id ? t.c.onAccent : t.c.textMuted, fontSize: t.f(13), fontWeight: "700" }}>{label}</Text>
          </Pressable>
        ))}
      </ScrollView>
      {shown.map((p) => (
        <PluginCard key={p.id} p={p} t={t} />
      ))}
      {!shown.length ? <Text style={{ color: t.c.textMuted, textAlign: "center", marginTop: t.s(20) }}>No plugins match.</Text> : null}
      <Pressable
        onPress={() =>
          Platform.OS === "web"
            ? resetAll()
            : Alert.alert("Reset Fog Client?", "Turns every plugin off, clears their settings and goes back to the app's own theme.", [
                { text: "Cancel", style: "cancel" },
                { text: "Reset", style: "destructive", onPress: resetAll },
              ])
        }
        style={{ alignSelf: "center", marginTop: t.s(10), padding: t.s(10) }}
      >
        <Text style={{ color: t.c.danger, fontSize: t.f(14), fontWeight: "700" }}>Reset Fog Client</Text>
      </Pressable>
    </ScrollView>
  );
}
