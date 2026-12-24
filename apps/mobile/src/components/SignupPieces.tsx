import React, { useEffect, useState, useRef } from "react";
import { Animated, Image, StyleSheet, View, Text, Easing } from "react-native";
import { router, useIsFocused } from "expo-router";
import { useTheme } from "../theme";
import { useReducedMotion } from "../lib/useReducedMotion";
import { INTERESTS, State } from "../lib/types";
import { Squish } from "./SignupScene";
import { useDrift, nativeMotion } from "./PaperSky";
import { Icon, IconName } from "./Icon";
import { Avatar, PersonImage } from "./ui";
import { useAppearance } from "./AppearanceProvider";

const stickers: Record<string, number> = {
  Woman: require("../../assets/pick-bloom.png"),
  Man: require("../../assets/pick-sun.png"),
  "Non-binary": require("../../assets/pick-star.png"),
  "Prefer not to say": require("../../assets/pick-cloud.png"),
  "Serious relationship": require("../../assets/pick-hearts.png"),
  Marriage: require("../../assets/pick-ring.png"),
  "Casual dating": require("../../assets/pick-date.png"),
  "Friendship first": require("../../assets/pick-chat.png"),
  "Still figuring it out": require("../../assets/pick-compass.png"),
};
const colors = ["#FFDFE6", "#FFEDC1", "#EBE1FF", "#D9F4F3", "#E1E9FF"];
const nights = ["#553043", "#513A32", "#443454", "#234442", "#303C56"];
export function SignupChoices({
  items,
  selected,
  toggle,
  illustrated = false,
}: {
  items: string[];
  selected: string[];
  toggle: (item: string) => void;
  illustrated?: boolean;
}) {
  const { C } = useTheme();
  const dark = useAppearance().mode === "dark";
  return (
    <View
      style={{
        flexDirection: "row",
        flexWrap: "wrap",
        gap: 10,
        marginTop: 12,
        marginBottom: 14,
      }}
    >
      {items.map((item, i) => {
        const active = selected.includes(item);
        return (
          <View key={item} style={{ width: "47%", flexGrow: 1 }}>
            <Squish
              fill
              checked={active}
              label={item}
              onPress={() => toggle(item)}
            >
              <View
                style={[
                  styles.choice,
                  {
                    backgroundColor: illustrated
                      ? (dark ? nights : colors)[i % 5]
                      : active
                        ? C.blush
                        : C.surface,
                    borderColor: active
                      ? C.primary
                      : dark
                        ? "#FFFFFF16"
                        : "#6F214612",
                    borderBottomColor: active
                      ? C.primary
                      : dark
                        ? "#19111C"
                        : "#6F214626",
                    minHeight: illustrated ? 115 : 48,
                  },
                ]}
              >
                {illustrated && (
                  <Image
                    source={stickers[item]}
                    accessible={false}
                    resizeMode="contain"
                    style={{ width: 76, height: 54 }}
                  />
                )}
                <Text
                  style={{
                    color: C.ink,
                    fontSize: illustrated ? 15 : 14,
                    fontWeight: "700",
                    textAlign: "center",
                    flexShrink: 1,
                  }}
                >
                  {item}
                </Text>
                {active && (
                  <View
                    style={{
                      position: "absolute",
                      top: illustrated ? 6 : 2,
                      right: illustrated ? 6 : 2,
                      backgroundColor: C.primary,
                      borderRadius: 12,
                      padding: 2,
                    }}
                  >
                    <Icon
                      name="checkmark"
                      size={illustrated ? 16 : 11}
                      color={dark ? "#371329" : "#fff"}
                    />
                  </View>
                )}
              </View>
            </Squish>
          </View>
        );
      })}
    </View>
  );
}

const interests: IconName[] = [
  "cafe",
  "trail-sign",
  "color-palette",
  "musical-notes",
  "restaurant",
  "airplane",
  "book",
  "camera",
  "fitness",
  "game-controller",
  "film",
  "footsteps",
];
type Flight = {
  id: number;
  icon: IconName;
  x: number;
  y: number;
  dx: number;
  dy: number;
};
function FlyingPick({ flight }: { flight: Flight }) {
  const [v] = useState(() => new Animated.Value(0));
  useEffect(() => {
    const move = Animated.timing(v, {
      toValue: 1,
      duration: 440,
      easing: Easing.out(Easing.quad),
      useNativeDriver: nativeMotion,
      isInteraction: false,
    });
    move.start();
    return () => move.stop();
  }, [v]);
  const interp = (a: number, b: number, c: number) =>
    v.interpolate({ inputRange: [0, 0.45, 1], outputRange: [a, b, c] });
  return (
    <Animated.View
      testID="interest-flight"
      pointerEvents="none"
      aria-hidden
      style={{
        position: "absolute",
        left: flight.x - 20,
        top: flight.y - 20,
        width: 40,
        height: 40,
        borderRadius: 24,
        backgroundColor: "#AC2859",
        alignItems: "center",
        justifyContent: "center",
        opacity: interp(1, 1, 0),
        transform: [
          { translateX: Animated.multiply(v, flight.dx) },
          { translateY: interp(0, flight.dy * 0.52 - 28, flight.dy) },
          { scale: interp(0.8, 1.3, 0.55) },
        ],
      }}
    >
      <Icon name={flight.icon} color="white" size={24} />
    </Animated.View>
  );
}
export function InterestGarden({
  me,
  name,
  values,
  toggle,
}: {
  me: State["me"];
  name: string;
  values: string[];
  toggle: (v: string) => void;
}) {
  const { s, C } = useTheme();
  const dark = useAppearance().mode === "dark";
  const drift = useDrift();
  const reduce = useReducedMotion();
  const [flight, setFlight] = useState<Flight | null>(null);
  const next = useRef(0);
  const origin = useRef<View>(null);
  const target = useRef<View>(null);
  const bubbles = useRef<(View | null)[]>([]);
  useEffect(() => {
    if (!flight) return;
    const timer = setTimeout(() => setFlight(null), 490);
    return () => clearTimeout(timer);
  }, [flight]);
  const pick = (v: string, i: number) => {
    const id = ++next.current;
    if (!reduce && !values.includes(v)) {
      origin.current?.measureInWindow((left, top) => {
        target.current?.measureInWindow((tx, ty, tw, th) => {
          bubbles.current[i]?.measureInWindow((x, y, w, h) => {
            if (id !== next.current || !w || !tw) return;
            setFlight({
              id,
              icon: interests[i],
              x: x + w / 2 - left,
              y: y + h / 2 - top,
              dx: tx + tw / 2 - x - w / 2,
              dy: ty + th / 2 - y - h / 2,
            });
          });
        });
      });
    } else setFlight(null);
    toggle(v);
  };
  return (
    <View
      ref={origin}
      collapsable={false}
      style={{ marginTop: 12, marginBottom: 22 }}
    >
      <View
        style={[
          s.row,
          { backgroundColor: C.lavender, borderRadius: 18, padding: 12 },
        ]}
      >
        <View ref={target} collapsable={false}>
          <Avatar person={me} size={44} />
        </View>
        <View style={{ flex: 1, gap: 3 }}>
          <Text numberOfLines={1} style={s.label}>
            {name || "Your profile"}
          </Text>
          <Text
            accessibilityLiveRegion="polite"
            style={[s.small, { color: C.textOnTint }]}
          >
            {values.length
              ? values.join(" · ")
              : "Tap a bubble to add it here."}
          </Text>
        </View>
      </View>
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "center",
          gap: 10,
          rowGap: 13,
          flexWrap: "wrap",
          marginTop: 18,
        }}
      >
        {INTERESTS.map((v, i) => {
          const checked = values.includes(v);
          return (
            <View
              ref={(el) => {
                bubbles.current[i] = el;
              }}
              collapsable={false}
              key={v}
            >
              <Squish label={v} checked={checked} onPress={() => pick(v, i)}>
                <Animated.View
                  style={{
                    transform: [
                      { translateY: Animated.multiply(drift, i % 2 ? 3 : -3) },
                    ],
                    paddingHorizontal: 13,
                    minHeight: 46,
                    borderRadius: 30,
                    flexDirection: "row",
                    gap: 6,
                    alignItems: "center",
                    backgroundColor: checked
                      ? "#A62852"
                      : (dark ? nights : colors)[i % 5],
                    borderBottomWidth: 3,
                    borderColor: checked ? "#721338" : "#641A380F",
                  }}
                >
                  <Icon
                    name={checked ? "checkmark" : interests[i]}
                    size={18}
                    color={checked ? "white" : C.brandTextOnTint}
                  />
                  <Text
                    style={{
                      fontWeight: "600",
                      fontSize: 14,
                      color: checked ? "white" : C.ink,
                    }}
                  >
                    {v}
                  </Text>
                </Animated.View>
              </Squish>
            </View>
          );
        })}
      </View>
      {flight && !reduce && <FlyingPick key={flight.id} flight={flight} />}
    </View>
  );
}

export function Confetti() {
  const [v] = useState(() => new Animated.Value(0));
  const reduce = useReducedMotion();
  useEffect(() => {
    if (reduce) return;
    const burst = Animated.timing(v, {
      toValue: 1,
      duration: 700,
      easing: Easing.linear,
      useNativeDriver: nativeMotion,
      isInteraction: false,
    });
    burst.start();
    return () => burst.stop();
  }, [reduce, v]);
  if (reduce) return null;
  return (
    <View
      testID="signup-confetti"
      aria-hidden
      pointerEvents="none"
      style={{ position: "absolute", top: 0, left: "50%", zIndex: 2 }}
    >
      {Array.from({ length: 22 }, (_, i) => {
        const x = (i % 2 ? 1 : -1) * (20 + ((i * 47) % 133));
        const y = -52 - ((i * 23) % 100);
        return (
          <Animated.View
            key={i}
            style={{
              width: 7,
              height: i % 2 ? 12 : 7,
              borderRadius: i % 3 ? 2 : 5,
              position: "absolute",
              backgroundColor: ["#FC528A", "#FFAB26", "#8562FD", "#23B9A4"][
                i % 4
              ],
              opacity: v.interpolate({
                inputRange: [0, 0.15, 0.73, 1],
                outputRange: [0, 1, 1, 0],
              }),
              transform: [
                {
                  translateX: v.interpolate({
                    inputRange: [0, 0.38, 1],
                    outputRange: [0, x * 0.69, x],
                  }),
                },
                {
                  translateY: v.interpolate({
                    inputRange: [0, 0.22, 0.42, 0.68, 1],
                    outputRange: [0, y * 0.8, y, y * 0.7, 28],
                  }),
                },
                {
                  rotate: v.interpolate({
                    inputRange: [0, 1],
                    outputRange: ["0deg", x * 4 + "deg"],
                  }),
                },
              ],
            }}
          />
        );
      })}
    </View>
  );
}
export function FirstPhoto({ me }: { me: State["me"] }) {
  const focused = useIsFocused();
  const prev = useRef(me.avatar_id);
  const [celebrate, setCelebrate] = useState(false);
  const [drop] = useState(() => new Animated.Value(1));
  const reduce = useReducedMotion();
  const { C, s } = useTheme();
  useEffect(() => {
    if (!celebrate) return;
    const cleanup = setTimeout(() => setCelebrate(false), 750);
    return () => clearTimeout(cleanup);
  }, [celebrate]);
  useEffect(() => {
    if (!focused || prev.current === me.avatar_id) return;
    const first = !prev.current;
    prev.current = me.avatar_id;
    if (!me.avatar_id || reduce) return;
    setCelebrate(first);
    drop.setValue(0);
    const spring = Animated.spring(drop, {
      toValue: 1,
      tension: 170,
      friction: 11,
      useNativeDriver: nativeMotion,
    });
    spring.start();
    return () => {
      spring.stop();
      drop.setValue(1);
    };
  }, [me.avatar_id, focused, reduce, drop]);
  const label = me.avatar_id ? "Change profile photo" : "Add profile photo";
  return (
    <View
      style={{
        alignItems: "center",
        paddingVertical: 8,
        gap: 12,
        marginBottom: 18,
      }}
    >
      <Text style={s.small}>Choose a photo that feels like you.</Text>
      <Animated.View
        style={{
          transform: [
            {
              translateY: drop.interpolate({
                inputRange: [0, 1],
                outputRange: [-60, 0],
              }),
            },
            {
              rotate: drop.interpolate({
                inputRange: [0, 1],
                outputRange: ["9deg", "-4deg"],
              }),
            },
          ],
        }}
      >
        <Squish
          label={label}
          onPress={() =>
            router.push({ pathname: "/compose", params: { kind: "avatar" } })
          }
        >
          <View
            style={{
              padding: 10,
              paddingBottom: 14,
              backgroundColor: "#fff",
              borderRadius: 9,
              borderWidth: 1,
              borderColor: "#F1D9DF",
              borderBottomWidth: 4,
              gap: 12,
            }}
          >
            <View
              style={{
                width: 172,
                aspectRatio: 1,
                alignItems: "center",
                justifyContent: "center",
                backgroundColor: C.blush,
                borderRadius: 4,
                overflow: "hidden",
              }}
            >
              {me.avatar_id ? (
                <PersonImage person={me} style={StyleSheet.absoluteFill} />
              ) : (
                <>
                  <Icon name="camera" color={C.brandTextOnTint} size={54} />
                  <View
                    style={{
                      position: "absolute",
                      left: 100,
                      top: 91,
                      backgroundColor: "#A62852",
                      borderRadius: 18,
                      padding: 5,
                      borderWidth: 2,
                      borderColor: "white",
                    }}
                  >
                    <Icon name="add" color="white" size={19} />
                  </View>
                </>
              )}
            </View>
            <Text
              style={{
                color: "#871F44",
                fontSize: 15,
                textAlign: "center",
                fontWeight: "700",
              }}
            >
              {label}
            </Text>
          </View>
        </Squish>
      </Animated.View>
      {celebrate && (
        <View pointerEvents="none" style={{ position: "absolute", top: 152 }}>
          <Confetti />
        </View>
      )}
    </View>
  );
}
const styles = StyleSheet.create({
  choice: {
    flexGrow: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 10,
    gap: 6,
    borderWidth: 2,
    borderBottomWidth: 4,
    borderRadius: 20,
  },
});
