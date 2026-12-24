import { watchLive } from "../../lib/live";
import { mergeHead } from "../../lib/chatPage";
import { NearbyControl } from "../../components/NearbyControl";
import { CallButtons } from "../../components/IncomingCalls";
import * as Clipboard from "expo-clipboard";
import { ChatMedia } from "../../components/ChatMedia";
import { VoiceNote } from "../../components/VoiceNote";
import { pickMedia, releasePickedMedia } from "../../lib/media";
import type { ImagePickerAsset } from "expo-image-picker";
import { BrandMark } from "../../components/WelcomeBrand";
import { useAppearance } from "../../components/AppearanceProvider";
import { useTheme, themedStyles } from "../../theme";
import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  AppState,
  FlatList,
  KeyboardAvoidingView,
  Modal,
  StatusBar,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  StyleSheet,
  View,
  ViewToken,
} from "react-native";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { ConversationItem } from "../../components/ConversationItem";
import { StoryPlayer } from "../../components/StoryPlayer";
import { ConversationLayout } from "../../components/ConversationLayout";
import { useConversationStore } from "../../lib/store";
import { useReducedMotion } from "../../lib/useReducedMotion";
import { consumeGameConversation } from "../../lib/gameChatBridge";
import {
  Avatar,
  Button,
  Empty,
  BottomSheet,
  IconButton,
  Icon,
  PrivateImage,
  Skeleton,
} from "../../components/ui";
export default function Chat() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const st = useConversationStore();
  return (
    <ConversationLayout target={id}>
      <ChatScreen key={`${id}:${st.sessionKey}`} id={id} />
    </ConversationLayout>
  );
}
function ChatScreen({ id }: { id: string }) {
  const { t } = useAppearance();
  const { C, s } = useTheme();
  const styles = useStyles();

  const st = useConversationStore();
  const reducedMotion = useReducedMotion();
  const { request } = st;
  const [memories, setMemories] = useState(false);
  const [chat, setChat] = useState<any>(null),
    [error, setError] = useState(""),
    [body, setBody] = useState(""),
    [busy, setBusy] = useState(false),
    [snap, setSnap] = useState<any>(null),
    [media, setMedia] = useState<"camera" | ImagePickerAsset | null>(null);
  const [voice, setVoice] = useState(false),
    [editing, setEditing] = useState<any>(null),
    [editBody, setEditBody] = useState("");
  const [search, setSearch] = useState<string | null>(null),
    [found, setFound] = useState(0);
  const [newItems, setNewItems] = useState(false),
    [boundary, setBoundary] = useState("");
  const latest = useRef(""),
    [failed, setFailed] = useState(false);
  const [replay, setReplay] = useState<{
    id: string;
    token: string;
    until: number;
  } | null>(null);
  const [remaining, setRemaining] = useState<number | null>(null);
  const displayed = useRef("");
  const [history, setHistory] = useState<any[]>([]);
  const [more, setMore] = useState(true);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const tools = !!st.data?.features?.conversationTools;
  const receiptEnabled = !!st.data?.features?.messageReceipts;
  const receiptScope = receiptEnabled ? ("chat" as const) : undefined;
  const liveEnabled = st.live;
  const cursor = useRef<string | null>(null),
    typingAt = useRef(0);
  const [reply, setReply] = useState<{ id: string; body: string } | null>(null);
  const [reaction, setReaction] = useState<{
    id: string;
    recipient_reaction?: string;
    sender: string;
    body: string;
    created_at: string;
    post_id?: string;
    canEdit?: boolean;
  } | null>(null);
  const [outgoing, setOutgoing] = useState<{ text: string; id: string } | null>(
    null,
  );
  const bodyRef = useRef(body);
  useEffect(() => {
    bodyRef.current = body;
  }, [body]);
  const account = st.data?.me.id;
  const composerRef = useRef<TextInput>(null);
  const conversationScroll = useRef<FlatList<any>>(null);
  const accessGeneration = useRef(0);
  const mounted = useRef(true),
    focused = useRef(false);
  const followNewest = useRef(true);
  const userScrolling = useRef(false);
  const [followSentId, setFollowSentId] = useState<string | null>(null);
  const sentFollow = useRef<{
    id: string;
    generation: number;
    ready: boolean;
  } | null>(null);
  const cancelSentFollow = useCallback(() => {
    sentFollow.current = null;
    if (mounted.current) setFollowSentId(null);
  }, []);
  const [sentViewability] = useState(() => ({
    viewAreaCoveragePercentThreshold: 1,
  }));
  const visibleMessageIds = useRef(new Set<string>());
  const ackVisible = useRef<() => void>(() => {});
  const trackVisibleSent = useCallback(
    ({ viewableItems }: { viewableItems: ViewToken<any>[] }) => {
      visibleMessageIds.current = new Set(
        viewableItems.filter((v) => v.isViewable).map((v) => v.item.id),
      );
      ackVisible.current();
      const intent = sentFollow.current;
      if (
        mounted.current &&
        focused.current &&
        intent?.ready &&
        intent.generation === accessGeneration.current &&
        viewableItems.some(
          (item) => item.isViewable && item.item.id === intent.id,
        )
      ) {
        followNewest.current = true;
        cancelSentFollow();
      }
    },
    [cancelSentFollow],
  );
  const followEnd = useCallback(() => {
    const generation = accessGeneration.current;
    if (
      (!sentFollow.current?.ready && !followNewest.current) ||
      userScrolling.current
    )
      return;
    requestAnimationFrame(() => {
      // Wait for the committed list and its anchor/layout work. Content growth
      // is allowed to change ordinary follow state, but cannot cancel a send.
      requestAnimationFrame(() => {
        if (
          !mounted.current ||
          !focused.current ||
          AppState.currentState !== "active" ||
          generation !== accessGeneration.current ||
          userScrolling.current
        )
          return;
        const explicit =
          sentFollow.current?.ready &&
          sentFollow.current.generation === generation;
        if (!explicit && !followNewest.current) return;
        conversationScroll.current?.scrollToEnd({ animated: false });
        // Keep the explicit intent through virtualized cell measurement. The
        // viewability callback clears it only when the actual sent row appears.
      });
    });
  }, []);
  const trackScroll = (nativeEvent: {
    contentSize: { height: number };
    layoutMeasurement: { height: number };
    contentOffset: { y: number };
  }) => {
    if (sentFollow.current?.ready) return;
    followNewest.current =
      nativeEvent.contentSize.height -
        nativeEvent.layoutMeasurement.height -
        nativeEvent.contentOffset.y <
      100;
    if (followNewest.current) setNewItems(false);
  };
  const pending = useRef<{ text: string; id: string; replyTo?: string } | null>(
    null,
  );
  const head = useRef<{ pageToken: string; timeline: any[] } | null>(null);
  const loadSequence = useRef(0);
  const loadFailures = useRef(0);
  const initialLoad = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const invalidateAccess = useCallback(
    (e: any) => {
      if (
        ![401, 403, 404].includes(e.status) &&
        e.name !== "SessionChangedError"
      )
        return;
      accessGeneration.current++;
      cancelSentFollow();
      head.current = null;
      cursor.current = null;
      setReply(null);
      setReaction(null);
      setOutgoing(null);
      setMemories(false);
      setChat(null);
      setHistory([]);
      setSnap(null);
      setBody("");
      pending.current = null;
      setMedia(null);
      setVoice(false);
      setEditing(null);
      setReplay(null);
      setSearch(null);
    },
    [cancelSentFollow],
  );
  const load = useCallback(async () => {
    const sequence = ++loadSequence.current;
    const generation = accessGeneration.current;
    try {
      const base = head.current;
      let next = await request(
        `/chat/${id}` +
          (base?.pageToken
            ? "?since=" + encodeURIComponent(base.pageToken)
            : ""),
        undefined,
        "GET",
        receiptScope,
      );
      if (next.order) {
        const timeline =
          base && mergeHead(base.timeline, next.timeline, next.order);
        if (timeline) next = { ...next, timeline };
        else
          next = await request(`/chat/${id}`, undefined, "GET", receiptScope);
      }
      if (
        !mounted.current ||
        sequence !== loadSequence.current ||
        generation !== accessGeneration.current
      )
        return false;
      if (initialLoad.current) {
        setBoundary(next.timeline.find((m: any) => m.unread)?.id || "");
        initialLoad.current = false;
        const newest = next.timeline.at(-1);
        if (newest) {
          // Like an explicit Send, initial entry must survive estimated cell
          // heights and layout scroll events until its target is visible.
          sentFollow.current = {
            id: newest.id,
            generation,
            ready: false,
          };
          setFollowSentId(newest.id);
        }
      }
      const last = next.timeline.at(-1);
      if (
        last &&
        latest.current &&
        last.id !== latest.current &&
        last.sender !== account &&
        !followNewest.current
      )
        setNewItems(true);
      latest.current = last?.id || "";
      head.current = next.pageToken ? next : null;
      cursor.current = next.cursor ?? null;
      setChat(next);
      setError("");
      loadFailures.current = 0;
      return true;
    } catch (e: any) {
      if (
        !mounted.current ||
        sequence !== loadSequence.current ||
        generation !== accessGeneration.current
      )
        return false;
      loadFailures.current++;
      setError(e.message);
      invalidateAccess(e);
      return false;
    }
  }, [id, request, invalidateAccess, account, receiptScope]);
  useEffect(() => {
    if (!chat?.typing) return;
    const timeout = setTimeout(
      () =>
        setChat((current: any) =>
          current === chat ? { ...current, typing: false } : current,
        ),
      4500,
    );
    return () => clearTimeout(timeout);
  }, [chat]);
  useEffect(() => {
    const intent = sentFollow.current;
    if (
      !intent ||
      intent.id !== followSentId ||
      intent.generation !== accessGeneration.current ||
      !chat?.timeline.some((item: any) => item.id === intent.id)
    )
      return;
    intent.ready = true;
    followEnd();
  }, [chat, followSentId, followEnd]);
  useFocusEffect(
    useCallback(() => {
      focused.current = true;
      if (account) {
        const starter = consumeGameConversation(account, id, st.url);
        if (starter && !bodyRef.current.trim()) setBody(starter);
      }
      let alive = true,
        generation = 0;
      let timer: ReturnType<typeof setTimeout>;
      let lastSnapshot = 0;
      let connected = false;
      let queued: ReturnType<typeof setTimeout> | undefined;
      const poll = async (current: number, dirty = true) => {
        if (!alive || current !== generation) return;
        if (AppState.currentState === "active") {
          // A quiet timeout only needs another watch. Periodic snapshots still
          // reconcile receipts, expiries, other workers and shared-post visibility.
          const snapshot = dirty || Date.now() - lastSnapshot >= 24000;
          const ok = !snapshot || (await load());
          if (snapshot && ok) lastSnapshot = Date.now();
          if (
            ok &&
            alive &&
            current === generation &&
            cursor.current &&
            tools
          ) {
            if (connected) {
              timer = setTimeout(() => void poll(current, true), 24000);
              return;
            }
            try {
              const watched = cursor.current;
              const update = await request<{
                changed: boolean;
                typing?: boolean;
              }>(
                `/chat/${id}/updates?cursor=${encodeURIComponent(cursor.current)}`,
              );
              if (
                alive &&
                current === generation &&
                watched === cursor.current &&
                update?.changed === false &&
                typeof update.typing === "boolean"
              ) {
                setChat((prev: any) =>
                  prev && (update.typing || prev.typing)
                    ? { ...prev, typing: update.typing }
                    : prev,
                );
              }
              if (alive && current === generation)
                timer = setTimeout(
                  () =>
                    void poll(
                      current,
                      update?.changed !== false && watched === cursor.current,
                    ),
                  180,
                );
              return;
            } catch (e: any) {
              if (alive && current === generation) invalidateAccess(e);
            }
          }
        }
        if (alive && current === generation)
          timer = setTimeout(
            () => void poll(current),
            Math.min(30000, 3000 * 2 ** Math.min(loadFailures.current, 3)),
          );
      };
      const close =
        liveEnabled && tools
          ? watchLive(
              st.url,
              request,
              id,
              (signal) => {
                connected = true;
                if (!alive || !signal.cursor) return;
                if (cursor.current === signal.cursor) {
                  setChat((prev: any) =>
                    prev && !!prev.typing !== !!signal.typing
                      ? { ...prev, typing: !!signal.typing }
                      : prev,
                  );
                  return;
                }
                if (!cursor.current || queued) return;
                queued = setTimeout(() => {
                  queued = undefined;
                  if (!alive || AppState.currentState !== "active") return;
                  clearTimeout(timer);
                  void poll(++generation);
                }, 80);
              },
              (status) => {
                connected = false;
                if (!alive || AppState.currentState !== "active") return;
                if (status === 401 || status === 403)
                  invalidateAccess({ status });
                clearTimeout(timer);
                void poll(++generation);
              },
            )
          : undefined;
      timer = setTimeout(() => void poll(generation), 0);
      const listener = AppState.addEventListener("change", (state) => {
        if (state === "active") {
          clearTimeout(timer);
          void poll(++generation);
        } else {
          generation++;
          clearTimeout(timer);
        }
      });
      return () => {
        focused.current = false;
        setReplay(null);
        setMedia(null);
        setVoice(false);
        cancelSentFollow();
        alive = false;
        generation++;
        clearTimeout(timer);
        listener.remove();
        close?.();
        clearTimeout(queued);
      };
    }, [
      load,
      liveEnabled,
      account,
      id,
      st.url,
      cancelSentFollow,
      tools,
      request,
      invalidateAccess,
    ]),
  );
  const close = useCallback(async () => {
    if (snap) {
      const old = snap;
      setSnap(null);
      setRemaining(null);
      const closed = await request(`/snaps/${old.id}/close`, {
        viewingId: old.viewingId,
      }).catch(() => null);
      if (
        closed?.replayUntil &&
        old.replayToken &&
        focused.current &&
        AppState.currentState === "active"
      )
        setReplay({
          id: old.id,
          token: old.replayToken,
          until: Date.parse(closed.replayUntil),
        });
      void load();
    }
  }, [snap, request, load]);
  useEffect(() => {
    if (!snap) return;
    const t = setTimeout(
      () => void close(),
      Math.max(0, new Date(snap.viewUntil).getTime() - Date.now()),
    );
    const listener = AppState.addEventListener("change", (state) => {
      if (state !== "active") void close();
    });
    return () => {
      clearTimeout(t);
      listener.remove();
    };
  }, [snap, close]);
  const ready = useCallback(
    (ok = true) => {
      if (!ok || !snap || displayed.current === snap.viewingId) return;
      displayed.current = snap.viewingId;
      const until = Math.min(
        Date.parse(snap.viewUntil),
        Date.now() + snap.seconds * 1000,
      );
      setSnap((v: any) =>
        v?.viewingId === snap.viewingId
          ? { ...v, viewUntil: until, started: true }
          : v,
      );
      void request(`/snaps/${snap.id}/start`, {
        viewingId: snap.viewingId,
      }).catch(() =>
        setSnap((v: any) => (v?.viewingId === snap.viewingId ? null : v)),
      );
    },
    [snap, request],
  );
  useEffect(() => {
    if (!snap?.started) return;
    const tick = () =>
      setRemaining(
        Math.max(0, Math.ceil((snap.viewUntil - Date.now()) / 1000)),
      );
    tick();
    const timer = setInterval(tick, 250);
    return () => clearInterval(timer);
  }, [snap]);
  useEffect(() => {
    if (!replay) return;
    const timer = setTimeout(
      () => setReplay(null),
      Math.max(0, replay.until - Date.now()),
    );
    const listener = AppState.addEventListener("change", (state) => {
      if (state !== "active") setReplay(null);
    });
    return () => {
      clearTimeout(timer);
      listener.remove();
    };
  }, [replay]);
  const gallery = async () => {
    const generation = accessGeneration.current;
    try {
      const result = await pickMedia(
        { mediaTypes: ["images", "videos"], quality: 1, videoMaxDuration: 30 },
        false,
      );
      if (result.canceled) return;
      if (mounted.current && generation === accessGeneration.current)
        setMedia(result.assets[0]);
      else releasePickedMedia(result.assets[0]);
    } catch (e: any) {
      st.toast(e.message);
    }
  };
  const send = async () => {
    if (busy || !body.trim()) return;
    const generation = accessGeneration.current;
    setFailed(false);
    setBusy(true);
    const message = body.trim();
    if (
      !pending.current ||
      pending.current.text !== message ||
      pending.current.replyTo !== reply?.id
    )
      pending.current = {
        text: message,
        replyTo: reply?.id,
        id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
      };
    setOutgoing(pending.current);
    try {
      const sent = await request<{ id: string }>(`/chat/${id}`, {
        body: message,
        clientId: pending.current.id,
        replyTo: pending.current.replyTo,
      });
      if (!mounted.current || generation !== accessGeneration.current) return;
      pending.current = null;
      setReply((current) => (current === reply ? null : current));
      setBody((current) => (current.trim() === message ? "" : current));
      followNewest.current = true;
      sentFollow.current = { id: sent.id, generation, ready: false };
      setFollowSentId(sent.id);
      await load();
    } catch (e: any) {
      if (mounted.current && generation === accessGeneration.current) {
        const revoked =
          [401, 403, 404].includes(e.status) ||
          e.name === "SessionChangedError";
        if (revoked) invalidateAccess(e);
        else setFailed(true);
        st.toast(
          revoked ? e.message : e.message + " Your draft is still here.",
        );
      }
    } finally {
      if (mounted.current) {
        setBusy(false);
        setOutgoing(null);
      }
    }
  };
  const [options, setOptions] = useState(false);
  const timeline = React.useMemo(
    () =>
      chat
        ? [
            ...new Map(
              [...history, ...(chat?.timeline || [])].map((item: any) => [
                item.id,
                item,
              ]),
            ).values(),
          ].sort(
            (a: any, b: any) =>
              a.created_at.localeCompare(b.created_at) ||
              a.id.localeCompare(b.id),
          )
        : [],
    [chat, history],
  );
  const receiptFlight = useRef(false);
  const acknowledgedDelivery = useRef(new Set<string>());
  const acknowledgedSeen = useRef(new Set<string>());
  useEffect(() => {
    const acknowledge = () => {
      if (
        !receiptEnabled ||
        !focused.current ||
        !mounted.current ||
        AppState.currentState !== "active" ||
        receiptFlight.current
      )
        return;
      const incoming = timeline.filter(
        (m) => m.type === "message" && m.sender !== account && !m.unsent_at,
      );
      const delivered = incoming
        .filter(
          (m) => !m.delivered_at && !acknowledgedDelivery.current.has(m.id),
        )
        .slice(0, 100)
        .map((m) => m.id);
      const seen = incoming
        .filter(
          (m) =>
            m.unread &&
            visibleMessageIds.current.has(m.id) &&
            !acknowledgedSeen.current.has(m.id),
        )
        .slice(0, 100)
        .map((m) => m.id);
      if (!delivered.length && !seen.length) return;
      receiptFlight.current = true;
      const generation = accessGeneration.current;
      let completed = false;
      void request("/chat/" + id + "/receipt", { delivered, seen })
        .then(() => {
          if (generation !== accessGeneration.current || !mounted.current)
            return;
          delivered.forEach((key) => acknowledgedDelivery.current.add(key));
          seen.forEach((key) => {
            acknowledgedDelivery.current.add(key);
            acknowledgedSeen.current.add(key);
          });
          completed = true;
        })
        .catch(invalidateAccess)
        .finally(() => {
          receiptFlight.current = false;
          if (completed) ackVisible.current();
        });
    };
    ackVisible.current = acknowledge;
    acknowledge();
    return () => {
      ackVisible.current = () => {};
    };
  }, [timeline, receiptEnabled, id, account, request, invalidateAccess]);

  const historyRef = useRef(history);
  useEffect(() => {
    historyRef.current = history;
  }, [history]);
  useEffect(() => {
    if (!receiptEnabled || !chat?.cursor || !historyRef.current.length) return;
    let alive = true;
    const generation = accessGeneration.current;
    const ids = historyRef.current
      .filter((m) => m.type === "message")
      .map((m) => m.id);
    if (!ids.length) return;
    const refreshHistory = async () => {
      const current = new Map<string, any>();
      for (let i = 0; i < ids.length; i += 100) {
        const values = await request<any[]>("/chat/" + id + "/message-status", {
          ids: ids.slice(i, i + 100),
        });
        if (
          !alive ||
          generation !== accessGeneration.current ||
          !mounted.current
        )
          return;
        for (const row of values) current.set(row.id, row);
      }
      const checked = new Set(ids);
      setHistory((old) =>
        old.flatMap((m) =>
          !checked.has(m.id)
            ? [m]
            : current.has(m.id)
              ? [{ ...m, ...current.get(m.id) }]
              : [],
        ),
      );
    };
    void refreshHistory().catch(invalidateAccess);
    return () => {
      alive = false;
    };
  }, [receiptEnabled, chat?.cursor, id, request, invalidateAccess]);
  const matches = search?.trim()
    ? timeline.filter(
        (m) =>
          m.type === "message" &&
          m.body
            ?.toLocaleLowerCase()
            .includes(search.trim().toLocaleLowerCase()),
      )
    : [];
  const seekAttempts = useRef(0);
  const jump = (messageId: string) => {
    seekAttempts.current = 0;
    const index = timeline.findIndex((m) => m.id === messageId);
    if (index < 0) {
      void earlier(messageId);
      return;
    }
    cancelSentFollow();
    followNewest.current = false;
    conversationScroll.current?.scrollToIndex({
      index,
      viewPosition: 0.45,
      animated: false,
    });
  };
  const [destination, setDestination] = useState("");
  const earlier = async (messageId?: string) => {
    if (loadingHistory) return;
    const generation = accessGeneration.current;
    setLoadingHistory(true);
    cancelSentFollow();
    followNewest.current = false;
    try {
      let first = timeline[0],
        hasMore = more && chat.hasMore;
      while (first && hasMore) {
        const result = await request(
          `/chat/${id}?before=${encodeURIComponent(first.created_at)}&beforeId=${first.id}`,
          undefined,
          "GET",
          receiptScope,
        );
        if (
          !mounted.current ||
          generation !== accessGeneration.current ||
          !focused.current
        )
          return;
        setHistory((old) => [...result.timeline, ...old]);
        hasMore = result.hasMore;
        setMore(hasMore);
        if (!messageId) return;
        if (result.timeline.some((m: any) => m.id === messageId)) {
          setDestination(messageId);
          return;
        }
        first = result.timeline[0];
      }
      if (messageId) st.toast("Original message unavailable.");
    } catch (e: any) {
      invalidateAccess(e);
      st.toast(e.message);
    } finally {
      setLoadingHistory(false);
    }
  };
  useEffect(() => {
    if (!destination) return;
    const index = timeline.findIndex((m) => m.id === destination);
    if (index < 0) return;
    const timer = setTimeout(() => {
      setDestination("");
      conversationScroll.current?.scrollToIndex({
        index,
        viewPosition: 0.45,
        animated: false,
      });
    }, 100);
    return () => clearTimeout(timer);
  }, [destination, timeline]);
  const change = async (
    action: "edit" | "unsend" | "hide",
    messageId: string,
  ) => {
    try {
      await request(
        `/chat/${id}/message`,
        action === "edit"
          ? { id: messageId, action, body: editBody.trim() }
          : { id: messageId, action },
        "PATCH",
      );
      setEditing(null);
      setReaction(null);
      setReply(null);
      if (action === "hide") {
        head.current = null;
        setChat(
          (old: any) =>
            old && {
              ...old,
              timeline: old.timeline.filter((m: any) => m.id !== messageId),
            },
        );
      }
      setHistory((old) =>
        old
          .filter((m) => action !== "hide" || m.id !== messageId)
          .map((m) =>
            m.id === messageId
              ? action === "unsend"
                ? { ...m, unsent_at: true, body: "", media_id: null }
                : { ...m, edited_at: true, body: editBody.trim() }
              : m.reply_to === messageId
                ? {
                    ...m,
                    reply_body:
                      action !== "edit"
                        ? "Message removed"
                        : editBody.trim().slice(0, 120),
                  }
                : m,
          ),
      );
      await load();
    } catch (e: any) {
      invalidateAccess(e);
      st.toast(e.message);
    }
  };
  const sentMedia = (key: string) => {
    setVoice(false);
    setMedia(null);
    followNewest.current = true;
    sentFollow.current = {
      id: key,
      generation: accessGeneration.current,
      ready: false,
    };
    setFollowSentId(key);
    void load();
  };
  return (
    <SafeAreaView
      edges={["top", "bottom"]}
      style={{ flex: 1, backgroundColor: C.bg }}
    >
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={
          Platform.OS === "ios"
            ? "padding"
            : Platform.OS === "android"
              ? "height"
              : undefined
        }
      >
        <View style={styles.header}>
          <IconButton
            name="arrow-back"
            label="Go back"
            onPress={() =>
              router.canGoBack()
                ? router.back()
                : router.replace("/(tabs)/chat")
            }
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="View profile"
            onPress={() => router.push(`/profile/${id}`)}
            style={styles.person}
          >
            <Avatar person={chat?.person || {}} size={42} />
            <View style={{ flex: 1 }}>
              <Text style={styles.name} numberOfLines={1}>
                {chat?.person.name || "Conversation"}
              </Text>
              <Text style={styles.subtitle}>
                {chat?.typing && st.data?.me.typing_visible
                  ? t("Typing…")
                  : t("Just the two of you")}
              </Text>
            </View>
          </Pressable>
          {chat && <CallButtons peer={id} name={chat.person.name} />}
          {chat && (
            <IconButton
              name="game-controller-outline"
              label="Play together"
              onPress={() =>
                router.push({ pathname: "/games", params: { target: id } })
              }
            />
          )}
          <IconButton
            name="ellipsis-horizontal"
            label="Chat options"
            onPress={() => setOptions(true)}
          />
        </View>
        {chat && <NearbyControl peer={id} />}
        {search !== null && (
          <View style={[s.row, { padding: 8 }]}>
            <TextInput
              autoFocus
              style={styles.input}
              accessibilityLabel="Search messages"
              placeholder="Search messages"
              placeholderTextColor={C.muted}
              value={search}
              onChangeText={(v) => {
                setSearch(v);
                setFound(0);
                const term = v.trim().toLocaleLowerCase();
                const first =
                  term &&
                  timeline.find(
                    (m) =>
                      m.type === "message" &&
                      m.body?.toLocaleLowerCase().includes(term),
                  );
                if (first) {
                  cancelSentFollow();
                  followNewest.current = false;
                  setDestination(first.id);
                }
              }}
            />
            <Text style={s.meta}>
              {matches.length ? Math.min(found + 1, matches.length) : 0}/
              {matches.length}
            </Text>
            <IconButton
              label="Previous result"
              name="chevron-up"
              disabled={!matches.length}
              onPress={() => {
                const i = (found + matches.length - 1) % matches.length;
                setFound(i);
                jump(matches[i].id);
              }}
            />
            <IconButton
              label="Next result"
              name="chevron-down"
              disabled={!matches.length}
              onPress={() => {
                const i = (found + 1) % matches.length;
                setFound(i);
                jump(matches[i].id);
              }}
            />
            <IconButton
              label="Close search"
              name="close"
              onPress={() => {
                setDestination("");
                setSearch(null);
              }}
            />
          </View>
        )}
        {search !== null && chat?.hasMore && more && (
          <Button
            compact
            secondary
            title={loadingHistory ? "Searching…" : "Search earlier messages"}
            disabled={loadingHistory}
            onPress={() => void earlier()}
          />
        )}
        <FlatList
          onScrollToIndexFailed={({ index, averageItemLength }) => {
            if (++seekAttempts.current > 3) return;
            conversationScroll.current?.scrollToOffset({
              offset: averageItemLength * index,
              animated: false,
            });
            setTimeout(() => {
              if (focused.current && !userScrolling.current && timeline[index])
                conversationScroll.current?.scrollToIndex({
                  index,
                  viewPosition: 0.45,
                  animated: false,
                });
            }, 180);
          }}
          {...(Platform.OS === "web"
            ? {
                // Web wheel/touch scrolling does not emit native drag events.
                // A real user gesture must cancel even an unmeasured initial
                // follow target before a later poll grows the conversation.
                onWheel: () => {
                  cancelSentFollow();
                  followNewest.current = false;
                },
                onTouchMove: () => {
                  cancelSentFollow();
                  followNewest.current = false;
                },
              }
            : {})}
          ref={conversationScroll}
          data={timeline}
          keyExtractor={(item) => item.id}
          initialNumToRender={20}
          maxToRenderPerBatch={15}
          windowSize={7}
          viewabilityConfig={sentViewability}
          onViewableItemsChanged={trackVisibleSent}
          maintainVisibleContentPosition={
            followSentId ? undefined : { minIndexForVisible: 0 }
          }
          renderItem={({ item, index }) => (
            <>
              {(index === 0 ||
                new Date(timeline[index - 1].created_at).toDateString() !==
                  new Date(item.created_at).toDateString()) && (
                <Text
                  style={[s.meta, { alignSelf: "center", paddingVertical: 14 }]}
                >
                  {new Date(item.created_at).toLocaleDateString([], {
                    weekday: "short",
                    month: "short",
                    day: "numeric",
                    year: "numeric",
                  })}
                </Text>
              )}
              {item.id === boundary && (
                <Text
                  style={[
                    s.meta,
                    { alignSelf: "center", color: C.brandTextOnTint, padding: 8 },
                  ]}
                >
                  New messages
                </Text>
              )}
              {matches[found]?.id === item.id && (
                <Text
                  style={[s.meta, { color: C.brandTextOnTint, alignSelf: "center" }]}
                >
                  Search result <Icon name="arrow-down" size={16} color={C.brandTextOnTint}/>
                </Text>
              )}
              <ConversationItem
                onJump={jump}
                canReplay={replay?.id === item.id}
                item={item}
                tools={tools}
                receipts={!!chat?.receipts && !!st.data?.me.read_receipts}
                grouped={
                  item.type === "message" &&
                  timeline[index + 1]?.type === "message" &&
                  item.sender === timeline[index + 1]?.sender &&
                  new Date(item.created_at).toDateString() ===
                    new Date(timeline[index + 1].created_at).toDateString() &&
                  Date.parse(timeline[index + 1].created_at) -
                    Date.parse(item.created_at) <
                    180000
                }
                onReply={(m) => {
                  setReply(m);
                  composerRef.current?.focus();
                }}
                onReact={(m) =>
                  setReaction({
                    ...m,
                    canEdit: Date.now() - Date.parse(m.created_at) < 900000,
                  })
                }
                target={id}
                reload={load}
                updateGame={(next) => {
                  setHistory((old) =>
                    old.map((item) =>
                      item.id === next.id ? { ...item, ...next } : item,
                    ),
                  );
                  setChat(
                    (old: any) =>
                      old && {
                        ...old,
                        timeline: old.timeline.map((item: any) =>
                          item.id === next.id ? { ...item, ...next } : item,
                        ),
                      },
                  );
                }}
                openSnap={async (snapId) => {
                  const generation = accessGeneration.current;
                  try {
                    const opened = await request(`/snaps/${snapId}/open`, {
                      waitForDisplay: true,
                      replayToken:
                        replay?.id === snapId ? replay.token : undefined,
                    });
                    setReplay(null);
                    if (
                      !mounted.current ||
                      generation !== accessGeneration.current
                    )
                      return;
                    setSnap({
                      ...opened,
                      id: snapId,
                    });
                  } catch (e: any) {
                    if (e.status !== 404) invalidateAccess(e);
                    st.toast(e.message);
                  }
                  void load();
                }}
              />
            </>
          )}
          onScrollBeginDrag={() => {
            cancelSentFollow();
            userScrolling.current = true;
          }}
          onScroll={({ nativeEvent }) => {
            if (Platform.OS === "web" || userScrolling.current)
              trackScroll(nativeEvent);
          }}
          onScrollEndDrag={({ nativeEvent }) => {
            trackScroll(nativeEvent);
            userScrolling.current = false;
          }}
          onMomentumScrollBegin={() => {
            cancelSentFollow();
            userScrolling.current = true;
          }}
          onMomentumScrollEnd={({ nativeEvent }) => {
            trackScroll(nativeEvent);
            userScrolling.current = false;
          }}
          scrollEventThrottle={100}
          onLayout={followEnd}
          onContentSizeChange={followEnd}
          contentContainerStyle={styles.messages}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          ListHeaderComponent={
            <>
              {error && !chat ? (
                <>
                  <Empty
                    icon="chatbubble-outline"
                    title="Let’s try that again"
                    body="Your conversation couldn’t load. Check your connection and try again."
                  />
                  <Button title="Retry" onPress={() => void load()} />
                </>
              ) : chat ? (
                <>
                  {!!error && (
                    <View style={{ gap: 8, paddingVertical: 12 }}>
                      <Text accessibilityRole="alert" style={s.small}>
                        Connection interrupted. Your conversation is still here.
                      </Text>
                      <Button
                        title="Reconnect"
                        secondary
                        onPress={() => void load()}
                      />
                    </View>
                  )}
                  {!chat.timeline.length && !history.length && (
                    <View style={styles.hello}>
                      <View
                        style={[
                          s.row,
                          { justifyContent: "center", marginBottom: 16 },
                        ]}
                      >
                        <Avatar person={st.data?.me || {}} size={56} />
                        <Icon
                          name="heart-outline"
                          color={C.brandTextOnTint}
                          size={20}
                        />
                        <Avatar person={chat.person} size={56} />
                      </View>
                      <Text style={[s.h2, { textAlign: "center" }]}>
                        {chat.person.prompt
                          ? chat.person.name + " mentioned"
                          : "A little hello goes a long way"}
                      </Text>
                      <Text
                        style={[s.body, { textAlign: "center", marginTop: 8 }]}
                      >
                        {chat.person.prompt
                          ? `“${chat.person.prompt}”`
                          : "You chose each other. Start with something that feels like you."}
                      </Text>
                      {!!chat.person.prompt && (
                        <Button
                          compact
                          secondary
                          title={`Reply to ${chat.person.name}`}
                          onPress={() => {
                            setBody((v) => v || "About your prompt… ");
                            composerRef.current?.focus();
                          }}
                        />
                      )}
                    </View>
                  )}
                  {chat.hasMore && more && (
                    <View style={{ paddingVertical: 16 }}>
                      <Button
                        title={
                          loadingHistory ? "Loading…" : "Earlier conversation"
                        }
                        secondary
                        disabled={loadingHistory}
                        onPress={() => void earlier()}
                      />
                    </View>
                  )}
                </>
              ) : (
                <View style={{ gap: 14, paddingTop: 24 }}>
                  <Skeleton width="70%" height={54} />
                  <View style={{ alignItems: "flex-end" }}>
                    <Skeleton width="66%" height={74} />
                  </View>
                  <Skeleton width="78%" height={54} />
                </View>
              )}
            </>
          }
        />
        {chat && (
          <BottomSheet
            visible={!!reaction}
            title="Message"
            onClose={() => setReaction(null)}
          >
            {reaction?.sender !== account && (
              <View style={[s.row, { justifyContent: "space-around" }]}>
                {Object.entries({
                  heart: "❤️",
                  laugh: "😄",
                  surprise: "😮",
                  cheer: "🙌",
                }).map(([name, glyph]) => (
                  <Pressable
                    key={name}
                    accessibilityRole="button"
                    accessibilityLabel={name}
                    accessibilityState={{
                      selected: reaction?.recipient_reaction === name,
                    }}
                    style={{
                      padding: 14,
                      borderRadius: 28,
                      backgroundColor:
                        reaction?.recipient_reaction === name
                          ? C.blush
                          : C.surface,
                    }}
                    onPress={async () => {
                      if (!reaction) return;
                      setReaction(null);
                      const next =
                        reaction.recipient_reaction === name ? null : name;
                      try {
                        await request(
                          `/chat/${id}/reaction`,
                          { id: reaction.id, reaction: next },
                          "PATCH",
                        );
                        setHistory((old) =>
                          old.map((m) =>
                            m.id === reaction.id
                              ? { ...m, recipient_reaction: next }
                              : m,
                          ),
                        );
                        await load();
                      } catch (e: any) {
                        invalidateAccess(e);
                        st.toast(e.message);
                      }
                    }}
                  >
                    <Text style={{ fontSize: 26 }}>{glyph}</Text>
                  </Pressable>
                ))}
              </View>
            )}
            {reaction && (
              <View style={{ gap: 8 }}>
                <Button
                  secondary
                  compact
                  title="Reply"
                  onPress={() => {
                    setReply(reaction);
                    setReaction(null);
                    composerRef.current?.focus();
                  }}
                />
                {!!reaction.body && (
                  <Button
                    secondary
                    compact
                    title="Copy"
                    onPress={() => {
                      void Clipboard.setStringAsync(reaction.body)
                        .then(() => st.toast("Copied"))
                        .catch(() => st.toast("Couldn’t copy message."));
                      setReaction(null);
                    }}
                  />
                )}
                {receiptEnabled && (
                  <Button
                    secondary
                    compact
                    title="Delete for me"
                    onPress={() => {
                      setEditing({ ...reaction, remove: true, hide: true });
                      setReaction(null);
                    }}
                  />
                )}
                {reaction.sender === account && (
                  <>
                    {!reaction.post_id &&
                      !!reaction.body &&
                      reaction.canEdit && (
                        <Button
                          secondary
                          compact
                          title="Edit"
                          onPress={() => {
                            setEditing(reaction);
                            setEditBody(reaction.body);
                            setReaction(null);
                          }}
                        />
                      )}
                    <Button
                      secondary
                      compact
                      title="Delete for everyone"
                      onPress={() => {
                        setEditing({ ...reaction, remove: true });
                        setReaction(null);
                      }}
                    />
                  </>
                )}
              </View>
            )}
          </BottomSheet>
        )}
        {editing && (
          <BottomSheet
            visible
            title={
              editing.hide
                ? "Delete for you?"
                : editing.remove
                  ? "Unsend this message?"
                  : "Edit message"
            }
            onClose={() => setEditing(null)}
          >
            {editing.remove ? (
              <Text style={s.body}>
                {editing.hide
                  ? "This removes the message from your conversation."
                  : "This removes it for both of you. They may already have seen it."}
              </Text>
            ) : (
              <TextInput
                autoFocus
                accessibilityLabel="Edit message"
                style={styles.input}
                value={editBody}
                maxLength={2000}
                onChangeText={setEditBody}
              />
            )}
            <Button
              title={
                editing.hide
                  ? "Delete for me"
                  : editing.remove
                    ? "Unsend for both"
                    : "Save changes"
              }
              disabled={!editing.remove && !editBody.trim()}
              onPress={() =>
                void change(
                  editing.hide ? "hide" : editing.remove ? "unsend" : "edit",
                  editing.id,
                )
              }
            />
          </BottomSheet>
        )}
        {newItems && (
          <Button
            title="New messages" icon="arrow-down"
            compact
            secondary
            onPress={() => {
              followNewest.current = true;
              setNewItems(false);
              followEnd();
            }}
          />
        )}
        {failed && !!body.trim() && (
          <Pressable
            style={{
              alignSelf: "flex-end",
              padding: 12,
              borderRadius: 16,
              backgroundColor: C.blush,
            }}
            onPress={() => void send()}
          >
            <Text style={s.body} numberOfLines={2}>
              {body}
            </Text>
            <Text style={s.small}>Not sent · Tap to retry</Text>
          </Pressable>
        )}
        {chat && reply && (
          <View
            style={[s.row, { padding: 12, backgroundColor: C.surfaceSubtle }]}
          >
            <Icon name="arrow-undo-outline" size={18} />
            <Text style={[s.small, { flex: 1 }]} numberOfLines={2}>
              {reply.body || "Attachment"}
            </Text>
            <IconButton
              name="close"
              label="Cancel reply"
              onPress={() => setReply(null)}
            />
          </View>
        )}
        {chat &&
          outgoing &&
          !timeline.some(
            (m) => m.client_id === outgoing.id && m.sender === account,
          ) && (
            <View
              style={{
                marginHorizontal: 18,
                marginBottom: 6,
                padding: 10,
                borderRadius: 18,
                alignSelf: "flex-end",
                maxWidth: "82%",
                backgroundColor: C.blush,
              }}
            >
              <Text style={s.body} numberOfLines={3}>
                {outgoing.text}
              </Text>
              <Text
                accessibilityLiveRegion="polite"
                style={[
                  s.meta,
                  {
                    paddingHorizontal: 20,
                    paddingVertical: 4,
                    textAlign: "right",
                  },
                ]}
              >
                Sending…
              </Text>
            </View>
          )}
        {chat && (
          <View style={styles.composer}>
            <IconButton
              name="add"
              label="Choose photo or video"
              variant="soft"
              onPress={() => void gallery()}
            />
            <TextInput
              ref={composerRef}
              accessibilityLabel="A thought, a question, a hello…"
              value={body}
              onChangeText={(v) => {
                setFailed(false);
                setBody(v);
                if (
                  tools &&
                  st.data?.me.typing_visible &&
                  v.trim() &&
                  Date.now() - typingAt.current > 3200
                ) {
                  typingAt.current = Date.now();
                  void request(`/chat/${id}/typing`, {}).catch(() => {});
                }
              }}
              placeholder={t("A thought, a question, a hello…")}
              placeholderTextColor={C.muted}
              style={styles.input}
              returnKeyType="send"
              onSubmitEditing={() => void send()}
            />
            {body.trim() ? (
              <IconButton
                name="arrow-up"
                label={t("Send message")}
                variant="primary"
                disabled={busy}
                onPress={() => void send()}
              />
            ) : (
              <IconButton
                name="mic-outline"
                label="Record voice note"
                onPress={() => setVoice(true)}
              />
            )}
            <IconButton
              name="camera-outline"
              label="Chat camera"
              variant="primary"
              onPress={() => setMedia("camera")}
            />
          </View>
        )}
      </KeyboardAvoidingView>
      {chat && media && (
        <ChatMedia
          target={id}
          name={chat.person.name}
          initial={media}
          onCancel={() => setMedia(null)}
          onSent={sentMedia}
        />
      )}
      {chat && voice && (
        <VoiceNote
          target={id}
          onCancel={() => setVoice(false)}
          onSent={sentMedia}
        />
      )}
      <BottomSheet
        visible={options}
        onClose={() => setOptions(false)}
        title="Conversation"
      >
        <View style={{ gap: 12 }}>
          <Button
            title="Search conversation"
            secondary
            icon="search-outline"
            onPress={() => {
              setOptions(false);
              setSearch("");
              setFound(0);
            }}
          />
          <Button
            title="Play together"
            secondary
            icon="dice-outline"
            onPress={() => {
              setOptions(false);
              router.push({ pathname: "/games", params: { target: id } });
            }}
          />
          <Button
            title="Plan a Date"
            secondary
            icon="calendar-outline"
            onPress={() => {
              setOptions(false);
              router.push({ pathname: "/plan", params: { target: id } });
            }}
          />
          <Button
            title={chat?.muted ? "Unmute conversation" : "Mute conversation"}
            secondary
            icon="notifications-off-outline"
            onPress={async () => {
              try {
                await request(
                  `/chat/${id}/preferences`,
                  { muted: !chat.muted },
                  "PATCH",
                );
                setOptions(false);
                await load();
              } catch (e: any) {
                st.toast(e.message);
              }
            }}
          />
          <Button
            title="View profile"
            secondary
            icon="person-outline"
            onPress={() => {
              setOptions(false);
              router.push(`/profile/${id}`);
            }}
          />
          {chat && (
            <Button
              title="Shared memories"
              icon="images-outline"
              secondary
              onPress={() => {
                setOptions(false);
                setMemories(true);
              }}
            />
          )}
          <Button
            title="Safety"
            secondary
            icon="shield-checkmark-outline"
            onPress={() => {
              setOptions(false);
              router.push({
                pathname: "/safety",
                params: { target: id, context: "chat" },
              });
            }}
          />
        </View>
      </BottomSheet>
      {chat && memories && (
        <BottomSheet
          title="Shared memories"
          visible
          onClose={() => setMemories(false)}
        >
          <View
            style={{
              alignItems: "center",
              padding: 18,
              gap: 8,
              backgroundColor: C.blush,
              borderRadius: 20,
            }}
          >
            <BrandMark width={66} />
            <Text style={s.h2}>You & {chat.person.name}</Text>
            {!!chat.connectedAt && (
              <Text style={s.small}>
                {chat.superMatch ? "A Super Like match" : "Matched"} ·{" "}
                {new Date(chat.connectedAt).toLocaleDateString([], {
                  day: "numeric",
                  month: "long",
                  year: "numeric",
                })}
              </Text>
            )}
          </View>
          <Text style={[s.small, { marginVertical: 16 }]}>
            Recent photos and accepted plans from this chat. View-once snaps
            stay out of this collection.
          </Text>
          {timeline
            .filter(
              (m) =>
                (m.type === "message" && m.media_id && m.kind === "image") ||
                (m.type === "plan" && m.state === "accepted"),
            )
            .slice(-8)
            .reverse()
            .map((m) => (
              <View key={m.id} style={[s.card, { gap: 8 }]}>
                {m.type === "message" ? (
                  <PrivateImage
                    id={m.media_id}
                    resizeMode="contain"
                    style={{ width: "100%", height: 230, borderRadius: 14 }}
                  />
                ) : (
                  <Text style={s.h2}>{m.title}</Text>
                )}
                <Text style={s.small}>
                  {new Date(m.scheduled_at || m.created_at).toLocaleDateString(
                    [],
                    { month: "long", day: "numeric", year: "numeric" },
                  )}
                </Text>
              </View>
            ))}
          <Button
            title="Plan a Date"
            onPress={() => {
              setMemories(false);
              router.push({ pathname: "/plan", params: { target: id } });
            }}
          />
        </BottomSheet>
      )}
      <Modal
        visible={!!snap}
        animationType={reducedMotion ? "none" : "fade"}
        onRequestClose={() => void close()}
        presentationStyle="fullScreen"
        statusBarTranslucent
        navigationBarTranslucent
      >
        <View style={styles.snap} testID="fullscreen-snap">
          <StatusBar hidden={!!snap} />
          <SafeAreaView
            pointerEvents="box-none"
            edges={["top", "left", "right"]}
            style={styles.snapHeader}
          >
            <View style={{ flex: 1 }}>
              <Text style={[s.h2, { color: "white" }]}>
                {chat?.person.name || "A moment for you"}
              </Text>
              <Text style={[s.meta, { color: "white" }]}>
                {remaining === null ? "Loading…" : `${remaining}s remaining`} ·
                Screenshots are possible
              </Text>
            </View>
            <IconButton
              name="close"
              label="Close snap"
              variant="soft"
              onPress={() => void close()}
            />
          </SafeAreaView>
          {snap && chat && (
            <View style={styles.snapContent}>
              {snap.kind === "video" ? (
                <StoryPlayer
                  onReady={ready}
                  onEnd={() => void close()}
                  item={{
                    id: snap.id,
                    media_id: snap.mediaId,
                    kind: snap.kind,
                    body: "",
                  }}
                />
              ) : (
                <PrivateImage
                  id={snap.mediaId}
                  onLoad={() => ready()}
                  style={styles.snapPhoto}
                  resizeMode="contain"
                />
              )}
              {!!snap.caption && (
                <ScrollView style={styles.snapCaptionArea}>
                  <Text style={styles.snapCaption}>{snap.caption}</Text>
                </ScrollView>
              )}
            </View>
          )}
          <SafeAreaView
            edges={["bottom", "left", "right"]}
            style={styles.snapFooter}
            pointerEvents="box-none"
          >
            <Button
              compact
              secondary
              title="Report Snap"
              onPress={() => {
                void close();
                router.push({
                  pathname: "/safety",
                  params: { target: id, context: "chat" },
                });
              }}
            />
          </SafeAreaView>
        </View>
      </Modal>
    </SafeAreaView>
  );
}
const useStyles = themedStyles(({ C }) =>
  StyleSheet.create({
    header: {
      flexDirection: "row",
      alignItems: "center",
      gap: 4,
      paddingHorizontal: 12,
      paddingVertical: 12,
      backgroundColor: C.surface,
      borderBottomWidth: 1,
      borderBottomColor: C.line,
    },
    person: {
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      flex: 1,
      minWidth: 0,
      minHeight: 48,
    },
    name: { fontSize: 17, fontWeight: "600", color: C.ink },
    subtitle: {
      fontSize: 12,
      lineHeight: 18,
      color: C.textOnTint,
      marginTop: 2,
    },
    messages: {
      paddingHorizontal: 20,
      paddingTop: 20,
      paddingBottom: 16,
      maxWidth: 600,
      width: "100%",
      alignSelf: "center",
      flexGrow: 1,
    },
    hello: { paddingVertical: 36, maxWidth: 320, alignSelf: "center" },
    composer: {
      paddingHorizontal: 12,
      paddingVertical: 12,
      gap: 6,
      flexDirection: "row",
      alignItems: "center",
      borderTopWidth: 1,
      borderColor: C.line,
      backgroundColor: C.bg,
    },
    input: {
      flex: 1,
      minWidth: 0,
      backgroundColor: C.surface,
      borderRadius: 16,
      color: C.ink,
      fontSize: 15,
      height: 48,
      paddingHorizontal: 16,
      borderWidth: 1,
      borderColor: C.controlBorder,
    },
    snap: { flex: 1, backgroundColor: "#09080A" },
    snapHeader: {
      position: "absolute",
      top: 0,
      left: 0,
      right: 0,
      zIndex: 2,
      flexDirection: "row",
      alignItems: "center",
      paddingHorizontal: 16,
      paddingBottom: 12,
      backgroundColor: "#09080A99",
    },
    snapContent: {
      position: "absolute",
      top: 0,
      right: 0,
      bottom: 0,
      left: 0,
      justifyContent: "center",
    },
    snapPhoto: { width: "100%", height: "100%" },
    snapCaptionArea: {
      position: "absolute",
      bottom: 90,
      left: 16,
      right: 16,
      maxHeight: 140,
      backgroundColor: "#09080AA8",
      borderRadius: 14,
    },
    snapCaption: {
      fontSize: 16,
      color: "white",
      lineHeight: 22,
      textAlign: "center",
      padding: 14,
    },
    snapFooter: {
      position: "absolute",
      bottom: 0,
      left: 0,
      right: 0,
      paddingHorizontal: 16,
      paddingTop: 10,
      alignItems: "flex-end",
      zIndex: 2,
    },
  }),
);
