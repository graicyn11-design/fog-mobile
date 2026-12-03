// Fog Client's Extra Dim: a see-through black layer over the whole app.

import { View } from "react-native";

import { useFog } from "../lib/fog";

export function FogDim() {
  const on = useFog((s) => !!s.enabled.dim);
  const brightness = useFog((s) => Number(s.options.dim?.brightness ?? 75));
  if (!on) return null;
  return <View pointerEvents="none" style={{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0, backgroundColor: "#000", opacity: Math.max(0, Math.min(0.75, 1 - brightness / 100)), zIndex: 100 }} />;
}
