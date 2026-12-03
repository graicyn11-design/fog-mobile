// How much of a view the keyboard covers, so the composer can sit right on top of it.
// Measures the view on screen instead of guessing header heights, so it works the same in a
// full-screen chat, in the tablet split view, and with Android's edge-to-edge layout.

import { useEffect, useState, type RefObject } from "react";
import { Keyboard, LayoutAnimation, Platform, type HostInstance, type KeyboardEvent } from "react-native";

export function useKeyboardInset(ref: RefObject<HostInstance | null>) {
  const [inset, setInset] = useState(0);

  useEffect(() => {
    const animate = (e: KeyboardEvent) => {
      if (Platform.OS === "ios" && e.duration) {
        LayoutAnimation.configureNext({ duration: e.duration, update: { type: LayoutAnimation.Types.keyboard } });
      }
    };
    const onChange = (e: KeyboardEvent) => {
      const top = e.endCoordinates.screenY;
      const view = ref.current;
      if (!view) return;
      view.measureInWindow((_x, y, _w, h) => {
        animate(e);
        setInset(Math.max(0, Math.round(y + h - top)));
      });
    };
    const onHide = (e: KeyboardEvent) => {
      animate(e);
      setInset(0);
    };
    const subs =
      Platform.OS === "ios"
        ? [Keyboard.addListener("keyboardWillChangeFrame", onChange), Keyboard.addListener("keyboardWillHide", onHide)]
        : [Keyboard.addListener("keyboardDidShow", onChange), Keyboard.addListener("keyboardDidHide", onHide)];
    return () => subs.forEach((s) => s.remove());
  }, [ref]);

  return inset;
}
