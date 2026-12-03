// Full-screen photo and GIF viewer, like Discord's: pinch to zoom, drag to look around when zoomed,
// double-tap to zoom in or out, swipe down (or tap ✕) to close. Built on React Native's own
// gesture responder, so it needs no extra native modules.

import * as Clipboard from "expo-clipboard";
import { Image } from "expo-image";
import { useEffect, useMemo, useRef, useState } from "react";
import { Animated, Linking, Modal, PanResponder, Pressable, StatusBar, Text, View, useWindowDimensions, type GestureResponderEvent } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { create } from "zustand";

import { gifFromUrl, isGifUrl } from "../lib/savedGifs";
import { toast } from "../lib/toast";
import { GifStar } from "./GifStar";
import { Icon } from "./ui";
import { pluginOn } from "../lib/fog";

interface ViewerStore {
  url: string | null;
  /** Width / height, when the thumbnail already knew it. */
  ratio?: number;
  open(url: string, ratio?: number): void;
  close(): void;
}

export const useImageViewer = create<ViewerStore>()((set) => ({
  url: null,
  open: (url, ratio) => set({ url, ratio }),
  close: () => set({ url: null, ratio: undefined }),
}));

const MAX_SCALE = 6;
const DOUBLE_TAP_SCALE = 2.5;

const dist = (e: GestureResponderEvent) => {
  const [a, b] = e.nativeEvent.touches;
  return Math.hypot(a.pageX - b.pageX, a.pageY - b.pageY);
};
const mid = (e: GestureResponderEvent) => {
  const [a, b] = e.nativeEvent.touches;
  return { x: (a.pageX + b.pageX) / 2, y: (a.pageY + b.pageY) / 2 };
};

export function ImageViewer() {
  const url = useImageViewer((s) => s.url);
  const knownRatio = useImageViewer((s) => s.ratio);
  const close = useImageViewer((s) => s.close);
  const { width: W, height: H } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [ratio, setRatio] = useState<number | undefined>(knownRatio);
  const [chrome, setChrome] = useState(true);

  useEffect(() => {
    setRatio(knownRatio);
    setChrome(true);
  }, [url, knownRatio]);

  // The picture's size when it fits the screen at 1×.
  const fit = useMemo(() => {
    const r = ratio ?? 1;
    const w = Math.min(W, H * r);
    return { w, h: w / r };
  }, [W, H, ratio]);

  const scale = useRef(new Animated.Value(1)).current;
  const tx = useRef(new Animated.Value(0)).current;
  const ty = useRef(new Animated.Value(0)).current;
  const dismiss = useRef(new Animated.Value(0)).current;
  // Plain copies of the animated values for the gesture maths.
  const cur = useRef({ s: 1, x: 0, y: 0 });
  const start = useRef({ s: 1, x: 0, y: 0, d: 0, mx: 0, my: 0, pinch: false, dismissing: false });
  const lastTap = useRef({ t: 0, x: 0, y: 0 });
  const moved = useRef(false);

  const apply = (s: number, x: number, y: number, animated = false) => {
    cur.current = { s, x, y };
    if (animated) {
      Animated.parallel([
        Animated.spring(scale, { toValue: s, useNativeDriver: true, bounciness: 0 }),
        Animated.spring(tx, { toValue: x, useNativeDriver: true, bounciness: 0 }),
        Animated.spring(ty, { toValue: y, useNativeDriver: true, bounciness: 0 }),
      ]).start();
    } else {
      scale.setValue(s);
      tx.setValue(x);
      ty.setValue(y);
    }
  };

  /** Keeps the zoomed picture covering the screen instead of drifting off it. */
  const clamp = (s: number, x: number, y: number) => {
    const maxX = Math.max(0, (fit.w * s - W) / 2);
    const maxY = Math.max(0, (fit.h * s - H) / 2);
    return { x: Math.min(maxX, Math.max(-maxX, x)), y: Math.min(maxY, Math.max(-maxY, y)) };
  };

  const reset = () => {
    apply(1, 0, 0, true);
    dismiss.setValue(0);
  };

  useEffect(() => {
    if (url) {
      cur.current = { s: 1, x: 0, y: 0 };
      scale.setValue(1);
      tx.setValue(0);
      ty.setValue(0);
      dismiss.setValue(0);
    }
  }, [url]); // eslint-disable-line react-hooks/exhaustive-deps

  const zoomAt = (px: number, py: number, s: number) => {
    // Zoom so the tapped point stays under the finger.
    const cx = px - W / 2, cy = py - H / 2;
    const k = s / cur.current.s;
    const nx = cx - (cx - cur.current.x) * k, ny = cy - (cy - cur.current.y) * k;
    const c = clamp(s, nx, ny);
    apply(s, c.x, c.y, true);
  };

  const responder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: (e) => {
          moved.current = false;
          const two = e.nativeEvent.touches.length >= 2;
          start.current = {
            s: cur.current.s, x: cur.current.x, y: cur.current.y,
            d: two ? dist(e) : 0, mx: two ? mid(e).x : e.nativeEvent.pageX, my: two ? mid(e).y : e.nativeEvent.pageY,
            pinch: two, dismissing: false,
          };
        },
        onPanResponderMove: (e, g) => {
          if (Math.abs(g.dx) > 4 || Math.abs(g.dy) > 4) moved.current = true;
          const touches = e.nativeEvent.touches.length;
          if (touches >= 2) {
            // A second finger landed mid-gesture: start the pinch from here.
            if (!start.current.pinch) {
              start.current = { ...start.current, s: cur.current.s, x: cur.current.x, y: cur.current.y, d: dist(e), mx: mid(e).x, my: mid(e).y, pinch: true };
              return;
            }
            const m = mid(e);
            const s = Math.min(MAX_SCALE, Math.max(0.8, start.current.s * (dist(e) / Math.max(1, start.current.d))));
            // Keep the point between the fingers under the fingers while zooming and moving.
            const cx = start.current.mx - W / 2, cy = start.current.my - H / 2;
            const k = s / start.current.s;
            const x = cx - (cx - start.current.x) * k + (m.x - start.current.mx);
            const y = cy - (cy - start.current.y) * k + (m.y - start.current.my);
            apply(s, x, y);
            return;
          }
          if (start.current.pinch) return; // lifting one finger after a pinch
          if (cur.current.s > 1.01) {
            const c = clamp(cur.current.s, start.current.x + g.dx, start.current.y + g.dy);
            apply(cur.current.s, c.x, c.y);
          } else if (Math.abs(g.dy) > Math.abs(g.dx)) {
            // Not zoomed: drag down (or up) to close.
            start.current.dismissing = true;
            ty.setValue(g.dy);
            dismiss.setValue(Math.min(1, Math.abs(g.dy) / 300));
          }
        },
        onPanResponderRelease: (e, g) => {
          if (start.current.dismissing) {
            if (Math.abs(g.dy) > 120 || Math.abs(g.vy) > 1.2) return close();
            Animated.spring(ty, { toValue: 0, useNativeDriver: true }).start();
            Animated.timing(dismiss, { toValue: 0, duration: 150, useNativeDriver: true }).start();
            return;
          }
          if (cur.current.s < 1) return reset();
          if (start.current.pinch) {
            const c = clamp(cur.current.s, cur.current.x, cur.current.y);
            apply(cur.current.s, c.x, c.y, true);
            return;
          }
          if (!moved.current) {
            const now = Date.now();
            const { pageX, pageY } = e.nativeEvent;
            if (now - lastTap.current.t < 280 && Math.hypot(pageX - lastTap.current.x, pageY - lastTap.current.y) < 40) {
              lastTap.current.t = 0;
              if (cur.current.s > 1.01) reset();
              else zoomAt(pageX, pageY, DOUBLE_TAP_SCALE);
            } else {
              lastTap.current = { t: now, x: pageX, y: pageY };
              // A single tap shows or hides the buttons (after making sure it wasn't a double tap).
              setTimeout(() => {
                if (lastTap.current.t === now) setChrome((v) => !v);
              }, 290);
            }
          }
        },
      }),
    [W, H, fit.w, fit.h] // eslint-disable-line react-hooks/exhaustive-deps
  );

  if (!url) return null;
  const bgOpacity = dismiss.interpolate({ inputRange: [0, 1], outputRange: [1, 0.2] });
  const canOpen = !url.startsWith("data:");

  return (
    <Modal visible transparent animationType={pluginOn("reduceMotion") ? "none" : "fade"} onRequestClose={close} statusBarTranslucent supportedOrientations={["portrait", "landscape"]}>
      <StatusBar barStyle="light-content" />
      <Animated.View style={{ position: "absolute", left: 0, top: 0, right: 0, bottom: 0, backgroundColor: "#000", opacity: bgOpacity }} />
      <View style={{ flex: 1 }} {...responder.panHandlers}>
        <Animated.View
          style={{
            position: "absolute",
            left: (W - fit.w) / 2,
            top: (H - fit.h) / 2,
            width: fit.w,
            height: fit.h,
            transform: [{ translateX: tx }, { translateY: ty }, { scale }],
          }}
        >
          <Image
            source={{ uri: url }}
            autoplay
            style={{ width: "100%", height: "100%" }}
            contentFit="contain"
            onLoad={(e) => !knownRatio && e.source.width && e.source.height && setRatio(e.source.width / e.source.height)}
            accessibilityLabel="Image, full screen. Pinch to zoom."
          />
        </Animated.View>
      </View>
      {chrome ? (
        <View
          pointerEvents="box-none"
          style={{ position: "absolute", left: 0, right: 0, top: 0, paddingTop: insets.top + 8, paddingHorizontal: 12, flexDirection: "row", justifyContent: "space-between" }}
        >
          <Pressable onPress={close} hitSlop={12} accessibilityLabel="Close" style={btn}>
            <Icon name="close" size={24} color="#fff" />
          </Pressable>
          {canOpen ? (
            <View style={{ flexDirection: "row", gap: 10 }}>
              {isGifUrl(url) ? <GifStar gif={gifFromUrl(url)} size={42} /> : null}
              <Pressable onPress={() => Clipboard.setStringAsync(url).then(() => toast("Copied link"))} hitSlop={8} accessibilityLabel="Copy link" style={btn}>
                <Icon name="link-outline" size={22} color="#fff" />
              </Pressable>
              <Pressable onPress={() => Linking.openURL(url).catch(() => {})} hitSlop={8} accessibilityLabel="Open in browser" style={btn}>
                <Icon name="open-outline" size={22} color="#fff" />
              </Pressable>
            </View>
          ) : null}
        </View>
      ) : null}
      {chrome ? (
        <Text style={{ position: "absolute", bottom: insets.bottom + 16, alignSelf: "center", color: "rgba(255,255,255,0.6)", fontSize: 12 }} pointerEvents="none">
          Pinch or double-tap to zoom · swipe down to close
        </Text>
      ) : null}
    </Modal>
  );
}

const btn = { width: 42, height: 42, borderRadius: 21, backgroundColor: "rgba(0,0,0,0.55)", alignItems: "center" as const, justifyContent: "center" as const };
