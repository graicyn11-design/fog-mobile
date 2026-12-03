import { Redirect, useRouter } from "expo-router";
import { useEffect } from "react";
import { Platform, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AppIcon, Button } from "../components/ui";
import { useAuth } from "../lib/auth";
import { useTheme } from "../lib/theme/useTheme";

export default function Welcome() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const mode = useAuth((s) => s.mode);
  const startDemo = useAuth((s) => s.startDemo);
  const resumeSignIn = useAuth((s) => s.resumeSignIn);

  // Pick up a sign-in that the phone interrupted.
  useEffect(() => {
    if (resumeSignIn && !mode && Platform.OS !== "web") {
      useAuth.setState({ resumeSignIn: false });
      const id = setTimeout(() => router.push("/sign-in"), 50);
      return () => clearTimeout(id);
    }
  }, [resumeSignIn, mode, router]);

  if (mode) return <Redirect href="/(tabs)" />;

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: t.c.bg }}
      contentContainerStyle={{
        flexGrow: 1, justifyContent: "center", alignItems: "center",
        paddingTop: insets.top + t.s(32), paddingBottom: insets.bottom + t.s(32), paddingHorizontal: t.s(28),
      }}
    >
      <View style={{ width: "100%", maxWidth: 420, gap: t.s(14) }}>
        <View style={{ alignItems: "center", gap: t.s(18), marginBottom: t.s(18) }}>
          <AppIcon size={88} />
          <View style={{ alignItems: "center", gap: t.s(6) }}>
            <Text style={{ color: t.c.text, fontSize: t.f(34), fontWeight: "800", letterSpacing: -0.5 }}>Flackle</Text>
            <Text style={{ color: t.c.textMuted, fontSize: t.f(16), textAlign: "center", lineHeight: t.f(23) }}>
              Your servers, friends and voice chats, on the go.
            </Text>
          </View>
        </View>
        <Button
          title="Sign in"
          icon="log-in-outline"
          onPress={() => router.push("/sign-in")}
          disabled={Platform.OS === "web"}
        />
        <Button title="Try the demo" kind="secondary" icon="sparkles-outline" onPress={() => startDemo().then(() => router.replace("/(tabs)"))} />
        <Text style={{ color: t.c.textFaint, fontSize: t.f(12.5), textAlign: "center", lineHeight: t.f(18), marginTop: t.s(10) }}>
          {Platform.OS === "web"
            ? "Signing in needs the phone app. The demo works here."
            : "You sign in on flackle.com. The app never stores your password, only your session, kept in this phone's secure storage."}
        </Text>
      </View>
    </ScrollView>
  );
}
