import { useAppearance } from "./AppearanceProvider";
import { useTheme, themedStyles } from "../theme";
import React, { useEffect, useState } from "react";
import { useReducedMotion } from "../lib/useReducedMotion";
import {
  Animated,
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
  const reduced = useReducedMotion();
  const [intro] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (reduced) {
      intro.setValue(1);
      return;
    }
    const motion = Animated.timing(intro, {
      toValue: 1,
      duration: 440,
      useNativeDriver: true,
    });
    motion.start();
    return () => motion.stop();
  }, [intro, reduced]);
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
      <Animated.View
        style={[
          styles.identity,
          {
            opacity: intro,
            transform: [
              {
                translateY: intro.interpolate({
                  inputRange: [0, 1],
                  outputRange: [10, 0],
                }),
              },
            ],
          },
        ]}
      >
        <BrandMark width={Math.min(width * 0.53, desktop ? 260 : 232)} />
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
      </Animated.View>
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
