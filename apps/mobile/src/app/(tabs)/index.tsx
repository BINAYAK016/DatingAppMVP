import { useAppearance } from "../../components/AppearanceProvider";
import { useTheme, themedStyles } from "../../theme";
import React, { useCallback, useRef, useState } from "react";
import {
  Platform,
  type GestureResponderEvent,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import {
  SafeAreaView,
  useSafeAreaInsets,
} from "react-native-safe-area-context";
import { router } from "expo-router";
import { LinearGradient } from "expo-linear-gradient";
import {
  BottomSheet,
  Button,
  Empty,
  Icon,
  IconButton,
  humanMessage,
  PersonImage,
  PrivateImage,
} from "../../components/ui";
import {
  ProfileForm,
  cleanDraft,
  draftFrom,
} from "../../components/ProfileForm";
import { MatchMoment } from "../../components/MatchMoment";
import { Person } from "../../lib/types";
import { deckDepth } from "../../lib/deckBudget";
import { useDeck } from "../../lib/store";
import {
  DiscoverySurface,
  MotionView,
  useDiscoveryMotion,
} from "../../components/DiscoveryMotion";
import { useReducedMotion } from "../../lib/useReducedMotion";

function DiscoveryPreferences({ close }: { close: () => void }) {
  const st = useDeck(),
    me = st.data!.me,
    { s, C } = useTheme();
  const [draft, setDraft] = useState(() => draftFrom(me));
  const [saving, setSaving] = useState(false),
    [error, setError] = useState("");
  const apply = async () => {
    if (saving) return;
    setSaving(true);
    setError("");
    try {
      await st.request(
        "/profile",
        cleanDraft({
          ...draftFrom(me),
          preferences: draft.preferences,
          lifestyle: draft.lifestyle,
        }),
        "PATCH",
      );
      await st.refresh();
      close();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setSaving(false);
    }
  };
  return (
    <>
      <ProfileForm step={3} editing draft={draft} setDraft={setDraft} me={me} />
      {!!error && (
        <Text accessibilityRole="alert" style={[s.body, { color: C.brandTextOnTint }]}>
          {humanMessage(error)}
        </Text>
      )}
      <Button
        title="Apply preferences"
        onPress={() => void apply()}
        disabled={saving}
        loading={saving}
      />
    </>
  );
}
export default function Discover() {
  const { t } = useAppearance();
  const { C, s } = useTheme();

  const st = useDeck();
  const { unreadNotifications } = st;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const match = st.discoveryMatches[0];
  const setMatch = (_: null) => st.dismissDiscoveryMatch();
  const [filters, setFilters] = useState(false);
  const [scrollable, setScrollable] = useState(true);
  const scrollSize = useRef({ viewport: 0, content: 0 });
  // Read the latest layout inside gesture callbacks, including before both
  // measurements arrive. Unknown layout must never trap vertical scrolling.
  const canScrollVertically = () => {
    const { viewport, content } = scrollSize.current;
    return viewport <= 0 || content <= 0 || content > viewport + 1;
  };
  const p = st.data?.discover[0];
  const quota = /daily|allowance|limit reached|out of likes/i.test(
    error || st.swipeError,
  );
  const { height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  // The persistent demo switch bar occupies space beyond the ordinary tabs.
  // Reserve it so the swipe buttons remain visible on smaller phones.
  const demoControlsHeight =
    st.demoMode && st.data?.me.demo ? 44 + Math.min(insets.bottom, 12) : 0;
  const cardHeight = Math.min(
    650,
    Math.max(
      280,
      height - insets.top - insets.bottom - 234 - demoControlsHeight,
    ),
  );
  const { decideDiscovery, sessionKey } = st;
  const decide = useCallback(
    (action: "like" | "pass" | "super") =>
      !!p && decideDiscovery(p, action, sessionKey),
    [p, decideDiscovery, sessionKey],
  );
  const waiting = st.swipeQueue.count > 0;
  const blocked = !!st.swipeQueue.error || st.swipeQueue.count >= 8;
  const decisionError = error || st.swipeError;
  const clearError = () => {
    setError("");
    st.clearSwipeError();
  };
  return (
    <SafeAreaView edges={["top"]} style={{ flex: 1, backgroundColor: C.bg }}>
      <ScrollView
        testID="discovery-scroll"
        style={{ flex: 1 }}
        onLayout={(event) => {
          scrollSize.current.viewport = event.nativeEvent.layout.height;
          setScrollable(canScrollVertically());
        }}
        onContentSizeChange={(_, contentHeight) => {
          scrollSize.current.content = contentHeight;
          setScrollable(canScrollVertically());
        }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              void st
                .refresh()
                .catch((e: Error) => st.toast(e.message))
                .finally(() => setRefreshing(false));
            }}
            tintColor={C.primary}
            colors={[C.primary]}
          />
        }
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{
          flexGrow: 1,
          width: "100%",
          maxWidth: 548,
          alignSelf: "center",
          paddingHorizontal: 16,
          paddingTop: 8,
        }}
      >
        <View style={[s.row, { marginBottom: 16, minHeight: 44 }]}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text accessibilityRole="header" style={s.title}>
              {t("Discover")}
            </Text>
          </View>
          {!!st.data?.undoId && (
            <IconButton
              name="arrow-undo-outline"
              label="Undo last decision"
              disabled={busy || waiting}
              onPress={async () => {
                setBusy(true);
                try {
                  await st.request(`/discovery-undo/${st.data!.undoId}`, {});
                  st.forgetDiscoveryDecision();
                  await st.refresh();
                } catch (e: any) {
                  st.toast(e.message);
                } finally {
                  setBusy(false);
                }
              }}
            />
          )}
          <View style={{ position: "relative" }}>
            <IconButton
              name="notifications-outline"
              label={
                unreadNotifications
                  ? `Notifications, ${unreadNotifications} unread`
                  : "Notifications"
              }
              onPress={() => router.push("/activity")}
            />
            {unreadNotifications > 0 && (
              <View
                pointerEvents="none"
                style={{
                  position: "absolute",
                  top: 1,
                  right: 1,
                  minWidth: 18,
                  height: 18,
                  paddingHorizontal: 4,
                  borderRadius: 9,
                  alignItems: "center",
                  justifyContent: "center",
                  backgroundColor: C.primary,
                  borderWidth: 1.5,
                  borderColor: C.bg,
                }}
              >
                <Text
                  style={{
                    color: C.white,
                    fontSize: 12,
                    lineHeight: 16,
                    fontWeight: "700",
                  }}
                >
                  {unreadNotifications > 99 ? "99+" : unreadNotifications}
                </Text>
              </View>
            )}
          </View>
          <IconButton
            name="options-outline"
            label="Discovery preferences"
            onPress={() => setFilters(true)}
          />
        </View>
        {p ? (
          <MemoSwipeCard
            key={sessionKey}
            person={p}
            thirdPerson={st.data?.discover[2]}
            nextPerson={st.data?.discover[1]}
            interests={st.data?.me.interests ?? []}
            dataSaver={!!st.data?.me.data_saver}
            busy={busy || blocked}
            height={cardHeight}
            scrollable={scrollable}
            onDecide={decide}
          />
        ) : (
          <View
            style={{ flex: 1, justifyContent: "center", paddingBottom: 40 }}
          >
            <Empty
              title={
                waiting
                  ? "Preparing your next profiles"
                  : st.data?.me.paused
                    ? "You’re taking a pause"
                    : "You’re all caught up"
              }
              body={
                st.data?.me.paused
                  ? "Resume discovery in Profile whenever you feel ready."
                  : "Try widening your preferences or check back later."
              }
            />
            <Button
              title="Check for more profiles"
              secondary
              onPress={() => void st.refillDiscovery()}
            />
            <View style={{ height: 12 }} />
            <Button
              title="Your conversations"
              onPress={() => router.navigate("/(tabs)/chat")}
            />
            <View style={{ height: 12 }} />
            <Button
              title="Adjust preferences"
              secondary
              onPress={() => setFilters(true)}
            />
          </View>
        )}
      </ScrollView>
      {(!!st.swipeQueue.error || st.swipeQueue.count >= 8) && (
        <View
          style={{
            padding: 12,
            marginHorizontal: 16,
            borderRadius: 16,
            backgroundColor: C.surface,
          }}
        >
          <Text
            accessibilityRole={st.swipeQueue.error ? "alert" : undefined}
            style={s.small}
          >
            {st.swipeQueue.error
              ? "Your decisions are waiting to sync. Reconnect and retry before leaving."
              : st.swipeQueue.count >= 8
                ? "Catching up with your decisions…"
                : "Saving your decisions…"}
          </Text>
          {!!st.swipeQueue.error && (
            <Button
              title="Retry saving decisions"
              secondary
              onPress={st.retryDiscovery}
            />
          )}
        </View>
      )}
      {!!match && !!st.data?.me && (
        <MatchMoment
          me={st.data.me}
          person={match}
          onChat={() => {
            const id = match.id;
            setMatch(null);
            router.push(`/chat/${id}`);
          }}
          onPlay={
            st.data.features?.gamesV2
              ? () => {
                  setMatch(null);
                  router.push({
                    pathname: "/games",
                    params: { target: match.id },
                  });
                }
              : undefined
          }
          onExplore={() => setMatch(null)}
        />
      )}
      <BottomSheet
        visible={filters}
        onClose={() => setFilters(false)}
        title={t("Your preferences")}
      >
        {filters && st.data && (
          <DiscoveryPreferences
            key={st.sessionKey}
            close={() => setFilters(false)}
          />
        )}
      </BottomSheet>
      <BottomSheet
        visible={!!decisionError}
        onClose={clearError}
        title={quota ? "Today’s limit reached" : "Let’s try again"}
      >
        <Text style={[s.body, { marginBottom: 12 }]}>
          {humanMessage(decisionError)}
        </Text>
        <Text style={[s.small, { marginBottom: 24 }]}>
          {quota
            ? "Your profile is still here. You can come back later or review your membership."
            : "Your unsaved profiles have been restored. Close this message to review them again."}
        </Text>
        {quota && (
          <Button
            title="View membership"
            onPress={() => {
              setError("");
              router.push("/subscriptions");
            }}
          />
        )}
        <Button secondary={!!quota} title="Back to the profile" onPress={clearError} />
      </BottomSheet>
    </SafeAreaView>
  );
}

function SwipeCard({
  person: p,
  nextPerson,
  thirdPerson,
  interests,
  dataSaver,
  busy,
  height,
  scrollable,
  onDecide,
}: {
  person: Person;
  nextPerson?: Person;
  thirdPerson?: Person;
  interests: string[];
  dataSaver: boolean;
  busy: boolean;
  height: number;
  scrollable: boolean;
  onDecide: (action: "like" | "pass" | "super") => boolean;
}) {
  const { C, s } = useTheme();
  const styles = useStyles();

  const { t } = useAppearance();
  const [selection, select] = useState({ id: p.id, photo: 0 });
  const photo = selection.id === p.id ? selection.photo : 0;
  const setPhoto: React.Dispatch<React.SetStateAction<number>> = (value) =>
    select((prev) => ({
      id: p.id,
      photo:
        typeof value === "number"
          ? value
          : value(prev.id === p.id ? prev.photo : 0),
    }));
  const reduced = useReducedMotion();
  const depth = deckDepth(
    dataSaver,
    reduced,
    (
      globalThis.navigator as
        | { connection?: { saveData?: boolean; effectiveType?: string } }
        | undefined
    )?.connection,
  );
  const motion = useDiscoveryMotion({
    personId: p.id,
    disabled: busy,
    scrollable,
    reduced,
    onDecide,
  });
  const { animating, choose, dragged } = motion;
  // Mobile browsers can suppress the synthetic click immediately after a pan.
  // Accept a fresh, stationary tap only on the front card, never its controls.
  const tap = useRef<{ id: string; x: number; y: number; at: number } | null>(
    null,
  );
  const lastTap = useRef(0);
  const openProfile = () => {
    if (!busy && !dragged.current && !animating)
      router.push(`/profile/${p.id}`);
  };
  return (
    <>
      <View>
        <DiscoverySurface motion={motion}>
          {[p, nextPerson, thirdPerson]
            .slice(0, depth)
            .map((person, index) => {
              if (!person) return null;
              const front = index === 0;
              return (
                <MotionView
                  key={person.id}
                  pointerEvents={front ? "auto" : "none"}
                  accessibilityElementsHidden={!front}
                  importantForAccessibility={
                    front ? "auto" : "no-hide-descendants"
                  }
                  aria-hidden={!front}
                  style={
                    front
                      ? motion.cardStyle
                      : [
                          StyleSheet.absoluteFill,
                          index === 1 ? motion.underStyle : { opacity: 0 },
                        ]
                  }
                >
                  <Pressable
                    accessibilityRole="button"
                    testID={front ? "discovery-profile" : undefined}
                    accessibilityHint="Opens the full profile."
                    disabled={!front || busy}
                    {...(Platform.OS === "web" && front
                      ? {
                          onTouchStart: (e: GestureResponderEvent) => {
                            tap.current = null;
                            if (
                              e.nativeEvent.touches.length !== 1 ||
                              (e.target as unknown as Element).closest(
                                '[role="button"]',
                              ) !== (e.currentTarget as unknown as Element)
                            )
                              return;
                            const point = e.nativeEvent.touches[0];
                            tap.current = {
                              id: p.id,
                              x: point.pageX,
                              y: point.pageY,
                              at: Date.now(),
                            };
                          },
                          onTouchMove: (e: GestureResponderEvent) => {
                            const start = tap.current,
                              point = e.nativeEvent.touches[0];
                            if (
                              !point ||
                              !start ||
                              Math.hypot(
                                point.pageX - start.x,
                                point.pageY - start.y,
                              ) > 8
                            )
                              tap.current = null;
                          },
                          onTouchCancel: () => {
                            tap.current = null;
                          },
                          onTouchEnd: () => {
                            const start = tap.current;
                            tap.current = null;
                            if (
                              start?.id !== p.id ||
                              Date.now() - start.at > 500
                            )
                              return;
                            lastTap.current = Date.now();
                            openProfile();
                          },
                        }
                      : {})}
                    onPress={() => {
                      if (Date.now() - lastTap.current > 500) openProfile();
                    }}
                    style={styles.card}
                  >
                    <DiscoveryFace
                      person={person}
                      height={height}
                      interests={interests}
                      photo={front ? photo : 0}
                      setPhoto={front ? setPhoto : undefined}
                      busy={!front || busy}
                    />
                    {front &&
                      (
                        [
                          ["LIKE", motion.likeStyle, -12],
                          ["PASS", motion.passStyle, 12],
                          ["SUPER LIKE", motion.superStyle, 0],
                        ] as const
                      ).map(([label, opacity, tilt]) => (
                        <MotionView
                          key={label}
                          pointerEvents="none"
                          aria-hidden
                          accessibilityElementsHidden
                          importantForAccessibility="no-hide-descendants"
                          style={[
                            {
                              position: "absolute",
                              top: 90,
                              alignSelf: "center",
                              borderWidth: 3,
                              borderColor: C.white,
                              padding: 12,
                              borderRadius: 8,
                              transform: [{ rotate: `${tilt}deg` }],
                            },
                            opacity,
                          ]}
                        >
                          <Text
                            style={{
                              color: C.white,
                              fontSize: 28,
                              fontWeight: "800",
                            }}
                          >
                            {label}
                          </Text>
                        </MotionView>
                      ))}
                  </Pressable>
                </MotionView>
              );
            })
            .reverse()}
        </DiscoverySurface>
      </View>
      <View
        style={{
          minHeight: 104,
          paddingVertical: 8,
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "center",
          gap: 20,
        }}
      >
        {(
          [
            ["pass", "Pass", "close", C.surface, C.ink, 52],
            ["like", "Like", "heart", C.primary, C.white, 64],
            ["super", "Super Like", "star", C.lavender, C.brandTextOnTint, 52],
          ] as const
        ).map(([action, label, icon, bg, color, size]) => (
          <Pressable
            key={action}
            disabled={busy || animating}
            accessibilityRole="button"
            accessibilityLabel={t(label)}
            accessibilityState={{ disabled: busy || animating, busy }}
            onPress={() => choose(action)}
            style={({ pressed }) => ({
              flex: 1,
              minWidth: 64,
              maxWidth: 110,
              minHeight: 80,
              alignItems: "center",
              justifyContent: "center",
              transform: [{ scale: pressed && !reduced ? 0.93 : 1 }],
              opacity: busy || animating ? 0.5 : pressed ? 0.7 : 1,
            })}
          >
            <View
              style={{
                width: size,
                height: size,
                borderRadius: size / 2,
                alignItems: "center",
                justifyContent: "center",
                backgroundColor: bg,
                borderWidth: action === "pass" ? 1 : 0,
                borderColor: C.line,
              }}
            >
              <Icon
                name={icon}
                color={color}
                size={action === "like" ? 28 : 23}
              />
            </View>
            <Text style={[s.meta, { marginTop: 5, color: C.ink }]}>
              {t(label)}
            </Text>
          </Pressable>
        ))}
      </View>
    </>
  );
}
function DiscoveryFace({
  person: p,
  height,
  interests,
  photo,
  setPhoto,
  busy,
}: {
  person: Person;
  height: number;
  interests: string[];
  photo: number;
  setPhoto?: React.Dispatch<React.SetStateAction<number>>;
  busy: boolean;
}) {
  const { C, s } = useTheme();
  const styles = useStyles();
  const shared = p.interests.filter((i) => interests.includes(i));
  const tags = [
    ...shared,
    ...p.interests.filter((i) => !shared.includes(i)),
  ].slice(0, 3);
  const photos = p.demo
    ? []
    : (p.media ?? []).filter((m) => m.kind !== "video" && m.id !== p.avatar_id);
  return (
    <>
      {" "}
      <View
        style={{
          height: Math.max(
            // Reserve room for both lines of the prompt and the entire action row.
            192,
            height - (p.bio && p.prompt && height >= 450 ? 182 : 134),
          ),
          backgroundColor: C.peach,
        }}
      >
        {photo && photos[photo - 1] ? (
          <PrivateImage
            key={photos[photo - 1].id}
            id={photos[photo - 1].id}
            style={StyleSheet.absoluteFill}
          />
        ) : (
          <PersonImage card person={p} style={StyleSheet.absoluteFill} />
        )}
        <LinearGradient
          pointerEvents="none"
          colors={["transparent", "rgba(19,11,17,0.22)", "rgba(19,11,17,0.9)"]}
          locations={[0, 0.38, 1]}
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            bottom: 0,
            height: "55%",
          }}
        />
        {p.demo && <Text style={styles.demo}>Demo · AI portrait</Text>}
        {!!photos.length && (
          <>
            <View
              style={{
                position: "absolute",
                top: 12,
                left: 14,
                right: 14,
                flexDirection: "row",
                gap: 5,
              }}
            >
              {[0, ...photos.map((_, i) => i + 1)].map((i) => (
                <View
                  key={i}
                  style={{
                    flex: 1,
                    height: 3,
                    borderRadius: 2,
                    backgroundColor:
                      i === photo ? "white" : "rgba(255,255,255,.44)",
                  }}
                />
              ))}
            </View>
            {([-1, 1] as const).map((dir) => (
              <Pressable
                key={dir}
                accessibilityRole="button"
                accessibilityLabel={dir === 1 ? "Next photo" : "Previous photo"}
                disabled={busy}
                onPress={(e) => {
                  e.stopPropagation();
                  setPhoto?.(
                    (i) => (i + dir + photos.length + 1) % (photos.length + 1),
                  );
                }}
                style={{
                  position: "absolute",
                  top: "36%",
                  [dir === 1 ? "right" : "left"]: 8,
                  width: 44,
                  height: 52,
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <View
                  style={{
                    backgroundColor: "rgba(0,0,0,.32)",
                    padding: 6,
                    borderRadius: 18,
                  }}
                >
                  <Icon
                    name={dir === 1 ? "chevron-forward" : "chevron-back"}
                    color="white"
                    size={18}
                  />
                </View>
              </Pressable>
            ))}
          </>
        )}
        <View
          style={{
            position: "absolute",
            bottom: 16,
            left: 18,
            right: 16,
            gap: 4,
          }}
        >
          <View style={[s.row, { gap: 8 }]}>
            <Text
              numberOfLines={1}
              adjustsFontSizeToFit
              style={[
                styles.name,
                { flex: 1, color: "white", fontSize: 32, lineHeight: 40 },
              ]}
            >
              {p.name}, {p.age}
            </Text>
            <View
              style={{
                padding: 7,
                borderRadius: 20,
                backgroundColor: "rgba(255,255,255,.2)",
              }}
            >
              <Icon name="arrow-up-outline" size={19} color="white" />
            </View>
          </View>
          <View style={[s.row, { gap: 5 }]}>
            <Icon name="location-outline" size={15} color="white" />
            <Text
              numberOfLines={1}
              style={[s.small, { color: "white", flex: 1 }]}
            >
              {p.city}
              {p.profession ? "  ·  " + p.profession : ""}
            </Text>
          </View>
        </View>
      </View>
      <View style={styles.details}>
        <View style={[s.row, { gap: 5, marginBottom: 8 }]}>
          <Text
            numberOfLines={1}
            style={[styles.intent, { marginLeft: 0, flexShrink: 1 }]}
          >
            {p.intent}
          </Text>
          {tags.slice(0, 2).map((i) => (
            <Text
              key={i}
              accessibilityLabel={shared.includes(i)?"Shared interest: "+i:i}
              numberOfLines={1}
              style={[styles.interest, { flexShrink: 1 }]}
            >
              {shared.includes(i) && <><Icon name="heart-outline" size={14} color={C.brandTextOnTint}/>{" "}</>}
              {i}
            </Text>
          ))}
        </View>
        {!!p.bio && !!p.prompt && height >= 450 && (
          <Text numberOfLines={2} style={[s.small, { marginBottom: 6 }]}>
            {p.bio}
          </Text>
        )}
        <Text
          numberOfLines={2}
          style={[s.body, { fontSize: 16, lineHeight: 24 }]}
        >
          {p.prompt ? `“${p.prompt}”` : p.bio}
        </Text>
      </View>
    </>
  );
}
const MemoSwipeCard = React.memo(SwipeCard);

const useStyles = themedStyles(({ C, T }) =>
  StyleSheet.create({
    card: {
      borderRadius: T.radius.card,
      overflow: "hidden",
      backgroundColor: C.surface,
      borderWidth: 1,
      borderColor: C.line,
    },
    details: {
      paddingHorizontal: 16,
      paddingVertical: 12,
      backgroundColor: C.surface,
    },
    name: {
      ...T.type.title,
    },
    demo: {
      position: "absolute",
      top: 12,
      left: 12,
      backgroundColor: C.blush,
      color: C.brandTextOnTint,
      borderRadius: 10,
      paddingHorizontal: 10,
      paddingVertical: 5,
      overflow: "hidden",
      fontSize:12,fontFamily:T.font.strong,
      fontWeight: "600",
    },
    intent: {
      overflow: "hidden",
      backgroundColor: C.blush,
      color: C.brandTextOnTint,
      paddingHorizontal: 8,
      paddingVertical: 3,
      borderRadius: 8,
      fontSize:12,fontFamily:T.font.strong,
      marginLeft: 4,
    },
    interest: {
      overflow: "hidden",
      backgroundColor: C.lavender,
      color: C.ink,
      borderRadius: 12,
      paddingHorizontal: 9,
      paddingVertical: 5,
      fontSize:12,fontFamily:T.font.strong,
    },
  }),
);
