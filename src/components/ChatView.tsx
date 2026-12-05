// A full conversation: message list, typing row and composer. Used by the DM and channel screens
// and by the tablet split view.

import * as Clipboard from "expo-clipboard";
import * as Haptics from "expo-haptics";
import { Image } from "expo-image";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Alert, FlatList, Platform, Pressable, Text, View, type HostInstance } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { scopeKey, type Message, type Scope } from "../lib/flackle/types";
import { useFog } from "../lib/fog";
import { roleColorOf, usePeople } from "../lib/members";
import { useSavedGifs } from "../lib/savedGifs";
import { useSettings } from "../lib/settings";
import { useChat } from "../lib/store";
import { useTheme } from "../lib/theme/useTheme";
import { toast } from "../lib/toast";
import { isSameDay } from "../lib/util/format";
import { isPendingId } from "../lib/util/ids";
import { useKeyboardInset } from "../lib/useKeyboardInset";
import { messageLink, useJump } from "../lib/nav";
import { useFriends } from "../lib/social";
import { setPinned } from "../lib/social";
import { can, loadPerms, PERM, saveMediaUrl, usePerms } from "../lib/extras";
import { mediaInText } from "../lib/flackle/gifParse";
import { ReactionList } from "./ReactionList";
import { router } from "expo-router";
import { Composer, type ComposerMode } from "./Composer";
import { EmojiPicker, QUICK, rememberEmoji } from "./EmojiPicker";
import { MessageRow, type RowFlags } from "./MessageRow";
import { useProfile } from "./ProfileSheet";
import { Sheet, type SheetAction } from "./Sheet";
import { ConnectionBanner, TypingRow } from "./StatusRows";
import { VoiceBar } from "./Voice";
import { Button, EmptyState, Icon } from "./ui";

const GROUP_GAP = 7 * 60_000;

export function ChatView({ scope, title, startLabel, atScreenBottom = true }: { scope: Scope; title: string; startLabel: string; atScreenBottom?: boolean }) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const key = scopeKey(scope);
  const chat = useChat((s) => s.chats[key]);
  const me = useChat((s) => s.me);
  const openChat = useChat((s) => s.openChat);
  const closeChat = useChat((s) => s.closeChat);
  const loadOlder = useChat((s) => s.loadOlder);
  const reloadChat = useChat((s) => s.reloadChat);
  const retry = useChat((s) => s.retry);
  const discard = useChat((s) => s.discard);
  const remove = useChat((s) => s.remove);
  const toggleReaction = useChat((s) => s.toggleReaction);
  const [pickerFor, setPickerFor] = useState<Message | null>(null);
  const haptics = useSettings((s) => s.haptics);
  const confirmDelete = useSettings((s) => s.confirmDelete);

  const [mode, setMode] = useState<ComposerMode>(null);
  const [menuFor, setMenuFor] = useState<Message | null>(null);
  const [flashId, setFlashId] = useState<string | null>(null);
  // Fog Client plugins used here.
  const doubleTapOn = useFog((s) => !!s.enabled.messageClickActions);
  const jumpButtonOn = useFog((s) => !!s.enabled.scrollButtons);
  const bgOn = useFog((s) => !!s.enabled.background);
  const bgUrl = useFog((s) => String(s.options.background?.url ?? "").trim());
  const bgDim = useFog((s) => Number(s.options.background?.dim ?? 70));
  const [scrolledUp, setScrolledUp] = useState(false);
  const list = useRef<FlatList<{ m: Message; flags: RowFlags; blocked?: boolean }>>(null);
  const root = useRef<HostInstance>(null);
  const keyboard = useKeyboardInset(root);

  useEffect(() => {
    useSavedGifs.getState().load();
  }, []);

  useEffect(() => {
    openChat(scope);
    setMode(null);
    return () => closeChat(key);
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps

  const messages = chat?.messages ?? [];
  const myName = me?.username;

  // Role colors (and profiles) in server channels: the member list, then anyone else who talks.
  const serverId = scope.kind === "channel" ? scope.serverId : undefined;
  const people = usePeople((s) => (serverId ? s.byServer[serverId] : undefined));
  useEffect(() => {
    if (scope.kind === "channel" && !usePeople.getState().byServer[scope.serverId]?.list) void usePeople.getState().loadList(scope.serverId, scope.channelId);
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (serverId && messages.length) usePeople.getState().want(serverId, [...new Set(messages.map((m) => m.author.id))]);
  }, [serverId, messages]);
  const showProfile = useProfile((s) => s.show);
  const myPerms = usePerms((s) => (serverId ? s.bySrv[serverId] : undefined));
  useEffect(() => {
    if (serverId) void loadPerms(serverId);
  }, [serverId]);
  const onPressAuthor = useCallback((m: Message) => showProfile({ userId: m.author.id, serverId, user: m.author }), [showProfile, serverId]);

  // Newest first for the inverted list, with grouping flags worked out against the previous
  // message in time order.
  // Messages from people you've blocked: hidden, collapsed (tap to show) or shown, as set in
  // Privacy & safety.
  const blockedIds = useFriends((s) => s.blocked);
  const blockedMode = useSettings((s) => s.blockedMessages);
  const [revealed, setRevealed] = useState<Record<string, boolean>>({});
  const [reactionsFor, setReactionsFor] = useState<Message | null>(null);
  const rows = useMemo(() => {
    const out: { m: Message; flags: RowFlags; blocked?: boolean }[] = [];
    const blocked = new Set(blockedMode === "normal" ? [] : blockedIds.map((u) => u.id));
    for (let i = messages.length - 1; i >= 0; i--) {
      const m = messages[i];
      if (blocked.has(m.author.id) && !revealed[m.id]) {
        if (blockedMode === "hide") continue;
        out.push({ m, flags: { groupStart: true, dayBreak: false, mentionsMe: false, highlight: false }, blocked: true });
        continue;
      }
      const prev = messages[i - 1];
      const dayBreak = !prev || !isSameDay(prev.createdAt, m.createdAt);
      const groupStart = dayBreak || !prev || prev.author.id !== m.author.id || m.createdAt - prev.createdAt > GROUP_GAP || !!m.replyTo || !!prev.kind;
      const fromMe = !!me && (m.author.id === me.id || (!!myName && m.author.username === myName));
      const mentionsMe =
        !fromMe &&
        ((!!myName && new RegExp(`@${myName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(m.content)) || (!!me && m.replyTo?.authorId === me.id));
      out.push({ m, flags: { groupStart, dayBreak, mentionsMe, highlight: m.id === flashId, nameColor: roleColorOf(people, m.author.id) } });
    }
    return out;
  }, [messages, myName, me, flashId, people, blockedIds, blockedMode, revealed]);

  // Tapping a reply's preview scrolls to the original message, loading older messages until it's
  // found, and lights it up for a moment.
  const jumping = useRef(false);
  const jumpTo = useCallback(
    async (id: string) => {
      if (jumping.current) return;
      jumping.current = true;
      try {
        const indexOf = () => {
          const msgs = useChat.getState().chats[key]?.messages ?? [];
          const i = msgs.findIndex((x) => x.id === id);
          return i < 0 ? -1 : msgs.length - 1 - i; // rows are newest first
        };
        let idx = indexOf();
        for (let page = 0; idx < 0 && page < 20; page++) {
          const c = useChat.getState().chats[key];
          if (!c) break;
          if (c.loading) {
            await new Promise((r) => setTimeout(r, 250));
            page--;
            continue;
          }
          if (!c.hasMore) break;
          if (page === 0) toast("Finding the message…");
          await loadOlder(key);
          idx = indexOf();
        }
        if (idx < 0) {
          toast("Couldn't find that message. It may have been deleted.");
          return;
        }
        setFlashId(id);
        setTimeout(() => setFlashId((cur) => (cur === id ? null : cur)), 1800);
        // Let the list render the newly loaded rows first.
        setTimeout(() => list.current?.scrollToIndex({ index: idx, viewPosition: 0.5, animated: true }), 80);
      } finally {
        jumping.current = false;
      }
    },
    [key, loadOlder]
  );

  // Opened from search, pins or the inbox: scroll to that message once the chat has loaded.
  const jumpTarget = useJump((s) => s.target);
  const loadedOnce = !!chat?.loadedOnce;
  useEffect(() => {
    if (!jumpTarget || jumpTarget.key !== key || !loadedOnce) return;
    useJump.setState({ target: null });
    setTimeout(() => void jumpTo(jumpTarget.id), 300);
  }, [jumpTarget, key, loadedOnce, jumpTo]);

  const isMine = (m: Message) => !!me && (m.author.id === me.id || m.author.username === me.username);

  const onLongPress = useCallback(
    (m: Message) => {
      if (haptics) Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
      setMenuFor(m);
    },
    [haptics]
  );

  const onPressFailed = useCallback((m: Message) => setMenuFor(m), []);
  const onToggleReaction = useCallback(
    (m: Message, emoji: string) => {
      if (haptics) Haptics.selectionAsync().catch(() => {});
      toggleReaction(scope, m, emoji);
    },
    [haptics, toggleReaction, key] // eslint-disable-line react-hooks/exhaustive-deps
  );
  const onAddReaction = useCallback((m: Message) => setPickerFor(m), []);
  // Fog Client: Double-Tap Actions (reply, or edit your own).
  const onDoubleTap = useCallback(
    (m: Message) => {
      if (isPendingId(m.id) || m.deleted) return;
      if (haptics) Haptics.selectionAsync().catch(() => {});
      const mine = !!me && (m.author.id === me.id || m.author.username === me.username);
      setMode(mine ? { kind: "edit", target: m } : { kind: "reply", target: m });
    },
    [haptics, me]
  );

  // Like Flackle's "Mark as Unread": this chat counts as unread from this message on, until you
  // open it again.
  const markUnreadFrom = (m: Message) => {
    const idx = messages.findIndex((x) => x.id === m.id);
    const n = idx < 0 ? 1 : messages.length - idx;
    useChat.setState((s) => ({ unread: { ...s.unread, [key]: Math.max(1, n) }, activeScope: s.activeScope === key ? null : s.activeScope }));
    toast("Marked unread");
  };

  const doDelete = (m: Message) => {
    const go = () => remove(scope, m);
    if (!confirmDelete || Platform.OS === "web") return go();
    Alert.alert("Delete message?", "This can't be undone.", [
      { text: "Cancel", style: "cancel" },
      { text: "Delete", style: "destructive", onPress: go },
    ]);
  };

  const actions: SheetAction[] = [];
  if (menuFor) {
    const m = menuFor;
    if (m.failed) {
      actions.push({ label: "Try again", icon: "refresh", onPress: () => retry(m) });
      actions.push({ label: "Discard", icon: "trash-outline", danger: true, onPress: () => discard(m) });
    } else {
      if (!isPendingId(m.id)) actions.push({ label: "Reply", icon: "return-up-forward", onPress: () => setMode({ kind: "reply", target: m }) });
      if (isMine(m) && !isPendingId(m.id)) actions.push({ label: "Edit", icon: "create-outline", onPress: () => setMode({ kind: "edit", target: m }) });
      if (m.content) actions.push({ label: "Copy text", icon: "copy-outline", onPress: () => Clipboard.setStringAsync(m.content).then(() => toast("Copied text")) });
      if (!isPendingId(m.id))
        actions.push({
          label: m.pinned ? "Unpin message" : "Pin message",
          icon: m.pinned ? "pin" : "pin-outline",
          onPress: () =>
            setPinned(scope, m.id, !m.pinned)
              .then(() => {
                useChat.setState((s) => {
                  const c = s.chats[key];
                  if (!c) return {};
                  return { chats: { ...s.chats, [key]: { ...c, messages: c.messages.map((x) => (x.id === m.id ? { ...x, pinned: !m.pinned } : x)) } } };
                });
                toast(m.pinned ? "Unpinned" : "Pinned");
              })
              .catch(() => toast(`Couldn't ${m.pinned ? "unpin" : "pin"} it. You may not have permission.`)),
        });
      if (!isPendingId(m.id)) actions.push({ label: "Forward", icon: "arrow-redo-outline", onPress: () => router.push({ pathname: "/forward", params: { message: m.id } }) });
      if (m.reactions?.length) actions.push({ label: "View reactions", icon: "happy-outline", onPress: () => setTimeout(() => setReactionsFor(m), 250) });
      const savable = m.attachments[0]?.url ?? mediaInText(m.content).urls[0];
      if (savable && !isPendingId(m.id))
        actions.push({
          label: "Save to saved media",
          icon: "bookmark-outline",
          onPress: () =>
            saveMediaUrl(savable)
              .then((r) => toast(r.budget ? `Saved · ${Math.round(((r.used ?? 0) / r.budget) * 100)}% of your space used` : "Saved"))
              .catch(() => toast("Couldn't save it. It may be too big, or your saved media is full.")),
        });
      if (!isPendingId(m.id)) actions.push({ label: "Mark unread", icon: "mail-unread-outline", onPress: () => markUnreadFrom(m) });
      if (!isPendingId(m.id)) actions.push({ label: "Copy message link", icon: "link-outline", onPress: () => Clipboard.setStringAsync(messageLink(scope, m.id)).then(() => toast("Copied link")) });
      if (!isPendingId(m.id)) actions.push({ label: "Copy message ID", icon: "finger-print-outline", onPress: () => Clipboard.setStringAsync(m.id).then(() => toast("Copied ID")) });
      if (!isPendingId(m.id) && !isMine(m))
        actions.push({
          label: "Report message",
          icon: "flag-outline",
          danger: true,
          onPress: () =>
            router.push({
              pathname: "/report",
              params:
                scope.kind === "dm"
                  ? { kind: "message", messageId: m.id, userId: m.author.id, conversationId: scope.conversationId }
                  : { kind: "message", messageId: m.id, userId: m.author.id, serverId: scope.serverId, channelId: scope.channelId },
            }),
        });
      // Your own messages, or anyone's if you can manage messages here.
      if (isMine(m) || (scope.kind === "channel" && can(myPerms, PERM.MANAGE_MESSAGES))) actions.push({ label: "Delete", icon: "trash-outline", danger: true, onPress: () => doDelete(m) });
    }
  }

  const header = (
    <View style={{ paddingTop: t.s(24), paddingBottom: t.s(10), paddingHorizontal: t.s(16) }}>
      {chat?.loading ? (
        <ActivityIndicator color={t.c.textMuted} />
      ) : chat && !chat.hasMore ? (
        <View style={{ gap: t.s(6) }}>
          <View style={{ width: t.s(56), height: t.s(56), borderRadius: t.s(28), backgroundColor: t.c.surfaceAlt, alignItems: "center", justifyContent: "center" }}>
            <Icon name={scope.kind === "dm" ? "chatbubbles-outline" : "chatbox-ellipses-outline"} size={28} color={t.c.textMuted} />
          </View>
          <Text style={{ color: t.c.text, fontSize: t.f(22), fontWeight: "800" }}>{title}</Text>
          <Text style={{ color: t.c.textMuted, fontSize: t.f(14) }}>{startLabel}</Text>
        </View>
      ) : null}
    </View>
  );

  const failedFirstLoad = chat?.error && !messages.length;

  return (
    <View ref={root} style={{ flex: 1, backgroundColor: t.c.bg, paddingBottom: keyboard }} collapsable={false}>
      {bgOn && bgUrl ? (
        <View pointerEvents="none" style={{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0 }}>
          <Image source={{ uri: bgUrl }} style={{ flex: 1 }} contentFit="cover" />
          <View style={{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0, backgroundColor: t.c.bg, opacity: bgDim / 100 }} />
        </View>
      ) : null}
      <ConnectionBanner />
      <VoiceBar />
      {failedFirstLoad ? (
        <EmptyState icon="alert-circle-outline" title="Couldn't load messages" body={chat?.error}>
          <Button title="Try again" icon="refresh" onPress={() => reloadChat(key)} />
        </EmptyState>
      ) : (
        <FlatList
          ref={list}
          inverted
          data={rows}
          onScrollToIndexFailed={(info) => {
            // The row isn't measured yet: get close, then try again.
            list.current?.scrollToOffset({ offset: info.averageItemLength * info.index, animated: false });
            setTimeout(() => list.current?.scrollToIndex({ index: info.index, viewPosition: 0.5, animated: true }), 120);
          }}
          keyExtractor={(r) => r.m.id}
          renderItem={({ item }) =>
            item.blocked ? (
              <Pressable onPress={() => setRevealed((r) => ({ ...r, [item.m.id]: true }))} accessibilityRole="button" style={{ marginHorizontal: t.s(16), marginVertical: t.s(4), paddingVertical: t.s(6) }}>
                <Text style={{ color: t.c.textFaint, fontSize: t.f(13), fontStyle: "italic" }}>Blocked message · tap to show</Text>
              </Pressable>
            ) : (
            <MessageRow
              m={item.m}
              flags={item.flags}
              t={t}
              myName={myName}
              meId={me?.id}
              onLongPress={onLongPress}
              onPressFailed={onPressFailed}
              onToggleReaction={onToggleReaction}
              onAddReaction={onAddReaction}
              onJumpTo={jumpTo}
              onPressAuthor={onPressAuthor}
              onDoubleTap={doubleTapOn ? onDoubleTap : undefined}
              onViewReactions={setReactionsFor}
            />
            )
          }
          onScroll={jumpButtonOn ? (e) => setScrolledUp(e.nativeEvent.contentOffset.y > 600) : undefined}
          scrollEventThrottle={jumpButtonOn ? 120 : undefined}
          onEndReached={() => loadOlder(key)}
          onEndReachedThreshold={0.4}
          ListFooterComponent={header}
          ListHeaderComponent={<View style={{ height: t.s(8) }} />}
          keyboardDismissMode={Platform.OS === "ios" ? "interactive" : "on-drag"}
          keyboardShouldPersistTaps="handled"
          initialNumToRender={20}
          maxToRenderPerBatch={20}
          windowSize={11}
          style={{ flex: 1, backgroundColor: bgOn && bgUrl ? "transparent" : undefined }}
        />
      )}
      {jumpButtonOn && scrolledUp ? (
        <Pressable
          onPress={() => list.current?.scrollToOffset({ offset: 0, animated: true })}
          accessibilityLabel="Jump to present"
          style={({ pressed }) => ({
            position: "absolute", alignSelf: "center", bottom: t.s(84) + (atScreenBottom && keyboard === 0 ? insets.bottom : 0) + keyboard,
            flexDirection: "row", alignItems: "center", gap: t.s(6), paddingHorizontal: t.s(14), height: t.s(34), borderRadius: t.s(17),
            backgroundColor: t.c.accent, opacity: pressed ? 0.85 : 1, elevation: 6, shadowColor: "#000", shadowOpacity: 0.3, shadowRadius: 8,
          })}
        >
          <Text style={{ color: t.c.onAccent, fontSize: t.f(13), fontWeight: "800" }}>Jump to present</Text>
          <Icon name="arrow-down" size={15} color={t.c.onAccent} />
        </Pressable>
      ) : null}
      <TypingRow scopeKey={key} />
      <Composer
        scope={scope}
        placeholder={scope.kind === "dm" ? `Message ${title}` : `Message #${title}`}
        mode={mode}
        onCancelMode={() => setMode(null)}
        bottomPad={atScreenBottom && keyboard === 0 ? insets.bottom : 0}
      />
      <Sheet
        visible={!!menuFor}
        onClose={() => setMenuFor(null)}
        actions={actions}
        header={
          menuFor ? (
            <View style={{ gap: t.s(10) }}>
              {!menuFor.failed && !isPendingId(menuFor.id) ? (
                <View style={{ flexDirection: "row", justifyContent: "space-between", gap: t.s(6) }}>
                  {QUICK.map((e) => {
                    const mine = !!menuFor.reactions?.find((r) => r.emoji === e)?.me;
                    return (
                      <Pressable
                        key={e}
                        onPress={() => {
                          const m = menuFor;
                          setMenuFor(null);
                          rememberEmoji(e);
                          onToggleReaction(m, e);
                        }}
                        accessibilityLabel={`React with ${e}`}
                        style={({ pressed }) => ({
                          width: t.s(44), height: t.s(44), borderRadius: t.s(22), alignItems: "center", justifyContent: "center",
                          backgroundColor: mine ? t.c.accent + "33" : pressed ? t.c.border : t.c.surfaceAlt,
                        })}
                      >
                        <Text style={{ fontSize: t.f(22) }} allowFontScaling={false}>
                          {e}
                        </Text>
                      </Pressable>
                    );
                  })}
                  <Pressable
                    onPress={() => {
                      const m = menuFor;
                      setMenuFor(null);
                      setTimeout(() => setPickerFor(m), 250);
                    }}
                    accessibilityLabel="More reactions"
                    style={({ pressed }) => ({ width: t.s(44), height: t.s(44), borderRadius: t.s(22), alignItems: "center", justifyContent: "center", backgroundColor: pressed ? t.c.border : t.c.surfaceAlt })}
                  >
                    <Icon name="add" size={22} color={t.c.textMuted} />
                  </Pressable>
                </View>
              ) : null}
              <Text style={{ color: t.c.textMuted, fontSize: t.f(13) }} numberOfLines={2}>
                <Text style={{ fontWeight: "700", color: t.c.text }}>{menuFor.author.displayName}</Text>
                {menuFor.content ? `  ${menuFor.content}` : ""}
              </Text>
              {menuFor.failed && menuFor.failReason ? (
                <Text style={{ color: t.c.danger, fontSize: t.f(12) }} numberOfLines={3}>
                  {menuFor.failReason}
                </Text>
              ) : null}
            </View>
          ) : null
        }
      />
      <ReactionList m={reactionsFor} scope={scope} onClose={() => setReactionsFor(null)} />
      <EmojiPicker custom visible={!!pickerFor} onClose={() => setPickerFor(null)} onPick={(e) => pickerFor && onToggleReaction(pickerFor, e)} />
    </View>
  );
}
