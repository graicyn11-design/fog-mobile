// The server's audit log: who did what, newest first.

import { Stack, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, FlatList, Text, View } from "react-native";

import { Avatar, EmptyState } from "../../components/ui";
import { auditLabel, loadAudit, type AuditEntry } from "../../lib/admin";
import { useSettings } from "../../lib/settings";
import { useTheme } from "../../lib/theme/useTheme";

const show = (v: unknown) => (v == null ? "nothing" : typeof v === "object" ? JSON.stringify(v).slice(0, 80) : String(v).slice(0, 80));

export default function AuditLog() {
  const t = useTheme();
  const { serverId } = useLocalSearchParams<{ serverId: string }>();
  const clock24 = useSettings((s) => s.clock24);
  const [entries, setEntries] = useState<AuditEntry[] | null>(null);
  const [more, setMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);

  useEffect(() => {
    loadAudit(serverId).then((r) => { setEntries(r.entries); setMore(r.more); }).catch(() => setError(true));
  }, [serverId]);

  const next = () => {
    if (!more || loading || !entries?.length) return;
    setLoading(true);
    loadAudit(serverId, entries[entries.length - 1].id)
      .then((r) => { setEntries((e) => [...(e ?? []), ...r.entries]); setMore(r.more); })
      .catch(() => setMore(false))
      .finally(() => setLoading(false));
  };

  const when = (at: number) => new Date(at).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", hour12: !clock24 });

  return (
    <View style={{ flex: 1, backgroundColor: t.c.bg }}>
      <Stack.Screen options={{ title: "Audit log" }} />
      {error ? (
        <EmptyState icon="document-text-outline" title="Couldn't load the audit log" body="You need the View audit log permission." />
      ) : !entries ? (
        <ActivityIndicator style={{ marginTop: t.s(40) }} color={t.c.accent} />
      ) : !entries.length ? (
        <EmptyState icon="document-text-outline" title="Nothing here yet" />
      ) : (
        <FlatList
          data={entries}
          keyExtractor={(e) => e.id}
          onEndReached={next}
          onEndReachedThreshold={0.4}
          contentContainerStyle={{ padding: t.s(12), gap: t.s(8) }}
          ListFooterComponent={loading ? <ActivityIndicator color={t.c.accent} /> : undefined}
          renderItem={({ item: e }) => (
            <View style={{ flexDirection: "row", gap: t.s(12), padding: t.s(12), borderRadius: t.s(14), backgroundColor: t.c.surface }}>
              <Avatar name={e.actor?.displayName ?? "?"} url={e.actor?.avatarUrl} size={36} />
              <View style={{ flex: 1, minWidth: 0, gap: t.s(3) }}>
                <Text style={{ color: t.c.text, fontSize: t.f(14.5), lineHeight: t.f(20) }}>
                  <Text style={{ fontWeight: "800" }}>{e.actor?.displayName ?? "Someone"}</Text> {auditLabel(e.action)}{" "}
                  {e.targetUser ? <Text style={{ fontWeight: "700" }}>{e.targetUser.displayName}</Text> : e.targetName ? <Text style={{ fontWeight: "700" }}>{e.targetKind === "channel" ? "#" : ""}{e.targetName}</Text> : null}
                </Text>
                {e.changes.slice(0, 6).map((c, i) => (
                  <Text key={i} style={{ color: t.c.textMuted, fontSize: t.f(12.5) }} numberOfLines={2}>
                    {c.key.replace(/_/g, " ")}: {c.old !== undefined ? `${show(c.old)} → ` : ""}{show(c.new)}
                  </Text>
                ))}
                {e.reason ? <Text style={{ color: t.c.textMuted, fontSize: t.f(12.5), fontStyle: "italic" }}>Reason: {e.reason}</Text> : null}
                <Text style={{ color: t.c.textFaint, fontSize: t.f(11.5) }}>{when(e.at)}</Text>
              </View>
            </View>
          )}
        />
      )}
    </View>
  );
}
