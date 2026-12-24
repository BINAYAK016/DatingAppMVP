import React, { useEffect, useState } from "react";
import {
  Animated,
  Image,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "../theme";
import { useReducedMotion } from "../lib/useReducedMotion";
import { useAppearance } from "./AppearanceProvider";
import { AppearanceToggle } from "./AppearanceToggle";
import { nativeMotion, PaperSky, Spark, useDrift } from "./PaperSky";
import { Icon } from "./Icon";
import { IconButton, Page } from "./ui";

type Mood = "hello" | "wink" | "shy" | "cheer";
const ink = "#49152F";
function Buddy({
  mood,
  letter,
  drift,
}: {
  mood: Mood;
  letter: boolean;
  drift: Animated.Value;
}) {
  const reduced = useReducedMotion();
  const [lift] = useState(() => new Animated.Value(0));
  const [hands] = useState(() => new Animated.Value(0));
  const shy = mood === "shy";
  const happy = mood === "cheer";
  const pose = shy ? 1 : happy ? 2 : 0;
  useEffect(() => {
    if (reduced) {
      hands.setValue(pose);
      lift.setValue(0);
      return;
    }
    lift.setValue(0);
    const bounce = Animated.parallel([
      Animated.spring(hands, {
        toValue: pose,
        tension: 265,
        friction: 14,
        useNativeDriver: nativeMotion,
      }),
      Animated.sequence([
        Animated.timing(lift, {
          toValue: 1,
          duration: 95,
          useNativeDriver: nativeMotion,
        }),
        Animated.spring(lift, {
          toValue: 0,
          tension: 265,
          friction: 9,
          useNativeDriver: nativeMotion,
        }),
      ]),
    ]);
    bounce.start();
    return () => bounce.stop();
  }, [lift, hands, reduced, pose, mood]);
  const handAt = (a: number, b: number, c: number) =>
    hands.interpolate({
      inputRange: [0, 1, 2],
      outputRange: [a, b, c],
      extrapolate: "clamp",
    });
  return (
    <View
      aria-hidden
      pointerEvents="none"
      style={{ width: 160, height: 125, alignSelf: "center" }}
    >
      <View
        style={{
          position: "absolute",
          bottom: 0,
          left: 42,
          width: 76,
          height: 9,
          borderRadius: 40,
          backgroundColor: "#91204121",
        }}
      />
      <Animated.View
        style={{
          width: 160,
          height: 120,
          transform: [
            {
              translateY: Animated.add(
                Animated.multiply(drift, -5),
                Animated.multiply(lift, happy ? -13 : -5),
              ),
            },
            {
              rotate: lift.interpolate({
                inputRange: [0, 1],
                outputRange: ["0deg", happy ? "6deg" : "-5deg"],
              }),
            },
          ],
        }}
      >
        <Image
          source={require("../../assets/heart-buddy.png")}
          fadeDuration={0}
          style={{ width: 160, height: 120 }}
        />
        {[-1, 1].map((side) => (
          <View
            key={side}
            style={{
              position: "absolute",
              top: 41,
              left: 74 + side * 20,
              width: 12,
              height: 17,
              justifyContent: "center",
              alignItems: "center",
            }}
          >
            {happy || (side === 1 && mood === "wink") ? (
              <View
                style={{
                  width: 14,
                  height: 9,
                  borderTopWidth: 4,
                  borderLeftWidth: 3,
                  borderRightWidth: 3,
                  borderColor: ink,
                  borderTopLeftRadius: 12,
                  borderTopRightRadius: 12,
                }}
              />
            ) : (
              <View
                style={{
                  width: 10,
                  height: 15,
                  backgroundColor: ink,
                  borderRadius: 10,
                }}
              >
                <View
                  style={{
                    width: 4,
                    height: 4,
                    backgroundColor: "white",
                    borderRadius: 4,
                    left: 2,
                    top: 2,
                  }}
                />
              </View>
            )}
          </View>
        ))}
        <View
          style={{
            position: "absolute",
            left: 72,
            top: 57,
            width: 16,
            height: shy ? 5 : happy ? 15 : 10,
            overflow: "hidden",
            backgroundColor: ink,
            borderRadius: 3,
            borderBottomLeftRadius: 10,
            borderBottomRightRadius: 10,
          }}
        >
          {!shy && (
            <View
              style={{
                width: 14,
                height: 10,
                left: 3,
                borderRadius: 10,
                top: happy ? 7 : 5,
                backgroundColor: "#ffb09f",
              }}
            />
          )}
        </View>
        {letter && (
          <Image
            source={require("../../assets/heart-letter.png")}
            fadeDuration={0}
            style={{
              width: 56,
              height: 37,
              position: "absolute",
              left: 52,
              top: 71,
              transform: [{ rotate: "-8deg" }],
            }}
          />
        )}
        {[-1, 1].map((side) => (
          <Animated.Image
            key={side}
            source={require("../../assets/heart-glove.png")}
            fadeDuration={0}
            style={{
              position: "absolute",
              left: 61,
              top: 32,
              width: 38,
              height: 38,
              transform: [
                {
                  translateX: handAt(
                    side * (letter ? 36 : 54),
                    side * 19,
                    side * 61,
                  ),
                },
                {
                  translateY: handAt(
                    letter ? 35 : side === 1 ? -9 : 24,
                    -1,
                    -24,
                  ),
                },
                { scaleX: -side },
                {
                  rotate: hands.interpolate({
                    inputRange: [0, 1, 2],
                    outputRange: [
                      letter ? "60deg" : side === 1 ? "-24deg" : "-65deg",
                      "14deg",
                      "-28deg",
                    ],
                  }),
                },
              ],
            }}
          />
        ))}
      </Animated.View>
      <View style={{ position: "absolute", left: -12, top: 23 }}>
        <Spark size={18} color="#ffac32" />
      </View>
      <View style={{ position: "absolute", right: -4, top: 69 }}>
        <Spark size={12} color="#fffbed" />
      </View>
    </View>
  );
}

export function Squish({
  children,
  label,
  onPress,
  fill,
  checked,
  disabled = false,
  loading = false,
}: {
  children: React.ReactNode;
  label: string;
  onPress: () => void;
  checked?: boolean;
  fill?: boolean;
  disabled?: boolean;
  loading?: boolean;
}) {
  const reduce = useReducedMotion();
  const [scale] = useState(() => new Animated.Value(1));
  const press = (toValue: number) => {
    if (!reduce)
      Animated.spring(scale, {
        toValue,
        tension: 340,
        friction: 9,
        useNativeDriver: nativeMotion,
      }).start();
  };
  return (
    <Animated.View
      style={{
        flexGrow: fill ? 1 : 0,
        transform: [{ scale: reduce ? 1 : scale }],
      }}
    >
      <Pressable
        accessibilityRole={checked === undefined ? "button" : "checkbox"}
        accessibilityLabel={label}
        accessibilityState={{ disabled, busy: loading, checked }}
        aria-checked={checked}
        disabled={disabled}
        onPressIn={() => press(0.955)}
        onPressOut={() => press(1)}
        onPress={onPress}
        style={({ pressed }) => ({
          flexGrow: fill ? 1 : 0,
          opacity: disabled && !loading ? 0.62 : pressed ? 0.9 : 1,
        })}
      >
        {children}
      </Pressable>
    </Animated.View>
  );
}

export function SignupButton({
  title,
  onPress,
  loading,
  disabled,
}: {
  title: string;
  onPress: () => void;
  loading: boolean;
  disabled: boolean;
}) {
  return (
    <Squish
      label={title}
      onPress={onPress}
      disabled={disabled || loading}
      loading={loading}
    >
      <View style={styles.button}>
        <Text style={styles.buttonText}>{title}</Text>
        <Icon
          name={loading ? "hourglass-outline" : "arrow-forward"}
          color="white"
          size={21}
        />
      </View>
    </Squish>
  );
}

const skies = [
  ["#FFBC95", "#FFDFCD", "#FFB9CD"],
  ["#FFA6C4", "#FFDCE5", "#E6CCFF"],
  ["#B6E7F8", "#ECD8FF", "#FFB8C8"],
  ["#B2EAD9", "#FFF0C8", "#FFC6CF"],
  ["#FFC0DC", "#FFCCB4", "#FFE89E"],
] as const;
const nightSkies = [
  ["#6C3739", "#442236", "#352133"],
  ["#682D50", "#4A2842", "#33243C"],
  ["#2B475E", "#392B50", "#492037"],
  ["#254B47", "#3D343E", "#452436"],
  ["#65254A", "#533041", "#3D242A"],
] as const;

export function SignupScene({
  children,
  footer,
  verify = false,
  profileStep,
  title,
  actions,
  mood,
  line,
  onBack,
}: {
  children: React.ReactNode;
  footer: React.ReactNode;
  verify?: boolean;
  profileStep?: number;
  title?: string;
  actions?: React.ReactNode;
  mood: Mood;
  line: string;
  onBack?: () => void;
}) {
  const { height } = useWindowDimensions();
  const { top, bottom } = useSafeAreaInsets();
  const { mode } = useAppearance();
  const { C } = useTheme();
  const dark = mode === "dark";
  const drift = useDrift();
  const compact = height < 750 || profileStep !== undefined;
  const sky =
    profileStep !== undefined ? (dark ? nightSkies : skies)[profileStep] : null;
  return (
    <Page padding={0} footer={actions}>
      <LinearGradient
        colors={
          sky ??
          (dark
            ? verify
              ? ["#422949", "#302337", "#2b1925"]
              : ["#60283D", "#3A2330", "#251b23"]
            : verify
              ? ["#D7C5FF", "#FFE0EF", "#FFDBCE"]
              : ["#FFADB9", "#FFD7C4", "#FFEAF1"])
        }
        start={{ x: 0.06, y: 0 }}
        end={{ x: 0.76, y: 1 }}
        style={{
          minHeight: height - top - bottom,
          overflow: "hidden",
          paddingHorizontal: 16,
        }}
      >
        <PaperSky dark={dark} drift={drift} />
        <View
          style={{
            width: "100%",
            maxWidth: 448,
            alignSelf: "center",
            paddingTop: 12,
            paddingBottom: 14,
            flexGrow: 1,
          }}
        >
          <View style={styles.toolbar}>
            {onBack ? (
              <View style={{ backgroundColor: C.bg + "C9", borderRadius: 23 }}>
                <IconButton name="arrow-back" label="Back" onPress={onBack} />
              </View>
            ) : (
              <View style={{ width: 44 }} />
            )}
            {profileStep !== undefined ? (
              <View style={{ gap: 4, alignItems: "center", flexShrink: 1 }}>
                <Text
                  style={{
                    fontWeight: "800",
                    letterSpacing: 1,
                    color: dark ? C.ink : ink,
                    fontSize: 12,
                  }}
                >
                  STEP {profileStep + 1} OF 5
                </Text>
                <View style={{ flexDirection: "row", gap: 4 }}>
                  {skies.map((_, i) => (
                    <View
                      key={i}
                      style={{
                        height: 6,
                        borderRadius: 4,
                        width: i === profileStep ? 25 : 12,
                        backgroundColor:
                          i <= profileStep
                            ? dark
                              ? "#FFAFBD"
                              : "#98234D"
                            : "#ffffff9e",
                      }}
                    />
                  ))}
                </View>
              </View>
            ) : (
              <View
                style={styles.steps}
                accessibilityLabel={
                  verify ? "Email verification" : "Create account"
                }
              >
                <Icon
                  name={verify ? "checkmark-circle" : "person-add"}
                  color={dark ? "#FFF5E2" : "#8D2349"}
                  size={16}
                />
                <View
                  style={{
                    height: 5,
                    borderRadius: 6,
                    width: 32,
                    backgroundColor: dark ? "#FF9CB5" : "#AE355B",
                  }}
                />
                <View
                  style={{
                    height: 5,
                    borderRadius: 6,
                    width: 32,
                    backgroundColor: verify
                      ? dark
                        ? "#FF9CB5"
                        : "#AE355B"
                      : "#ffffffa8",
                  }}
                />
                <Icon
                  name="mail"
                  color={dark ? "#FFE1EB" : "#8D2349"}
                  size={17}
                />
              </View>
            )}
            <AppearanceToggle compact />
          </View>
          <View
            style={{
              flexGrow: 1,
              justifyContent: "center",
              marginTop: compact ? 0 : 8,
            }}
          >
            <Buddy mood={mood} letter={verify} drift={drift} />
            <Text
              accessibilityRole="header"
              style={[
                styles.title,
                {
                  fontSize: compact ? 27 : 31,
                  color: dark ? C.ink : "#551632",
                },
              ]}
            >
              {title ?? (verify ? "Check your inbox" : "Let’s get started")}
            </Text>
            <Text
              style={{
                textAlign: "center",
                fontSize: 15,
                lineHeight: 21,
                color: dark ? C.textOnTint : "#75314C",
                marginTop: 3,
                marginBottom: compact ? 12 : 18,
              }}
            >
              {line}
            </Text>
            <View
              style={[
                styles.card,
                {
                  backgroundColor: dark ? "#30232E" : "#FFFAF5",
                  borderColor: dark ? "#624152" : "#FFFFFF",
                  borderBottomColor: dark ? "#1c1420" : "#F5BAC1",
                },
              ]}
            >
              {children}
            </View>
            {footer}
          </View>
        </View>
      </LinearGradient>
    </Page>
  );
}

const styles = StyleSheet.create({
  toolbar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 4,
  },
  steps: { flexDirection: "row", alignItems: "center", gap: 5, marginLeft: 16 },
  title: {
    fontWeight: "800",
    letterSpacing: -1,
    textAlign: "center",
    marginTop: 8,
  },
  card: {
    padding: 18,
    borderRadius: 30,
    borderWidth: 2,
    borderBottomWidth: 5,
    ...(Platform.OS === "web" ? { boxShadow: "0 10px 28px #84184210" } : {}),
  },
  button: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    padding: 14,
    minHeight: 56,
    gap: 12,
    backgroundColor: "#A62852",
    borderBottomWidth: 4,
    borderBottomColor: "#741837",
    borderRadius: 20,
  },
  buttonText: {
    color: "#fff",
    fontSize: 17,
    fontWeight: "700",
    flexShrink: 1,
    textAlign: "center",
  },
});
