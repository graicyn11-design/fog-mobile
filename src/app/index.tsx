import { Redirect } from "expo-router";

import { useAuth } from "../lib/auth";

export default function Index() {
  const mode = useAuth((s) => s.mode);
  return <Redirect href={mode ? "/(tabs)" : "/welcome"} />;
}
