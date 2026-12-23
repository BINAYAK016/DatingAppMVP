import React from "react";
import { RTCView } from "react-native-webrtc";

export function CallVideo({
  stream,
  muted = false,
}: {
  stream: any;
  muted?: boolean;
}) {
  return (
    <RTCView
      streamURL={stream.toURL()}
      mirror={muted}
      objectFit="cover"
      style={{
        width: "100%",
        height: "100%",
        backgroundColor: "#211e28",
        borderRadius: 16,
      }}
    />
  );
}
