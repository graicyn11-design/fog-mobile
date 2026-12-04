// A stats channel, like Flackle's: members and how many are online now, activity history over
// a time span, active users, the activity calendar and the message punch card.

import { Stack, useLocalSearchParams } from "expo-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Segmented } from "../../../components/Form";
import { EmptyState } from "../../../components/ui";
import { loadCalendar, loadPunchcard, loadStats, STATS_SCOPES, type StatsBundle, type StatsPoint } from "../../../lib/admin";
import { useChat } from "../../../lib/store";
import { useTheme } from "../../../lib/theme/useTheme";

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function Card({ title, children, right }: { title: string; children: React.ReactNode; right?: React.ReactNode }) {
  const t = useTheme();
  return (
    <View style={{ backgroundColor: t.c.surface, borderRadius: t.s(16), padding: t.s(14), marginHorizontal: t.s(12), marginTop: t.s(12), gap: t.s(10) }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: t.s(8) }}>
        <Text style={{ flex: 1, color: t.c.text, fontSize: t.f(15.5), fontWeight: "800" }}>{title}</Text>
        {right}
      </View>
      {children}
    </View>
  );
}

/** A simple bar chart: one bar per point, scaled to the biggest value. */
function Bars({ values, color, height = 110, labels }: { values: number[]; color: string; height?: number; labels?: [string, string] }) {
  const t = useTheme();
  const max = Math.max(1, ...values);
  return (
    <View>
      <View style={{ height, flexDirection: "row", alignItems: "flex-end", gap: 2 }}>
        {values.map((v, i) => (
          <View key={i} style={{ flex: 1, height: Math.max(2, (v / max) * height), backgroundColor: color, borderTopLeftRadius: 3, borderTopRightRadius: 3, opacity: 0.35 + 0.65 * (v / max) }} />
        ))}
      </View>
      {labels ? (
        <View style={{ flexDirection: "row", justifyContent: "space-between", marginTop: t.s(4) }}>
          <Text style={{ color: t.c.textFaint, fontSize: t.f(11) }}>{labels[0]}</Text>
          <Text style={{ color: t.c.textFaint, fontSize: t.f(11) }}>{labels[1]}</Text>
        </View>
      ) : null}
    </View>
  );
}

function Big({ label, value, color }: { label: string; value: number; color: string }) {
  const t = useTheme();
  return (
    <View style={{ flex: 1, backgroundColor: t.c.surfaceAlt, borderRadius: t.s(12), padding: t.s(10) }}>
      <Text style={{ color, fontSize: t.f(22), fontWeight: "800" }}>{value.toLocaleString()}</Text>
      <Text style={{ color: t.c.textMuted, fontSize: t.f(12) }}>{label}</Text>
    </View>
  );
}

export default function StatsChannel() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { serverId, channelId } = useLocalSearchParams<{ serverId: string; channelId: string }>();
  const channel = useChat((s) => s.channels[serverId]?.find((c) => c.id === channelId));
  const [bundle, setBundle] = useState<StatsBundle | null>(null);
  const [error, setError] = useState(false);
  const [scope, setScope] = useState("day");
  const [metric, setMetric] = useState<"online" | "members" | "voice">("online");
  const [year, setYear] = useState(new Date().getFullYear());
  const [calendar, setCalendar] = useState<Record<string, number> | null>(null);
  const [span, setSpan] = useState<"7" | "28" | "91">("28");
  const [punch, setPunch] = useState<number[][] | null>(null);
  const calScroll = useRef<{ scrollToEnd(o?: { animated?: boolean }): void } | null>(null);

  useEffect(() => {
    loadStats(serverId, channelId).then(setBundle).catch(() => setError(true));
  }, [serverId, channelId]);
  useEffect(() => {
    setCalendar(null);
    loadCalendar(serverId, channelId, year).then(setCalendar).catch(() => setCalendar({}));
  }, [serverId, channelId, year]);
  useEffect(() => {
    setPunch(null);
    loadPunchcard(serverId, channelId, Number(span)).then(setPunch).catch(() => setPunch([]));
  }, [serverId, channelId, span]);

  const series: StatsPoint[] = bundle?.scopes[scope] ?? [];
  const fmt = (at: number) =>
    new Date(at).toLocaleString(undefined, scope === "1h" ? { hour: "numeric", minute: "2-digit" } : scope === "day" ? { weekday: "short", hour: "numeric" } : scope === "year" || scope === "all" || scope === "6months" ? { month: "short", year: "numeric" } : { month: "short", day: "numeric" });

  // The calendar: weeks as columns, like a contribution graph.
  const weeks = useMemo(() => {
    if (!calendar) return [];
    const start = new Date(year, 0, 1);
    start.setDate(start.getDate() - start.getDay());
    const end = new Date(year, 11, 31);
    const out: { date: string; count: number; inYear: boolean }[][] = [];
    for (let d = new Date(start); d <= end; ) {
      const week = [];
      for (let i = 0; i < 7; i++) {
        const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
        week.push({ date: key, count: calendar[key] ?? 0, inYear: d.getFullYear() === year });
        d.setDate(d.getDate() + 1);
      }
      out.push(week);
    }
    return out;
  }, [calendar, year]);
  const calMax = Math.max(1, ...Object.values(calendar ?? {}));
  const total = Object.values(calendar ?? {}).reduce((a, b) => a + b, 0);
  const punchMax = Math.max(1, ...(punch ?? []).flat());

  if (error) {
    return (
      <View style={{ flex: 1, backgroundColor: t.c.bg }}>
        <Stack.Screen options={{ title: channel?.name ?? "Stats" }} />
        <EmptyState icon="stats-chart-outline" title="Couldn't load the stats" body="You may need the View server stats permission." />
      </View>
    );
  }

  return (
    <ScrollView style={{ flex: 1, backgroundColor: t.c.bg }} contentContainerStyle={{ paddingBottom: insets.bottom + t.s(30) }}>
      <Stack.Screen options={{ title: channel?.name ?? "Stats" }} />
      {!bundle ? (
        <ActivityIndicator style={{ marginTop: t.s(40) }} color={t.c.accent} />
      ) : (
        <>
          <Card title="Right now">
            <View style={{ flexDirection: "row", gap: t.s(8) }}>
              <Big label="Members" value={bundle.live.members} color={t.c.text} />
              <Big label="Online" value={bundle.live.online} color={t.c.success} />
              <Big label="In voice" value={bundle.live.voice} color={t.c.accent} />
            </View>
            {bundle.active ? (
              <View style={{ flexDirection: "row", gap: t.s(8) }}>
                <Big label="Active today" value={bundle.active.dau} color={t.c.text} />
                <Big label="This week" value={bundle.active.wau} color={t.c.text} />
                <Big label="This month" value={bundle.active.mau} color={t.c.text} />
              </View>
            ) : null}
          </Card>

          <Card title="Activity history">
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              <Segmented value={scope} options={STATS_SCOPES.filter(([k]) => bundle.scopes[k]?.length)} onChange={setScope} />
            </ScrollView>
            <Segmented value={metric} options={[["online", "Online"], ["members", "Members"], ["voice", "Voice peak"]]} onChange={setMetric} />
            {series.length ? (
              <Bars
                values={series.map((p) => p[metric])}
                color={metric === "online" ? t.c.success : metric === "voice" ? t.c.accent : t.c.textMuted}
                labels={[fmt(series[0].at), fmt(series[series.length - 1].at)]}
              />
            ) : (
              <Text style={{ color: t.c.textFaint }}>No data for this span yet.</Text>
            )}
          </Card>

          <Card
            title={`Activity calendar · ${total.toLocaleString()} messages`}
            right={
              <View style={{ flexDirection: "row", gap: t.s(12) }}>
                <Pressable onPress={() => setYear((y) => y - 1)} hitSlop={8} accessibilityLabel="Previous year"><Text style={{ color: t.c.accent, fontWeight: "800" }}>‹</Text></Pressable>
                <Text style={{ color: t.c.text, fontWeight: "700" }}>{year}</Text>
                <Pressable onPress={() => setYear((y) => Math.min(new Date().getFullYear(), y + 1))} hitSlop={8} accessibilityLabel="Next year"><Text style={{ color: t.c.accent, fontWeight: "800" }}>›</Text></Pressable>
              </View>
            }
          >
            {!calendar ? (
              <ActivityIndicator color={t.c.accent} />
            ) : (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} ref={calScroll as never} onContentSizeChange={() => year === new Date().getFullYear() && calScroll.current?.scrollToEnd({ animated: false })}>
                <View style={{ flexDirection: "row", gap: 3 }}>
                  {weeks.map((w, i) => (
                    <View key={i} style={{ gap: 3 }}>
                      {w.map((d) => (
                        <View
                          key={d.date}
                          accessibilityLabel={`${d.date}: ${d.count} messages`}
                          style={{ width: 11, height: 11, borderRadius: 2, backgroundColor: !d.inYear ? "transparent" : d.count ? t.c.success : t.c.surfaceAlt, opacity: d.count ? 0.3 + 0.7 * (d.count / calMax) : 1 }}
                        />
                      ))}
                    </View>
                  ))}
                </View>
              </ScrollView>
            )}
          </Card>

          <Card title="Message punch card">
            <Segmented value={span} options={[["7", "7 days"], ["28", "28 days"], ["91", "3 months"]]} onChange={setSpan} />
            {!punch ? (
              <ActivityIndicator color={t.c.accent} />
            ) : (
              <View style={{ gap: 3 }}>
                {punch.map((row, d) => (
                  <View key={d} style={{ flexDirection: "row", alignItems: "center", gap: 2 }}>
                    <Text style={{ width: t.s(30), color: t.c.textFaint, fontSize: t.f(10.5) }}>{DAYS[d]}</Text>
                    {row.map((v, h) => (
                      <View key={h} style={{ flex: 1, aspectRatio: 1, alignItems: "center", justifyContent: "center" }}>
                        <View style={{ width: `${20 + 80 * (v / punchMax)}%`, aspectRatio: 1, borderRadius: 99, backgroundColor: v ? t.c.accent : t.c.surfaceAlt, opacity: v ? 0.35 + 0.65 * (v / punchMax) : 0.6 }} />
                      </View>
                    ))}
                  </View>
                ))}
                <View style={{ flexDirection: "row", marginLeft: t.s(30), justifyContent: "space-between" }}>
                  {["12a", "6a", "12p", "6p", "11p"].map((l) => (
                    <Text key={l} style={{ color: t.c.textFaint, fontSize: t.f(10.5) }}>{l}</Text>
                  ))}
                </View>
              </View>
            )}
          </Card>
        </>
      )}
    </ScrollView>
  );
}
