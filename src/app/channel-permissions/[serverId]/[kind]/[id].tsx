// Advanced permissions for a channel or category, like Flackle's: for each role or member, allow
// or deny each permission here (or leave it to their roles). Channels can follow their category.

import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Pressable, Text, View } from "react-native";

import { FormScreen, Row, Section, SwitchRow } from "../../../../components/Form";
import { Sheet } from "../../../../components/Sheet";
import { Button, Icon } from "../../../../components/ui";
import { errorText, loadOverrides, loadRolesFull, PERMISSION_LIST, saveOverrides, type Override, type Overrides, type RoleFull } from "../../../../lib/admin";
import { usePeople } from "../../../../lib/members";
import { useChat } from "../../../../lib/store";
import { useTheme } from "../../../../lib/theme/useTheme";
import { toast } from "../../../../lib/toast";

// Server-wide permissions don't apply per channel.
const CHANNEL_GROUPS = ["Text", "Voice"];
const CHANNEL_GENERAL = new Set([1n, 256n, 1n << 30n, 32n]);
const NO_MEMBERS = {} as Record<string, never>;

export default function ChannelPermissions() {
  const t = useTheme();
  const router = useRouter();
  const { serverId, kind, id } = useLocalSearchParams<{ serverId: string; kind: "channel" | "category"; id: string }>();
  const target = useChat((s) => s.channels[serverId]?.find((c) => c.id === id));
  const members = usePeople((s) => s.byServer[serverId]?.members) ?? NO_MEMBERS;
  const [data, setData] = useState<Overrides | null>(null);
  const [roles, setRoles] = useState<RoleFull[]>([]);
  const [sel, setSel] = useState<string | null>(null);
  const [adding, setAdding] = useState<"role" | "user" | null>(null);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    loadOverrides(serverId, kind, id).then((d) => { setData(d); setSel(d.overrides[0] ? `${d.overrides[0].kind}:${d.overrides[0].id}` : null); }).catch(() => toast("Couldn't load the permissions."));
    loadRolesFull(serverId).then(setRoles).catch(() => {});
    void usePeople.getState().loadMore(serverId);
  }, [serverId, kind, id]);

  const perms = useMemo(() => PERMISSION_LIST.filter((p) => CHANNEL_GROUPS.includes(p.group) || CHANNEL_GENERAL.has(p.bit)), []);
  const cur = data?.overrides.find((o) => `${o.kind}:${o.id}` === sel);

  const change = (fn: (o: Override) => Override) => {
    if (!data || !cur) return;
    setData({ ...data, synced: false, overrides: data.overrides.map((o) => (o === cur ? fn(o) : o)) });
    setDirty(true);
  };
  const setBit = (bit: bigint, v: "allow" | "neutral" | "deny") =>
    change((o) => ({ ...o, allow: v === "allow" ? o.allow | bit : o.allow & ~bit, deny: v === "deny" ? o.deny | bit : o.deny & ~bit }));
  const add = (o: Override) => {
    if (!data) return;
    if (data.overrides.some((x) => x.kind === o.kind && x.id === o.id)) return setSel(`${o.kind}:${o.id}`);
    setData({ ...data, synced: false, overrides: [...data.overrides, o] });
    setSel(`${o.kind}:${o.id}`);
    setDirty(true);
  };
  const remove = () => {
    if (!data || !cur) return;
    const rest = data.overrides.filter((o) => o !== cur);
    setData({ ...data, synced: false, overrides: rest });
    setSel(rest[0] ? `${rest[0].kind}:${rest[0].id}` : null);
    setDirty(true);
  };

  const save = async () => {
    if (!data) return;
    setSaving(true);
    try {
      await saveOverrides(serverId, kind, id, data);
      toast("Permissions saved");
      setDirty(false);
      setData(await loadOverrides(serverId, kind, id));
    } catch (e) {
      toast(errorText(e, "Couldn't save. Someone may have changed them; go back and try again."));
    } finally {
      setSaving(false);
    }
  };

  const name = target ? (kind === "category" ? target.name : `#${target.name}`) : kind === "category" ? "Category" : "Channel";
  return (
    <FormScreen footer={dirty ? <Button title="Save permissions" onPress={save} loading={saving} /> : undefined}>
      <Stack.Screen options={{ title: `${name} permissions` }} />
      {!data ? (
        <ActivityIndicator style={{ marginTop: t.s(40) }} color={t.c.accent} />
      ) : (
        <>
          {kind === "channel" ? (
            <Section note={data.synced ? "This channel uses its category's permissions. Changing anything here stops that." : undefined}>
              <SwitchRow icon="sync-outline" label="Sync with category" value={data.synced} onChange={(v) => { setData({ ...data, synced: v }); setDirty(true); }} />
            </Section>
          ) : null}
          <Section title="Roles and members">
            {data.overrides.map((o) => {
              const key = `${o.kind}:${o.id}`;
              const color = o.kind === "role" ? roles.find((r) => r.id === o.id)?.color : undefined;
              return (
                <Row
                  key={key}
                  left={o.kind === "role" ? <View style={{ width: t.s(12), height: t.s(12), borderRadius: t.s(6), backgroundColor: color ?? t.c.textFaint }} /> : <Icon name="person-outline" size={18} color={t.c.textMuted} />}
                  label={o.kind === "role" ? (roles.find((r) => r.id === o.id)?.everyone ? "@everyone" : roles.find((r) => r.id === o.id)?.name ?? o.name) : members[o.id]?.user.displayName ?? o.name}
                  note={`${countBits(o.allow)} allowed · ${countBits(o.deny)} denied`}
                  onPress={() => setSel(key)}
                  right={sel === key ? <Icon name="chevron-down" size={18} color={t.c.accent} /> : undefined}
                />
              );
            })}
            <Row icon="add-circle-outline" label="Add a role" onPress={() => setAdding("role")} />
            <Row icon="person-add-outline" label="Add a member" onPress={() => setAdding("user")} />
          </Section>
          {cur ? (
            <Section title={`What ${cur.kind === "role" ? "this role" : "this member"} can do here`} note="✓ allows it here, ✕ denies it here, / leaves it to their roles.">
              {perms.map((p) => {
                const v = (cur.allow & p.bit) !== 0n ? "allow" : (cur.deny & p.bit) !== 0n ? "deny" : "neutral";
                return (
                  <View key={p.bit.toString()} style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: t.s(16), minHeight: t.s(48), borderBottomWidth: 1, borderBottomColor: t.c.bg, gap: t.s(10) }}>
                    <Text style={{ flex: 1, color: t.c.text, fontSize: t.f(15) }}>{p.name}</Text>
                    {(["deny", "neutral", "allow"] as const).map((k) => (
                      <Pressable
                        key={k}
                        onPress={() => setBit(p.bit, k)}
                        accessibilityRole="radio"
                        accessibilityState={{ selected: v === k }}
                        accessibilityLabel={`${p.name}: ${k === "neutral" ? "use roles" : k}`}
                        style={{ width: t.s(34), height: t.s(30), borderRadius: t.s(8), alignItems: "center", justifyContent: "center", backgroundColor: v === k ? (k === "allow" ? t.c.success : k === "deny" ? t.c.danger : t.c.textFaint) : t.c.surfaceAlt }}
                      >
                        <Text style={{ color: v === k ? "#fff" : t.c.textMuted, fontWeight: "800" }}>{k === "allow" ? "✓" : k === "deny" ? "✕" : "/"}</Text>
                      </Pressable>
                    ))}
                  </View>
                );
              })}
              <Row icon="trash-outline" danger label="Remove these settings" onPress={remove} />
            </Section>
          ) : null}
          {kind === "category" ? (
            <Text style={{ color: t.c.textFaint, fontSize: t.f(12.5), margin: t.s(20) }}>Channels set to sync with this category follow these settings.</Text>
          ) : null}
        </>
      )}
      <Sheet
        visible={!!adding}
        onClose={() => setAdding(null)}
        header={<Text style={{ color: t.c.text, fontSize: t.f(16), fontWeight: "800" }}>{adding === "role" ? "Add a role" : "Add a member"}</Text>}
        actions={
          adding === "role"
            ? roles.map((r) => ({ label: r.everyone ? "@everyone" : r.name, icon: "shield-half-outline" as const, onPress: () => add({ kind: "role", id: r.id, name: r.name, allow: 0n, deny: 0n }) }))
            : Object.values(members).slice(0, 80).map((m) => ({ label: `${m.nickname ?? m.user.displayName} (@${m.user.username})`, icon: "person-outline" as const, onPress: () => add({ kind: "user", id: m.user.id, name: m.user.displayName, allow: 0n, deny: 0n }) }))
        }
      />
    </FormScreen>
  );
}

function countBits(b: bigint) {
  let n = 0;
  while (b) {
    n += Number(b & 1n);
    b >>= 1n;
  }
  return n;
}
