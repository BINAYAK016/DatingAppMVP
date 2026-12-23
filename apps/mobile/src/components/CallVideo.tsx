import React, { useEffect, useRef } from "react";

export function CallVideo({
  stream,
  muted = false,
}: {
  stream: any;
  muted?: boolean;
}) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.srcObject = stream;
    return () => {
      el.srcObject = null;
    };
  }, [stream]);
  return (
    <video
      ref={ref}
      autoPlay
      playsInline
      muted={muted}
      style={{
        width: "100%",
        height: "100%",
        objectFit: "cover",
        background: "#211e28",
        borderRadius: 16,
      }}
    />
  );
}
