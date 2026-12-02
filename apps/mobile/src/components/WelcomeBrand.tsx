import React from "react";
import {
  Image,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { C } from "../theme";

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
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const desktop = width >= 1024;
  return (
    <LinearGradient
      colors={["#FFF9F6", "#FBE2DF", "#EAB5BA"]}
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
        <BrandMark width={Math.min(width * 0.53, desktop ? 260 : 232)} />
        <Text
          accessibilityRole="header"
          style={[styles.wordmark, desktop && styles.largeWordmark]}
        >
          Sangai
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
          <Text style={styles.actionText}>Get started</Text>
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
          <Text style={styles.actionText}>Log in</Text>
        </Pressable>
        {onExplore && (
          <Pressable
            accessibilityRole="button"
            onPress={onExplore}
            style={({ pressed }) => [styles.explore, pressed && styles.pressed]}
          >
            <Text style={styles.exploreText}>Explore demo accounts</Text>
          </Pressable>
        )}
      </View>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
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
  secondary: { borderWidth: 1, borderColor: "#875860" },
  actionText: {
    fontSize: 16,
    lineHeight: 23,
    fontWeight: "600",
    color: "#4E333B",
    textAlign: "center",
  },
  explore: { minHeight: 44, justifyContent: "center", alignItems: "center" },
  exploreText: {
    fontSize: 14,
    lineHeight: 20,
    color: "#583941",
    textDecorationLine: "underline",
  },
  pressed: { opacity: 0.75 },
});
