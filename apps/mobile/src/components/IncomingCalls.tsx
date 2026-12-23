import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { AppState, View } from "react-native";
import { useActions, useStore } from "../lib/store";
import { CallControls, Call } from "./CallControls";
import { IconButton } from "./ui";

type Launcher = {
  start: (peer: string, mode: "voice" | "video", name?: string) => void;
  busy: boolean;
};
const CallContext = createContext<Launcher | null>(null);

// The host outlives individual screens. Calls continue while navigating the app.
export function IncomingCalls({ children }: { children: React.ReactNode }) {
  const { sessionKey } = useActions();
  return <CallHost key={sessionKey}>{children}</CallHost>;
}

function CallHost({ children }: { children: React.ReactNode }) {
  const { token, request, toast } = useActions();
  const { data } = useStore();
  const latestCallNotice = data?.notifications.find(
    (n) => n.kind === "call",
  )?.id;
  const [call, setCall] = useState<Call | null>(null);
  const [busy, setBusy] = useState(false);
  const occupied = useRef(false);
  const generation = useRef(0);
  const done = useCallback(() => {
    occupied.current = false;
    setCall(null);
  }, []);
  useEffect(() => {
    const counter = generation;
    return () => {
      counter.current++;
    };
  }, []);
  const start = useCallback(
    (peer: string, mode: "voice" | "video", name?: string) => {
      if (!token || occupied.current) return;
      occupied.current = true;
      setBusy(true);
      const current = generation.current;
      void request<Call>("/calls", { peer, mode })
        .then((next) => {
          if (current === generation.current) setCall({ ...next, name });
        })
        .catch((error) => {
          if (current === generation.current) {
            occupied.current = false;
            toast(error.message || "Could not start the call.");
          }
        })
        .finally(() => {
          if (current === generation.current) setBusy(false);
        });
    },
    [token, request, toast],
  );
  useEffect(() => {
    if (!token || call) return;
    let live = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let pending = false;
    const poll = async () => {
      if (!live || pending) return;
      clearTimeout(timer);
      if (!occupied.current && AppState.currentState === "active") {
        pending = true;
        try {
          const result = await request<{ call: Call | null }>(
            "/calls/incoming",
          );
          if (live && !occupied.current && result.call) {
            occupied.current = true;
            setCall(result.call);
            return;
          }
        } catch {
          /* Retry after reconnect. */
        } finally {
          pending = false;
        }
      }
      if (live) timer = setTimeout(poll, 4000);
    };
    void poll();
    const listener = AppState.addEventListener("change", (state) => {
      if (state === "active") void poll();
      else clearTimeout(timer);
    });
    return () => {
      live = false;
      clearTimeout(timer);
      listener.remove();
    };
  }, [token, request, call, latestCallNotice]);
  const launcher = useMemo(
    () => ({ start, busy: busy || !!call }),
    [start, busy, call],
  );
  return (
    <CallContext.Provider value={launcher}>
      {children}
      {token && call && (
        <CallControls key={call.id} initialCall={call} onDone={done} />
      )}
    </CallContext.Provider>
  );
}

export function CallButtons({ peer, name }: { peer: string; name?: string }) {
  const launcher = useContext(CallContext);
  if (!launcher) return null;
  return (
    <View style={{ flexDirection: "row" }}>
      <IconButton
        name="call-outline"
        label="Start voice call"
        disabled={launcher.busy}
        onPress={() => launcher.start(peer, "voice", name)}
      />
      <IconButton
        name="videocam-outline"
        label="Start video call"
        disabled={launcher.busy}
        onPress={() => launcher.start(peer, "video", name)}
      />
    </View>
  );
}
