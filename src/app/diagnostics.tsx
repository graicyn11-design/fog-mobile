// What the app learned about Flackle's API and how the connection is doing.
// The copied report lists header NAMES only, never their values, so it's safe to share.

import * as Clipboard from "expo-clipboard";
import { useEffect, useState, type ReactNode } from "react";
import { ScrollView, Text, View } from "react-native";

import { Button } from "../components/ui";
import { useAuth } from "../lib/auth";
import { candidates } from "../lib/flackle/endpoints";
import { learnedSummary, useLearned } from "../lib/flackle/learned";
import { keepAliveSupported, useKeepAlive } from "../lib/keepAlive";
import { useNotifyStatus } from "../lib/notify";
import type { LiveBackend } from "../lib/flackle/live";
import { Rest } from "../lib/flackle/rest";
import { useChat } from "../lib/store";
import { useTheme } from "../lib/theme/useTheme";
import { toast } from "../lib/toast";

export default function Diagnostics() {
  const t = useTheme();
  const backend = useChat((s) => s.backend) as LiveBackend | null;
  const connection = useChat((s) => s.connection);
  const me = useChat((s) => s.me);
  const session = useAuth((s) => s.session);
  const notify = useNotifyStatus();
  const keepAlive = useKeepAlive((s) => s.running);
  const learnedFrames = useLearned((s) => s.frames);
  const learnedCalls = useLearned((s) => s.calls);
  const resetLearned = useLearned((s) => s.reset);
  const [, tick] = useState(0);

  useEffect(() => {
    const id = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(id);
  }, []);

  const live = backend?.kind === "live" ? backend : null;
  const gw = live?.gateway;
  const learned = learnedSummary();
  const report = {
    learned,
    notifications: { permission: notify.permission, push: notify.push },
    connection,
    transport: gw?.kind ?? null,
    signedInAs: me ? `${me.displayName} (@${me.username})` : null,
    wsUrl: session?.wsUrl.replace(/([?&](token|auth|key)=)[^&]+/gi, "$1…"),
    lastClose: gw?.lastClose ?? null,
    lastError: gw?.lastError ?? null,
    authHeaderNames: Object.keys(session?.headers ?? {}),
    readableCookie: !!session?.cookie,
    storageTokenKeys: Object.keys(session?.storageTokens ?? {}),
    wsAuthFrameTypes: session?.wsAuthFrames.map((f) => f.type) ?? [],
    apiPathsSeenAtSignIn: session?.apiPaths ?? [],
    resolvedEndpoints: live?.rest.resolvedPaths() ?? {},
    probes: live?.rest.probes.slice(-30).map((p) => `${p.status} ${p.path}`) ?? [],
    recentFrames: gw?.recent.slice(-25).map((f) => `${f.dir === "in" ? "←" : "→"} ${f.type}`) ?? [],
  };

  const Block = ({ title, children }: { title: string; children: ReactNode }) => (
    <View style={{ backgroundColor: t.c.surface, borderRadius: t.s(12), padding: t.s(14), gap: t.s(4) }}>
      <Text style={{ color: t.c.textFaint, fontSize: t.f(12), fontWeight: "700", textTransform: "uppercase", letterSpacing: 0.5, marginBottom: t.s(4) }}>{title}</Text>
      {children}
    </View>
  );
  const Line = ({ children, color }: { children: ReactNode; color?: string }) => (
    <Text style={{ color: color ?? t.c.text, fontSize: t.f(13), fontFamily: "monospace" }} selectable>
      {children}
    </Text>
  );

  return (
    <ScrollView style={{ flex: 1, backgroundColor: t.c.bg }} contentContainerStyle={{ padding: t.s(14), gap: t.s(12), paddingBottom: t.s(40), maxWidth: 760, width: "100%", alignSelf: "center" }}>
      <Block title="Connection">
        <Line color={connection === "open" ? t.c.success : t.c.warning}>{connection}</Line>
        <Line color={t.c.textMuted}>via: {gw?.kind ?? "-"}</Line>
        <Line>{report.wsUrl}</Line>
        {report.lastClose ? <Line color={t.c.textMuted}>last close: {report.lastClose.code} {report.lastClose.reason}</Line> : null}
        {report.lastError ? <Line color={t.c.textMuted}>last error: {report.lastError}</Line> : null}
        <Line color={t.c.textMuted}>me: {report.signedInAs ?? "unknown (no 'me' endpoint answered)"}</Line>
      </Block>
      <Block title="Session captured at sign-in">
        <Line>headers: {report.authHeaderNames.join(", ") || "none (cookies only)"}</Line>
        <Line>readable cookie: {report.readableCookie ? "yes" : "no"}</Line>
        <Line>storage tokens: {report.storageTokenKeys.join(", ") || "none"}</Line>
        <Line>socket auth frames: {report.wsAuthFrameTypes.join(", ") || "none"}</Line>
      </Block>
      <Block title="Endpoints">
        {(Object.keys(candidates) as (keyof typeof candidates)[]).map((k) => (
          <Line key={k} color={report.resolvedEndpoints[k] ? t.c.text : t.c.textFaint}>
            {k}: {report.resolvedEndpoints[k] ?? "not found yet"}
          </Line>
        ))}
        <Text style={{ color: t.c.textFaint, fontSize: t.f(12), marginTop: t.s(6) }}>Seen while signing in:</Text>
        {report.apiPathsSeenAtSignIn.length ? report.apiPathsSeenAtSignIn.map((p) => <Line key={p} color={t.c.textMuted}>{p}</Line>) : <Line color={t.c.textFaint}>none</Line>}
      </Block>
      <Block title="Learned during setup">
        <Line color={learned.reactions === "default guess" ? t.c.textFaint : t.c.text}>reactions: {learned.reactions}</Line>
        <Line color={learned.uploads === "default guess" ? t.c.textFaint : t.c.text}>uploads: {learned.uploads}</Line>
        <Line color={learned.voice === "not seen yet" ? t.c.textFaint : t.c.text}>voice: {learned.voice}</Line>
        <Line color={learned.gifs === "default guess" ? t.c.textFaint : t.c.text}>gifs: {learned.gifs}</Line>
        {learned.sockets.length ? <Line color={t.c.textMuted}>other sockets: {learned.sockets.join(", ")}</Line> : null}
      </Block>
      <Block title="Notifications">
        <Line>permission: {notify.permission}</Line>
        <Line>push: {notify.push}</Line>
        <Line>background connection: {keepAliveSupported ? (keepAlive ? "on" : "off") : "not on this phone (checks every ~15 min)"}</Line>
      </Block>
      <Block title="Recent requests">
        {report.probes.length ? report.probes.map((p, i) => <Line key={i} color={p.startsWith("200") ? t.c.success : t.c.textMuted}>{p}</Line>) : <Line color={t.c.textFaint}>none yet</Line>}
      </Block>
      <Block title="Recent socket frames">
        {report.recentFrames.length ? report.recentFrames.map((f, i) => <Line key={i} color={t.c.textMuted}>{f}</Line>) : <Line color={t.c.textFaint}>none yet</Line>}
      </Block>
      <Button title="Reconnect now" icon="sync" kind="secondary" onPress={() => gw?.reconnectNow()} />
      <Button
        title="Rediscover endpoints"
        icon="search"
        kind="secondary"
        onPress={async () => {
          await Rest.forgetResolved();
          const s = useChat.getState();
          if (s.backend) await s.start(s.backend);
          toast("Looking for endpoints again");
        }}
      />
      <Button title="Forget what setup learned" icon="trash-outline" kind="secondary" onPress={() => resetLearned().then(() => toast("Back to default guesses"))} />
      <Button
        title="Copy report"
        icon="copy-outline"
        onPress={() =>
          Clipboard.setStringAsync(JSON.stringify({ ...report, learnedFrames, learnedCalls }, null, 2)).then(() => toast("Report copied (no secrets)"))
        }
      />
    </ScrollView>
  );
}
