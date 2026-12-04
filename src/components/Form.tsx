// Building blocks for settings screens: grouped sections, rows, switches, text fields and
// color pickers, in the same style as the You tab.

import type { ReactNode } from "react";
import { Platform, Pressable, ScrollView, Switch, Text, TextInput, View, type TextInputProps } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useTheme } from "../lib/theme/useTheme";
import { Icon, type IconName } from "./ui";

export function FormScreen({ children, footer }: { children: ReactNode; footer?: ReactNode }) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <View style={{ flex: 1, backgroundColor: t.c.bg }}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: insets.bottom + t.s(40), paddingTop: t.s(4) }}>
        <View style={{ width: "100%", maxWidth: 680, alignSelf: "center" }}>{children}</View>
      </ScrollView>
      {footer ? <View style={{ padding: t.s(14), paddingBottom: insets.bottom + t.s(12), backgroundColor: t.c.surface, borderTopWidth: 1, borderTopColor: t.c.border }}>{footer}</View> : null}
    </View>
  );
}

export function Section({ title, note, children }: { title?: string; note?: string; children: ReactNode }) {
  const t = useTheme();
  return (
    <View style={{ marginTop: t.s(20) }}>
      {title ? (
        <Text style={{ color: t.c.textFaint, fontSize: t.f(12.5), fontWeight: "700", letterSpacing: 0.5, textTransform: "uppercase", marginHorizontal: t.s(20), marginBottom: t.s(8) }}>{title}</Text>
      ) : null}
      <View style={{ backgroundColor: t.c.surface, borderRadius: t.s(14), marginHorizontal: t.s(14), overflow: "hidden" }}>{children}</View>
      {note ? <Text style={{ color: t.c.textFaint, fontSize: t.f(12.5), marginHorizontal: t.s(20), marginTop: t.s(6), lineHeight: t.f(17) }}>{note}</Text> : null}
    </View>
  );
}

export function Row({
  icon, label, note, right, onPress, onLongPress, danger, left,
}: { icon?: IconName; label: string; note?: string; right?: ReactNode; onPress?: () => void; onLongPress?: () => void; danger?: boolean; left?: ReactNode }) {
  const t = useTheme();
  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      disabled={!onPress && !onLongPress}
      accessibilityRole={onPress ? "button" : undefined}
      style={({ pressed }) => ({
        flexDirection: "row", alignItems: "center", gap: t.s(12), paddingHorizontal: t.s(16), paddingVertical: t.s(11), minHeight: t.s(50),
        backgroundColor: pressed ? t.c.surfaceAlt : "transparent", borderBottomWidth: 1, borderBottomColor: t.c.bg,
      })}
    >
      {left ?? (icon ? <Icon name={icon} size={20} color={danger ? t.c.danger : t.c.textMuted} /> : null)}
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={{ color: danger ? t.c.danger : t.c.text, fontSize: t.f(15.5), fontWeight: "500" }} numberOfLines={2}>{label}</Text>
        {note ? <Text style={{ color: t.c.textFaint, fontSize: t.f(12.5), marginTop: 2, lineHeight: t.f(17) }}>{note}</Text> : null}
      </View>
      {right ?? (onPress ? <Icon name="chevron-forward" size={18} color={t.c.textFaint} /> : null)}
    </Pressable>
  );
}

export function SwitchRow({ icon, label, note, value, onChange, disabled }: { icon?: IconName; label: string; note?: string; value: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  const t = useTheme();
  return (
    <Row
      icon={icon}
      label={label}
      note={note}
      onPress={disabled ? undefined : () => onChange(!value)}
      right={
        <Switch
          value={value}
          disabled={disabled}
          onValueChange={onChange}
          trackColor={{ true: t.c.accent, false: t.c.border }}
          thumbColor="#fff"
          ios_backgroundColor={t.c.border}
          {...(Platform.OS === "web" ? ({ activeThumbColor: "#fff" } as object) : {})}
        />
      }
    />
  );
}

export function Segmented<T extends string>({ value, options, onChange }: { value: T; options: [T, string][]; onChange: (v: T) => void }) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", backgroundColor: t.c.surfaceAlt, borderRadius: t.s(10), padding: 2, alignSelf: "flex-start" }}>
      {options.map(([v, l]) => (
        <Pressable
          key={v}
          onPress={() => onChange(v)}
          accessibilityRole="button"
          accessibilityState={{ selected: v === value }}
          style={{ paddingHorizontal: t.s(11), paddingVertical: t.s(7), borderRadius: t.s(8), backgroundColor: v === value ? t.c.accent : "transparent" }}
        >
          <Text style={{ color: v === value ? t.c.onAccent : t.c.textMuted, fontSize: t.f(13), fontWeight: "700" }}>{l}</Text>
        </Pressable>
      ))}
    </View>
  );
}

/** A row with a label above a choice of options. */
export function ChoiceRow<T extends string>({ icon, label, note, value, options, onChange }: { icon?: IconName; label: string; note?: string; value: T; options: [T, string][]; onChange: (v: T) => void }) {
  const t = useTheme();
  return (
    <View style={{ paddingHorizontal: t.s(16), paddingVertical: t.s(12), borderBottomWidth: 1, borderBottomColor: t.c.bg, gap: t.s(8) }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: t.s(12) }}>
        {icon ? <Icon name={icon} size={20} color={t.c.textMuted} /> : null}
        <View style={{ flex: 1 }}>
          <Text style={{ color: t.c.text, fontSize: t.f(15.5), fontWeight: "500" }}>{label}</Text>
          {note ? <Text style={{ color: t.c.textFaint, fontSize: t.f(12.5), marginTop: 2, lineHeight: t.f(17) }}>{note}</Text> : null}
        </View>
      </View>
      <View style={{ paddingLeft: icon ? t.s(32) : 0 }}>
        <Segmented value={value} options={options} onChange={onChange} />
      </View>
    </View>
  );
}

export function Field({ label, note, ...props }: TextInputProps & { label: string; note?: string }) {
  const t = useTheme();
  return (
    <View style={{ paddingHorizontal: t.s(16), paddingVertical: t.s(10), borderBottomWidth: 1, borderBottomColor: t.c.bg }}>
      <Text style={{ color: t.c.textMuted, fontSize: t.f(12.5), fontWeight: "700", marginBottom: t.s(6) }}>{label}</Text>
      <TextInput
        placeholderTextColor={t.c.textFaint}
        {...props}
        style={[
          { color: t.c.text, fontSize: t.f(15.5), backgroundColor: t.c.surfaceAlt, borderRadius: t.s(10), paddingHorizontal: t.s(12), paddingVertical: t.s(10), minHeight: t.s(44) },
          props.multiline ? { minHeight: t.s(90), textAlignVertical: "top" } : null,
          props.style,
        ]}
      />
      {note ? <Text style={{ color: t.c.textFaint, fontSize: t.f(12), marginTop: t.s(6), lineHeight: t.f(16) }}>{note}</Text> : null}
    </View>
  );
}

export const SWATCHES = ["#5865f2", "#3ba55d", "#faa61a", "#ed4245", "#eb459e", "#9b59b6", "#1abc9c", "#e67e22", "#3498db", "#99aab5", "#2c2f33", "#ffffff"];

export function ColorDots({ value, onChange, colors = SWATCHES, allowNone }: { value?: string | null; onChange: (c: string | null) => void; colors?: string[]; allowNone?: boolean }) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: t.s(10), paddingHorizontal: t.s(16), paddingVertical: t.s(12) }}>
      {allowNone ? (
        <Pressable onPress={() => onChange(null)} accessibilityLabel="No color" style={{ width: t.s(34), height: t.s(34), borderRadius: t.s(17), borderWidth: 2, borderColor: !value ? t.c.text : t.c.border, alignItems: "center", justifyContent: "center" }}>
          <Icon name="close" size={16} color={t.c.textMuted} />
        </Pressable>
      ) : null}
      {colors.map((c) => (
        <Pressable
          key={c}
          onPress={() => onChange(c)}
          accessibilityLabel={`Color ${c}`}
          accessibilityState={{ selected: value?.toLowerCase() === c.toLowerCase() }}
          style={{ width: t.s(34), height: t.s(34), borderRadius: t.s(17), backgroundColor: c, borderWidth: value?.toLowerCase() === c.toLowerCase() ? 3 : 1, borderColor: value?.toLowerCase() === c.toLowerCase() ? t.c.text : t.c.border }}
        />
      ))}
    </View>
  );
}

export function Pill({ label, onPress, kind = "secondary", icon }: { label: string; onPress: () => void; kind?: "primary" | "secondary" | "danger"; icon?: IconName }) {
  const t = useTheme();
  const bg = kind === "primary" ? t.c.accent : kind === "danger" ? t.c.danger : t.c.surfaceAlt;
  const fg = kind === "secondary" ? t.c.text : "#fff";
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: t.s(6), paddingHorizontal: t.s(12), height: t.s(34), borderRadius: t.s(10), backgroundColor: bg, opacity: pressed ? 0.8 : 1 })}>
      {icon ? <Icon name={icon} size={15} color={fg} /> : null}
      <Text style={{ color: fg, fontWeight: "700", fontSize: t.f(13.5) }}>{label}</Text>
    </Pressable>
  );
}
