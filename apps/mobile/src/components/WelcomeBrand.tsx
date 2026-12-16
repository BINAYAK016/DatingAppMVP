import { useAppearance } from "./AppearanceProvider";
import { useTheme, themedStyles } from "../theme";
import React, { useEffect, useState } from "react";
import { useReducedMotion } from "../lib/useReducedMotion";
import {
  Animated,
  AppState,
  Easing,
  Platform,
  Image,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { LinearGradient } from "expo-linear-gradient";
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
  const flight = [0, 0.2, 0.4, 0.61, 0.8, 0.91, 1];
  const beat = progress.interpolate({
    inputRange: [0, 0.14, 0.29, 0.44, 0.59, 0.72, 0.85, 1],
    outputRange: [1, 0.36, 1, 0.44, 1, 0.78, 1, 1],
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
                outputRange: [0.56, 0.39, 0.24, 0.1, 0.012, 0, 0].map(
                  (n) => n * side * width,
                ),
              }),
            },
            {
              translateY: progress.interpolate({
                inputRange: flight,
                outputRange: [0.16, -0.05, -0.16, -0.08, 0.012, 0, 0].map(
                  (n) => n * width,
                ),
              }),
            },
            {
              scale: progress.interpolate({
                inputRange: flight,
                outputRange: [0.43, 0.55, 0.69, 0.87, 0.992, 1, 1],
              }),
            },
            { scaleX: -side },
            {
              rotate: progress.interpolate({
                inputRange: flight,
                outputRange: [
                  "-26deg",
                  "-18deg",
                  "-6deg",
                  "5deg",
                  "1deg",
                  "0deg",
                  "0deg",
                ],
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
              inputRange: [0, 0.56, 0.84, 1],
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

function WelcomeFlight({ width }: { width: number }) {
  const reduced = useReducedMotion();
  const [progress] = useState(() => new Animated.Value(0));
  const [settled, setSettled] = useState(reduced);
  useEffect(() => {
    if (reduced || settled) return;
    const animation = Animated.timing(progress, {
      toValue: 1,
      duration: 1520,
      easing: Easing.linear,
      useNativeDriver: Platform.OS !== "web",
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
  }, [progress, reduced, settled]);
  const still = reduced || settled;
  return (
    <View
      testID="welcome-cranes"
      pointerEvents="none"
      style={{ width, height: (width * 390) / 640 }}
    >
      {!still && (
        <View style={{ flexDirection: "row", direction: "ltr" }}>
          <FlyingCrane progress={progress} width={width} side={-1} />
          <FlyingCrane progress={progress} width={width} side={1} />
        </View>
      )}
      <Animated.View
        testID="joined-cranes"
        style={[
          StyleSheet.absoluteFill,
          {
            opacity: still
              ? 1
              : progress.interpolate({
                  inputRange: [0, 0.9, 1],
                  outputRange: [0, 0, 1],
                }),
          },
        ]}
      >
        <BrandMark width={width} />
      </Animated.View>
    </View>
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
  const { t } = useAppearance();
  const { C } = useTheme();
  const styles = useStyles();

  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const desktop = width >= 1024;
  return (
    <LinearGradient
      colors={C.welcome}
      locations={[0, 0.48, 1]}
      start={{ x: 0.25, y: 0 }}
      end={{ x: 0.8, y: 1 }}
      style={[
        styles.panel,
        {
          minHeight: Math.min(
            960,
            Math.max(480, height - insets.top - insets.bottom),
          ),
        },
      ]}
    >
      <View style={styles.identity}>
        <WelcomeFlight width={Math.min(width * 0.53, desktop ? 260 : 232)} />
        <Text
          accessibilityRole="header"
          style={[styles.wordmark, desktop && styles.largeWordmark]}
        >
          Sangai
        </Text>
        <Text
          style={{
            fontSize: 16,
            lineHeight: 24,
            letterSpacing: 0.3,
            color: C.textOnTint,
            textAlign: "center",
          }}
        >
          {t("Two stories. One beginning.")}
        </Text>
      </View>
      <View style={styles.actions}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Continue with email"
          onPress={onRegister}
          style={({ pressed }) => [
            styles.button,
            styles.primary,
            pressed && styles.pressed,
          ]}
        >
          <Text style={styles.actionText}>{t("Get started")}</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="I already have an account"
          onPress={onLogin}
          style={({ pressed }) => [
            styles.button,
            styles.secondary,
            pressed && styles.pressed,
          ]}
        >
          <Text style={styles.actionText}>{t("Log in")}</Text>
        </Pressable>
        {onExplore && (
          <Pressable
            accessibilityRole="button"
            onPress={onExplore}
            style={({ pressed }) => [styles.explore, pressed && styles.pressed]}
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
      paddingVertical: 44,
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
      minHeight: 52,
      paddingVertical: 13,
      paddingHorizontal: 20,
      borderRadius: 32,
      justifyContent: "center",
      alignItems: "center",
    },
    primary: { backgroundColor: C.bg },
    secondary: { borderWidth: 1, borderColor: C.controlBorder },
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
      color: C.textOnTint,
      textDecorationLine: "underline",
    },
    pressed: { opacity: 0.82, transform: [{ scale: 0.985 }] },
  }),
);
