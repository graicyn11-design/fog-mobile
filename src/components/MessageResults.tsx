// A simple list of messages (search results, pins, inbox mentions): avatar, name, time and text.
// Tapping one opens its chat at that message.

import { Pressable, Text, View } from "react-native";

import type { Message } from "../lib/flackle/types";
import { useSettings } from "../lib/settings";
import type { Theme } from "../lib/theme/useTheme";
import { dayLabel, timeOf } from "../lib/util/format";
import { MessageText } from "./MessageText";
import { Avatar, Icon } from "./ui";

export function ResultRow({ m, t, onPress, context }: { m: Message; t: Theme; onPress: () => void; context?: string }) {
  const clock24 = useSettings((s) => s.clock24);
  const media = m.attachments.length;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityHint="Opens the message in its chat"
      style={({ pressed }) => ({
        flexDirection: "row", gap: t.s(12), padding: t.s(12), marginHorizontal: t.s(12), marginVertical: t.s(5), borderRadius: t.s(12),
        backgroundColor: pressed ? t.c.surfaceAlt : t.c.surface,
      })}
    >
      <Avatar name={m.author.displayName} url={m.author.avatarUrl} size={36} />
      <View style={{ flex: 1, minWidth: 0, gap: t.s(2) }}>
        {context ? <Text style={{ color: t.c.textFaint, fontSize: t.f(11.5), fontWeight: "700" }} numberOfLines={1}>{context}</Text> : null}
        <View style={{ flexDirection: "row", alignItems: "baseline", gap: t.s(8) }}>
          <Text style={{ color: t.c.text, fontSize: t.f(14.5), fontWeight: "700", flexShrink: 1 }} numberOfLines={1}>
            {m.author.displayName}
          </Text>
          <Text style={{ color: t.c.textFaint, fontSize: t.f(11.5) }}>
            {dayLabel(m.createdAt)} {timeOf(m.createdAt, clock24)}
          </Text>
        </View>
        {m.content ? <MessageText content={m.content.length > 400 ? m.content.slice(0, 400) + "…" : m.content} t={t} scopeKey={m.scope} /> : null}
        {media ? (
          <View style={{ flexDirection: "row", alignItems: "center", gap: t.s(5) }}>
            <Icon name="attach" size={14} color={t.c.textFaint} />
            <Text style={{ color: t.c.textFaint, fontSize: t.f(12) }}>{media === 1 ? "1 attachment" : `${media} attachments`}</Text>
          </View>
        ) : null}
      </View>
    </Pressable>
  );
}
