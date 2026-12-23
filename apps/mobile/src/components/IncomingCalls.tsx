import React, { useCallback, useEffect, useState } from "react";
import { AppState } from "react-native";
import { useActions } from "../lib/store";
import { CallControls, Call } from "./CallControls";

// Mounted above navigation so a call can arrive on any signed-in screen.
// Background delivery uses a generic push; answering requires opening the app.
export function IncomingCalls() {
  const { token, request } = useActions();
  const [incoming, setIncoming] = useState<Call | null>(null);
  const done = useCallback(() => setIncoming(null), []);
  useEffect(() => {
    if (!token) return;
    if (incoming) return;
    let live = true;
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      if (AppState.currentState === "active") {
        try {
          const result = await request<{ call: Call | null }>(
            "/calls/incoming",
          );
          if (live && result.call) {
            setIncoming(result.call);
            return;
          }
        } catch {
          /* Retry when connected. */
        }
      }
      if (live) timer = setTimeout(poll, 4000);
    };
    void poll();
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [token, request, incoming]);
  return token && incoming ? (
    <CallControls
      key={incoming.id}
      peer={incoming.peer}
      incomingCall={incoming}
      onDone={done}
    />
  ) : null;
}
