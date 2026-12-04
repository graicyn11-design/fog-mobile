// Light formatting for message text: links, `code`, **bold**, *italic*, ~~strike~~ and @mentions.
// Deliberately small; anything it doesn't recognise is shown as plain text.

import { Image } from "expo-image";
import { router } from "expo-router";
import { Linking, Text, View, type TextStyle } from "react-native";

import { CUSTOM_EMOJI_G, emojiUrl } from "../lib/customEmoji";

import { useFog } from "../lib/fog";
import { inviteCodeOf } from "../lib/invites";

import type { Theme } from "../lib/theme/useTheme";

type Token = { kind: "text" | "link" | "code" | "bold" | "italic" | "strike" | "mention" | "emoji"; text: string; id?: string };

const PATTERN = /<a?:([\w~-]+):(\d{5,})>|(https?:\/\/[^\s<>]+)|`([^`\n]+)`|\*\*([^*\n]+)\*\*|~~([^~\n]+)~~|(?<![\w*])\*([^*\n]+)\*(?!\w)|(?<![\w])_([^_\n]+)_(?!\w)|(@[\w.\-]{2,32})/g;

export function tokenize(src: string): Token[] {
  const out: Token[] = [];
  let last = 0;
  for (const m of src.matchAll(PATTERN)) {
    const i = m.index ?? 0;
    if (i > last) out.push({ kind: "text", text: src.slice(last, i) });
    if (m[1] && m[2]) out.push({ kind: "emoji", text: m[1], id: m[2] });
    else if (m[3]) {
      // Trailing punctuation belongs to the sentence, not the link.
      const trail = m[3].match(/[),.!?]+$/)?.[0] ?? "";
      out.push({ kind: "link", text: m[3].slice(0, m[3].length - trail.length) });
      if (trail) out.push({ kind: "text", text: trail });
    } else if (m[4]) out.push({ kind: "code", text: m[4] });
    else if (m[5]) out.push({ kind: "bold", text: m[5] });
    else if (m[6]) out.push({ kind: "strike", text: m[6] });
    else if (m[7]) out.push({ kind: "italic", text: m[7] });
    else if (m[8]) out.push({ kind: "italic", text: m[8] });
    else if (m[9]) out.push({ kind: "mention", text: m[9] });
    last = i + m[0].length;
  }
  if (last < src.length) out.push({ kind: "text", text: src.slice(last) });
  return out;
}

/** Messages made only of emoji (up to 6, or up to 27 with custom ones, like Discord) are shown large. */
export const isJumboEmoji = (s: string) => {
  const customs = (s.match(CUSTOM_EMOJI_G) ?? []).length;
  const t = s.replace(CUSTOM_EMOJI_G, "").trim();
  if (!t) return customs > 0 && customs <= 27;
  if (t.length > 48) return false;
  const plain = [...t.replace(/\s/g, "")].filter((c) => /\p{Extended_Pictographic}/u.test(c)).length;
  return /^(?:\p{Extended_Pictographic}|\p{Emoji_Component}|‍|️|\s)+$/u.test(t) && plain + customs <= (customs ? 27 : 6);
};

const EMOJI_RUN = /((?:\p{Extended_Pictographic}(?:\uFE0F|\u200D\p{Extended_Pictographic}|\p{Emoji_Modifier})*)+)/u;

export function MessageText({ content, t, style, myName }: { content: string; t: Theme; style?: TextStyle; myName?: string }) {
  // Fog Client: Jumbo Emoji and Mention Pills.
  const jumboOn = useFog((s) => !!s.enabled.jumboEmoji);
  const jumboSize = useFog((s) => Number(s.options.jumboEmoji?.size ?? 1.6));
  const pills = useFog((s) => !!s.enabled.mentionPill);
  const jumbo = isJumboEmoji(content);
  const big = jumbo ? Math.max(34, jumboOn ? 15 * jumboSize * 1.5 : 34) : 15;
  const base: TextStyle = { color: t.c.text, fontSize: t.f(big, true), lineHeight: t.f(big + (jumbo ? 8 : 6), true), ...style };
  const emojiSized = (text: string, key: number | string) =>
    !jumboOn || jumbo
      ? text
      : text.split(EMOJI_RUN).map((part, j) =>
          j % 2 ? (
            <Text key={`${key}-${j}`} style={{ fontSize: base.fontSize! * jumboSize, lineHeight: base.fontSize! * jumboSize * 1.2 }}>
              {part}
            </Text>
          ) : (
            part
          )
        );
  return (
    <Text style={base}>
      {tokenize(content).map((tok, i) => {
        switch (tok.kind) {
          case "link":
            return (
              <Text key={i} style={{ color: t.c.accent, textDecorationLine: "underline" }} onPress={() => {
                  // Flackle invites open in the app instead of the browser.
                  const code = inviteCodeOf(tok.text);
                  if (code) router.push({ pathname: "/invite/[code]", params: { code } });
                  else Linking.openURL(tok.text).catch(() => {});
                }} suppressHighlighting={false}>
                {tok.text}
              </Text>
            );
          case "code":
            return (
              <Text key={i} style={{ fontFamily: "monospace", backgroundColor: t.c.surfaceAlt, color: t.c.text, fontSize: base.fontSize! * 0.9 }}>
                {` ${tok.text} `}
              </Text>
            );
          case "bold":
            return <Text key={i} style={{ fontWeight: "700" }}>{tok.text}</Text>;
          case "italic":
            return <Text key={i} style={{ fontStyle: "italic" }}>{tok.text}</Text>;
          case "strike":
            return <Text key={i} style={{ textDecorationLine: "line-through" }}>{tok.text}</Text>;
          case "mention": {
            const me = !!myName && tok.text.slice(1).toLowerCase() === myName.toLowerCase();
            return (
              <Text
                key={i}
                style={{
                  color: me ? t.c.warning : t.c.accent, fontWeight: "600",
                  backgroundColor: pills ? (me ? "rgba(245,184,74,0.22)" : t.c.accent + "2e") : me ? t.c.mention : undefined,
                }}
              >
                {pills ? `\u2009${tok.text}\u2009` : tok.text}
              </Text>
            );
          }
          case "emoji": {
            // Custom (and animated) emoji, drawn in the line like text.
            const size = Math.round(jumbo ? t.f(48) : base.fontSize! * 1.35);
            return (
              <View key={i} style={{ width: size, height: size, marginHorizontal: 1, transform: [{ translateY: jumbo ? 0 : size * 0.18 }] }}>
                <Image source={{ uri: emojiUrl(tok.id!) }} style={{ width: size, height: size }} contentFit="contain" accessibilityLabel={`:${tok.text}:`} />
              </View>
            );
          }
          default:
            return emojiSized(tok.text, i);
        }
      })}
    </Text>
  );
}
