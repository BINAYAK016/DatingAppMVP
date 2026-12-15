import { Appearance } from "react-native";
import * as SecureStore from "expo-secure-store";
import * as SystemUI from "expo-system-ui";
import type { ColorMode } from "../theme";

const key = "sangai-appearance";
export function readMode() {
  return SecureStore.getItem(key);
}
export function writeMode(mode: ColorMode | "system") {
  SecureStore.setItem(key, mode);
}
export function applyMode(
  mode: ColorMode,
  background: string,
  system: boolean,
) {
  Appearance.setColorScheme(system ? "unspecified" : mode);
  void SystemUI.setBackgroundColorAsync(background).catch(() => {});
}

export function readLanguage() {
  return SecureStore.getItem("sangai-language");
}
export function writeLanguage(value: string) {
  SecureStore.setItem("sangai-language", value);
}
