import React from "react";
import { Pressable, Text, View } from "react-native";
import { Icon } from "./Icon";
import { useAppearance } from "./AppearanceProvider";
import { themedStyles, useTheme } from "../theme";

export function AppearanceToggle({
  showSystem = false,
  compact = false,
}: {
  showSystem?: boolean;
  compact?: boolean;
}) {
  const { mode, preference, selectMode, saveError } = useAppearance();
  const { C, s } = useTheme();
  const styles = useStyles();
  const dark = mode === "dark";
  return (
    <View style={{ marginBottom: compact ? 0 : 16, gap: 6 }}>
      <Pressable
        accessibilityRole="switch"
        accessibilityLabel="Dark mode"
        aria-checked={dark}
        accessibilityState={{ checked: dark }}
        onPress={() => selectMode(dark ? "light" : "dark")}
        style={({ pressed }) => [
          styles.row,
          compact && { minHeight: 44, paddingHorizontal: 10, borderRadius: 24 },
          pressed && { opacity: 0.85 },
        ]}
      >
        <Icon
          name={dark ? "moon-outline" : "sunny-outline"}
          color={C.brandTextOnTint}
          size={21}
        />
        {!compact && <Text style={[s.label, { flex: 1 }]}>Dark mode</Text>}
        <View style={[styles.track, dark && styles.on]}>
          <View style={styles.thumb} />
        </View>
      </Pressable>
      {showSystem && (
        <Pressable
          accessibilityRole="switch"
          accessibilityLabel="Use device theme"
          accessibilityState={{ checked: preference === "system" }}
          aria-checked={preference === "system"}
          onPress={() => selectMode(preference === "system" ? mode : "system")}
          style={styles.row}
        >
          <Icon
            name="phone-portrait-outline"
            size={21}
            color={C.brandTextOnTint}
          />
          <Text style={[s.label, { flex: 1 }]}>Use device theme</Text>
          <View style={[styles.track, preference === "system" && styles.on]}>
            <View style={styles.thumb} />
          </View>
        </Pressable>
      )}
      {saveError && (
        <Text accessibilityRole="alert" style={s.small}>
          Appearance changed for this visit. Your device couldn’t save the
          preference.
        </Text>
      )}
    </View>
  );
}
const useStyles = themedStyles(({ C }) => ({
  row: {
    minHeight: 52,
    paddingHorizontal: 14,
    paddingVertical: 8,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 10,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: C.line,
    backgroundColor: C.surface,
  },
  track: {
    width: 46,
    height: 28,
    padding: 3,
    borderRadius: 20,
    backgroundColor: C.controlBorder,
    alignItems: "flex-start" as const,
  },
  on: { backgroundColor: C.primary, alignItems: "flex-end" as const },
  thumb: { width: 22, height: 22, borderRadius: 11, backgroundColor: C.white },
}));
