// Your profile's look, like Flackle's profile editor: banner, card colors, and the cards on your
// profile (about me, notes, links, music, games, local time, weather…). Cards keep the sizes you
// gave them on a computer; new ones get Flackle's default size.

import { Image } from "expo-image";
import { Stack } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, Text, View } from "react-native";

import { ColorDots, Field, FormScreen, Pill, Section } from "../components/Form";
import { Sheet } from "../components/Sheet";
import { Button, Icon, type IconName } from "../components/ui";
import {
  CARD_LABELS, cardFilled, loadMyLayout, newCard, removeBanner, saveMyLayout, setCardColors, uploadBanner,
  type AboutBlock, type Card, type CardType, type ProfileLayout,
} from "../lib/account";
import { errorText } from "../lib/admin";
import { useChat } from "../lib/store";
import { useTheme } from "../lib/theme/useTheme";
import { toast } from "../lib/toast";
import { pickImage } from "../lib/util/pickImage";

const CARD_COLORS = ["#5865f2", "#3ba55d", "#faa61a", "#ed4245", "#eb459e", "#9b59b6", "#1abc9c", "#3498db", "#111214", "#2b2d31", "#f2f3f5"];

export default function ProfileCards() {
  const t = useTheme();
  const me = useChat((s) => s.me);
  const [layout, setLayout] = useState<ProfileLayout | null>(null);
  const [cards, setCards] = useState<Card[]>([]);
  const [adding, setAdding] = useState(false);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [banner, setBanner] = useState(me?.bannerUrl);
  const [bannerBusy, setBannerBusy] = useState(false);
  const [top, setTop] = useState<string | null>(null);
  const [bottom, setBottom] = useState<string | null>(null);

  useEffect(() => {
    loadMyLayout()
      .then((l) => { setLayout(l); setCards(l.cards); })
      .catch(() => { setLayout({ version: 1, cards: [], desktop: [], mobile: [] }); toast("Couldn't load your profile cards."); });
  }, []);

  const change = (fn: (c: Card[]) => Card[]) => { setCards(fn); setDirty(true); };
  const update = (id: string, data: Partial<Card["data"]>) => change((cs) => cs.map((c) => (c.id === id ? { ...c, data: { ...c.data, ...data } } : c)));
  const move = (i: number, d: number) => change((cs) => { const n = [...cs]; const j = i + d; if (j < 0 || j >= n.length) return cs; [n[i], n[j]] = [n[j], n[i]]; return n; });

  const save = async () => {
    if (!layout) return;
    setSaving(true);
    try {
      await saveMyLayout(layout, cards);
      setDirty(false);
      const empty = cards.filter((c) => !cardFilled(c)).length;
      toast(empty ? `Saved. ${empty} empty card${empty === 1 ? " was" : "s were"} left out.` : "Profile saved");
      setLayout(await loadMyLayout().catch(() => layout));
    } catch (e) {
      toast(errorText(e, "Couldn't save your profile."));
    } finally {
      setSaving(false);
    }
  };

  const pickBanner = async () => {
    const f = await pickImage([3, 1]);
    if (!f) return;
    setBannerBusy(true);
    try {
      setBanner((await uploadBanner(f)) ?? f.uri);
      toast("Banner updated");
    } catch (e) {
      toast(errorText(e, "Couldn't change your banner. Animated banners need a membership."));
    } finally {
      setBannerBusy(false);
    }
  };

  const saveColors = (nt: string | null, nb: string | null) => {
    setTop(nt);
    setBottom(nb);
    setCardColors(nt, nb).catch((e) => toast(errorText(e, "Couldn't save the colors. Card colors may need a membership.")));
  };

  return (
    <FormScreen footer={dirty ? <Button title="Save profile cards" onPress={save} loading={saving} /> : undefined}>
      <Stack.Screen options={{ title: "Profile cards" }} />
      <Section title="Banner" note="Tap to change it, hold to remove it.">
        <Pressable onPress={pickBanner} onLongPress={() => banner && removeBanner().then(() => setBanner(undefined)).catch(() => toast("Couldn't remove it."))} style={{ height: t.s(110), backgroundColor: top ?? t.c.surfaceAlt, alignItems: "center", justifyContent: "center" }} accessibilityLabel="Profile banner">
          {banner ? <Image source={{ uri: banner }} style={{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0 }} contentFit="cover" /> : null}
          {bannerBusy ? <ActivityIndicator color="#fff" /> : !banner ? <Text style={{ color: t.c.textMuted, fontWeight: "600" }}>Tap to add a banner</Text> : null}
        </Pressable>
      </Section>

      <Section title="Card colors" note="Your profile card fades from the top color to the bottom one.">
        <View style={{ height: t.s(44), marginHorizontal: t.s(16), marginTop: t.s(12), borderRadius: t.s(10), overflow: "hidden" }}>
          <View style={{ flex: 1, backgroundColor: top ?? t.c.surfaceAlt }} />
          <View style={{ flex: 1, backgroundColor: bottom ?? top ?? t.c.surfaceAlt }} />
        </View>
        <Text style={{ color: t.c.textMuted, fontSize: t.f(12.5), fontWeight: "700", marginHorizontal: t.s(16), marginTop: t.s(10) }}>Top</Text>
        <ColorDots value={top} onChange={(c) => saveColors(c, bottom)} colors={CARD_COLORS} allowNone />
        <Text style={{ color: t.c.textMuted, fontSize: t.f(12.5), fontWeight: "700", marginHorizontal: t.s(16) }}>Bottom</Text>
        <ColorDots value={bottom} onChange={(c) => saveColors(top, c)} colors={CARD_COLORS} allowNone />
      </Section>

      {!layout ? (
        <ActivityIndicator style={{ marginTop: t.s(30) }} color={t.c.accent} />
      ) : (
        <>
          <Section title={`Cards on your profile (${cards.length})`} note="Use the arrows to change the order. Empty cards aren't saved.">
            {!cards.length ? <Text style={{ color: t.c.textFaint, padding: t.s(16) }}>No cards yet. Add one below.</Text> : null}
            {cards.map((c, i) => (
              <CardEditor key={c.id} card={c} first={i === 0} last={i === cards.length - 1} onChange={(d) => update(c.id, d)} onMove={(d) => move(i, d)} onDelete={() => change((cs) => cs.filter((x) => x.id !== c.id))} />
            ))}
          </Section>
          <View style={{ padding: t.s(14) }}>
            <Button title="Add a card" icon="add" kind="secondary" onPress={() => setAdding(true)} />
          </View>
        </>
      )}

      <Sheet
        visible={adding}
        onClose={() => setAdding(false)}
        header={<Text style={{ color: t.c.text, fontSize: t.f(16), fontWeight: "800" }}>Add a card</Text>}
        actions={(Object.keys(CARD_LABELS) as CardType[]).map((k) => ({
          label: `${CARD_LABELS[k].name} — ${CARD_LABELS[k].hint}`,
          icon: CARD_LABELS[k].icon as IconName,
          onPress: () => change((cs) => [...cs, newCard(k)]),
        }))}
      />
    </FormScreen>
  );
}

function CardEditor({ card, first, last, onChange, onMove, onDelete }: { card: Card; first: boolean; last: boolean; onChange: (d: Partial<Card["data"]>) => void; onMove: (d: number) => void; onDelete: () => void }) {
  const t = useTheme();
  const L = CARD_LABELS[card.type] ?? { name: card.type, icon: "square-outline" };
  const d = card.data;
  const btn = (icon: IconName, label: string, fn: () => void, off?: boolean) => (
    <Pressable onPress={fn} disabled={off} hitSlop={6} accessibilityLabel={label} style={{ opacity: off ? 0.3 : 1, padding: t.s(4) }}>
      <Icon name={icon} size={20} color={t.c.textMuted} />
    </Pressable>
  );
  return (
    <View style={{ borderBottomWidth: 6, borderBottomColor: t.c.bg }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: t.s(10), paddingHorizontal: t.s(16), paddingTop: t.s(12) }}>
        <Icon name={L.icon as IconName} size={18} color={t.c.accent} />
        <Text style={{ flex: 1, color: t.c.text, fontSize: t.f(15), fontWeight: "800" }}>{L.name}</Text>
        {btn("arrow-up", "Move up", () => onMove(-1), first)}
        {btn("arrow-down", "Move down", () => onMove(1), last)}
        {btn("trash-outline", "Delete card", onDelete)}
      </View>
      {card.type === "text" ? <Field label="Text (markdown works)" value={d.content ?? ""} onChangeText={(v) => onChange({ content: v })} multiline maxLength={2000} /> : null}
      {card.type === "section" ? <Field label="Title" value={d.title ?? ""} onChangeText={(v) => onChange({ title: v })} maxLength={80} /> : null}
      {card.type === "link" || card.type === "image" || card.type === "music" ? (
        <Field
          label={card.type === "music" ? "Spotify, Apple Music, TIDAL, Deezer or Amazon Music link" : card.type === "image" ? "Picture link" : "Link"}
          value={d.url ?? ""}
          onChangeText={(v) => onChange({ url: v })}
          autoCapitalize="none"
          keyboardType="url"
          placeholder="https://"
        />
      ) : null}
      {card.type === "game" ? (
        <Field label="Games (one per line)" value={(d.games ?? []).join("\n")} onChangeText={(v) => onChange({ games: v.split("\n").map((x) => x.trim()).filter(Boolean).slice(0, 8) })} multiline />
      ) : null}
      {card.type === "time" ? <Field label="Time zone" value={d.timezone ?? ""} onChangeText={(v) => onChange({ timezone: v })} autoCapitalize="none" placeholder="America/New_York" note="Your phone's is filled in. Use a name like Europe/London." /> : null}
      {card.type === "weather" ? <Field label="Place" value={d.location ?? ""} onChangeText={(v) => onChange({ location: v })} placeholder="City" /> : null}
      {card.type === "aboutme" ? <AboutEditor blocks={d.blocks ?? []} onChange={(blocks) => onChange({ blocks })} /> : null}
      <View style={{ height: t.s(8) }} />
    </View>
  );
}

const BLOCK_TYPES: [AboutBlock["type"], string][] = [["markdown", "Text"], ["header", "Heading"], ["link", "Link"], ["image", "Picture"], ["social", "Social"]];
const SOCIALS = ["twitter", "instagram", "tiktok", "youtube", "twitch", "github", "bluesky", "reddit", "steam", "spotify"];

function AboutEditor({ blocks, onChange }: { blocks: AboutBlock[]; onChange: (b: AboutBlock[]) => void }) {
  const t = useTheme();
  const set = (id: string, v: Partial<AboutBlock>) => onChange(blocks.map((b) => (b.id === id ? { ...b, ...v } : b)));
  const add = (type: AboutBlock["type"]) => onChange([...blocks, { id: Math.random().toString(36).slice(2, 10), type, order: blocks.length, ...(type === "social" ? { platform: "twitter" } : {}) }]);
  return (
    <View>
      {blocks.map((b) => (
        <View key={b.id} style={{ borderLeftWidth: 3, borderLeftColor: t.c.surfaceAlt, marginLeft: t.s(16), marginTop: t.s(6) }}>
          <View style={{ flexDirection: "row", alignItems: "center", paddingLeft: t.s(10), paddingRight: t.s(16) }}>
            <Text style={{ flex: 1, color: t.c.textMuted, fontSize: t.f(12), fontWeight: "800", textTransform: "uppercase" }}>{BLOCK_TYPES.find((x) => x[0] === b.type)?.[1] ?? b.type}</Text>
            <Pressable onPress={() => onChange(blocks.filter((x) => x.id !== b.id))} hitSlop={8} accessibilityLabel="Remove block">
              <Icon name="close" size={18} color={t.c.textFaint} />
            </Pressable>
          </View>
          {b.type === "markdown" || b.type === "header" ? (
            <Field label={b.type === "header" ? "Heading" : "Text"} value={b.content ?? ""} onChangeText={(v) => set(b.id, { content: v })} multiline={b.type === "markdown"} />
          ) : b.type === "social" ? (
            <>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: t.s(6), paddingHorizontal: t.s(16), paddingTop: t.s(8) }}>
                {SOCIALS.map((p) => (
                  <Pill key={p} label={p} kind={b.platform === p ? "primary" : "secondary"} onPress={() => set(b.id, { platform: p })} />
                ))}
              </View>
              <Field label="Username" value={b.username ?? ""} onChangeText={(v) => set(b.id, { username: v.replace(/^@/, "") })} autoCapitalize="none" />
            </>
          ) : (
            <>
              <Field label={b.type === "image" ? "Picture link" : "Link"} value={b.url ?? ""} onChangeText={(v) => set(b.id, { url: v })} autoCapitalize="none" keyboardType="url" placeholder="https://" />
              {b.type === "link" ? <Field label="Label (optional)" value={b.content ?? ""} onChangeText={(v) => set(b.id, { content: v })} /> : null}
            </>
          )}
        </View>
      ))}
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: t.s(6), paddingHorizontal: t.s(16), paddingTop: t.s(10) }}>
        {BLOCK_TYPES.map(([k, l]) => (
          <Pill key={k} label={`+ ${l}`} onPress={() => add(k)} />
        ))}
      </View>
    </View>
  );
}
