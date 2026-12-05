import { DarkTheme, DefaultTheme, SplashScreen, Stack, ThemeProvider } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useEffect, useMemo } from "react";
import { Platform, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { InAppBanner, NotificationRouter } from "../components/Banner";
import { SocketHost } from "../components/SocketHost";
import { FogDim } from "../components/FogDim";
import { ImageViewer } from "../components/ImageViewer";
import { ProfileSheet } from "../components/ProfileSheet";
import { IncomingCallCard, VoiceHost } from "../components/Voice";
import { useAuth } from "../lib/auth";
import "../lib/backgroundCheck"; // defines the background task at startup, as required
import "../lib/ringing"; // rings for incoming calls
import "../lib/members"; // online status and profile updates
import "../lib/customEmoji"; // your custom emoji packs
import { useSettings } from "../lib/settings";
import { useTheme } from "../lib/theme/useTheme";
import { useToast } from "../lib/toast";

SplashScreen.preventAutoHideAsync().catch(() => {});

function Toast() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const text = useToast((s) => s.text);
  if (!text) return null;
  return (
    <View pointerEvents="none" style={{ position: "absolute", left: 0, right: 0, bottom: insets.bottom + t.s(90), alignItems: "center" }}>
      <View style={{ backgroundColor: t.c.dark ? "#f2f3f5" : "#1b1d22", paddingHorizontal: t.s(16), paddingVertical: t.s(10), borderRadius: t.s(20), maxWidth: "86%" }}>
        <Text style={{ color: t.c.dark ? "#111" : "#fff", fontSize: t.f(14), fontWeight: "600" }}>{text}</Text>
      </View>
    </View>
  );
}

export default function RootLayout() {
  const t = useTheme();
  const ready = useAuth((s) => s.ready);
  const hydrate = useAuth((s) => s.hydrate);
  const settingsReady = useSettings.persist.hasHydrated();

  useEffect(() => {
    // Settings first, so the first frame is already in the right theme.
    const go = () => hydrate();
    if (useSettings.persist.hasHydrated()) go();
    else return useSettings.persist.onFinishHydration(go);
  }, [hydrate]);

  useEffect(() => {
    if (ready && settingsReady) SplashScreen.hideAsync().catch(() => {});
  }, [ready, settingsReady]);

  const navTheme = useMemo(() => {
    const base = t.c.dark ? DarkTheme : DefaultTheme;
    return {
      ...base,
      colors: { ...base.colors, primary: t.c.accent, background: t.c.bg, card: t.c.surface, text: t.c.text, border: t.c.border, notification: t.c.danger },
    };
  }, [t.c]);

  if (!ready) return <View style={{ flex: 1, backgroundColor: t.c.bg }} />;

  return (
    <ThemeProvider value={navTheme}>
      <StatusBar style={t.c.dark ? "light" : "dark"} />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: t.c.surface },
          headerTintColor: t.c.text,
          headerTitleStyle: { color: t.c.text, fontWeight: "700" },
          headerShadowVisible: false,
          headerTransparent: false,
          contentStyle: { backgroundColor: t.c.bg },
        }}
      >
        <Stack.Screen name="index" options={{ headerShown: false }} />
        <Stack.Screen name="welcome" options={{ headerShown: false, animation: "fade" }} />
        <Stack.Screen name="sign-in" options={{ title: "Sign in to Flackle", presentation: "modal" }} />
        <Stack.Screen name="(tabs)" options={{ headerShown: false, animation: "fade" }} />
        <Stack.Screen name="channel/[serverId]/[channelId]" options={{ title: "" }} />
        <Stack.Screen name="dm/[id]" options={{ title: "" }} />
        <Stack.Screen name="members/[serverId]/[channelId]" options={{ title: "Members" }} />
        <Stack.Screen name="pins" options={{ title: "Pinned messages" }} />
        <Stack.Screen name="search" options={{ title: "Search" }} />
        <Stack.Screen name="friends" options={{ title: "Friends" }} />
        <Stack.Screen name="edit-profile" options={{ title: "Edit profile", presentation: "modal" }} />
        <Stack.Screen name="saved" options={{ title: "Saved media" }} />
        <Stack.Screen name="forward" options={{ title: "Forward", presentation: "modal" }} />
        <Stack.Screen name="gifts" options={{ title: "Gifts" }} />
        <Stack.Screen name="lifts" options={{ title: "Lifts" }} />
        <Stack.Screen name="bans/[serverId]" options={{ title: "Bans" }} />
        <Stack.Screen name="diagnostics" options={{ title: "Diagnostics" }} />
        <Stack.Screen name="teach" options={{ title: "Set up features", presentation: "modal" }} />
        <Stack.Screen name="voice/[serverId]/[channelId]" options={{ title: "Voice" }} />
        <Stack.Screen name="server-settings/[serverId]" options={{ title: "Server settings" }} />
        <Stack.Screen name="server-roles/[serverId]" options={{ title: "Roles" }} />
        <Stack.Screen name="server-channels/[serverId]" options={{ title: "Channels" }} />
        <Stack.Screen name="server-invites/[serverId]" options={{ title: "Invites" }} />
        <Stack.Screen name="audit-log/[serverId]" options={{ title: "Audit log" }} />
        <Stack.Screen name="stats/[serverId]/[channelId]" options={{ title: "Stats" }} />
        <Stack.Screen name="create-server" options={{ title: "Create a server", presentation: "modal" }} />
        <Stack.Screen name="profile-cards" options={{ title: "Profile cards" }} />
        <Stack.Screen name="privacy" options={{ title: "Privacy & safety" }} />
        <Stack.Screen name="emoji-packs" options={{ title: "Emoji" }} />
        <Stack.Screen name="gif-folders" options={{ title: "GIF folders" }} />
        <Stack.Screen name="account" options={{ title: "Account" }} />
        <Stack.Screen name="voice-settings" options={{ title: "Voice" }} />
        <Stack.Screen name="report" options={{ title: "Report", presentation: "modal" }} />
        <Stack.Screen name="security" options={{ title: "Password and security" }} />
        <Stack.Screen name="beta-invites" options={{ title: "Beta invites" }} />
        <Stack.Screen name="channel-permissions/[serverId]/[kind]/[id]" options={{ title: "Permissions" }} />
        <Stack.Screen name="server-emoji/[serverId]" options={{ title: "Emoji" }} />
        <Stack.Screen name="server-lifts/[serverId]" options={{ title: "Lifts" }} />
        <Stack.Screen name="group/[id]" options={{ title: "Group" }} />
      </Stack>
      <SocketHost />
      <VoiceHost />
      <InAppBanner />
      <IncomingCallCard />
      <ImageViewer />
      <ProfileSheet />
      <FogDim />
      {Platform.OS !== "web" ? <NotificationRouter /> : null}
      <Toast />
    </ThemeProvider>
  );
}
