import React, { useEffect, useState } from "react";
import {
  Animated,
  Platform,
  Pressable,
  Text,
  View,
  StyleSheet,
} from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import * as Haptics from "expo-haptics";
import { useReducedMotion } from "../lib/useReducedMotion";
import { useTheme } from "../theme";
import type { Person } from "../lib/types";
import type { IconName } from "./Icon";
import { Avatar, Icon } from "./ui";

const native = Platform.OS !== "web";
export const liveGame = (id: string) =>
  id === "rapid-fire" || id === "20-questions";
const art: Record<string, [string, string, string, IconName]> = {
  "this-or-that": ["#FFE2D6", "#FFB5A8", "#9C374E", "heart"],
  "would-you-rather": ["#D1F0F9", "#9CCDE9", "#28577D", "planet"],
  "two-truths": ["#EDE1FF", "#C9B3F3", "#63439A", "eye"],
  "compatibility-challenge": ["#DFDFFF", "#A6AFE8", "#414981", "star"],
  "guess-my-answer": ["#FFECBD", "#FFCF78", "#8C4C23", "key"],
  "rapid-fire": ["#FFE0BC", "#FFAC79", "#983D2E", "flash"],
  "20-questions": ["#D8F4DA", "#96D9C1", "#245E59", "help"],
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
function Smile({ color }: { color: string }) {
  return (
    <View style={[styles.row, { marginTop: 5, gap: 4 }]}>
      <View style={[styles.eye, { backgroundColor: color }]} />
      <View
        style={{
          width: 10,
          height: 6,
          borderBottomLeftRadius: 10,
          borderBottomRightRadius: 10,
          borderWidth: 2,
          borderTopWidth: 0,
          borderColor: color,
        }}
      />
      <View style={[styles.eye, { backgroundColor: color }]} />
    </View>
  );
}
function GameArt({ kind }: { kind: string }) {
  const [, light, ink, icon] = art[kind] ?? art["this-or-that"];
  const cream = "#FFF9E9";
  if (kind === "would-you-rather")
    return (
      <>
        <View style={[styles.orb, { backgroundColor: ink }]}>
          <View style={{ marginTop: -12 }}>
            <Smile color={cream} />
          </View>
          <View
            style={{
              position: "absolute",
              width: 94,
              height: 31,
              borderRadius: 48,
              borderWidth: 5,
              borderColor: cream,
              borderTopColor: "transparent",
              transform: [{ rotate: "-19deg" }],
            }}
          />
        </View>
        <View style={{ position: "absolute", left: 7, top: 9 }}>
          <Icon name="moon" color={ink} size={16} />
        </View>
      </>
    );
  if (kind === "two-truths")
    return (
      <>
        {[-1, 1, 0].map((n) => (
          <View
            key={n}
            style={{
              position: "absolute",
              width: 42,
              height: 56,
              left: 29 + n * 23,
              top: n ? 18 : 8,
              borderRadius: 11,
              borderColor: cream,
              borderWidth: 2,
              backgroundColor: n ? ink : cream,
              justifyContent: "center",
              alignItems: "center",
              transform: [{ rotate: n * 19 + "deg" }],
            }}
          >
            <Icon
              name={n ? "checkmark" : "eye"}
              color={n ? light : ink}
              size={24}
            />
            <Smile color={n ? cream : ink} />
          </View>
        ))}
      </>
    );
  if (kind === "guess-my-answer" || kind === "20-questions")
    return (
      <View
        style={{
          width: 71,
          height: 59,
          backgroundColor: ink,
          borderColor: cream,
          borderWidth: 2,
          borderRadius: 12,
          borderTopLeftRadius: 22,
          borderTopRightRadius: 22,
          alignItems: "center",
          justifyContent: "center",
          transform: [{ rotate: "-9deg" }],
        }}
      >
        <View
          style={{
            position: "absolute",
            top: 19,
            width: "100%",
            height: 3,
            backgroundColor: cream,
          }}
        />
        <View style={{ padding: 3, borderRadius: 24, backgroundColor: cream }}>
          <Icon name={icon} size={21} color={ink} />
        </View>
        <Smile color={cream} />
      </View>
    );
  if (kind === "compatibility-challenge" || kind === "rapid-fire")
    return (
      <View style={{ transform: [{ rotate: "-10deg" }] }}>
        <Icon name={icon} size={76} color={ink} />
        <View style={{ position: "absolute", top: 35, alignSelf: "center" }}>
          <Smile color={cream} />
        </View>
        <View style={{ position: "absolute", left: -7, bottom: 10 }}>
          <Icon name={icon} size={19} color={cream} />
        </View>
      </View>
    );
  return (
    <>
      {[0, 1].map((i) => (
        <View
          key={i}
          style={{
            position: "absolute",
            left: i ? 38 : 12,
            top: i ? 16 : 8,
            width: 53,
            height: 64,
            backgroundColor: i ? ink : cream,
            borderRadius: 15,
            borderColor: cream,
            borderWidth: 2,
            alignItems: "center",
            justifyContent: "center",
            transform: [{ rotate: i ? "14deg" : "-15deg" }],
          }}
        >
          <Icon name="heart" size={24} color={i ? light : ink} />
          <Smile color={i ? cream : ink} />
        </View>
      ))}
    </>
  );
}
export function Mascot({ kind }: { kind: string }) {
  const ink = (art[kind] ?? art["this-or-that"])[2];
  return (
    <View
      aria-hidden
      style={{
        width: 100,
        height: 88,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <View
        style={{
          position: "absolute",
          bottom: 3,
          width: 71,
          height: 10,
          borderRadius: 40,
          backgroundColor: ink + "22",
        }}
      />
      <GameArt kind={kind} />
      <View style={{ position: "absolute", right: 1, top: 0 }}>
        <Icon name="sparkles" size={19} color={ink} />
      </View>
    </View>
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
  const [from, to, ink] = art[id] ?? art["this-or-that"];
  return (
    <GamePress label={"Play " + title} disabled={disabled} onPress={onPress}>
      <LinearGradient
        colors={[from, to]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={[styles.tile, { opacity: disabled ? 0.65 : 1 }]}
      >
        <View
          style={{
            position: "absolute",
            width: 180,
            height: 180,
            borderRadius: 90,
            borderWidth: 22,
            borderColor: "#FFFFFF35",
            right: -22,
            top: -22,
          }}
        />
        <View style={{ flex: 1, gap: 6 }}>
          <Text
            style={{
              fontSize: 11,
              fontWeight: "800",
              color: ink,
              letterSpacing: 1,
            }}
          >
            {liveGame(id) ? "●  LIVE PREVIEW" : "◷  " + duration + " MIN"}
          </Text>
          <Text
            style={{
              fontSize: 21,
              fontWeight: "800",
              letterSpacing: -0.6,
              color: "#352334",
            }}
          >
            {title}
          </Text>
          <Text style={{ fontSize: 14, lineHeight: 19, color: "#493443" }}>
            {subtitle}
          </Text>
        </View>
        <Mascot kind={id} />
      </LinearGradient>
    </GamePress>
  );
}
const styles = StyleSheet.create({
  orb: {
    width: 63,
    height: 63,
    borderRadius: 32,
    borderWidth: 2,
    borderColor: "#FFF9E9",
    alignItems: "center",
    justifyContent: "center",
  },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "center" },
  tile: {
    borderRadius: 25,
    paddingVertical: 18,
    paddingLeft: 19,
    paddingRight: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    overflow: "hidden",
  },
  eye: { height: 6, width: 4, borderRadius: 3 },
});
