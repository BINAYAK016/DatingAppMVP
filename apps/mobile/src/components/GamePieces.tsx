import React, { useEffect, useState } from "react";
import {
  Animated,
  Image,
  Platform,
  Pressable,
  Text,
  View,
  StyleSheet,
} from "react-native";
import * as Haptics from "expo-haptics";
import { useReducedMotion } from "../lib/useReducedMotion";
import { useAppearance } from "./AppearanceProvider";
import { useTheme } from "../theme";
import type { Person } from "../lib/types";
import { Avatar, Icon } from "./ui";

const native = Platform.OS !== "web";
export const liveGame = (id: string) =>
  id === "rapid-fire" || id === "20-questions";
const art: Record<string, [string, string, number]> = {
  "this-or-that": [
    "#FFE7E6",
    "#91384D",
    require("../../assets/games/this-or-that.png"),
  ],
  "would-you-rather": [
    "#E2EFF8",
    "#28577D",
    require("../../assets/games/would-you-rather.png"),
  ],
  "two-truths": [
    "#F2E9FD",
    "#63439A",
    require("../../assets/games/two-truths.png"),
  ],
  "compatibility-challenge": [
    "#E8E8FE",
    "#414981",
    require("../../assets/games/compatibility-challenge.png"),
  ],
  "guess-my-answer": [
    "#FFF0D5",
    "#844321",
    require("../../assets/games/guess-my-answer.png"),
  ],
  "rapid-fire": [
    "#FFE7D9",
    "#903528",
    require("../../assets/games/rapid-fire.png"),
  ],
  "20-questions": [
    "#DFF4EA",
    "#245E59",
    require("../../assets/games/20-questions.png"),
  ],
};
export function Pop({
  children,
  drop = false,
}: {
  children: React.ReactNode;
  drop?: boolean;
}) {
  const reduced = useReducedMotion();
  const [v] = useState(() => new Animated.Value(reduced ? 1 : 0));
  useEffect(() => {
    if (reduced) {
      v.setValue(1);
      return;
    }
    const motion = Animated.spring(v, {
      toValue: 1,
      tension: 125,
      friction: 8,
      useNativeDriver: native,
    });
    motion.start();
    return () => motion.stop();
  }, [reduced, v]);
  return (
    <Animated.View
      style={
        reduced
          ? undefined
          : {
              transform: [
                {
                  translateY: v.interpolate({
                    inputRange: [0, 1],
                    outputRange: [drop ? -54 : 15, 0],
                  }),
                },
                {
                  scale: v.interpolate({
                    inputRange: [0, 1],
                    outputRange: [drop ? 0.5 : 0.92, 1],
                  }),
                },
              ],
            }
      }
    >
      {children}
    </Animated.View>
  );
}
export function GamePress({
  children,
  onPress,
  label,
  disabled = false,
  selected = false,
  grow = false,
}: {
  children: React.ReactNode;
  onPress: () => void;
  label: string;
  disabled?: boolean;
  selected?: boolean;
  grow?: boolean;
}) {
  const reduced = useReducedMotion();
  const [scale] = useState(() => new Animated.Value(1));
  const spring = (toValue: number) => {
    if (!reduced)
      Animated.spring(scale, {
        toValue,
        tension: 240,
        friction: 8,
        useNativeDriver: native,
      }).start();
  };
  return (
    <Animated.View
      style={{
        flex: grow ? 1 : undefined,
        minWidth: 0,
        transform: [{ scale: reduced ? 1 : scale }],
      }}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ disabled, selected }}
        disabled={disabled}
        onPressIn={() => spring(0.95)}
        onPressOut={() => spring(1)}
        onPress={() => {
          if (native && !reduced) void Haptics.selectionAsync().catch(() => {});
          onPress();
        }}
      >
        {children}
      </Pressable>
    </Animated.View>
  );
}
export function Twins({ me, peer }: { me: Person; peer?: Person }) {
  const { C } = useTheme();
  return (
    <View style={styles.row}>
      <Avatar person={me} size={42} />
      <View
        style={{
          marginHorizontal: -4,
          zIndex: 2,
          borderRadius: 16,
          padding: 5,
          backgroundColor: C.blush,
        }}
      >
        <Icon name="heart" color={C.brandTextOnTint} size={14} />
      </View>
      {peer ? (
        <Avatar person={peer} size={42} />
      ) : (
        <Icon name="person-circle" size={42} />
      )}
    </View>
  );
}
export function GameArt({ kind, size = 96 }: { kind: string; size?: number }) {
  const source = art[kind]?.[2];
  return source ? (
    <Image
      accessible={false}
      aria-hidden
      fadeDuration={0}
      source={source}
      style={{ width: size, height: size }}
      resizeMode="contain"
    />
  ) : (
    <Icon name="game-controller-outline" size={size / 2} />
  );
}
export function GameTile({
  id,
  title,
  subtitle,
  duration,
  disabled,
  onPress,
}: {
  id: string;
  title: string;
  subtitle: string;
  duration: string;
  disabled: boolean;
  onPress: () => void;
}) {
  const [paper, ink] = art[id] ?? art["this-or-that"];
  const { C, T } = useTheme();
  const dark = useAppearance().mode === "dark";
  return (
    <GamePress label={"Play " + title} disabled={disabled} onPress={onPress}>
      <View
        style={{
          borderRadius: T.radius.card,
          padding: 16,
          flexDirection: "row",
          alignItems: "center",
          gap: 8,
          backgroundColor: dark ? C.surface : paper,
          opacity: disabled ? 0.65 : 1,
        }}
      >
        <View style={{ flex: 1, gap: 4 }}>
          <View style={[styles.row, { justifyContent: "flex-start", gap: 4 }]}>
            <Icon
              name={liveGame(id) ? "radio-outline" : "time-outline"}
              color={dark ? paper : ink}
              size={16}
            />
            <Text
              style={[
                T.type.meta,
                { fontFamily: T.font.strong, color: dark ? paper : ink },
              ]}
            >
              {liveGame(id) ? "Live preview" : duration + " min"}
            </Text>
          </View>
          <Text style={[T.type.section, { color: dark ? C.ink : "#31232B" }]}>
            {title}
          </Text>
          <Text
            style={[T.type.small, { color: dark ? C.textOnTint : "#55404C" }]}
          >
            {subtitle}
          </Text>
        </View>
        <GameArt kind={id} size={84} />
      </View>
    </GamePress>
  );
}
const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", justifyContent: "center" },
});
