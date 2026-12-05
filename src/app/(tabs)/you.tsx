import { useRouter } from "expo-router";
import { useEffect, useState, type ReactNode } from "react";
import { Alert, Platform, Pressable, ScrollView, Switch, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Sheet } from "../../components/Sheet";
import { Avatar, Button, Icon, PresenceDot, type IconName } from "../../components/ui";
import { useMyStatus, type MyStatus } from "../../lib/social";
import { VoiceBar } from "../../components/Voice";
import { useAuth } from "../../lib/auth";
import { PLUGINS, useFog } from "../../lib/fog";
import { setBackgroundCheck } from "../../lib/backgroundCheck";
import { keepAliveNative, keepAliveSupported, setKeepAlive } from "../../lib/keepAlive";
import { iosKeepAliveSupported, setIosKeepAlive } from "../../lib/iosKeepAlive";
import { useSettings, type Settings } from "../../lib/settings";
import { useChat } from "../../lib/store";
import { fogThemes } from "../../lib/theme/fogThemes";
import { themeIds, themes, type ThemeId } from "../../lib/theme/themes";
import { useTheme } from "../../lib/theme/useTheme";

type BoolKey = { [K in keyof Settings]: Settings[K] extends boolean ? K : never }[keyof Settings];

function Section({ title, children }: { title: string; children: ReactNode }) {
  const t = useTheme();
  return (
    <View style={{ marginTop: t.s(22) }}>
      <Text style={{ color: t.c.textFaint, fontSize: t.f(12.5), fontWeight: "700", letterSpacing: 0.5, textTransform: "uppercase", marginHorizontal: t.s(20), marginBottom: t.s(8) }}>
        {title}
      </Text>
      <View style={{ backgroundColor: t.c.surface, borderRadius: t.s(14), marginHorizontal: t.s(14), overflow: "hidden" }}>{children}</View>
    </View>
  );
}

function Row({ icon, label, note, right, onPress, danger }: { icon: IconName; label: string; note?: string; right?: ReactNode; onPress?: () => void; danger?: boolean }) {
  const t = useTheme();
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      style={({ pressed }) => ({
        flexDirection: "row", alignItems: "center", gap: t.s(12), paddingHorizontal: t.s(16), paddingVertical: t.s(12), minHeight: t.s(52),
        backgroundColor: pressed ? t.c.surfaceAlt : "transparent", borderBottomWidth: 1, borderBottomColor: t.c.bg,
      })}
    >
      <Icon name={icon} size={20} color={danger ? t.c.danger : t.c.textMuted} />
      <View style={{ flex: 1 }}>
        <Text style={{ color: danger ? t.c.danger : t.c.text, fontSize: t.f(15.5), fontWeight: "500" }}>{label}</Text>
        {note ? <Text style={{ color: t.c.textFaint, fontSize: t.f(12.5), marginTop: 2, lineHeight: t.f(17) }}>{note}</Text> : null}
      </View>
      {right ?? (onPress ? <Icon name="chevron-forward" size={18} color={t.c.textFaint} /> : null)}
    </Pressable>
  );
}

function Toggle({ k, icon, label, note }: { k: BoolKey; icon: IconName; label: string; note?: string }) {
  const t = useTheme();
  const value = useSettings((s) => s[k]);
  const set = useSettings((s) => s.set);
  return (
    <Row
      icon={icon}
      label={label}
      note={note}
      onPress={() => set(k, !value)}
      right={
        <Switch
          value={value}
          onValueChange={(v) => set(k, v)}
          trackColor={{ true: t.c.accent, false: t.c.border }}
          thumbColor="#fff"
          ios_backgroundColor={t.c.border}
          {...(Platform.OS === "web" ? ({ activeThumbColor: "#fff" } as object) : {})}
        />
      }
    />
  );
}

function Choice({ icon, label, value, options, onChange }: { icon: IconName; label: string; value: string; options: [string, string][]; onChange: (v: string) => void }) {
  const t = useTheme();
  return (
    <Row
      icon={icon}
      label={label}
      right={
        <View style={{ flexDirection: "row", backgroundColor: t.c.surfaceAlt, borderRadius: t.s(10), padding: 2 }}>
          {options.map(([v, l]) => (
            <Pressable
              key={v}
              onPress={() => onChange(v)}
              accessibilityRole="button"
              accessibilityState={{ selected: v === value }}
              style={{ paddingHorizontal: t.s(10), paddingVertical: t.s(6), borderRadius: t.s(8), backgroundColor: v === value ? t.c.accent : "transparent" }}
            >
              <Text style={{ color: v === value ? t.c.onAccent : t.c.textMuted, fontSize: t.f(12.5), fontWeight: "700" }}>{l}</Text>
            </Pressable>
          ))}
        </View>
      }
    />
  );
}

function ThemePicker({ k, light }: { k: "theme" | "lightTheme"; light?: boolean }) {
  const t = useTheme();
  const value = useSettings((s) => s[k]);
  const set = useSettings((s) => s.set);
  const ids = themeIds.filter((id) => (light ? !themes[id].dark : true));
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: t.s(10), padding: t.s(14) }}>
      {ids.map((id: ThemeId) => {
        const p = themes[id];
        const on = value === id;
        return (
          <Pressable key={id} onPress={() => set(k, id)} style={{ alignItems: "center", gap: t.s(6), width: t.s(72) }} accessibilityLabel={`${p.name} theme`} accessibilityState={{ selected: on }}>
            <View style={{ width: t.s(64), height: t.s(64), borderRadius: t.s(16), backgroundColor: p.bg, borderWidth: 2, borderColor: on ? t.c.accent : t.c.border, overflow: "hidden" }}>
              <View style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: t.s(14), backgroundColor: p.rail }} />
              <View style={{ position: "absolute", left: t.s(20), top: t.s(14), width: t.s(30), height: t.s(6), borderRadius: 3, backgroundColor: p.text, opacity: 0.85 }} />
              <View style={{ position: "absolute", left: t.s(20), top: t.s(26), width: t.s(22), height: t.s(6), borderRadius: 3, backgroundColor: p.textMuted, opacity: 0.7 }} />
              <View style={{ position: "absolute", right: t.s(8), bottom: t.s(8), width: t.s(16), height: t.s(16), borderRadius: t.s(8), backgroundColor: p.accent }} />
            </View>
            <Text style={{ color: on ? t.c.text : t.c.textMuted, fontSize: t.f(11.5), fontWeight: on ? "700" : "500", textAlign: "center" }} numberOfLines={1}>
              {p.name.replace(" (light)", "")}
            </Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

/** Fog Client lives here, like Vencord in Discord's settings. */
function FogSection() {
  const t = useTheme();
  const router = useRouter();
  const enabled = useFog((s) => s.enabled);
  const themeId = useFog((s) => s.theme);
  const on = PLUGINS.filter((p) => enabled[p.id]).length;
  const themeName = themeId ? fogThemes.find((x) => x.id === themeId)?.palette.name : undefined;
  return (
    <Section title="Fog Client">
      <Row
        icon="extension-puzzle-outline"
        label="Plugins"
        note={on ? `${on} of ${PLUGINS.length} on` : `${PLUGINS.length} plugins from Fog Client, all off`}
        onPress={() => router.push("/fog/plugins")}
      />
      <Row icon="color-palette-outline" label="Themes" note={themeName ?? `Default · ${fogThemes.length} Fog themes available`} onPress={() => router.push("/fog/themes")} />
    </Section>
  );
}

function TextSize() {
  const t = useTheme();
  const size = useSettings((s) => s.textSize);
  const set = useSettings((s) => s.set);
  const step = (d: number) => set("textSize", Math.max(12, Math.min(22, size + d)));
  const btn = (icon: IconName, d: number, label: string) => (
    <Pressable onPress={() => step(d)} hitSlop={8} accessibilityLabel={label} style={({ pressed }) => ({ width: t.s(38), height: t.s(38), borderRadius: t.s(19), backgroundColor: pressed ? t.c.border : t.c.surfaceAlt, alignItems: "center", justifyContent: "center" })}>
      <Icon name={icon} size={18} color={t.c.text} />
    </Pressable>
  );
  return (
    <Row
      icon="text-outline"
      label="Message text size"
      note={`${size} pt`}
      right={
        <View style={{ flexDirection: "row", gap: t.s(8) }}>
          {btn("remove", -1, "Smaller text")}
          {btn("add", 1, "Larger text")}
        </View>
      }
    />
  );
}

export default function YouTab() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const me = useChat((s) => s.me);
  const connection = useChat((s) => s.connection);
  const mode = useAuth((s) => s.mode);
  const signOut = useAuth((s) => s.signOut);
  const followSystem = useSettings((s) => s.followSystem);
  const reset = useSettings((s) => s.reset);
  const notificationsOn = useSettings((s) => s.notifications);
  const notifyServers = useSettings((s) => s.notifyServers);
  const setSetting = useSettings((s) => s.set);
  const setupNotifications = useAuth((s) => s.setupNotifications);
  const stayConnected = useSettings((s) => s.stayConnected);
  const iosStayConnected = useSettings((s) => s.iosStayConnected);

  // Switching notifications on asks for permission and starts the background check.
  useEffect(() => {
    // (setupNotifications also starts or stops "Stay connected in the background".)
    if (notificationsOn) setupNotifications();
    else {
      setBackgroundCheck(false);
      setKeepAlive(false);
      setIosKeepAlive(false);
    }
  }, [notificationsOn, stayConnected, iosStayConnected, setupNotifications]);

  const leave = () => {
    const go = () => signOut().then(() => router.replace("/welcome"));
    if (Platform.OS === "web") return go();
    Alert.alert(mode === "demo" ? "Leave the demo?" : "Sign out?", mode === "demo" ? undefined : "Your session is removed from this phone.", [
      { text: "Cancel", style: "cancel" },
      { text: mode === "demo" ? "Leave" : "Sign out", style: "destructive", onPress: go },
    ]);
  };

  const status = mode === "demo" ? "Demo mode" : connection === "open" ? "Connected to Flackle" : connection === "signed-out" ? "Signed out" : "Connecting…";
  const myStatus = useMyStatus((s) => s.status);
  const custom = useMyStatus((s) => s.custom);
  const setMyStatus = useMyStatus((s) => s.set);
  const [statusOpen, setStatusOpen] = useState(false);
  const STATUS_LABEL: Record<MyStatus, string> = { online: "Online", idle: "Idle", dnd: "Do Not Disturb", invisible: "Invisible" };

  return (
    <View style={{ flex: 1, backgroundColor: t.c.bg, paddingTop: insets.top }}>
    <VoiceBar />
    <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingTop: t.s(12), paddingBottom: t.s(40), paddingLeft: insets.left, paddingRight: insets.right }}>
      <View style={{ width: "100%", maxWidth: 640, alignSelf: "center" }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: t.s(14), paddingHorizontal: t.s(20), paddingTop: t.s(8) }}>
          <Pressable onPress={() => router.push("/edit-profile")} accessibilityRole="button" accessibilityLabel="Edit profile">
            <Avatar name={me?.displayName ?? "You"} url={me?.avatarUrl} size={64} />
            <View style={{ position: "absolute", right: -2, bottom: -2 }}>
              <PresenceDot presence={myStatus === "invisible" ? "offline" : myStatus} size={t.s(22)} ring={t.c.bg} />
            </View>
          </Pressable>
          <View style={{ flex: 1 }}>
            <Text style={{ color: t.c.text, fontSize: t.f(22), fontWeight: "800" }} numberOfLines={1}>
              {me?.displayName ?? "You"}
            </Text>
            {me ? <Text style={{ color: t.c.textMuted, fontSize: t.f(14) }}>@{me.username}</Text> : null}
            {custom ? <Text style={{ color: t.c.text, fontSize: t.f(13.5), marginTop: t.s(2) }} numberOfLines={1}>{custom}</Text> : null}
            <View style={{ flexDirection: "row", alignItems: "center", gap: t.s(6), marginTop: t.s(4) }}>
              <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: connection === "open" ? t.c.success : t.c.warning }} />
              <Text style={{ color: t.c.textFaint, fontSize: t.f(12.5) }}>{status}</Text>
            </View>
          </View>
        </View>

        <Section title="Your profile">
          <Row
            icon="radio-button-on-outline"
            label="Status"
            note={STATUS_LABEL[myStatus]}
            onPress={() => setStatusOpen(true)}
            right={<PresenceDot presence={myStatus === "invisible" ? "offline" : myStatus} size={t.s(18)} ring={t.c.surface} />}
          />
          <Row icon="create-outline" label="Edit profile" note="Picture, display name, custom status and about me" onPress={() => router.push("/edit-profile")} />
          <Row icon="albums-outline" label="Profile cards" note="Banner, card colors, and the cards on your profile" onPress={() => router.push("/profile-cards")} />
          <Row icon="people-outline" label="Friends" onPress={() => router.push("/friends")} />
          <Row icon="bookmark-outline" label="Saved media" onPress={() => router.push("/saved")} />
          <Row icon="gift-outline" label="Gifts" onPress={() => router.push("/gifts")} />
          <Row icon="rocket-outline" label="Lifts" note="Boost your favorite servers" onPress={() => router.push("/lifts")} />
          <Row icon="add-circle-outline" label="Create a server" onPress={() => router.push("/create-server")} />
        </Section>

        <Section title="Settings">
          <Row icon="shield-checkmark-outline" label="Privacy & safety" note="Activity sharing, blocked people" onPress={() => router.push("/privacy")} />
          <Row icon="mic-outline" label="Voice" note="Push to talk, noise suppression, microphone and speaker" onPress={() => router.push("/voice-settings")} />
          <Row icon="happy-outline" label="Emoji" note="Packs and favorites" onPress={() => router.push("/emoji-packs")} />
          <Row icon="film-outline" label="GIF folders" onPress={() => router.push("/gif-folders")} />
          <Row icon="lock-closed-outline" label="Password and security" note="Password, email, two-factor login, devices" onPress={() => router.push("/security")} />
          <Row icon="person-circle-outline" label="Account" note="Standing, your data, membership, deleting your account" onPress={() => router.push("/account")} />
          <Row icon="ticket-outline" label="Beta invites" note="Invite codes for Flackle's closed beta" onPress={() => router.push("/beta-invites")} />
        </Section>
        <Sheet
          visible={statusOpen}
          onClose={() => setStatusOpen(false)}
          header={<Text style={{ color: t.c.text, fontSize: t.f(16), fontWeight: "800" }}>Set your status</Text>}
          actions={(["online", "idle", "dnd", "invisible"] as MyStatus[]).map((s) => ({
            label: STATUS_LABEL[s] + (s === myStatus ? "  ✓" : ""),
            icon: s === "online" ? "ellipse" : s === "idle" ? "moon" : s === "dnd" ? "remove-circle" : "ellipse-outline",
            onPress: () => setMyStatus(s),
          }))}
        />

        <Section title="Appearance">
          <ThemePicker k="theme" />
          <Toggle k="followSystem" icon="contrast-outline" label="Match phone light mode" note="Use a light theme when your phone is in light mode." />
          {followSystem ? <ThemePicker k="lightTheme" light /> : null}
          <TextSize />
          <Toggle k="compact" icon="reorder-four-outline" label="Compact messages" note="Smaller avatars and tighter rows." />
          <Toggle k="showAvatars" icon="person-circle-outline" label="Show avatars" />
          <Toggle k="clock24" icon="time-outline" label="24-hour time" />
        </Section>

        <Section title="Chat">
          <Toggle k="enterSends" icon="return-down-back-outline" label="Return key sends" note="Off: Return adds a new line and you tap the arrow to send." />
          <Toggle k="confirmDelete" icon="alert-circle-outline" label="Confirm before deleting" />
          <Toggle k="haptics" icon="phone-portrait-outline" label="Haptics" />
        </Section>

        <Section title="Notifications">
          <Toggle k="notifications" icon="notifications-outline" label="Notifications" note="Direct messages, plus server messages as chosen below." />
          {notificationsOn ? (
            <>
              <Choice
                icon="planet-outline"
                label="Server messages"
                value={notifyServers}
                options={[["mentions", "Mentions"], ["all", "All"], ["none", "None"]]}
                onChange={(v) => setSetting("notifyServers", v as "all" | "mentions" | "none")}
              />
              <Toggle k="notifyPreview" icon="text-outline" label="Show message text" note="Off: notifications only say 'New message'." />
              <Toggle k="inAppBanners" icon="albums-outline" label="Banners while using the app" />
              {iosKeepAliveSupported && mode === "live" ? (
                <Toggle
                  k="iosStayConnected"
                  icon="flash-outline"
                  label="Stay connected in the background"
                  note="Messages and calls notify right away even when you're in another app, by keeping Flackle running with a silent sound. Uses more battery. Off: you see new messages when you open the app."
                />
              ) : null}
              {keepAliveSupported && mode === "live" ? (
                <Toggle
                  k="stayConnected"
                  icon="flash-outline"
                  label="Stay connected in the background"
                  note="Messages and calls notify instantly, even with the app closed. Android needs a small silent “Flackle” notification for this; you can hide it below. Off: the phone checks about every 15 minutes."
                />
              ) : null}
              {keepAliveSupported && mode === "live" && stayConnected ? (
                <Row
                  icon="eye-off-outline"
                  label="Hide the background notification"
                  note="Opens Android's setting for it: switch it off. Messages still arrive right away."
                  onPress={() => {
                    try {
                      keepAliveNative?.openConnectionNotificationSettings();
                    } catch {}
                  }}
                />
              ) : null}
            </>
          ) : null}
        </Section>

        <FogSection />

        <Section title="Account">
          {mode === "live" ? (
            <Row icon="construct-outline" label="Set up reactions, uploads, GIFs & voice" note="Do each once on flackle.com so the app matches Flackle exactly." onPress={() => router.push("/teach")} />
          ) : null}
          {mode === "live" ? <Row icon="pulse-outline" label="Diagnostics" note="Connection, discovered endpoints and recent events." onPress={() => router.push("/diagnostics")} /> : null}
          <Row icon="refresh-outline" label="Reset settings" onPress={reset} />
          <Row icon="log-out-outline" label={mode === "demo" ? "Leave demo" : "Sign out"} danger onPress={leave} />
        </Section>

        {mode === "demo" ? (
          <View style={{ marginHorizontal: t.s(14), marginTop: t.s(20) }}>
            <Button title="Sign in with Flackle" icon="log-in-outline" disabled={Platform.OS === "web"} onPress={() => signOut().then(() => router.push("/sign-in"))} />
          </View>
        ) : null}

        <Text style={{ color: t.c.textFaint, fontSize: t.f(12), textAlign: "center", marginTop: t.s(28), paddingHorizontal: t.s(24), lineHeight: t.f(17) }}>
          Flackle for mobile · version 1.2. Your session and settings stay on this device.
        </Text>
      </View>
    </ScrollView>
    </View>
  );
}
