import { useSyncExternalStore } from "react";
// Session-local only. Never signal story viewing to another account.
const seen = new Set<string>();
const listeners = new Set<() => void>();
const snapshot = () => seen.size;
function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}
export function rememberStory(session: number, id: string) {
  const key = session + ":" + id;
  if (seen.has(key)) return;
  if (seen.size >= 500) seen.clear();
  seen.add(key);
  listeners.forEach((fn) => fn());
}
export function useStoryViews(session: number) {
  useSyncExternalStore(subscribe, snapshot, snapshot);
  return (id: string) => seen.has(session + ":" + id);
}
