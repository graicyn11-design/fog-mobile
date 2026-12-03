import { Image } from "expo-image";
import { memo, useState } from "react";
import { Linking, Pressable, Text, View } from "react-native";

import { mediaInText } from "../lib/flackle/gifs";
import type { Attachment, Message } from "../lib/flackle/types";
import { useSettings } from "../lib/settings";
import type { Theme } from "../lib/theme/useTheme";
import { dayLabel, timeOf } from "../lib/util/format";
import { MessageText } from "./MessageText";
import { Avatar, Icon } from "./ui";

export interface RowFlags {
  groupStart: boolean; // show avatar + name
  dayBreak: boolean; // show a date line above
  mentionsMe: boolean;
}

function Progress({ value, t }: { value: number; t: Theme }) {
  return (
    <View style={{ position: "absolute", left: 0, right: 0, bottom: 0, top: 0, alignItems: "center", justifyContent: "flex-end", padding: t.s(8), backgroundColor: "rgba(0,0,0,0.35)", borderRadius: t.s(10) }}>
      <View style={{ width: "100%", height: 4, borderRadius: 2, backgroundColor: "rgba(255,255,255,0.3)", overflow: "hidden" }}>
        <View style={{ width: `${Math.round(value * 100)}%`, height: 4, backgroundColor: "#fff" }} />
      </View>
    </View>
  );
}

function Reactions({ m, t, onToggle, onAdd }: { m: Message; t: Theme; onToggle: (m: Message, e: string) => void; onAdd: (m: Message) => void }) {
  if (!m.reactions?.length) return null;
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: t.s(6), marginTop: t.s(5) }}>
      {m.reactions.map((r) => (
        <Pressable
          key={r.emoji}
          onPress={() => onToggle(m, r.emoji)}
          accessibilityLabel={`${r.emoji} ${r.count}${r.me ? ", you reacted" : ""}`}
          style={({ pressed }) => ({
            flexDirection: "row", alignItems: "center", gap: t.s(5), paddingHorizontal: t.s(8), height: t.s(28), borderRadius: t.s(14),
            backgroundColor: r.me ? t.c.accent + "33" : t.c.surfaceAlt, borderWidth: 1, borderColor: r.me ? t.c.accent : "transparent", opacity: pressed ? 0.7 : 1,
          })}
        >
          {r.imageUrl ? (
            <Image source={{ uri: r.imageUrl }} style={{ width: t.s(16), height: t.s(16) }} contentFit="contain" />
          ) : (
            <Text style={{ fontSize: t.f(14) }} allowFontScaling={false}>
              {r.emoji.includes(":") ? `:${r.emoji.split(":")[0]}:` : r.emoji}
            </Text>
          )}
          <Text style={{ color: r.me ? t.c.text : t.c.textMuted, fontSize: t.f(12.5), fontWeight: "700" }}>{r.count}</Text>
        </Pressable>
      ))}
      <Pressable
        onPress={() => onAdd(m)}
        accessibilityLabel="Add reaction"
        style={({ pressed }) => ({ paddingHorizontal: t.s(8), height: t.s(28), borderRadius: t.s(14), backgroundColor: t.c.surfaceAlt, alignItems: "center", justifyContent: "center", opacity: pressed ? 0.7 : 1 })}
      >
        <Icon name="happy-outline" size={16} color={t.c.textMuted} />
      </Pressable>
    </View>
  );
}

/** An image or GIF linked in the message text, shown inline at its own shape. */
function InlineMedia({ url, t, maxWidth }: { url: string; t: Theme; maxWidth: number }) {
  const [ratio, setRatio] = useState(4 / 3);
  const w = Math.min(maxWidth, 300);
  return (
    <Pressable onPress={() => !url.startsWith("data:") && Linking.openURL(url).catch(() => {})} style={{ marginTop: t.s(4) }}>
      <Image
        source={{ uri: url }}
        autoplay
        onLoad={(e) => e.source.width && e.source.height && setRatio(e.source.width / e.source.height)}
        style={{ width: w, height: Math.min(w / ratio, w * 1.4), borderRadius: t.s(10), backgroundColor: t.c.surfaceAlt }}
        contentFit="cover"
        transition={120}
        accessibilityLabel="GIF"
      />
    </Pressable>
  );
}

function AttachmentView({ a, t, maxWidth, blur }: { a: Attachment; t: Theme; maxWidth: number; blur: boolean }) {
  const [revealed, setRevealed] = useState(!blur);
  const isImage = (a.contentType ?? "").startsWith("image") || /\.(png|jpe?g|gif|webp|avif|heic)(\?|$)/i.test(a.url);
  const uploading = a.progress !== undefined && a.progress < 1;
  if (!isImage) {
    return (
      <Pressable
        onPress={() => Linking.openURL(a.url).catch(() => {})}
        style={{ flexDirection: "row", alignItems: "center", gap: t.s(8), padding: t.s(10), borderRadius: t.s(10), backgroundColor: t.c.surfaceAlt, alignSelf: "flex-start", maxWidth, marginTop: t.s(4) }}
      >
        <Icon name={uploading ? "cloud-upload-outline" : "document-outline"} size={20} color={t.c.accent} />
        <Text style={{ color: t.c.accent, fontSize: t.f(14), flexShrink: 1 }} numberOfLines={1}>
          {a.name ?? "Attachment"}
          {uploading ? `  ${Math.round((a.progress ?? 0) * 100)}%` : ""}
        </Text>
      </Pressable>
    );
  }
  const ratio = a.width && a.height ? a.width / a.height : 4 / 3;
  const w = Math.min(maxWidth, a.width ?? maxWidth);
  return (
    <Pressable onPress={() => (revealed ? Linking.openURL(a.url).catch(() => {}) : setRevealed(true))} style={{ marginTop: t.s(4) }}>
      <Image
        source={{ uri: a.url }}
        style={{ width: w, height: Math.min(w / ratio, maxWidth * 1.25), borderRadius: t.s(10), backgroundColor: t.c.surfaceAlt }}
        contentFit="cover"
        blurRadius={revealed ? 0 : 30}
        transition={150}
        accessibilityLabel={a.name ?? "Image"}
      />
      {uploading ? <Progress value={a.progress ?? 0} t={t} /> : null}
    </Pressable>
  );
}

export const MessageRow = memo(function MessageRow({
  m, flags, t, myName, onLongPress, onPressFailed, onToggleReaction, onAddReaction,
}: {
  m: Message;
  flags: RowFlags;
  t: Theme;
  myName?: string;
  onLongPress: (m: Message) => void;
  onPressFailed: (m: Message) => void;
  onToggleReaction: (m: Message, emoji: string) => void;
  onAddReaction: (m: Message) => void;
}) {
  const clock24 = useSettings((s) => s.clock24);
  const showAvatars = useSettings((s) => s.showAvatars);

  const compact = t.compact;
  const avatarSize = compact ? 28 : 38;
  const gutter = showAvatars ? t.s(avatarSize) + t.s(12) : 0;
  const padX = t.s(14);
  const mediaWidth = Math.min(t.width - gutter - padX * 2, t.wide ? 420 : 320);
  const media = mediaInText(m.content);
  const head = flags.groupStart || !!m.replyTo || flags.dayBreak;

  return (
    <View>
      {flags.dayBreak ? (
        <View style={{ flexDirection: "row", alignItems: "center", gap: t.s(10), paddingHorizontal: padX, marginTop: t.s(14), marginBottom: t.s(4) }}>
          <View style={{ flex: 1, height: 1, backgroundColor: t.c.border }} />
          <Text style={{ color: t.c.textFaint, fontSize: t.f(12), fontWeight: "600" }}>{dayLabel(m.createdAt)}</Text>
          <View style={{ flex: 1, height: 1, backgroundColor: t.c.border }} />
        </View>
      ) : null}
      <Pressable
        onLongPress={() => onLongPress(m)}
        onPress={m.failed ? () => onPressFailed(m) : undefined}
        delayLongPress={320}
        style={({ pressed }) => ({
          paddingHorizontal: padX,
          paddingTop: head ? t.s(compact ? 6 : 10) : t.s(compact ? 1 : 2),
          paddingBottom: t.s(compact ? 1 : 2),
          backgroundColor: pressed ? t.c.surfaceAlt : flags.mentionsMe ? t.c.mention : "transparent",
          borderLeftWidth: flags.mentionsMe ? 3 : 0,
          borderLeftColor: t.c.warning,
          opacity: m.pending ? 0.55 : 1,
        })}
        accessibilityHint="Long-press for options"
      >
        {m.replyTo ? (
          <View style={{ flexDirection: "row", alignItems: "center", gap: t.s(6), marginLeft: gutter, marginBottom: t.s(3) }}>
            <Icon name="return-up-forward" size={14} color={t.c.textFaint} />
            <Text style={{ color: t.c.textMuted, fontSize: t.f(12.5), fontWeight: "600" }} numberOfLines={1}>
              {m.replyTo.authorName ?? "Reply"}
            </Text>
            {m.replyTo.content ? (
              <Text style={{ color: t.c.textFaint, fontSize: t.f(12.5), flexShrink: 1 }} numberOfLines={1}>
                {m.replyTo.content}
              </Text>
            ) : null}
          </View>
        ) : null}
        <View style={{ flexDirection: "row" }}>
          {showAvatars ? (
            <View style={{ width: gutter }}>{flags.groupStart || m.replyTo ? <Avatar name={m.author.displayName} url={m.author.avatarUrl} size={avatarSize} /> : null}</View>
          ) : null}
          <View style={{ flex: 1, minWidth: 0 }}>
            {flags.groupStart || m.replyTo ? (
              <View style={{ flexDirection: "row", alignItems: "baseline", gap: t.s(8), marginBottom: t.s(1) }}>
                <Text style={{ color: t.c.text, fontWeight: "700", fontSize: t.f(15, true), flexShrink: 1 }} numberOfLines={1}>
                  {m.author.displayName}
                </Text>
                <Text style={{ color: t.c.textFaint, fontSize: t.f(11.5) }}>{timeOf(m.createdAt, clock24)}</Text>
              </View>
            ) : null}
            {m.content && !media.onlyMedia ? <MessageText content={m.content} t={t} myName={myName} /> : null}
            {media.urls.map((u) => (
              <InlineMedia key={u.slice(0, 80)} url={u} t={t} maxWidth={mediaWidth} />
            ))}
            {m.attachments.map((a, i) => (
              <AttachmentView key={a.url + i} a={a} t={t} maxWidth={mediaWidth} blur={false} />
            ))}
            {m.editedAt && !m.pending ? <Text style={{ color: t.c.textFaint, fontSize: t.f(11) }}>(edited)</Text> : null}
            <Reactions m={m} t={t} onToggle={onToggleReaction} onAdd={onAddReaction} />
            {m.failed ? (
              <Text style={{ color: t.c.danger, fontSize: t.f(12.5), marginTop: t.s(2) }}>
                {m.failReason?.startsWith("HTTP") || m.failReason?.startsWith("Upload") ? "Upload failed. Tap to retry." : "Didn't send. Tap to retry."}
              </Text>
            ) : null}
          </View>
        </View>
      </Pressable>
    </View>
  );
});
