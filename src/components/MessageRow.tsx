import { Image } from "expo-image";
import { memo, useRef, useState } from "react";
import { Alert, Linking, Pressable, Text, View } from "react-native";

import { mediaInText } from "../lib/flackle/gifs";
import type { Attachment, Message } from "../lib/flackle/types";
import { KEYWORD_COLORS, useFog } from "../lib/fog";
import { useSettings } from "../lib/settings";
import type { Theme } from "../lib/theme/useTheme";
import { dayLabel, timeOf } from "../lib/util/format";
import { isGifUrl, gifFromUrl } from "../lib/savedGifs";
import { GifStar } from "./GifStar";
import { InviteCard } from "./InviteCard";
import { inviteCodesIn } from "../lib/invites";
import { giftCodesIn } from "../lib/extras";
import { router } from "expo-router";
import { useImageViewer } from "./ImageViewer";
import { LinkEmbeds } from "./LinkEmbeds";
import { MessageText } from "./MessageText";
import { VideoAttachment } from "./VideoAttachment";
import { isVideoFileUrl } from "../lib/flackle/normalize";
import { Avatar, Icon } from "./ui";

export interface RowFlags {
  groupStart: boolean; // show avatar + name
  dayBreak: boolean; // show a date line above
  mentionsMe: boolean;
  /** Briefly lit up after jumping to it from a reply. */
  highlight?: boolean;
  /** The author's role color in this server. */
  nameColor?: string;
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

function Reactions({ m, t, onToggle, onAdd, onView }: { m: Message; t: Theme; onToggle: (m: Message, e: string) => void; onAdd: (m: Message) => void; onView?: (m: Message) => void }) {
  if (!m.reactions?.length) return null;
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: t.s(6), marginTop: t.s(5) }}>
      {m.reactions.map((r) => (
        <Pressable
          key={r.emoji}
          onPress={() => onToggle(m, r.emoji)}
          onLongPress={onView ? () => onView(m) : undefined}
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

/** Fog Client plugins that change how pictures in messages look. */
interface MediaLook {
  blur: boolean;
  hidden: boolean;
  paused: boolean;
  radius?: number;
  noFade: boolean;
}

/** Text-Only Mode: a small chip in place of the picture; it still opens it. */
function MediaChip({ label, t, onPress }: { label: string; t: Theme; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      style={{ flexDirection: "row", alignItems: "center", gap: t.s(6), paddingHorizontal: t.s(10), paddingVertical: t.s(6), borderRadius: t.s(8), backgroundColor: t.c.surfaceAlt, alignSelf: "flex-start", marginTop: t.s(4) }}
      accessibilityRole="button"
      accessibilityLabel={`${label}, hidden. Tap to view.`}
    >
      <Icon name="image-outline" size={16} color={t.c.textMuted} />
      <Text style={{ color: t.c.textMuted, fontSize: t.f(13), fontWeight: "600" }}>{label}</Text>
    </Pressable>
  );
}

/** An image or GIF linked in the message text, shown inline at its own shape. */
function InlineMedia({ url, t, maxWidth, look }: { url: string; t: Theme; maxWidth: number; look: MediaLook }) {
  if (isVideoFileUrl(url)) return <VideoAttachment url={url} t={t} maxWidth={maxWidth} radius={look.radius} hidden={look.hidden} />;
  return <InlineImage url={url} t={t} maxWidth={maxWidth} look={look} />;
}

/** KLIPY stickers: see-through pictures, shown smaller and without a box behind them. */
const isSticker = (url: string) => /klipy\.com\/.+\.(webp|png)(\?|$)/i.test(url) || /\/stickers?\//i.test(url);

function InlineImage({ url, t, maxWidth, look }: { url: string; t: Theme; maxWidth: number; look: MediaLook }) {
  const sticker = isSticker(url);
  const [ratio, setRatio] = useState(sticker ? 1 : 4 / 3);
  const [size, setSize] = useState<{ w?: number; h?: number }>({});
  const [revealed, setRevealed] = useState(!look.blur);
  const w = Math.min(maxWidth, sticker ? t.s(160) : 300);
  const open = useImageViewer((s) => s.open);
  const gif = isGifUrl(url);
  if (look.hidden) return <MediaChip label={gif ? "GIF" : "Image"} t={t} onPress={() => open(url)} />;
  return (
    <Pressable
      onPress={() => (revealed ? open(url, ratio) : setRevealed(true))}
      accessibilityRole="imagebutton"
      accessibilityHint={revealed ? "Opens full screen" : "Shows the picture"}
      style={{ marginTop: t.s(4) }}
    >
      <Image
        source={{ uri: url }}
        autoplay={!look.paused}
        blurRadius={revealed ? 0 : 30}
        onLoad={(e) => {
          if (!e.source.width || !e.source.height) return;
          setRatio(e.source.width / e.source.height);
          setSize({ w: e.source.width, h: e.source.height });
        }}
        style={{ width: w, height: Math.min(w / ratio, w * 1.4), borderRadius: sticker ? 0 : look.radius ?? t.s(10), backgroundColor: sticker ? "transparent" : t.c.surfaceAlt }}
        contentFit={sticker ? "contain" : "cover"}
        transition={look.noFade ? 0 : 120}
        accessibilityLabel={sticker ? "Sticker" : gif ? "GIF" : "Image"}
      />
      {look.paused && gif && revealed ? (
        <View pointerEvents="none" style={{ position: "absolute", left: 8, bottom: 8, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6, backgroundColor: "rgba(0,0,0,0.6)" }}>
          <Text style={{ color: "#fff", fontSize: 11, fontWeight: "800" }}>GIF</Text>
        </View>
      ) : null}
      {gif && revealed && !url.startsWith("data:") ? (
        <GifStar gif={gifFromUrl(url, size.w, size.h)} size={30} style={{ position: "absolute", top: 6, left: w - 36 }} />
      ) : null}
    </Pressable>
  );
}

function AttachmentView({ a, t, maxWidth, look }: { a: Attachment; t: Theme; maxWidth: number; look: MediaLook }) {
  const [revealed, setRevealed] = useState(!look.blur);
  const openViewer = useImageViewer((s) => s.open);
  const isImage = (a.contentType ?? "").startsWith("image") || /\.(png|jpe?g|gif|webp|avif|heic)(\?|$)/i.test(a.url);
  const uploading = a.progress !== undefined && a.progress < 1;
  const isVideo = (a.contentType ?? "").startsWith("video") || isVideoFileUrl(a.url);
  if (isVideo && !uploading && !/^(file|content|ph|blob):/.test(a.url)) {
    return <VideoAttachment url={a.url} poster={a.poster} name={a.name} width={a.width} height={a.height} t={t} maxWidth={maxWidth} radius={look.radius} hidden={look.hidden} />;
  }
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
  if (look.hidden && !uploading) return <MediaChip label={a.name ?? "Image"} t={t} onPress={() => openViewer(a.url, a.width && a.height ? ratio : undefined)} />;
  return (
    <Pressable
      onPress={() => (revealed ? !uploading && openViewer(a.url, a.width && a.height ? ratio : undefined) : setRevealed(true))}
      accessibilityRole="imagebutton"
      accessibilityHint="Opens full screen"
      style={{ marginTop: t.s(4) }}
    >
      <Image
        source={{ uri: a.url }}
        style={{ width: w, height: Math.min(w / ratio, maxWidth * 1.25), borderRadius: look.radius ?? t.s(10), backgroundColor: t.c.surfaceAlt }}
        contentFit="cover"
        autoplay={!look.paused}
        blurRadius={revealed ? 0 : 30}
        transition={look.noFade ? 0 : 150}
        accessibilityLabel={a.name ?? "Image"}
      />
      {uploading ? <Progress value={a.progress ?? 0} t={t} /> : null}
    </Pressable>
  );
}

/** "↱ (avatar) Name  what they said" above a reply, Discord-style. Tap to jump to it. */
function ReplyHeader({ m, t, gutter, onJump, hideNames, hideFaces }: { m: Message; t: Theme; gutter: number; onJump?: (id: string) => void; hideNames?: boolean; hideFaces?: boolean }) {
  const r = hideNames || hideFaces ? { ...m.replyTo!, authorName: hideNames ? "••••••" : m.replyTo!.authorName, authorAvatarUrl: hideFaces ? undefined : m.replyTo!.authorAvatarUrl } : m.replyTo!;
  const text = r.content?.trim() ? r.content.replace(/\s+/g, " ") : r.hasAttachments ? "Tap to see attachment" : r.authorName ? "Tap to see the message" : "Original message";
  return (
    <Pressable
      onPress={() => onJump?.(r.messageId)}
      hitSlop={{ top: 6, bottom: 4 }}
      accessibilityRole="button"
      accessibilityLabel={`Replying to ${r.authorName ?? "a message"}: ${text}. Tap to jump to it.`}
      style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: t.s(6), marginBottom: t.s(3), opacity: pressed ? 0.6 : 1 })}
    >
      {/* The little elbow from the reply to the avatar below it. */}
      <View style={{ width: gutter, height: t.s(14), alignItems: "flex-end", justifyContent: "flex-end" }}>
        <View
          style={{
            width: Math.max(t.s(18), gutter / 2), height: t.s(9), marginRight: t.s(4), borderTopWidth: 2, borderLeftWidth: 2,
            borderTopLeftRadius: t.s(6), borderColor: t.c.border, marginBottom: -t.s(2),
          }}
        />
      </View>
      {r.authorName ? <Avatar name={r.authorName} url={r.authorAvatarUrl} size={16} /> : <Icon name="return-up-forward" size={14} color={t.c.textFaint} />}
      {r.authorName ? (
        <Text style={{ color: t.c.textMuted, fontSize: t.f(12.5), fontWeight: "700", flexShrink: 0, maxWidth: "45%" }} numberOfLines={1}>
          {r.authorName}
        </Text>
      ) : null}
      <Text style={{ color: t.c.textFaint, fontSize: t.f(12.5), flexShrink: 1, fontStyle: r.content?.trim() ? "normal" : "italic" }} numberOfLines={1}>
        {text}
      </Text>
      {r.hasAttachments && r.content?.trim() ? <Icon name="image-outline" size={13} color={t.c.textFaint} /> : null}
    </Pressable>
  );
}

/** Flackle system messages, Discord-style: a small icon and one line ("Name joined the server."). */
function SystemRow({ m, t, onPressAuthor, onJumpTo, onLongPress, meId }: { m: Message; t: Theme; onPressAuthor?: (m: Message) => void; onJumpTo?: (id: string) => void; onLongPress: (m: Message) => void; meId?: string }) {
  const clock24 = useSettings((s) => s.clock24);
  const name = m.author.displayName;
  const missed = m.kind === "call" && !!meId && m.author.id !== meId && !!m.call && !m.call.joined.includes(meId);
  const icon = m.kind === "join" ? "arrow-forward" : m.kind === "pin" ? "pin" : m.kind === "call" ? (missed ? "call" : "call") : "information-circle-outline";
  const color = m.kind === "join" ? t.c.success : m.kind === "call" ? (missed ? t.c.danger : t.c.success) : t.c.textMuted;
  // Flackle's text says what happened; join and pin leave the name out, so it goes in front.
  const startsWithName = m.content.toLowerCase().startsWith(m.author.username.toLowerCase()) || m.content.toLowerCase().startsWith(name.toLowerCase());
  const text = m.kind === "call" ? (missed ? `You missed a call from ${name}` : `${name} started a call`) : null;
  return (
    <Pressable onLongPress={() => onLongPress(m)} delayLongPress={320} style={{ flexDirection: "row", alignItems: "flex-start", gap: t.s(10), paddingHorizontal: t.s(14), paddingVertical: t.s(6) }}>
      <View style={{ width: t.s(38), alignItems: "center", paddingTop: 2 }}>
        <Icon name={icon as any} size={18} color={color} />
      </View>
      <Text style={{ flex: 1, color: t.c.textMuted, fontSize: t.f(14), lineHeight: t.f(20) }}>
        {text ? (
          <>
            <Text style={{ color: t.c.text, fontWeight: "700" }} onPress={onPressAuthor ? () => onPressAuthor(m) : undefined}>{text}</Text>
            {m.content ? ` · ${m.content.replace(/^call\s*/i, "")}` : ""}
          </>
        ) : (
          <>
            {!startsWithName ? (
              <Text style={{ color: t.c.text, fontWeight: "700" }} onPress={onPressAuthor ? () => onPressAuthor(m) : undefined}>{name} </Text>
            ) : null}
            {m.content || (m.kind === "join" ? "joined." : "")}
            {m.kind === "pin" && m.replyTo ? (
              <Text style={{ color: t.c.accent, fontWeight: "600" }} onPress={() => onJumpTo?.(m.replyTo!.messageId)}> See message</Text>
            ) : null}
          </>
        )}
        <Text style={{ color: t.c.textFaint, fontSize: t.f(11.5) }}>  {dayLabel(m.createdAt) === "Today" ? "" : dayLabel(m.createdAt) + " "}{timeOf(m.createdAt, clock24)}</Text>
      </Text>
    </Pressable>
  );
}

export const MessageRow = memo(function MessageRow({
  m, flags, t, myName, meId, onLongPress, onPressFailed, onToggleReaction, onAddReaction, onJumpTo, onDoubleTap, onPressAuthor, onViewReactions,
}: {
  m: Message;
  flags: RowFlags;
  t: Theme;
  myName?: string;
  meId?: string;
  onViewReactions?: (m: Message) => void;
  onLongPress: (m: Message) => void;
  onPressFailed: (m: Message) => void;
  onToggleReaction: (m: Message, emoji: string) => void;
  onAddReaction: (m: Message) => void;
  onJumpTo?: (messageId: string) => void;
  /** Fog Client: Double-Tap Actions. */
  onDoubleTap?: (m: Message) => void;
  /** Tap on the avatar or name: their profile. */
  onPressAuthor?: (m: Message) => void;
}) {
  const clock24 = useSettings((s) => s.clock24);
  const showAvatars = useSettings((s) => s.showAvatars);
  // Fog Client plugins that change how a message looks.
  const fog = useFog((s) => s.enabled);
  const fogOpts = useFog((s) => s.options);
  const o = (id: string, key: string, d: unknown) => (fogOpts[id]?.[key] ?? d) as any;
  const hideNames = !!fog.privacy && o("privacy", "names", true);
  const hideFaces = !!fog.privacy && o("privacy", "avatars", true);
  const seconds = !!fog.fullTimestamps;
  const look: MediaLook = {
    blur: !!fog.blurImages, hidden: !!fog.hideAttachments, paused: !!fog.pauseGifs, noFade: !!fog.reduceMotion,
    radius: fog.roundedMedia ? Number(o("roundedMedia", "radius", 18)) : undefined,
  };
  const keywords = fog.keywordHighlight
    ? String(o("keywordHighlight", "words", "")).split(",").map((w) => w.trim().toLowerCase()).filter(Boolean)
    : [];
  const keywordHit = keywords.length > 0 && keywords.some((w) => m.content.toLowerCase().includes(w));
  const showDeleted = !!m.deleted;
  const history = fog.messageLogger && o("messageLogger", "edits", true) ? m.editHistory : undefined;
  const lastTap = useRef(0);
  const name = hideNames ? "••••••" : m.author.displayName;

  const compact = t.compact;
  const avatarSize = compact ? 28 : 38;
  const gutter = showAvatars ? t.s(avatarSize) + t.s(12) : 0;
  const padX = t.s(14);
  const mediaWidth = Math.min(t.width - gutter - padX * 2, t.wide ? 420 : 320);
  const media = mediaInText(m.content);
  const head = flags.groupStart || !!m.replyTo || flags.dayBreak;

  if (m.kind) {
    return (
      <View>
        {flags.dayBreak ? (
          <View style={{ flexDirection: "row", alignItems: "center", gap: t.s(10), paddingHorizontal: padX, marginTop: t.s(14), marginBottom: t.s(4) }}>
            <View style={{ flex: 1, height: 1, backgroundColor: t.c.border }} />
            <Text style={{ color: t.c.textFaint, fontSize: t.f(12), fontWeight: "600" }}>{dayLabel(m.createdAt)}</Text>
            <View style={{ flex: 1, height: 1, backgroundColor: t.c.border }} />
          </View>
        ) : null}
        <SystemRow m={m} t={t} onPressAuthor={onPressAuthor} onJumpTo={onJumpTo} onLongPress={onLongPress} meId={meId} />
      </View>
    );
  }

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
        onPress={
          m.failed
            ? () => onPressFailed(m)
            : onDoubleTap
              ? () => {
                  const now = Date.now();
                  if (now - lastTap.current < 300) {
                    lastTap.current = 0;
                    onDoubleTap(m);
                  } else lastTap.current = now;
                }
              : undefined
        }
        delayLongPress={320}
        style={({ pressed }) => ({
          paddingHorizontal: padX,
          paddingTop: head ? t.s(compact ? 6 : 10) : t.s(compact ? 1 : 2),
          paddingBottom: t.s(compact ? 1 : 2),
          backgroundColor: flags.highlight
            ? t.c.accent + "30"
            : pressed
              ? t.c.surfaceAlt
              : showDeleted
                ? "rgba(239,68,68,0.10)"
                : flags.mentionsMe
                  ? t.c.mention
                  : keywordHit
                    ? KEYWORD_COLORS[String(o("keywordHighlight", "color", "yellow"))] ?? KEYWORD_COLORS.yellow
                    : "transparent",
          borderLeftWidth: flags.mentionsMe || showDeleted ? 3 : 0,
          borderLeftColor: showDeleted ? t.c.danger : t.c.warning,
          opacity: m.pending ? 0.55 : 1,
        })}
        accessibilityHint="Long-press for options"
      >
        {m.replyTo ? <ReplyHeader m={m} t={t} gutter={gutter} onJump={onJumpTo} hideNames={hideNames} hideFaces={hideFaces} /> : null}
        <View style={{ flexDirection: "row" }}>
          {showAvatars ? (
            <View style={{ width: gutter }}>
              {flags.groupStart || m.replyTo ? (
                <Pressable onPress={onPressAuthor ? () => onPressAuthor(m) : undefined} hitSlop={4} accessibilityRole="button" accessibilityLabel={`${name}'s profile`}>
                  <Avatar name={hideFaces ? "?" : m.author.displayName} url={hideFaces ? undefined : m.author.avatarUrl} size={avatarSize} />
                </Pressable>
              ) : fog.timestampStyle ? (
                <Text style={{ color: o("timestampStyle", "color", "") || t.c.textFaint, fontSize: t.f(9.5), marginTop: t.s(4) }} numberOfLines={1}>
                  {timeOf(m.createdAt, clock24, seconds).replace(/ (AM|PM)$/, "")}
                </Text>
              ) : null}
            </View>
          ) : null}
          <View style={{ flex: 1, minWidth: 0, maxWidth: fog.readingWidth ? Number(o("readingWidth", "width", 720)) : undefined }}>
            {flags.groupStart || m.replyTo ? (
              <View style={{ flexDirection: "row", alignItems: "baseline", gap: t.s(8), marginBottom: t.s(1) }}>
                <Text
                  onPress={onPressAuthor ? () => onPressAuthor(m) : undefined}
                  style={{ color: hideNames ? t.c.textFaint : flags.nameColor ?? t.c.text, fontWeight: "700", fontSize: t.f(15, true), flexShrink: 1 }}
                  numberOfLines={1}
                >
                  {name}
                </Text>
                <Text style={{ color: (fog.timestampStyle && o("timestampStyle", "color", "")) || t.c.textFaint, fontSize: t.f(11.5) }}>{timeOf(m.createdAt, clock24, seconds)}</Text>
                {showDeleted ? <Text style={{ color: t.c.danger, fontSize: t.f(11), fontWeight: "800" }}>DELETED</Text> : null}
              </View>
            ) : null}
            {m.content && !media.onlyMedia ? (
              <MessageText content={m.content} t={t} myName={myName} scopeKey={m.scope} myId={meId} style={showDeleted ? { color: t.c.danger, opacity: 0.85 } : undefined} />
            ) : null}
            {!m.content && showDeleted && !m.attachments.length ? <Text style={{ color: t.c.danger, fontSize: t.f(13), fontStyle: "italic" }}>Deleted message</Text> : null}
            {inviteCodesIn(m.content).map((code) => (
              <InviteCard key={code} code={code} t={t} width={Math.min(mediaWidth, 420)} />
            ))}
            {giftCodesIn(m.content).map((code) => (
              <Pressable
                key={code}
                onPress={() => router.push({ pathname: "/gifts", params: { code } })}
                accessibilityRole="button"
                style={{ flexDirection: "row", alignItems: "center", gap: t.s(12), marginTop: t.s(6), padding: t.s(12), borderRadius: t.s(12), backgroundColor: t.c.surface, borderWidth: 1, borderColor: t.c.border, width: Math.min(mediaWidth, 360) }}
              >
                <View style={{ width: t.s(40), height: t.s(40), borderRadius: t.s(10), backgroundColor: t.c.accent + "33", alignItems: "center", justifyContent: "center" }}>
                  <Icon name="gift" size={20} color={t.c.accent} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={{ color: t.c.text, fontSize: t.f(14.5), fontWeight: "800" }}>A gift on Flackle</Text>
                  <Text style={{ color: t.c.textMuted, fontSize: t.f(12.5) }}>Tap to see it and claim it</Text>
                </View>
                <Icon name="chevron-forward" size={18} color={t.c.textFaint} />
              </Pressable>
            ))}
            {media.urls.map((u) => (
              <InlineMedia key={u.slice(0, 80)} url={u} t={t} maxWidth={mediaWidth} look={look} />
            ))}
            <LinkEmbeds m={m} t={t} maxWidth={mediaWidth} />
            {m.attachments.map((a, i) => (
              <AttachmentView key={a.url + i} a={a} t={t} maxWidth={mediaWidth} look={look} />
            ))}
            {m.editedAt && !m.pending ? (
              history?.length ? (
                <Text
                  style={{ color: t.c.accent, fontSize: t.f(11) }}
                  onPress={() =>
                    Alert.alert(
                      "Edit history",
                      [...history.map((h, i) => `${i + 1}. ${h.at ? timeOf(h.at, clock24) + "  " : ""}${h.content || "(no text)"}`), `Now: ${m.content}`].join("\n\n")
                    )
                  }
                  accessibilityRole="button"
                >
                  (edited · {history.length} earlier {history.length === 1 ? "version" : "versions"})
                </Text>
              ) : (
                <Text style={{ color: t.c.textFaint, fontSize: t.f(11) }}>(edited)</Text>
              )
            ) : null}
            <Reactions m={m} t={t} onToggle={onToggleReaction} onAdd={onAddReaction} onView={onViewReactions} />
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
