// Roles, like Flackle's role editor: the list, then for each role its name, color, whether it's
// shown separately and mentionable, and every permission. Changes save as one batch.

import { Stack, useLocalSearchParams } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Alert, Platform, Pressable, Text, View } from "react-native";

import { ColorDots, Field, FormScreen, Row, Section, SwitchRow } from "../../components/Form";
import { Button, Icon } from "../../components/ui";
import { errorText, loadRolesFull, PERMISSION_LIST, saveRoles, type RoleEdit, type RoleFull } from "../../lib/admin";
import { useTheme } from "../../lib/theme/useTheme";
import { toast } from "../../lib/toast";

export default function RolesScreen() {
  const t = useTheme();
  const { serverId } = useLocalSearchParams<{ serverId: string }>();
  const [roles, setRoles] = useState<RoleFull[] | null>(null);
  const [open, setOpen] = useState<RoleFull | "new" | null>(null);

  const reload = () => loadRolesFull(serverId).then(setRoles).catch(() => toast("Couldn't load roles."));
  useEffect(() => {
    void reload();
  }, [serverId]);

  // Higher roles win; the arrows move a role up or down the list (Flackle saves the new order).
  const move = (i: number, d: number) => {
    if (!roles) return;
    const list = roles.filter((r) => !r.everyone);
    const j = i + d;
    if (j < 0 || j >= list.length) return;
    const next = [...list];
    [next[i], next[j]] = [next[j], next[i]];
    setRoles([...next, ...roles.filter((r) => r.everyone)]);
    saveRoles(serverId, { order: next.map((r) => r.id) })
      .then(reload)
      .catch((e) => { toast(errorText(e, "Couldn't move it. You can only move roles below your own.")); void reload(); });
  };

  if (open) return <RoleEditor serverId={serverId} role={open === "new" ? null : open} onDone={(changed) => { setOpen(null); if (changed) void reload(); }} />;

  return (
    <FormScreen>
      <Stack.Screen options={{ title: "Roles" }} />
      {!roles ? (
        <ActivityIndicator style={{ marginTop: t.s(40) }} color={t.c.accent} />
      ) : (
        <>
          <View style={{ paddingHorizontal: t.s(14), paddingTop: t.s(14) }}>
            <Button title="Create role" icon="add" onPress={() => setOpen("new")} />
          </View>
          <Section title={`${roles.length} roles`} note="Roles higher up win: their color shows, and they can manage the roles below them.">
            {roles.map((r, i) => (
              <Row
                key={r.id}
                right={
                  r.everyone ? undefined : (
                    <View style={{ flexDirection: "row" }}>
                      <Pressable onPress={() => move(i, -1)} disabled={i === 0} hitSlop={6} accessibilityLabel="Move up" style={{ padding: t.s(6), opacity: i === 0 ? 0.25 : 1 }}>
                        <Icon name="arrow-up" size={18} color={t.c.textMuted} />
                      </Pressable>
                      <Pressable onPress={() => move(i, 1)} disabled={roles[i + 1]?.everyone !== false} hitSlop={6} accessibilityLabel="Move down" style={{ padding: t.s(6), opacity: roles[i + 1]?.everyone !== false ? 0.25 : 1 }}>
                        <Icon name="arrow-down" size={18} color={t.c.textMuted} />
                      </Pressable>
                    </View>
                  )
                }
                left={<View style={{ width: t.s(14), height: t.s(14), borderRadius: t.s(7), backgroundColor: r.color ?? t.c.textFaint }} />}
                label={r.everyone ? "@everyone" : `${r.iconEmoji ? r.iconEmoji + " " : ""}${r.name}`}
                note={r.everyone ? "Everyone in the server" : [r.hoist ? "Shown separately" : null, r.mentionable ? "Mentionable" : null, (r.permissions & 8192n) !== 0n ? "Administrator" : null].filter(Boolean).join(" · ") || undefined}
                onPress={() => setOpen(r)}
              />
            ))}
          </Section>
        </>
      )}
    </FormScreen>
  );
}

function RoleEditor({ serverId, role, onDone }: { serverId: string; role: RoleFull | null; onDone: (changed: boolean) => void }) {
  const t = useTheme();
  const [name, setName] = useState(role?.name ?? "new role");
  const [color, setColor] = useState<string | null>(role?.color ?? null);
  const [hoist, setHoist] = useState(role?.hoist ?? false);
  const [mentionable, setMentionable] = useState(role?.mentionable ?? false);
  const [emoji, setEmoji] = useState(role?.iconEmoji ?? "");
  const [perms, setPerms] = useState<bigint>(role?.permissions ?? 0n);
  const [saving, setSaving] = useState(false);
  const groups = useMemo(() => [...new Set(PERMISSION_LIST.map((p) => p.group))], []);

  const toggle = (bit: bigint, on: boolean) => setPerms((p) => (on ? p | bit : p & ~bit));

  const save = async () => {
    setSaving(true);
    try {
      const edit: RoleEdit = { permissions: perms };
      if (!role?.everyone) Object.assign(edit, { name: name.trim() || "role", color, hoist, mentionable, iconEmoji: emoji.trim() || null });
      if (role) await saveRoles(serverId, { updates: [{ role, edit }] });
      else await saveRoles(serverId, { creates: [edit] });
      toast(role ? "Role saved" : "Role created");
      onDone(true);
    } catch (e) {
      toast(errorText(e, "Couldn't save the role. Someone may have changed it — try again."));
    } finally {
      setSaving(false);
    }
  };

  const remove = () => {
    if (!role) return;
    const go = () =>
      saveRoles(serverId, { deletes: [role] })
        .then(() => { toast("Role deleted"); onDone(true); })
        .catch((e) => toast(errorText(e, "Couldn't delete the role.")));
    if (Platform.OS === "web") return void go();
    Alert.alert(`Delete ${role.name}?`, "Everyone with it loses it.", [{ text: "Cancel", style: "cancel" }, { text: "Delete", style: "destructive", onPress: go }]);
  };

  return (
    <FormScreen footer={<Button title={role ? "Save role" : "Create role"} onPress={save} loading={saving} />}>
      <Stack.Screen
        options={{
          title: role ? (role.everyone ? "@everyone" : role.name) : "New role",
          headerLeft: () => (
            <Pressable onPress={() => onDone(false)} hitSlop={10} accessibilityLabel="Back to roles" style={{ paddingRight: t.s(12) }}>
              <Icon name="chevron-back" size={24} color={t.c.text} />
            </Pressable>
          ),
        }}
      />
      {!role?.everyone ? (
        <>
          <Section title="Display">
            <Field label="Role name" value={name} onChangeText={setName} maxLength={100} />
            <Field label="Role icon (an emoji)" value={emoji} onChangeText={setEmoji} maxLength={8} placeholder="⭐" />
            <View style={{ paddingHorizontal: t.s(16), paddingTop: t.s(10) }}>
              <Text style={{ color: t.c.textMuted, fontSize: t.f(12.5), fontWeight: "700" }}>Color</Text>
            </View>
            <ColorDots value={color} onChange={setColor} allowNone colors={["#c49bff", "#5865f2", "#3498db", "#1abc9c", "#3ba55d", "#f1c40f", "#faa61a", "#e67e22", "#ed4245", "#eb459e", "#9b59b6", "#99aab5"]} />
            <SwitchRow label="Show members separately" note="They get their own group in the member list." value={hoist} onChange={setHoist} />
            <SwitchRow label="Anyone can @mention this role" value={mentionable} onChange={setMentionable} />
          </Section>
        </>
      ) : (
        <Text style={{ color: t.c.textMuted, fontSize: t.f(13.5), marginHorizontal: t.s(20), marginTop: t.s(16), lineHeight: t.f(19) }}>
          What everyone in the server can do. Other roles add to this.
        </Text>
      )}
      {groups.map((g) => (
        <Section key={g} title={`${g} permissions`}>
          {PERMISSION_LIST.filter((p) => p.group === g).map((p) => (
            <SwitchRow key={p.bit.toString()} label={p.name} note={p.note} value={(perms & p.bit) !== 0n} onChange={(v) => toggle(p.bit, v)} />
          ))}
        </Section>
      ))}
      {role && !role.everyone ? (
        <Section>
          <Row icon="trash-outline" label="Delete role" danger onPress={remove} />
        </Section>
      ) : null}
    </FormScreen>
  );
}
