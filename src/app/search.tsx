// Search messages in a channel or DM, like Discord's search. Tap a result to jump to it.
// Filters (from someone, mentioning someone, has a link/file/picture/video, before or after a
// date, pinned) are added to the search the way Flackle's filter menu does, and also checked on
// the results here.

import { Stack, useLocalSearchParams } from "expo-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, FlatList, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { ResultRow } from "../components/MessageResults";
import { Sheet } from "../components/Sheet";
import { EmptyState, Icon } from "../components/ui";
import { parseScope, type Message, type User } from "../lib/flackle/types";
import { usePeople } from "../lib/members";
import { useChat } from "../lib/store";
import { openScope } from "../lib/nav";
import { searchMessages } from "../lib/social";
import { useTheme } from "../lib/theme/useTheme";

export default function SearchScreen() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { scope, title } = useLocalSearchParams<{ scope: string; title?: string }>();
  const [q, setQ] = useState("");
  const [results, setResults] = useState<Message[] | null>(null);
  const [cursor, setCursor] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = useRef(0);
  const [from, setFrom] = useState<User | null>(null);
  const [mentions, setMentions] = useState<User | null>(null);
  const [has, setHas] = useState<Has | null>(null);
  const [before, setBefore] = useState<number | null>(null);
  const [after, setAfter] = useState<number | null>(null);
  const [pinned, setPinned] = useState(false);
  const [picker, setPicker] = useState<"from" | "mentions" | "has" | "before" | "after" | null>(null);

  // People to pick: the channel's members, or the DM's.
  const parsed = parseScope(scope);
  const serverId = parsed?.kind === "channel" ? parsed.serverId : undefined;
  const members = usePeople((st) => (serverId ? st.byServer[serverId]?.members : undefined));
  const conv = useChat((st) => (parsed?.kind === "dm" ? st.conversations.find((c) => c.id === parsed.conversationId) : undefined));
  useEffect(() => {
    if (serverId) void usePeople.getState().loadMore(serverId);
  }, [serverId]);
  const people: User[] = useMemo(() => (members ? Object.values(members).map((m) => m.user) : conv?.members ?? []), [members, conv]);

  const day = (at: number) => new Date(at).toISOString().slice(0, 10);
  const tokens = [
    from ? `from:${from.username}` : "",
    mentions ? `mentions:${mentions.username}` : "",
    has ? `has:${has}` : "",
    before ? `before:${day(before)}` : "",
    after ? `after:${day(after)}` : "",
    pinned ? "pinned:true" : "",
  ].filter(Boolean);
  const matches = (m: Message) => {
    if (from && m.author.id !== from.id) return false;
    if (mentions && !(m.content.includes(`<@${mentions.id}>`) || m.content.toLowerCase().includes(`@${mentions.username.toLowerCase()}`))) return false;
    if (before && m.createdAt >= before) return false;
    if (after && m.createdAt < after + 86400000) return false;
    if (pinned && !m.pinned) return false;
    if (has && !hasKind(m, has)) return false;
    return true;
  };

  const go = async (more = false) => {
    const s = parseScope(scope);
    const text = q.trim();
    if (!s || (!text && !tokens.length)) return;
    const id = ++run.current;
    setBusy(true);
    setError(null);
    try {
      let res = await searchMessages(s, [text, ...tokens].join(" ").trim(), more ? cursor : undefined);
      let list = res.messages.filter(matches);
      // If Flackle didn't understand a filter, search the words and filter here.
      if (!list.length && tokens.length && text) {
        res = await searchMessages(s, text, more ? cursor : undefined);
        list = res.messages.filter(matches);
      }
      // Filters only: look through the messages already loaded.
      if (!list.length && !text) list = [...(useChat.getState().chats[scope]?.messages ?? [])].filter(matches).reverse();
      if (id !== run.current) return;
      setResults((cur) => (more && cur ? [...cur, ...list] : list));
      setCursor(res.cursor);
    } catch (e) {
      if (id === run.current) setError(e instanceof Error ? e.message : "Search failed.");
    } finally {
      if (id === run.current) setBusy(false);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: t.c.bg }}>
      <Stack.Screen options={{ title: title ? `Search ${title}` : "Search" }} />
      <View style={{ flexDirection: "row", alignItems: "center", gap: t.s(8), margin: t.s(12), paddingHorizontal: t.s(12), height: t.s(44), borderRadius: t.s(12), backgroundColor: t.c.surface }}>
        <Icon name="search" size={18} color={t.c.textFaint} />
        <TextInput
          value={q}
          onChangeText={setQ}
          onSubmitEditing={() => go()}
          blurOnSubmit
          placeholder="Search messages"
          placeholderTextColor={t.c.textFaint}
          returnKeyType="search"
          autoFocus
          style={{ flex: 1, color: t.c.text, fontSize: t.f(15) }}
          accessibilityLabel="Search messages"
        />
        {q ? (
          <Pressable onPress={() => setQ("")} hitSlop={8} accessibilityLabel="Clear search">
            <Icon name="close-circle" size={18} color={t.c.textFaint} />
          </Pressable>
        ) : null}
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: t.s(8), paddingHorizontal: t.s(12), paddingBottom: t.s(10) }} style={{ flexGrow: 0 }}>
        <Chip t={t} label={from ? `From: ${from.displayName}` : "From"} on={!!from} onPress={() => (from ? setFrom(null) : setPicker("from"))} />
        <Chip t={t} label={mentions ? `Mentions: ${mentions.displayName}` : "Mentions"} on={!!mentions} onPress={() => (mentions ? setMentions(null) : setPicker("mentions"))} />
        <Chip t={t} label={has ? `Has: ${HAS_LABEL[has]}` : "Has"} on={!!has} onPress={() => (has ? setHas(null) : setPicker("has"))} />
        <Chip t={t} label={before ? `Before ${new Date(before).toLocaleDateString()}` : "Before"} on={!!before} onPress={() => (before ? setBefore(null) : setPicker("before"))} />
        <Chip t={t} label={after ? `After ${new Date(after).toLocaleDateString()}` : "After"} on={!!after} onPress={() => (after ? setAfter(null) : setPicker("after"))} />
        <Chip t={t} label="Pinned" on={pinned} onPress={() => setPinned(!pinned)} />
      </ScrollView>
      <Sheet
        visible={!!picker}
        onClose={() => setPicker(null)}
        header={<Text style={{ color: t.c.text, fontSize: t.f(16), fontWeight: "800" }}>{picker === "from" ? "From" : picker === "mentions" ? "Mentions" : picker === "has" ? "Has" : picker === "before" ? "Before" : "After"}</Text>}
        actions={
          picker === "from" || picker === "mentions"
            ? people.slice(0, 80).map((u) => ({ label: `${u.displayName} (@${u.username})`, icon: "person-outline" as const, onPress: () => (picker === "from" ? setFrom(u) : setMentions(u)) }))
            : picker === "has"
              ? (Object.keys(HAS_LABEL) as Has[]).map((k) => ({ label: HAS_LABEL[k], icon: "attach-outline" as const, onPress: () => setHas(k) }))
              : DATES.map(([label, days]) => ({
                  label,
                  icon: "calendar-outline" as const,
                  onPress: () => {
                    const d = new Date();
                    d.setHours(0, 0, 0, 0);
                    const at = d.getTime() - days * 86400000;
                    if (picker === "before") setBefore(at);
                    else setAfter(at);
                  },
                }))
        }
      />
      {error ? (
        <EmptyState icon="alert-circle-outline" title="Couldn't search" body={error} />
      ) : busy && !results ? (
        <ActivityIndicator style={{ marginTop: t.s(30) }} color={t.c.accent} />
      ) : results && !results.length ? (
        <EmptyState icon="search-outline" title="No results" body={q.trim() ? `Nothing matched "${q.trim()}".` : "Nothing matched those filters."} />
      ) : results ? (
        <FlatList
          data={results}
          keyExtractor={(m) => m.id}
          contentContainerStyle={{ paddingBottom: insets.bottom + t.s(16) }}
          ListHeaderComponent={<Text style={{ color: t.c.textFaint, fontSize: t.f(12), fontWeight: "800", marginHorizontal: t.s(16), marginBottom: t.s(4) }}>{results.length} {results.length === 1 ? "RESULT" : "RESULTS"}</Text>}
          renderItem={({ item }) => <ResultRow m={item} t={t} onPress={() => openScope(scope, item.id)} />}
          onEndReached={() => cursor && !busy && go(true)}
          onEndReachedThreshold={0.5}
          ListFooterComponent={busy ? <ActivityIndicator style={{ margin: t.s(16) }} color={t.c.accent} /> : undefined}
        />
      ) : (
        <EmptyState icon="search-outline" title={`Search ${title ?? "this chat"}`} body="Type words to find, or pick filters, then press search." />
      )}
    </View>
  );
}

type Has = "link" | "file" | "image" | "video" | "embed" | "sound";
const HAS_LABEL: Record<Has, string> = { link: "Link", file: "File", image: "Picture", video: "Video", embed: "Link preview", sound: "Sound" };
const DATES: [string, number][] = [["Today", 0], ["Yesterday", 1], ["A week ago", 7], ["A month ago", 30], ["Three months ago", 91], ["A year ago", 365]];

function hasKind(m: Message, k: Has): boolean {
  const types = m.attachments.map((a) => a.contentType ?? "");
  switch (k) {
    case "link":
      return /https?:\/\//.test(m.content);
    case "embed":
      return !!m.linkEmbeds?.length || /https?:\/\//.test(m.content);
    case "image":
      return types.some((x) => x.startsWith("image")) || /\.(png|jpe?g|gif|webp)(\?|$)/i.test(m.content);
    case "video":
      return types.some((x) => x.startsWith("video")) || /\.(mp4|webm|mov)(\?|$)/i.test(m.content);
    case "sound":
      return types.some((x) => x.startsWith("audio"));
    case "file":
      return m.attachments.length > 0;
  }
}

function Chip({ t, label, on, onPress }: { t: ReturnType<typeof useTheme>; label: string; on: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityState={{ selected: on }} style={{ flexDirection: "row", alignItems: "center", gap: t.s(6), paddingHorizontal: t.s(12), height: t.s(32), borderRadius: t.s(16), backgroundColor: on ? t.c.accent : t.c.surface }}>
      <Text style={{ color: on ? "#fff" : t.c.text, fontSize: t.f(13), fontWeight: "700" }}>{label}</Text>
      {on ? <Icon name="close" size={14} color="#fff" /> : null}
    </Pressable>
  );
}
