// Message formatting, like Discord's and Flackle's markdown:
//   blocks: ```code blocks```, > quotes and >>> quotes, # headings (#, ##, ###), -# small text,
//           - and * bullet lists, 1. numbered lists
//   inline: links and [masked links](https://…), `code`, **bold**, *italic* / _italic_,
//           __underline__, ~~strike~~, ||spoilers|| (tap to show), @mentions, custom emoji
// Anything it doesn't recognise is shown as plain text.

import { Image } from "expo-image";
import { router } from "expo-router";
import { useState, type ReactNode } from "react";
import { Linking, Text, View, type TextStyle } from "react-native";

import { CUSTOM_EMOJI_G, emojiUrl } from "../lib/customEmoji";

import { useFog } from "../lib/fog";
import { inviteCodeOf } from "../lib/invites";

import type { Theme } from "../lib/theme/useTheme";

type Token = {
  kind: "text" | "link" | "code" | "bold" | "italic" | "bolditalic" | "underline" | "strike" | "spoiler" | "mention" | "emoji";
  text: string;
  id?: string;
  url?: string;
};

const PATTERN =
  /<a?:([\w~-]+):(\d{5,})>|\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)|(https?:\/\/[^\s<>]+)|`([^`\n]+)`|\|\|([^|]+?)\|\||\*\*\*([^*\n]+)\*\*\*|\*\*([^*\n]+)\*\*|__([^_\n]+)__|~~([^~\n]+)~~|(?<![\w*])\*([^*\n]+)\*(?!\w)|(?<![\w])_([^_\n]+)_(?!\w)|(@[\w.\-]{2,32})/g;

export function tokenize(src: string): Token[] {
  const out: Token[] = [];
  let last = 0;
  for (const m of src.matchAll(PATTERN)) {
    const i = m.index ?? 0;
    if (i > last) out.push({ kind: "text", text: src.slice(last, i) });
    if (m[1] && m[2]) out.push({ kind: "emoji", text: m[1], id: m[2] });
    else if (m[3] && m[4]) out.push({ kind: "link", text: m[3], url: m[4] });
    else if (m[5]) {
      // Trailing punctuation belongs to the sentence, not the link.
      const trail = m[5].match(/[),.!?]+$/)?.[0] ?? "";
      const url = m[5].slice(0, m[5].length - trail.length);
      out.push({ kind: "link", text: url, url });
      if (trail) out.push({ kind: "text", text: trail });
    } else if (m[6]) out.push({ kind: "code", text: m[6] });
    else if (m[7]) out.push({ kind: "spoiler", text: m[7] });
    else if (m[8]) out.push({ kind: "bolditalic", text: m[8] });
    else if (m[9]) out.push({ kind: "bold", text: m[9] });
    else if (m[10]) out.push({ kind: "underline", text: m[10] });
    else if (m[11]) out.push({ kind: "strike", text: m[11] });
    else if (m[12]) out.push({ kind: "italic", text: m[12] });
    else if (m[13]) out.push({ kind: "italic", text: m[13] });
    else if (m[14]) out.push({ kind: "mention", text: m[14] });
    last = i + m[0].length;
  }
  if (last < src.length) out.push({ kind: "text", text: src.slice(last) });
  return out;
}

// ---------------------------------------------------------------- blocks

type Block =
  | { kind: "para"; text: string }
  | { kind: "code"; text: string; lang?: string }
  | { kind: "quote"; blocks: Block[] }
  | { kind: "heading"; level: 1 | 2 | 3; text: string }
  | { kind: "subtext"; text: string }
  | { kind: "item"; text: string; indent: number; marker: string };

const FENCE = /```(?:([a-zA-Z0-9_+-]+)\n)?([\s\S]*?)```/g;

export function parseBlocks(src: string): Block[] {
  const out: Block[] = [];
  let last = 0;
  for (const m of src.matchAll(FENCE)) {
    const i = m.index ?? 0;
    if (i > last) out.push(...parseLines(src.slice(last, i)));
    // A lone word on the first line is the language ("```js").
    out.push({ kind: "code", lang: m[1] || undefined, text: (m[2] ?? "").replace(/^\n/, "").replace(/\n$/, "") });
    last = i + m[0].length;
  }
  if (last < src.length) out.push(...parseLines(src.slice(last)));
  return out.filter((b) => b.kind !== "para" || b.text.length > 0);
}

function parseLines(src: string): Block[] {
  const lines = src.replace(/^\n/, "").replace(/\n$/, "").split("\n");
  const out: Block[] = [];
  let para: string[] = [];
  const flush = () => {
    if (para.length) out.push({ kind: "para", text: para.join("\n") });
    para = [];
  };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    let m: RegExpMatchArray | null;
    if ((m = line.match(/^>>> ?(.*)$/))) {
      flush();
      out.push({ kind: "quote", blocks: parseLines([m[1], ...lines.slice(i + 1)].join("\n")) });
      return out;
    }
    if (/^> ?/.test(line) && line.length) {
      flush();
      const q: string[] = [];
      while (i < lines.length && /^> ?/.test(lines[i]) && !/^>>>/.test(lines[i])) q.push(lines[i++].replace(/^> ?/, ""));
      i--;
      out.push({ kind: "quote", blocks: parseLines(q.join("\n")) });
      continue;
    }
    if ((m = line.match(/^(#{1,3}) (.+)$/))) {
      flush();
      out.push({ kind: "heading", level: m[1].length as 1 | 2 | 3, text: m[2] });
      continue;
    }
    if ((m = line.match(/^-# (.+)$/))) {
      flush();
      out.push({ kind: "subtext", text: m[1] });
      continue;
    }
    if ((m = line.match(/^(\s*)([-*]|\d{1,3}\.) (.+)$/))) {
      flush();
      out.push({ kind: "item", indent: Math.min(3, Math.floor(m[1].replace(/\t/g, "  ").length / 2)), marker: /\d/.test(m[2]) ? m[2] : "•", text: m[3] });
      continue;
    }
    para.push(line);
  }
  flush();
  return out;
}

// ---------------------------------------------------------------- big emoji

/** Messages made only of emoji (up to 6, or up to 27 with custom ones, like Discord) are shown large. */
export const isJumboEmoji = (s: string) => {
  const customs = (s.match(CUSTOM_EMOJI_G) ?? []).length;
  const t = s.replace(CUSTOM_EMOJI_G, "").trim();
  if (!t) return customs > 0 && customs <= 27;
  if (t.length > 48) return false;
  const plain = [...t.replace(/\s/g, "")].filter((c) => /\p{Extended_Pictographic}/u.test(c)).length;
  return /^(?:\p{Extended_Pictographic}|\p{Emoji_Component}|‍|️|\s)+$/u.test(t) && plain + customs <= (customs ? 27 : 6);
};

const EMOJI_RUN = /((?:\p{Extended_Pictographic}(?:️|‍\p{Extended_Pictographic}|\p{Emoji_Modifier})*)+)/u;

function Spoiler({ children, t }: { children: ReactNode; t: Theme }) {
  const [open, setOpen] = useState(false);
  return (
    <Text
      onPress={() => setOpen(true)}
      accessibilityRole="button"
      accessibilityLabel={open ? undefined : "Spoiler, tap to show"}
      style={open ? { backgroundColor: t.c.surfaceAlt } : { backgroundColor: t.c.textFaint, color: "transparent" }}
    >
      {children}
    </Text>
  );
}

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

  const inline = (src: string, keyBase: string): ReactNode[] =>
    tokenize(src).map((tok, n) => {
      const i = `${keyBase}-${n}`;
      switch (tok.kind) {
        case "link":
          return (
            <Text
              key={i}
              style={{ color: t.c.accent, textDecorationLine: "underline" }}
              onPress={() => {
                // Flackle invites open in the app instead of the browser.
                const code = inviteCodeOf(tok.url ?? tok.text);
                if (code) router.push({ pathname: "/invite/[code]", params: { code } });
                else Linking.openURL(tok.url ?? tok.text).catch(() => {});
              }}
              suppressHighlighting={false}
            >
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
          return <Text key={i} style={{ fontWeight: "700" }}>{inline(tok.text, i)}</Text>;
        case "bolditalic":
          return <Text key={i} style={{ fontWeight: "700", fontStyle: "italic" }}>{inline(tok.text, i)}</Text>;
        case "italic":
          return <Text key={i} style={{ fontStyle: "italic" }}>{inline(tok.text, i)}</Text>;
        case "underline":
          return <Text key={i} style={{ textDecorationLine: "underline" }}>{inline(tok.text, i)}</Text>;
        case "strike":
          return <Text key={i} style={{ textDecorationLine: "line-through" }}>{inline(tok.text, i)}</Text>;
        case "spoiler":
          return <Spoiler key={i} t={t}>{inline(tok.text, i)}</Spoiler>;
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
              {pills ? ` ${tok.text} ` : tok.text}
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
    });

  const blocks = parseBlocks(content);
  // Plain messages (the usual case) stay a single line of text.
  if (blocks.length <= 1 && (!blocks[0] || blocks[0].kind === "para")) return <Text style={base}>{inline(content, "p")}</Text>;

  const render = (list: Block[], key: string): ReactNode[] =>
    list.map((b, n) => {
      const k = `${key}-${n}`;
      switch (b.kind) {
        case "para":
          return <Text key={k} style={base}>{inline(b.text, k)}</Text>;
        case "code":
          return (
            <View key={k} style={{ backgroundColor: t.c.surfaceAlt, borderRadius: t.s(6), borderWidth: 1, borderColor: t.c.border, padding: t.s(8), marginVertical: t.s(3) }}>
              <Text selectable style={{ fontFamily: "monospace", color: t.c.text, fontSize: base.fontSize! * 0.88, lineHeight: base.fontSize! * 1.25 }}>
                {b.text}
              </Text>
            </View>
          );
        case "quote":
          return (
            <View key={k} style={{ flexDirection: "row", marginVertical: t.s(2) }}>
              <View style={{ width: 4, borderRadius: 2, backgroundColor: t.c.textFaint, marginRight: t.s(8) }} />
              <View style={{ flex: 1 }}>{render(b.blocks, k)}</View>
            </View>
          );
        case "heading": {
          const size = b.level === 1 ? 22 : b.level === 2 ? 19 : 16.5;
          return (
            <Text key={k} style={{ ...base, fontSize: t.f(size, true), lineHeight: t.f(size + 6, true), fontWeight: "800", marginTop: t.s(4) }}>
              {inline(b.text, k)}
            </Text>
          );
        }
        case "subtext":
          return <Text key={k} style={{ ...base, fontSize: t.f(12, true), lineHeight: t.f(16, true), color: t.c.textFaint }}>{inline(b.text, k)}</Text>;
        case "item":
          return (
            <View key={k} style={{ flexDirection: "row", paddingLeft: t.s(4 + b.indent * 16) }}>
              <Text style={{ ...base, width: t.s(b.marker === "•" ? 14 : 24), color: t.c.textMuted }}>{b.marker}</Text>
              <Text style={{ ...base, flex: 1 }}>{inline(b.text, k)}</Text>
            </View>
          );
      }
    });

  return <View style={{ gap: t.s(2) }}>{render(blocks, "b")}</View>;
}
