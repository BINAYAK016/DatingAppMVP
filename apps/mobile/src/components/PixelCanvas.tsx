import React, { useEffect, useRef } from "react";
export type CanvasProps = { html: string; receive: (data: string) => void };
export function PixelCanvas({ html, receive }: CanvasProps) {
  const frame = useRef<HTMLIFrameElement>(null);
  useEffect(() => {
    const read = (e: MessageEvent) => {
      if (
        e.source === frame.current?.contentWindow &&
        typeof e.data === "string"
      )
        receive(e.data);
    };
    window.addEventListener("message", read);
    return () => window.removeEventListener("message", read);
  }, [receive]);
  return (
    <iframe
      ref={frame}
      style={{ border: 0, flex: 1, minHeight: 0 }}
      title="Photo editor"
      sandbox="allow-scripts"
      srcDoc={html}
    />
  );
}
