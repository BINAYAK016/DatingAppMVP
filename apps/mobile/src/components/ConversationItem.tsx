import { VoicePlayer } from "./VoiceNote";
import { useTheme, themedStyles } from "../theme";
import React, { useEffect, useRef, useState } from "react";
import {
  Animated,
  PanResponder,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { router } from "expo-router";
import { BottomSheet, Button, Icon, Media, PrivateImage } from "./ui";
import { useConversationStore } from "../lib/store";
import { useReducedMotion } from "../lib/useReducedMotion";
import { randomUUID } from "expo-crypto";
import { GameSessionV2 } from "../lib/gameV2";
export function ConversationItem({
  item: m,
  grouped,
  tools,
  receipts,
  onReply,
  onReact,
  onJump,
  canReplay,
  target,
  reload,
  openSnap,
  updateGame,
}: {
  item: any;
  grouped?: boolean;
  tools?: boolean;
  receipts?: boolean;
  onReply?: (item: any) => void;
  onJump?: (id: string) => void;
  canReplay?: boolean;
  onReact?: (item: any) => void;
  target: string;
  reload: () => Promise<void | boolean>;
  openSnap: (id: string) => void;
  updateGame?: (session: GameSessionV2) => void;
}) {
  const { C, s, T } = useTheme();
  const styles = useStyles();

  const st = useConversationStore(),
    mine = m.sender === st.data?.me.id;
  const reducedMotion = useReducedMotion();
  const [appearance] = useState(() => new Animated.Value(1));
  const [viewPhoto, setViewPhoto] = useState(false);
  const [gameBusy, setGameBusy] = useState(false);
  const mounted = useRef(true),
    acting = useRef(false),
    sessionKey = useRef(st.sessionKey);
  useEffect(() => {
    mounted.current = true;
    sessionKey.current = st.sessionKey;
    return () => {
      mounted.current = false;
    };
  }, [st.sessionKey]);
  const gameAction = async (action: "accept" | "decline") => {
    if (acting.current) return;
    const startedSession = st.sessionKey;
    const current = () =>
      mounted.current && startedSession === sessionKey.current;
    acting.current = true;
    setGameBusy(true);
    try {
      const next = await st.request<GameSessionV2>(`/game/${m.id}/action`, {
        clientId: randomUUID(),
        expectedRevision: m.revision,
        action,
        payload: {},
      });
      if (!current()) return;
      updateGame?.(next);
      const refreshed = await reload();
      if (!current() || refreshed === false) return;
      if (action === "accept" && next.state === "active")
        router.push({
          pathname: "/game/[id]",
          params: { id: next.id, target, version: "2" },
        });
    } catch (e: any) {
      if (!current()) return;
      st.toast(e.message);
      await reload();
    } finally {
      acting.current = false;
      if (current()) setGameBusy(false);
    }
  };
  useEffect(() => {
    // A cancelled entrance must never leave a keyed, still-mounted message dim.
    appearance.setValue(1);
    if (
      reducedMotion ||
      !mine ||
      m.type !== "message" ||
      Date.now() - new Date(m.created_at).getTime() > 5000
    )
      return;
    appearance.setValue(0.75);
    let active = true;
    const animation = Animated.timing(appearance, {
      toValue: 1,
      duration: 180,
      useNativeDriver: Platform.OS !== "web",
    });
    animation.start(() => {
      if (active) appearance.setValue(1);
    });
    return () => {
      active = false;
      animation.stop();
      appearance.setValue(1);
    };
  }, [appearance, mine, m.id, m.type, m.created_at, reducedMotion]);
  if (m.type === "message") {
    if (m.unsent_at)
      return (
        <Text
          style={[
            s.small,
            {
              alignSelf: mine ? "flex-end" : "flex-start",
              padding: 12,
              fontStyle: "italic",
            },
          ]}
        >
          Message removed
        </Text>
      );
    const reply = () => onReply?.(m);
    const swipe = PanResponder.create({
      onMoveShouldSetPanResponder: (_, g) =>
        !!tools && g.dx > 18 && g.dx > 2 * Math.abs(g.dy),
      onPanResponderRelease: (_, g) => {
        if (g.dx > 56) reply();
      },
    });
    return (
      <Animated.View
        style={[
          styles.bubble,
          { opacity: appearance },
          grouped && { marginBottom: 3, paddingVertical: 8 },
          mine ? styles.sent : styles.received,
          m.media_id && { width: "86%" },
        ]}
      >
        {!!m.media_id &&
          (m.kind === "audio" ? (
            <VoicePlayer mediaId={m.media_id} peaks={m.waveform || []} />
          ) : m.kind === "image" ? (
            <>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Expand shared photo"
                onLongPress={() => onReact?.(m)}
                onPress={() => setViewPhoto(true)}
              >
                <Media id={m.media_id} kind={m.kind} />
              </Pressable>
              {viewPhoto && (
                <BottomSheet
                  visible
                  title="Shared photo"
                  onClose={() => setViewPhoto(false)}
                >
                  <PrivateImage
                    id={m.media_id}
                    resizeMode="contain"
                    style={{ width: "100%", height: 440 }}
                  />
                </BottomSheet>
              )}
            </>
          ) : (
            <Media id={m.media_id} kind={m.kind} />
          ))}
        {!!m.reply_to && (
          <Text
            accessibilityRole="button"
            onPress={() => onJump?.(m.reply_to)}
            numberOfLines={2}
            style={[
              s.small,
              {
                borderLeftWidth: 2,
                borderColor: C.primary,
                paddingLeft: 9,
                marginBottom: 6,
              },
            ]}
          >
            {m.reply_body || "Attachment"}
          </Text>
        )}
        {tools ? (
          <Pressable
            {...swipe.panHandlers}
            accessibilityRole="button"
            accessibilityHint={"Open message actions. Swipe right to reply."}
            onPress={() => onReact?.(m)}
            {...(Platform.OS === "web"
              ? {
                  onContextMenu: (e: any) => {
                    e.preventDefault();
                    onReact?.(m);
                  },
                }
              : {})}
            onLongPress={() => onReact?.(m)}
          >
            <Text style={m.body ? styles.message : s.small}>
              {m.body || "Reply to attachment"}
            </Text>
          </Pressable>
        ) : (
          !!m.body && <Text style={styles.message}>{m.body}</Text>
        )}
        {!!m.recipient_reaction && (
          <Text style={{ fontSize: 18, marginTop: 4 }}>
            {
              { heart: "❤️", laugh: "😄", surprise: "😮", cheer: "🙌" }[
                m.recipient_reaction as string
              ]
            }
          </Text>
        )}
        {!!m.post_id && (
          <Button
            secondary
            compact
            title="View shared moment"
            onPress={() =>
              router.push({ pathname: "/post/[id]", params: { id: m.post_id } })
            }
          />
        )}
        {!m.post_id && !m.body && !m.media_id && (
          <Text style={s.small}>This attachment is no longer available.</Text>
        )}
        {m.edited_at && <Text style={s.meta}>Edited</Text>}
        {(!grouped || mine) && (
          <Text style={[styles.time, { textAlign: mine ? "right" : "left" }]}>
            {new Date(m.created_at).toLocaleTimeString([], {
              hour: "2-digit",
              minute: "2-digit",
            })}
            {mine
              ? receipts && m.read_at
                ? "  ·  Seen"
                : m.delivered_at || m.read_at
                  ? "  ·  Delivered"
                  : "  ·  Sent"
              : ""}
          </Text>
        )}
      </Animated.View>
    );
  }
  if (m.type === "snap")
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={
          canReplay
            ? "Replay snap"
            : m.replayed_at
              ? "Snap replayed"
              : m.opened_at
                ? "Snap opened"
                : m.expired
                  ? "Snap expired"
                  : mine
                    ? "Your snap sent"
                    : "Open snap"
        }
        disabled={mine || m.expired || (!!m.opened_at && !canReplay)}
        testID={`snap-${m.id}`}
        onPress={() => openSnap(m.id)}
        style={[styles.snap, { alignSelf: mine ? "flex-end" : "flex-start" }]}
      >
        <View style={styles.snapIcon}>
          <Icon
            name={m.opened_at ? "camera" : "camera-outline"}
            color={C.brandTextOnTint}
            size={24}
          />
        </View>
        <View style={{ flex: 1, gap: 4 }}>
          <Text style={styles.snapTitle}>
            {canReplay
              ? "Replay once"
              : m.replayed_at
                ? "Replayed"
                : m.opened_at
                  ? "Opened"
                  : m.expired
                    ? "Expired"
                    : mine
                      ? "Snap sent"
                      : "New Snap"}
          </Text>
          <Text style={s.small}>
            {canReplay
              ? "Available briefly in this chat"
              : m.opened_at || m.expired
                ? "This moment has passed"
                : (m.replay_allowed ? "One replay" : "View once") +
                  " · screenshots are possible"}
          </Text>
        </View>
        {(canReplay || (!m.opened_at && !m.expired && !mine)) && (
          <Icon name="chevron-forward" size={16} color={C.brandTextOnTint} />
        )}
      </Pressable>
    );
  if (m.type === "game") {
    const def = m.definition || st.data?.games.find((g) => g.id === m.kind);
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${def?.title || "Previous game"} · ${m.state}`}
        style={[styles.connection, { backgroundColor: C.lavender }]}
        onPress={() =>
          router.push({
            pathname: "/game/[id]",
            params: {
              id: m.id,
              target,
              created_at: m.created_at,
              ...(m.version === 2 ? { version: "2" } : {}),
            },
          })
        }
      >
        <View style={[s.row, { marginBottom: 12 }]}>
          <Icon name="dice-outline" size={22} color={C.brandTextOnTint} />
          <Text style={s.small}>
            {m.state === "invited"
              ? "A game invitation"
              : "A little more to know"}
          </Text>
        </View>
        <Text style={T.type.section}>{def?.title || "Previous game"}</Text>
        {m.version === 2 && (
          <Text style={[s.small, { marginTop: 8 }]}>
            {def?.durationMinutes} min · 2 players
          </Text>
        )}
        <Text style={[s.body, { marginTop: 8 }]}>
          {m.state === "invited"
            ? m.guest === st.data?.me.id
              ? "Your match wants to play with you."
              : m.view?.playAhead
                ? m.view.canAct
                  ? "Invite sent. Play your turn now."
                  : "Your turn is saved. They can join later."
                : "Invitation sent. A good time for two?"
            : m.complete
              ? "Your reveal is ready."
              : m.state === "active"
                ? "Your game is in progress."
                : `Game ${m.state}`}
        </Text>
        {m.version === 2 &&
          m.state === "invited" &&
          m.guest === st.data?.me.id && (
            <View style={{ gap: 10, marginTop: 16 }}>
              <Button
                compact
                title={gameBusy ? "Opening…" : "Accept & play"}
                loading={gameBusy}
                disabled={gameBusy}
                onPress={(event?: any) => {
                  event?.stopPropagation?.();
                  void gameAction("accept");
                }}
              />
              <Button
                compact
                title="Maybe later"
                secondary
                disabled={gameBusy}
                onPress={(event?: any) => {
                  event?.stopPropagation?.();
                  void gameAction("decline");
                }}
              />
            </View>
          )}
        <View
          style={[s.row, { marginTop: 16, justifyContent: "space-between" }]}
        >
          <Text style={s.link}>
            {m.state === "invited" && m.guest === st.data?.me.id
              ? "View invitation"
              : m.complete
                ? "See your reveal"
                : "Open game"}
          </Text>
          <Icon name="arrow-forward" size={18} color={C.brandTextOnTint} />
        </View>
      </Pressable>
    );
  }
  const act = (state: string) =>
    st
      .request(`/plan/${m.id}`, { state })
      .then(reload)
      .catch((e) => st.toast(e.message));
  return (
    <View style={[styles.connection, { backgroundColor: C.peach }]}>
      <View style={[s.row, { marginBottom: 14 }]}>
        <Icon name="calendar-outline" size={21} color={C.brandTextOnTint} />
        <Text style={s.small}>A date idea · {m.state}</Text>
      </View>
      <Text style={s.h2}>{m.title}</Text>
      <Text style={[s.body, { marginTop: 8 }]}>
        {m.venue || "Find a place together"}
      </Text>
      <Text style={[s.small, { marginVertical: 14 }]}>
        {new Date(m.scheduled_at).toLocaleString([], {
          weekday: "short",
          month: "short",
          day: "numeric",
          year: "numeric",
          hour: "numeric",
          minute: "2-digit",
        })}{" "}
        · {Intl.DateTimeFormat().resolvedOptions().timeZone}
      </Text>
      {m.state === "proposed" && m.guest === st.data?.me.id && (
        <View style={{ gap: 10 }}>
          <Button title="Sounds lovely" onPress={() => void act("accepted")} />
          <Button
            title="Another time"
            secondary
            onPress={() => void act("declined")}
          />
        </View>
      )}
      {["proposed", "accepted"].includes(m.state) && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Cancel date"
          onPress={() => void act("cancelled")}
          style={{ paddingTop: 16, minHeight: 44 }}
        >
          <Text style={[s.small, s.danger]}>Cancel date</Text>
        </Pressable>
      )}
    </View>
  );
}
const useStyles = themedStyles(({ C, T }) =>
  StyleSheet.create({
    bubble: {
      maxWidth: "86%",
      paddingHorizontal: 16,
      paddingVertical: 12,
      borderRadius: 20,
      marginBottom: 10,
    },
    sent: {
      alignSelf: "flex-end",
      backgroundColor: C.blush,
      borderBottomRightRadius: 6,
    },
    received: {
      alignSelf: "flex-start",
      backgroundColor: C.surface,
      borderWidth: 1,
      borderColor: C.line,
      borderBottomLeftRadius: 6,
    },
    message: { fontSize: 14, lineHeight: 20, color: C.ink },
    time: { fontSize: 11, lineHeight: 16, color: C.textOnTint, marginTop: 6 },
    snap: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      width: "86%",
      backgroundColor: C.lavender,
      borderRadius: 18,
      padding: 16,
      marginBottom: 12,
    },
    snapIcon: {
      width: 44,
      height: 44,
      borderRadius: 14,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: C.surface,
    },
    snapTitle: {
      fontSize: 16,
      lineHeight: 23,
      fontWeight: "600",
      color: C.ink,
    },
    connection: {
      borderRadius: T.radius.card,
      padding: 20,
      width: "94%",
      maxWidth: 420,
      alignSelf: "center",
      marginVertical: 8,
    },
  }),
);
