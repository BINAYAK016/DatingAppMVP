import { useAppearance } from "./AppearanceProvider";
import { useTheme, themedStyles } from "../theme";
import React, { useEffect, useState } from "react";
import { useReducedMotion } from "../lib/useReducedMotion";
import {
  Animated,
  AppState,
  Easing,
  Image,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { PaperSky, Petal, nativeMotion, useDrift } from "./PaperSky";
import { useSafeAreaInsets } from "react-native-safe-area-context";

const cranes = require("../../assets/sangai-cranes.png");

export function BrandMark({ width }: { width: number }) {
  return (
    <Image
      source={cranes}
      resizeMode="contain"
      accessible={false}
      style={{ width, height: (width * 651) / 1068 }}
    />
  );
}

// One native clock drives the two paper birds. The wing pivots at its
// lower fold; the arches only appear as the two beaks draw together.
const body = require("../../assets/crane-body.png");
const wing = require("../../assets/crane-wing.png");
const arch = require("../../assets/crane-arch.png");

function FlyingCrane({
  progress,
  width,
  side,
}: {
  progress: Animated.Value;
  width: number;
  side: -1 | 1;
}) {
  const half = width / 2;
  const height = (width * 390) / 640;
  const frame = { width: half, height };
  // Sample the arc once per render. The native clock interpolates each frame.
  const flight = Array.from({ length: 33 }, (_, i) => i / 32);
  const arc = flight.map((t) => {
    const u = Math.min(1, t / 0.78);
    return {
      x: 1.05 * (1 - u) ** 2,
      y: (0.12 - 1.28 * u) * (1 - u) ** 2,
      scale: 0.46 + 0.54 * u * u * (3 - 2 * u),
      tilt: (-21 + 54 * u) * (1 - u),
    };
  });
  const beat = progress.interpolate({
    inputRange: [0, 0.1, 0.21, 0.33, 0.45, 0.57, 0.72, 1],
    outputRange: [1, 0.25, 1, 0.33, 1, 0.54, 1, 1],
  });
  const hinge = height * (250 / 390 - 0.5);
  return (
    <Animated.View
      testID={side === -1 ? "crane-left" : "crane-right"}
      style={[
        frame,
        {
          opacity: progress.interpolate({
            inputRange: [0, 0.12, 1],
            outputRange: [0, 1, 1],
          }),
          transform: [
            {
              translateX: progress.interpolate({
                inputRange: flight,
                outputRange: arc.map((p) => p.x * side * width),
              }),
            },
            {
              translateY: progress.interpolate({
                inputRange: flight,
                outputRange: arc.map((p) => p.y * width),
              }),
            },
            {
              scale: progress.interpolate({
                inputRange: flight,
                outputRange: arc.map((p) => p.scale),
              }),
            },
            { scaleX: -side },
            {
              rotate: progress.interpolate({
                inputRange: flight,
                outputRange: arc.map((p) => p.tilt + "deg"),
              }),
            },
          ],
        },
      ]}
    >
      <Animated.Image
        source={arch}
        accessible={false}
        fadeDuration={0}
        style={[
          StyleSheet.absoluteFill,
          frame,
          {
            opacity: progress.interpolate({
              inputRange: [0, 0.54, 0.76, 1],
              outputRange: [0, 0, 1, 1],
            }),
          },
        ]}
      />
      <Image
        source={body}
        accessible={false}
        fadeDuration={0}
        style={[StyleSheet.absoluteFill, frame]}
      />
      <Animated.Image
        source={wing}
        accessible={false}
        fadeDuration={0}
        style={[
          StyleSheet.absoluteFill,
          frame,
          {
            transform: [
              { translateY: hinge },
              { scaleY: beat },
              { translateY: -hinge },
            ],
          },
        ]}
      />
    </Animated.View>
  );
}

function WelcomeFlight({
  width,
  progress,
  still,
  drift,
  dark,
}: {
  width: number;
  progress: Animated.Value;
  still: boolean;
  drift: Animated.Value;
  dark: boolean;
}) {
  const height = (width * 390) / 640;
  return (
    <Animated.View
      testID="welcome-cranes"
      pointerEvents="none"
      style={{
        width,
        height,
        alignItems: "center",
        justifyContent: "center",
        transform: [
          {
            translateY: drift.interpolate({
              inputRange: [0, 1],
              outputRange: [0, -5],
            }),
          },
        ],
      }}
    >
      <Animated.Image
        source={require("../../assets/paper-glow.png")}
        accessible={false}
        fadeDuration={0}
        style={{
          position: "absolute",
          width: width * 1.62,
          height: width * 1.62,
          opacity: still
            ? dark
              ? 0.21
              : 0.82
            : progress.interpolate({
                inputRange: [0, 0.53, 0.76, 1],
                outputRange: dark ? [0, 0, 0.44, 0.21] : [0.18, 0.26, 1, 0.82],
              }),
          transform: [
            {
              scale: still
                ? 1
                : progress.interpolate({
                    inputRange: [0, 0.57, 0.78, 1],
                    outputRange: [0.6, 0.65, 1.2, 1],
                  }),
            },
          ],
        }}
      />
      {!still && (
        <>
          <View style={{ flexDirection: "row", direction: "ltr" }}>
            <FlyingCrane progress={progress} width={width} side={-1} />
            <FlyingCrane progress={progress} width={width} side={1} />
          </View>
          {[-2.83, -2.32, -1.32, -0.55, 0.14, 0.72, 2.63].map((angle, i) => {
            const distance = progress.interpolate({
              inputRange: [0, 0.65, 0.87, 1],
              outputRange: [0, 0, 0.47, 0.6],
            });
            return (
              <Animated.View
                key={i}
                style={{
                  position: "absolute",
                  opacity: progress.interpolate({
                    inputRange: [0, 0.66, 0.76, 0.87, 1],
                    outputRange: [0, 0, 1, 0.97, 0],
                  }),
                  transform: [
                    {
                      translateX: Animated.multiply(
                        distance,
                        width * Math.cos(angle),
                      ),
                    },
                    {
                      translateY: Animated.multiply(
                        distance,
                        height * Math.sin(angle),
                      ),
                    },
                    {
                      rotate: progress.interpolate({
                        inputRange: [0.65, 1],
                        outputRange: ["0deg", angle * 75 + "deg"],
                        extrapolate: "clamp",
                      }),
                    },
                  ],
                }}
              >
                <Petal
                  size={12 + (i % 3) * 4}
                  color={i % 2 ? "#ed739a" : "#ffab91"}
                />
              </Animated.View>
            );
          })}
        </>
      )}
      <Animated.View
        testID="joined-cranes"
        style={[
          StyleSheet.absoluteFill,
          {
            opacity: still
              ? 1
              : progress.interpolate({
                  inputRange: [0, 0.73, 0.79, 1],
                  outputRange: [0, 0, 1, 1],
                }),
          },
        ]}
      >
        <BrandMark width={width} />
      </Animated.View>
    </Animated.View>
  );
}

export function WelcomeBrand({
  onRegister,
  onLogin,
  onExplore,
}: {
  onRegister: () => void;
  onLogin: () => void;
  onExplore?: () => void;
}) {
  const { t, mode } = useAppearance();
  const dark = mode === "dark";
  const { C } = useTheme();
  const styles = useStyles();

  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const desktop = width >= 1024;
  const reduced = useReducedMotion();
  const [progress] = useState(() => new Animated.Value(0));
  const [settled, setSettled] = useState(false);
  const still = reduced || settled;
  const drift = useDrift(settled);
  useEffect(() => {
    if (still) return;
    progress.setValue(0);
    const animation = Animated.timing(progress, {
      toValue: 1,
      duration: 2460,
      easing: Easing.linear,
      useNativeDriver: nativeMotion,
      isInteraction: false,
    });
    const sub = AppState.addEventListener("change", (state) => {
      if (state !== "active") setSettled(true);
    });
    animation.start(({ finished }) => {
      if (finished) setSettled(true);
    });
    return () => {
      sub.remove();
      animation.stop();
    };
  }, [progress, still]);
  const fadeUp = (start: number) => {
    if (still) return {};
    const opacity = progress.interpolate({
      inputRange: [start, start + 0.115],
      outputRange: [0, 1],
      extrapolate: "clamp",
    });
    return {
      opacity,
      transform: [
        {
          translateY: opacity.interpolate({
            inputRange: [0, 1],
            outputRange: [10, 0],
          }),
        },
      ],
    };
  };
  return (
    <LinearGradient
      colors={dark ? C.welcome : ["#FFD6DF", "#FFF4EE", "#FFB6BA"]}
      locations={[0, 0.48, 1]}
      start={{ x: 0.25, y: 0 }}
      end={{ x: 0.8, y: 1 }}
      style={[
        styles.panel,
        {
          minHeight: Math.max(480, height - insets.top - insets.bottom),
        },
      ]}
    >
      <Image
        source={require("../../assets/rose-peaks.png")}
        resizeMode="stretch"
        accessible={false}
        style={{
          position: "absolute",
          width: "100%",
          height: Math.min(370, height * 0.4),
          bottom: 0,
          opacity: dark ? 0.22 : 0.38,
        }}
      />
      <PaperSky dark={dark} drift={drift} />
      <View style={styles.identity} pointerEvents="none">
        <WelcomeFlight
          width={Math.min(width * 0.58, desktop ? 260 : 232, height * 0.33)}
          progress={progress}
          drift={drift}
          still={still}
          dark={dark}
        />
        <Animated.Text
          accessibilityRole="header"
          style={[
            styles.wordmark,
            desktop && styles.largeWordmark,
            fadeUp(0.745),
          ]}
        >
          Sangai
        </Animated.Text>
        <Animated.Text
          style={[
            {
              fontSize: 18,
              lineHeight: 26,
              letterSpacing: 0.45,
              color: dark ? C.textOnTint : "#82445B",
              textAlign: "center",
            },
            fadeUp(0.875),
          ]}
        >
          {t("Better, Sangai.")}
        </Animated.Text>
      </View>
      {!still && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Skip welcome animation"
          style={StyleSheet.absoluteFill}
          onPress={() => setSettled(true)}
        />
      )}
      <View style={styles.actions}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Continue with email"
          onPress={onRegister}
          style={({ pressed }) => [
            styles.button,
            styles.primary,
            pressed && (reduced ? { opacity: 0.8 } : styles.pressed),
          ]}
        >
          <Text style={[styles.actionText, { color: "#FFFFFF" }]}>
            {t("Get started")}
          </Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="I already have an account"
          onPress={onLogin}
          style={({ pressed }) => [
            styles.button,
            styles.secondary,
            pressed && (reduced ? { opacity: 0.8 } : styles.pressed),
          ]}
        >
          <Text style={styles.actionText}>{t("Log in")}</Text>
        </Pressable>
        {onExplore && (
          <Pressable
            accessibilityRole="button"
            onPress={onExplore}
            style={({ pressed }) => [
              styles.explore,
              pressed && (reduced ? { opacity: 0.8 } : styles.pressed),
            ]}
          >
            <Text style={styles.exploreText}>{t("Explore demo accounts")}</Text>
          </Pressable>
        )}
      </View>
    </LinearGradient>
  );
}

const useStyles = themedStyles(({ C }) =>
  StyleSheet.create({
    panel: {
      overflow: "hidden",
      width: "100%",
      alignItems: "center",
      paddingHorizontal: 28,
      paddingVertical: 28,
    },
    identity: {
      flexGrow: 1,
      justifyContent: "center",
      alignItems: "center",
      gap: 10,
      paddingVertical: 24,
    },
    wordmark: {
      fontSize: 60,
      lineHeight: 72,
      fontWeight: "400",
      letterSpacing: -2.6,
      color: C.ink,
    },
    largeWordmark: { fontSize: 72, lineHeight: 86 },
    actions: { width: "100%", maxWidth: 360, alignSelf: "center", gap: 12 },
    button: {
      minHeight: 56,
      paddingVertical: 13,
      paddingHorizontal: 20,
      borderRadius: 32,
      justifyContent: "center",
      alignItems: "center",
    },
    primary: { backgroundColor: "#9E254E" },
    secondary: {
      borderWidth: 1,
      borderColor: C.controlBorder,
      backgroundColor: C.bg + "AD",
    },
    actionText: {
      fontSize: 16,
      lineHeight: 23,
      fontWeight: "600",
      color: C.ink,
      textAlign: "center",
    },
    explore: { minHeight: 44, justifyContent: "center", alignItems: "center" },
    exploreText: {
      fontSize: 14,
      lineHeight: 20,
      color: C.ink,
      fontWeight: "600",
    },
    pressed: { opacity: 0.82, transform: [{ scale: 0.985 }] },
  }),
);
