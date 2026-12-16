import React, { useMemo } from "react";
import { WebView } from "react-native-webview";
export function PixelCanvas({
  html,
  receive,
}: {
  html: string;
  receive: (data: string) => void;
}) {
  const source = useMemo(() => ({ html }), [html]);
  return (
    <WebView
      style={{ flex: 1, backgroundColor: "#141116" }}
      source={source}
      originWhitelist={["*"]}
      allowFileAccess={false}
      domStorageEnabled={false}
      javaScriptCanOpenWindowsAutomatically={false}
      onShouldStartLoadWithRequest={(r) =>
        r.url === "about:blank" || r.url.startsWith("data:text/html")
      }
      onMessage={(e) => receive(e.nativeEvent.data)}
    />
  );
}
