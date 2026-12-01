import { useCallback, useEffect, useState } from "react";
import { useStore } from "./store";
import { BillingStatus } from "./pricing";
import { listenForResume } from "./lifecycle";

export function useBilling() {
  const { request, sessionKey, token } = useStore();
  const [attempt, setAttempt] = useState(0);
  const [snapshot, setSnapshot] = useState<{
    session: number;
    attempt: number;
    data: BillingStatus | null;
    error: string;
  } | null>(null);
  const reload = useCallback(() => setAttempt((n) => n + 1), []);
  useEffect(() => {
    if (!token) return;
    let active = true;
    request<BillingStatus>("/billing")
      .then((data) => {
        if (active)
          setSnapshot({ session: sessionKey, attempt, data, error: "" });
      })
      .catch((e: unknown) => {
        if (active)
          setSnapshot({
            session: sessionKey,
            attempt,
            data: null,
            error:
              e instanceof Error ? e.message : "Your plans could not load.",
          });
      });
    const stop = listenForResume(reload);
    return () => {
      active = false;
      stop();
    };
  }, [request, token, sessionKey, attempt, reload]);
  const current = snapshot?.session === sessionKey ? snapshot : null;
  return {
    data: token ? current?.data || null : null,
    error: current?.error || "",
    loading: !!token && (!current || current.attempt !== attempt),
    reload,
  };
}
