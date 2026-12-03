// Keeps Flackle's page loaded in a tiny, invisible web view while signed in, so its own socket
// can carry the app's live traffic (see lib/flackle/pageSocket.ts). If the system stops the page's
// process (common while you're in another app), it is reloaded instead of taking the app down.

import { useEffect, useRef, useState } from "react";
import { Platform, View } from "react-native";
import WebView, { type WebViewMessageEvent } from "react-native-webview";

import { ORIGIN } from "../lib/flackle/endpoints";
import { SOCKET_BRIDGE, useSocketHost } from "../lib/flackle/pageSocket";

const ONLY_FLACKLE = `if (/(^|\\.)flackle\\.com$/.test(location.hostname)) {${SOCKET_BRIDGE}}; true;`;

export function SocketHost() {
  const active = useSocketHost((s) => s.active);
  const reloadKey = useSocketHost((s) => s.reloadKey);
  const command = useSocketHost((s) => s.command);
  const [crashes, setCrashes] = useState(0);
  // react-native-webview types it as a plain function component, so React 19's types don't list
  // `ref`; it is still forwarded at runtime. Typed to the one method used.
  const web = useRef<{ injectJavaScript(js: string): void }>(null);

  useEffect(() => {
    if (command) web.current?.injectJavaScript(command.js);
  }, [command]);

  if (!active || Platform.OS === "web") return null;

  const onMessage = (e: WebViewMessageEvent) => {
    try {
      const m = JSON.parse(e.nativeEvent.data);
      if (m?.appSocket === 1) active.onBridge(m.type, m.data);
    } catch {}
  };

  const recover = () => {
    active.onBridge("gone", {});
    setCrashes((n) => n + 1);
  };

  return (
    <View pointerEvents="none" style={{ position: "absolute", width: 2, height: 2, left: 0, top: 0, opacity: 0.01 }}>
      <WebView
        key={`${reloadKey}-${crashes}`}
        {...({ ref: web } as object)}
        source={{ uri: ORIGIN + "/" }}
        injectedJavaScriptBeforeContentLoaded={ONLY_FLACKLE}
        injectedJavaScriptBeforeContentLoadedForMainFrameOnly
        onMessage={onMessage}
        onRenderProcessGone={recover}
        onContentProcessDidTerminate={recover}
        sharedCookiesEnabled
        thirdPartyCookiesEnabled
        domStorageEnabled
        javaScriptEnabled
        mediaPlaybackRequiresUserAction
        setSupportMultipleWindows={false}
        style={{ flex: 1 }}
      />
    </View>
  );
}
