import { useAppearance } from "../../components/AppearanceProvider";
import { useTheme, themedStyles } from "../../theme";
import React, { useRef, useState } from "react";
import {
  Animated,
  PanResponder,
  Platform,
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
import { randomUUID } from "expo-crypto";
import * as Haptics from "expo-haptics";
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
import { useStore } from "../../lib/store";
import { useReducedMotion } from "../../lib/useReducedMotion";

function DiscoveryPreferences({ close }: { close: () => void }) {
  const st = useStore(),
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
        <Text accessibilityRole="alert" style={[s.body, { color: C.primary }]}>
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

  const st = useStore();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const [match, setMatch] = useState<Person | null>(null);
  const [filters, setFilters] = useState(false);
  const inFlight = useRef(false);
  const scrollSize = useRef({ viewport: 0, content: 0 });
  // Read the latest layout inside gesture callbacks, including before both
  // measurements arrive. Unknown layout must never trap vertical scrolling.
  const canScrollVertically = () => {
    const { viewport, content } = scrollSize.current;
    return viewport <= 0 || content <= 0 || content > viewport + 1;
  };
  const retry = useRef<{
    target: string;
    action: string;
    clientId: string;
  } | null>(null);
  const p = st.data?.discover[0];
  const quota = /daily|allowance|limit reached|out of likes/i.test(error);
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
  const decide = async (action: "like" | "pass" | "super") => {
    if (!p || inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError("");
    if (retry.current?.target !== p.id || retry.current?.action !== action)
      retry.current = { target: p.id, action, clientId: randomUUID() };
    try {
      const result = await st.request(`/discovery/${p.id}`, retry.current);
      retry.current = null;
      if (result.matched) setMatch(p);
      else if (action === "super")
        st.toast("Super Like saved. It stays private until you both match.");
      else if (action === "like")
        st.toast("Like sent. Match when you both choose each other.");
      if (
        result.matched ||
        !result.id ||
        !st.data ||
        st.data.discover.length < 2
      )
        await st.refresh();
      else {
        st.advanceDiscovery(st.data.me.id, p.id, result.id);
        if (st.data.discover.length <= 3) void st.refresh();
      }
    } catch (e: any) {
      if (e.status === 404 || e.status === 410) {
        await st.refresh();
        st.toast(
          "This profile is no longer available. We’ve refreshed your suggestions.",
        );
        return;
      }
      setError(e.message);
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  };
  return (
    <SafeAreaView edges={["top"]} style={{ flex: 1, backgroundColor: C.bg }}>
      <ScrollView
        testID="discovery-scroll"
        style={{ flex: 1 }}
        onLayout={(event) => {
          scrollSize.current.viewport = event.nativeEvent.layout.height;
        }}
        onContentSizeChange={(_, contentHeight) => {
          scrollSize.current.content = contentHeight;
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
              disabled={busy}
              onPress={async () => {
                setBusy(true);
                try {
                  await st.request(`/discovery-undo/${st.data!.undoId}`, {});
                  await st.refresh();
                } catch (e: any) {
                  st.toast(e.message);
                } finally {
                  setBusy(false);
                }
              }}
            />
          )}
          <IconButton
            name="options-outline"
            label="Discovery preferences"
            onPress={() => setFilters(true)}
          />
        </View>
        {p ? (
          <SwipeCard
            key={p.id}
            person={p}
            busy={busy}
            height={cardHeight}
            canScrollVertically={canScrollVertically}
            onDecide={decide}
          />
        ) : (
          <View
            style={{ flex: 1, justifyContent: "center", paddingBottom: 40 }}
          >
            <Empty
              title={
                st.data?.me.paused
                  ? "You’re taking a pause"
                  : "You’re all caught up"
              }
              body={
                st.data?.me.paused
                  ? "Resume discovery in Profile whenever you feel ready."
                  : "New connections take a little time. Catch up with your matches or try a wider set of preferences."
              }
            />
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
        visible={!!error}
        onClose={() => setError("")}
        title={quota ? "Today’s limit reached" : "Let’s try again"}
      >
        <Text style={[s.body, { marginBottom: 12 }]}>
          {humanMessage(error)}
        </Text>
        <Text style={[s.small, { marginBottom: 24 }]}>
          {quota
            ? "Your profile is still here. You can come back later or review your membership."
            : "Your card is still here. Close this message and tap the same action to retry."}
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
        <Button title="Back to the profile" onPress={() => setError("")} />
      </BottomSheet>
    </SafeAreaView>
  );
}

function SwipeCard({
  person: p,
  busy,
  height,
  canScrollVertically,
  onDecide,
}: {
  person: Person;
  busy: boolean;
  height: number;
  canScrollVertically: () => boolean;
  onDecide: (action: "like" | "pass" | "super") => Promise<void>;
}) {
  const { C, s } = useTheme();
  const styles = useStyles();

  const { data } = useStore();
  const { t } = useAppearance();
  const shared = p.interests.filter((i) => data?.me.interests.includes(i));
  const tags = [
    ...shared,
    ...p.interests.filter((i) => !shared.includes(i)),
  ].slice(0, 3);
  const photos = p.demo
    ? []
    : (p.media ?? []).filter((m) => m.kind !== "video" && m.id !== p.avatar_id);
  const [photo, setPhoto] = useState(0);
  const [position] = useState(() => new Animated.ValueXY());
  const [animating, setAnimating] = useState(false);
  const dragged = useRef(false);
  const verticalGesture = useRef(false);
  const reduced = useReducedMotion();
  const snapBack = () => {
    if (reduced) {
      position.setValue({ x: 0, y: 0 });
      setAnimating(false);
      return;
    }
    Animated.spring(position, {
      toValue: { x: 0, y: 0 },
      useNativeDriver: true,
      friction: 7,
    }).start(() => setAnimating(false));
  };
  const choose = (action: "like" | "pass" | "super") => {
    if (animating || busy) return;
    setAnimating(true);
    if (Platform.OS !== "web") void Haptics.selectionAsync().catch(() => {});
    Animated.timing(position, {
      toValue:
        action === "super"
          ? { x: 0, y: -140 }
          : { x: action === "like" ? 160 : -160, y: 0 },
      duration: reduced ? 0 : 180,
      useNativeDriver: true,
    }).start(() => {
      void onDecide(action).finally(snapBack);
    });
  };
  // Gesture refs are accessed only by touch callbacks.
  // eslint-disable-next-line react-hooks/refs
  const responder = PanResponder.create({
    onStartShouldSetPanResponderCapture: () => {
      dragged.current = false;
      return false;
    },
    onPanResponderGrant: () => {
      dragged.current = false;
      verticalGesture.current = !canScrollVertically();
    },
    // When the page overflows, leave vertical movement to its ScrollView.
    // Claim horizontal drags in capture phase before the nested Pressable.
    onMoveShouldSetPanResponderCapture: (_, g) =>
      !busy &&
      !animating &&
      ((Math.abs(g.dx) > 16 && Math.abs(g.dx) > Math.abs(g.dy)) ||
        (!canScrollVertically() &&
          g.dy < -22 &&
          Math.abs(g.dy) > Math.abs(g.dx))),
    onMoveShouldSetPanResponder: (_, g) =>
      !busy &&
      !animating &&
      (canScrollVertically()
        ? Math.abs(g.dx) > 16 && Math.abs(g.dx) > Math.abs(g.dy)
        : Math.abs(g.dx) > 16 || g.dy < -22),
    onPanResponderTerminationRequest: () => false,
    onPanResponderMove: (_, g) => {
      if (Math.abs(g.dx) > 8 || Math.abs(g.dy) > 8) dragged.current = true;
      if (canScrollVertically()) verticalGesture.current = false;
      if (!busy)
        position.setValue({
          x: g.dx,
          y: verticalGesture.current ? Math.min(g.dy, 40) : 0,
        });
    },
    onPanResponderRelease: (_, g) => {
      if (busy) return snapBack();
      if (
        verticalGesture.current &&
        !canScrollVertically() &&
        g.dy < -90 &&
        Math.abs(g.dy) > Math.abs(g.dx)
      )
        choose("super");
      else if (g.dx > 80) choose("like");
      else if (g.dx < -80) choose("pass");
      else if (Math.abs(g.dx) < 8 && Math.abs(g.dy) < 8) {
        snapBack();
        if (Platform.OS !== "web") router.push(`/profile/${p.id}`);
      } else snapBack();
    },
    onPanResponderTerminate: snapBack,
  });
  const rotate = position.x.interpolate({
    inputRange: [-200, 0, 200],
    outputRange: ["-8deg", "0deg", "8deg"],
    extrapolate: "clamp",
  });
  const likeOpacity = position.x.interpolate({
    inputRange: [20, 90],
    outputRange: [0, 1],
    extrapolate: "clamp",
  });
  const passOpacity = position.x.interpolate({
    inputRange: [-90, -20],
    outputRange: [1, 0],
    extrapolate: "clamp",
  });
  const superOpacity = position.y.interpolate({
    inputRange: [-100, -30],
    outputRange: [1, 0],
    extrapolate: "clamp",
  });
  return (
    <>
      <View>
        {!reduced && data?.discover[1] && !data.me.data_saver && (
          <Animated.View
            pointerEvents="none"
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            aria-hidden
            style={[
              StyleSheet.absoluteFill,
              {
                borderRadius: 26,
                overflow: "hidden",
                transform: [{ scale: 0.965 }],
                opacity: position.x.interpolate({
                  inputRange: [-110, 0, 110],
                  outputRange: [0.8, 0, 0.8],
                  extrapolate: "clamp",
                }),
              },
            ]}
          >
            <PersonImage
              person={data.discover[1]}
              style={StyleSheet.absoluteFill}
            />
          </Animated.View>
        )}
        <Animated.View
          {...responder.panHandlers}
          style={{
            transform: [
              ...position.getTranslateTransform(),
              { rotate: reduced ? "0deg" : rotate },
            ],
          }}
        >
          <Pressable
            accessibilityRole="button"
            testID="discovery-profile"
            accessibilityHint="Opens the full profile."
            disabled={busy}
            onPress={() => {
              if (Platform.OS !== "web" || !dragged.current)
                router.push(`/profile/${p.id}`);
            }}
            style={styles.card}
          >
            <View
              style={{
                height: Math.max(
                  220,
                  height - (p.bio && p.prompt && height >= 450 ? 158 : 110),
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
                <PersonImage person={p} style={StyleSheet.absoluteFill} />
              )}
              <LinearGradient
                pointerEvents="none"
                colors={[
                  "transparent",
                  "rgba(19,11,17,0.22)",
                  "rgba(19,11,17,0.9)",
                ]}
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
                      accessibilityLabel={
                        dir === 1 ? "Next photo" : "Previous photo"
                      }
                      disabled={busy}
                      onPress={(e) => {
                        e.stopPropagation();
                        setPhoto(
                          (i) =>
                            (i + dir + photos.length + 1) % (photos.length + 1),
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
                      { flex: 1, color: "white", fontSize: 33, lineHeight: 41 },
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
                    numberOfLines={1}
                    style={[styles.interest, { flexShrink: 1 }]}
                  >
                    {shared.includes(i) ? "♥ " : ""}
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
                style={[s.body, { fontSize: 15, lineHeight: 21 }]}
              >
                {p.prompt ? `“${p.prompt}”` : p.bio}
              </Text>
            </View>
            {(
              [
                ["LIKE", likeOpacity, -12],
                ["PASS", passOpacity, 12],
                ["SUPER LIKE", superOpacity, 0],
              ] as const
            ).map(([label, opacity, tilt]) => (
              <Animated.View
                key={label}
                pointerEvents="none"
                aria-hidden
                accessibilityElementsHidden
                importantForAccessibility="no-hide-descendants"
                style={{
                  position: "absolute",
                  top: 90,
                  alignSelf: "center",
                  borderWidth: 3,
                  borderColor: C.white,
                  padding: 12,
                  borderRadius: 8,
                  opacity,
                  transform: [{ rotate: `${tilt}deg` }],
                }}
              >
                <Text
                  style={{ color: C.white, fontSize: 28, fontWeight: "800" }}
                >
                  {label}
                </Text>
              </Animated.View>
            ))}
          </Pressable>
        </Animated.View>
      </View>
      <View
        style={{
          minHeight: 96,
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
            ["super", "Super Like", "star", C.lavender, C.primary, 52],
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
const useStyles = themedStyles(({ C, T }) =>
  StyleSheet.create({
    card: {
      borderRadius: 28,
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
      fontFamily: T.font.editorial,
      fontSize: 28,
      lineHeight: 34,
      fontWeight: "400",
      color: C.ink,
      letterSpacing: -0.5,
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
      fontSize: 11,
      fontWeight: "600",
    },
    intent: {
      overflow: "hidden",
      backgroundColor: C.blush,
      color: C.brandTextOnTint,
      paddingHorizontal: 8,
      paddingVertical: 3,
      borderRadius: 8,
      fontSize: 11,
      marginLeft: 4,
    },
    interest: {
      overflow: "hidden",
      backgroundColor: C.lavender,
      color: C.ink,
      borderRadius: 12,
      paddingHorizontal: 9,
      paddingVertical: 5,
      fontSize: 11,
    },
  }),
);
