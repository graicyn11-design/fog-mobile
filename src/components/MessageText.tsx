// Light formatting for message text: links, `code`, **bold**, *italic*, ~~strike~~ and @mentions.
// Deliberately small; anything it doesn't recognise is shown as plain text.

import { Linking, Text, type TextStyle } from "react-native";

import type { Theme } from "../lib/theme/useTheme";

type Token = { kind: "text" | "link" | "code" | "bold" | "italic" | "strike" | "mention"; text: string };

const PATTERN = /(https?:\/\/[^\s<>]+)|`([^`\n]+)`|\*\*([^*\n]+)\*\*|~~([^~\n]+)~~|(?<![\w*])\*([^*\n]+)\*(?!\w)|(?<![\w])_([^_\n]+)_(?!\w)|(@[\w.\-]{2,32})/g;

export function tokenize(src: string): Token[] {
  const out: Token[] = [];
  let last = 0;
  for (const m of src.matchAll(PATTERN)) {
    const i = m.index ?? 0;
    if (i > last) out.push({ kind: "text", text: src.slice(last, i) });
    if (m[1]) {
      // Trailing punctuation belongs to the sentence, not the link.
      const trail = m[1].match(/[),.!?]+$/)?.[0] ?? "";
      out.push({ kind: "link", text: m[1].slice(0, m[1].length - trail.length) });
      if (trail) out.push({ kind: "text", text: trail });
    } else if (m[2]) out.push({ kind: "code", text: m[2] });
    else if (m[3]) out.push({ kind: "bold", text: m[3] });
    else if (m[4]) out.push({ kind: "strike", text: m[4] });
    else if (m[5]) out.push({ kind: "italic", text: m[5] });
    else if (m[6]) out.push({ kind: "italic", text: m[6] });
    else if (m[7]) out.push({ kind: "mention", text: m[7] });
    last = i + m[0].length;
  }
  if (last < src.length) out.push({ kind: "text", text: src.slice(last) });
  return out;
}

/** Messages made only of emoji (up to 6) are shown large, like Fog's Jumbo Emoji plugin. */
export const isJumboEmoji = (s: string) => {
  const t = s.trim();
  if (!t || t.length > 48) return false;
  return /^(?:\p{Extended_Pictographic}|\p{Emoji_Component}|‍|️|\s)+$/u.test(t) && [...t.replace(/\s/g, "")].filter((c) => /\p{Extended_Pictographic}/u.test(c)).length <= 6;
};

export function MessageText({ content, t, style, myName }: { content: string; t: Theme; style?: TextStyle; myName?: string }) {
  const jumbo = isJumboEmoji(content);
  const base: TextStyle = { color: t.c.text, fontSize: t.f(jumbo ? 34 : 15, true), lineHeight: t.f(jumbo ? 42 : 21, true), ...style };
  return (
    <Text style={base}>
      {tokenize(content).map((tok, i) => {
        switch (tok.kind) {
          case "link":
            return (
              <Text key={i} style={{ color: t.c.accent, textDecorationLine: "underline" }} onPress={() => Linking.openURL(tok.text).catch(() => {})} suppressHighlighting={false}>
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
              <Text key={i} style={{ color: me ? t.c.warning : t.c.accent, fontWeight: "600", backgroundColor: me ? t.c.mention : undefined }}>
                {tok.text}
              </Text>
            );
          }
          default:
            return tok.text;
        }
      })}
    </Text>
  );
}
