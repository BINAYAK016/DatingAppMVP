import { createContext, useContext } from "react";
import {
  Platform,
  StyleSheet,
  type TextStyle,
  type ViewStyle,
} from "react-native";

const lightColors = {
  bg: "#FFFBF8",
  ink: "#2C2529",
  muted: "#7A6D73",
  line: "#EEE4E3",
  primary: "#AA536B",
  blush: "#F7E6E9",
  peach: "#F8E9DE",
  lavender: "#EFEBF5",
  surface: "#FFFFFF",
  white: "#FFFFFF",
  red: "#A7374B",
  textOnTint: "#6F6168",
  brandTextOnTint: "#944259",
  controlBorder: "#89757D",
  surfaceSubtle: "#F5EFEC",
  primaryPressed: "#944259",
  focus: "#944259",
  scrim: "#2C252966",
  accent: "#DB947B",
  success: "#41624D",
  successSoft: "#E7EEE7",
  warning: "#79582D",
  warningSoft: "#F8E9DE",
} as const;

type Palette = { [Key in keyof typeof lightColors]: string } & {
  welcome: readonly [string, string, string];
};
const darkColors: Palette = {
  bg: "#1C171B",
  surface: "#292227",
  ink: "#F9EFF1",
  muted: "#CEBFC6",
  line: "#4D4047",
  primary: "#A74F68",
  blush: "#432A35",
  peach: "#241D20",
  lavender: "#342D40",
  white: "#FFFFFF",
  red: "#FF9DAA",
  textOnTint: "#D8C9D0",
  brandTextOnTint: "#FFB2C6",
  controlBorder: "#A28B97",
  surfaceSubtle: "#31282E",
  primaryPressed: "#944259",
  focus: "#FFB2C6",
  scrim: "#070507AA",
  accent: "#E4A38E",
  success: "#ABD7B7",
  successSoft: "#253B2F",
  warning: "#EAC491",
  warningSoft: "#3B3025",
  welcome: ["#1C171B", "#34232C", "#4B2F3B"],
};
export type ColorMode = "light" | "dark";
export const ModeContext = createContext<ColorMode>("light");

// Use the device's text face and native weights, including system font scaling.
const systemFont = Platform.select({
  web: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif',
  ios: "System",
  default: "sans-serif",
});
const font = { editorial: systemFont, body: systemFont };
function buildTheme(C: Palette) {
  const type = {
    display: {
      fontFamily: font.body,
      fontSize: 28,
      lineHeight: 34,
      fontWeight: "700",
      letterSpacing: -0.55,
      color: C.ink,
    },
    title: {
      fontFamily: font.body,
      fontSize: 22,
      lineHeight: 28,
      fontWeight: "700",
      letterSpacing: -0.35,
      color: C.ink,
    },
    section: {
      fontFamily: font.body,
      fontSize: 17,
      lineHeight: 22,
      fontWeight: "600",
      letterSpacing: -0.2,
      color: C.ink,
    },
    body: { fontFamily: font.body, fontSize: 14, lineHeight: 20, color: C.ink },
    small: {
      fontFamily: font.body,
      fontSize: 13,
      lineHeight: 18,
      color: C.textOnTint,
    },
    meta: {
      fontFamily: font.body,
      fontSize: 12,
      lineHeight: 16,
      color: C.textOnTint,
    },
    label: {
      fontFamily: font.body,
      fontSize: 14,
      lineHeight: 19,
      fontWeight: "600",
      color: C.ink,
    },
    eyebrow: {
      fontFamily: font.body,
      fontSize: 11,
      lineHeight: 16,
      fontWeight: "600",
      letterSpacing: 1.5,
      color: C.brandTextOnTint,
    },
  } satisfies Record<string, TextStyle>;

  const T = {
    font,
    type,
    space: {
      xs: 4,
      sm: 8,
      md: 12,
      lg: 16,
      page: 20,
      xl: 24,
      xxl: 32,
      section: 40,
      hero: 48,
    },
    radius: {
      input: 14,
      button: 16,
      card: 22,
      media: 28,
      sheet: 28,
      pill: 999,
    },
    layout: {
      content: 680,
      narrowShell: 760,
      desktopShell: 1180,
      rail: 220,
      sheet: 620,
      minTarget: 44,
    },
    motion: { feedback: 120, state: 180, reveal: 240, celebrate: 300 },
    shadow: {
      card: {
        boxShadow: "0 3px 16px rgba(44, 37, 41, 0.035)",
      } satisfies ViewStyle,
      raised: {
        boxShadow: "0 12px 40px rgba(44, 37, 41, 0.12)",
      } satisfies ViewStyle,
    },
  } as const;

  const s = StyleSheet.create({
    page: {
      padding: T.space.page,
      paddingBottom: 32,
      maxWidth: T.layout.content,
      width: "100%",
      alignSelf: "center",
    },
    header: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      minHeight: 48,
      marginBottom: 20,
    },
    eyebrow: { ...T.type.eyebrow, marginBottom: 8 },
    title: T.type.title,
    display: T.type.display,
    h2: T.type.section,
    body: T.type.body,
    small: T.type.small,
    caption: T.type.small,
    meta: T.type.meta,
    label: T.type.label,
    row: { flexDirection: "row", alignItems: "center", gap: 10 },
    wrap: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
    card: {
      ...T.shadow.card,
      backgroundColor: C.surface,
      borderRadius: T.radius.card,
      borderWidth: 1,
      borderColor: C.line,
      padding: 20,
      marginBottom: 16,
    },
    button: {
      backgroundColor: C.primary,
      borderRadius: T.radius.button,
      borderWidth: 1,
      borderColor: C.primary,
      minHeight: 52,
      paddingHorizontal: 20,
      paddingVertical: 13,
      flexDirection: "row",
      justifyContent: "center",
      alignItems: "center",
      gap: 8,
    },
    buttonText: {
      fontFamily: T.font.body,
      fontSize: 14,
      lineHeight: 20,
      fontWeight: "600",
      color: C.white,
      flexShrink: 1,
      textAlign: "center",
    },
    secondary: { backgroundColor: C.surface, borderColor: C.controlBorder },
    chip: {
      backgroundColor: C.lavender,
      paddingHorizontal: 14,
      paddingVertical: 8,
      borderRadius: T.radius.pill,
      alignSelf: "flex-start",
      maxWidth: "100%",
    },
    chipText: {
      fontFamily: T.font.body,
      fontSize: 13,
      lineHeight: 19,
      color: C.ink,
      fontWeight: "500",
      flexShrink: 1,
    },
    input: {
      backgroundColor: C.surface,
      borderWidth: 1,
      borderColor: C.controlBorder,
      borderRadius: T.radius.input,
      minHeight: 56,
      padding: 16,
      color: C.ink,
      fontFamily: T.font.body,
      fontSize: 16,
      lineHeight: 24,
      minWidth: 0,
    },
    iconButton: {
      height: 44,
      width: 44,
      flexShrink: 0,
      backgroundColor: "transparent",
      borderRadius: 22,
      alignItems: "center",
      justifyContent: "center",
    },
    dot: {
      position: "absolute",
      width: 8,
      height: 8,
      borderRadius: 4,
      backgroundColor: C.primary,
      right: 8,
      top: 7,
      borderWidth: 1,
      borderColor: C.bg,
    },
    banner: {
      minHeight: 190,
      borderRadius: T.radius.media,
      padding: 24,
      flexDirection: "row",
      alignItems: "center",
      overflow: "hidden",
      gap: 12,
    },
    bannerLabel: T.type.eyebrow,
    bannerTitle: { ...T.type.title, marginTop: 12, marginBottom: 12 },
    bannerBody: { ...T.type.small, maxWidth: 300 },
    orbit: {
      position: "absolute",
      width: 180,
      height: 180,
      borderRadius: 90,
      borderWidth: 1,
      borderColor: "#E5C9D6",
      right: -30,
      bottom: -70,
    },
    media: {
      width: "100%",
      height: 300,
      borderRadius: 20,
      backgroundColor: C.blush,
      marginVertical: 12,
    },
    divider: { height: 1, backgroundColor: C.line, marginVertical: 16 },
    link: { ...T.type.label, color: C.brandTextOnTint },
    danger: { color: C.red },
    heroInitial: { fontWeight: "700", fontSize: 140, color: "#FFFFFF99" },
    tag: {
      ...T.type.eyebrow,
      fontSize: 10,
      letterSpacing: 0.8,
      backgroundColor: C.blush,
      paddingHorizontal: 10,
      paddingVertical: 5,
      borderRadius: 8,
      overflow: "hidden",
    },
    note: {
      padding: 16,
      borderRadius: 18,
      backgroundColor: C.lavender,
      marginVertical: 12,
    },
  });

  return { C, T, s };
}

const themes = {
  light: buildTheme({
    ...lightColors,
    welcome: ["#FFF9F6", "#FBE2DF", "#EAB5BA"],
  }),
  dark: buildTheme(darkColors),
};
export function useTheme() {
  return themes[useContext(ModeContext)];
}

// Register both variants once. A mode change keeps component and navigation state.
export function themedStyles<Styles>(
  build: (theme: ReturnType<typeof buildTheme>) => Styles,
) {
  const variants = { light: build(themes.light), dark: build(themes.dark) };
  return function useStyles() {
    return variants[useContext(ModeContext)];
  };
}
