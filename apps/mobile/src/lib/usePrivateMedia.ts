import { notePortraitTime } from "./deckBudget";
import { useEffect, useState } from "react";
import { Platform } from "react-native";
import { apiHeaders, apiCredentials, checkSession } from "./auth";
import { useMediaSession } from "./store";

type Resource = {
  promise: Promise<string>;
  release: () => void;
  users: number;
};
function openMedia(url: string, token: string | null, video: boolean) {
  const controller = new AbortController();
  let objectUrl: string | undefined;
  let reader: FileReader | undefined;
  const promise = (async () => {
    const response = await fetch(url, {
      headers: apiHeaders(token),
      credentials: apiCredentials,
      signal: controller.signal,
    });
    checkSession(response, token);
    if (
      !response.ok ||
      !(response.headers.get("content-type") || "").startsWith(
        video ? "video/" : "image/",
      )
    )
      throw new Error("Media unavailable");
    const blob = await response.blob();
    if (controller.signal.aborted) throw new Error("Closed");
    if (Platform.OS === "web") return (objectUrl = URL.createObjectURL(blob));
    // Use the native blob reader instead of copying every byte through JS.
    return new Promise<string>((resolve, reject) => {
      reader = new FileReader();
      reader.onload = () => resolve(String(reader?.result));
      reader.onerror = reader.onabort = () =>
        reject(new Error("Photo unavailable"));
      reader.readAsDataURL(blob);
    });
  })();
  return {
    promise,
    users: 0,
    release: () => {
      controller.abort();
      if (reader?.readyState === 1) reader.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    },
  };
}
// Only simultaneously mounted portraits share a request. Allow the keyed
// under-card to become the front card in the same commit before releasing.
// No disk cache, no cross-session reuse and no sharing of snap/media URLs.
const portraits = new WeakMap<object, Map<string, Resource>>();
export function usePrivateMedia(
  id: string,
  attempt: number,
  thumbnail = false,
  portrait = false,
  video = false,
  card = false,
) {
  const session = useMediaSession();
  const key = `${session.sessionKey}:${id}:${attempt}:${thumbnail}:${video}:${portrait}:${card}`;
  const [result, setResult] = useState<{
    key: string;
    session: typeof session;
    uri: string | null;
  }>();
  useEffect(() => {
    let alive = true;
    const pool = portrait
      ? (portraits.get(session) ?? new Map<string, Resource>())
      : undefined;
    if (pool) portraits.set(session, pool);
    const began = Date.now();
    const item =
      pool?.get(key) ??
      openMedia(
        `${session.url}/v1/media/${id}${thumbnail ? "?thumbnail=1" : card ? "?size=card" : ""}`,
        session.token,
        video,
      );
    pool?.set(key, item);
    item.users++;
    const finish = (uri: string | null) => {
      if (alive) setResult({ key, session, uri });
    };
    item.promise.then(
      (uri) => {
        if (alive && portrait && !thumbnail)
          notePortraitTime(Date.now() - began);
        finish(uri);
      },
      () => {
        if (pool?.get(key) === item) pool.delete(key);
        finish(null);
      },
    );
    return () => {
      alive = false;
      if (--item.users) return;
      if (!pool) {
        item.release();
        return;
      }
      setTimeout(() => {
        if (item.users) return;
        if (pool.get(key) === item) pool.delete(key);
        item.release();
      }, 0);
    };
  }, [session, key, id, thumbnail, portrait, video, card]);
  const current = result?.session === session && result.key === key;
  return {
    key,
    uri: current ? result.uri : null,
    error: current && result.uri === null,
  };
}
