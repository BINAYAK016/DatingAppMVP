import { useTheme } from "../theme";
import React from "react";
import type { ColorValue } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";

export type IconName = React.ComponentProps<typeof Ionicons>["name"];
export type IconProps = { name: IconName; size?: number; color?: ColorValue };

// Android and iOS retain Expo's original native Ionicons font and renderer.
export function Icon({ name, size = 22, color }: IconProps) {
  const { C } = useTheme();

  return (
    <Ionicons
      name={name}
      size={size}
      color={color ?? C.ink}
      allowFontScaling={false}
      accessibilityElementsHidden
      importantForAccessibility="no"
    />
  );
}
