import React, { useEffect, useState } from "react";
import {
  Animated,
  AppState,
  Easing,
  Platform,
  StyleSheet,
  View,
} from "react-native";
import { useIsFocused } from "expo-router";
import { useReducedMotion } from "../lib/useReducedMotion";

export const nativeMotion = Platform.OS !== "web";

// One slow, reversible motion shared by all the pieces on a screen.
export function useDrift(enabled = true) {
  const reduced = useReducedMotion();
  const focused = useIsFocused();
  const [drift] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (!enabled || reduced || !focused) return;
    const move = (toValue: number) =>
      Animated.timing(drift, {
        toValue,
        duration: 2450,
        easing: Easing.inOut(Easing.sin),
        useNativeDriver: nativeMotion,
        isInteraction: false,
      });
    const loop = Animated.loop(Animated.sequence([move(1), move(0)]));
    const start = () => {
      loop.reset();
      loop.start();
    };
    if (AppState.currentState === "active") start();
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") start();
      else loop.stop();
    });
    return () => {
      sub.remove();
      loop.stop();
      drift.setValue(0);
    };
  }, [drift, enabled, focused, reduced]);
  return drift;
}

export function Petal({ size, color }: { size: number; color: string }) {
  return (
    <View
      style={{
        width: size,
        height: size * 0.58,
        overflow: "hidden",
        borderTopLeftRadius: size,
        borderBottomRightRadius: size,
        backgroundColor: color,
      }}
    >
      <View style={{ backgroundColor: "#FFFFFF60", height: "46%" }} />
    </View>
  );
}

export function Spark({ size, color }: { size: number; color: string }) {
  return (
    <View
      style={{
        width: size,
        height: size,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      {[0, 90].map((angle) => (
        <View
          key={angle}
          style={{
            position: "absolute",
            width: size * 0.22,
            height: size,
            borderRadius: size,
            backgroundColor: color,
            transform: [{ rotate: angle + "deg" }],
          }}
        />
      ))}
    </View>
  );
}

const pieces = [
  [8, 25, 25, -38],
  [26, 9, 13, 12],
  [76, 16, 26, 34],
  [90, 31, 16, 10],
  [18, 43, 14, -8],
  [84, 51, 24, -58],
  [69, 7, 8, 0],
  [4, 57, 18, 36],
] as const;
export function PaperSky({
  dark,
  drift,
}: {
  dark: boolean;
  drift: Animated.Value;
}) {
  return (
    <View pointerEvents="none" aria-hidden style={StyleSheet.absoluteFill}>
      {pieces.map(([x, y, size, a], i) => (
        <Animated.View
          key={i}
          style={{
            position: "absolute",
            left: (x + "%") as `${number}%`,
            top: (y + "%") as `${number}%`,
            opacity: dark ? 0.55 : 0.83,
            transform: [
              {
                translateY: drift.interpolate({
                  inputRange: [0, 1],
                  outputRange: [0, i % 2 ? 7 : -9],
                }),
              },
              { rotate: a + "deg" },
            ],
          }}
        >
          {i % 3 === 1 || i === 3 || i === 6 ? (
            <Spark color={i % 2 ? "#FFFDF1" : "#f49da3"} size={size} />
          ) : (
            <Petal size={size} color={i % 2 ? "#fff9ec" : "#ffa2b5"} />
          )}
        </Animated.View>
      ))}
    </View>
  );
}
