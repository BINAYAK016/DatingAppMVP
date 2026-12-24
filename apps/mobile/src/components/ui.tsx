import { BrandMark } from "./WelcomeBrand";
import { useTheme } from "../theme";
import { usePrivateMedia } from "../lib/usePrivateMedia";
import { apiHeaders } from "../lib/auth";
import React, { useEffect, useId, useRef, useState } from "react";
import {
  Animated,
  Easing,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  RefreshControl,
  ImageStyle,
  StyleProp,
  ViewStyle,
  Modal,
  KeyboardAvoidingView,
  Platform,
  DimensionValue,
  useWindowDimensions,
} from "react-native";
import { Icon, type IconName } from "./Icon";
import {
  SafeAreaView,
  useSafeAreaInsets,
} from "react-native-safe-area-context";
import { router } from "expo-router";
import { useVideoPlayer, VideoView, VideoSource } from "expo-video";
import { useStore, useMediaSession } from "../lib/store";
import { useMediaVisible } from "../lib/useMediaVisible";
import { Person } from "../lib/types";
import { portraitFor } from "../lib/portraits";
import { DemoAvatarArt } from "./DemoAvatarArt";
import { useReducedMotion } from "../lib/useReducedMotion";

export { Icon } from "./Icon";
export function humanMessage(message: string) {
  if (
    /fetch failed|failed to fetch|network request failed|ConnectException|ECONNREFUSED|Cannot reach the beta server/i.test(
      message,
    )
  )
    return "We couldn’t connect. Check your connection and try again.";
  if (/^(error\s*)?5\d\d\b|internal server error/i.test(message))
    return "Something went wrong. Let’s try that again.";
  if (/^\s*[\[{]|ZodError|invalid_type|invalid_format/i.test(message))
    return "Some details need another look. Check them and try again.";
  return message;
}
export function Button({
  title,
  onPress,
  secondary = false,
  disabled = false,
  loading = false,
  icon,
  compact = false,
}: {
  title: string;
  onPress: () => void;
  secondary?: boolean;
  disabled?: boolean;
  loading?: boolean;
  icon?: IconName;
  compact?: boolean;
}) {
  const { C, s } = useTheme();

  const [hovered, setHovered] = useState(false);
  const inactive = disabled || loading;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityState={{ disabled: inactive, busy: loading }}
      disabled={inactive}
      onPress={onPress}
      onHoverIn={() => setHovered(true)}
      onHoverOut={() => setHovered(false)}
      style={({ pressed }) => [
        s.button,
        secondary && s.secondary,
        compact && {
          minHeight: 44,
          paddingVertical: 10,
          paddingHorizontal: 14,
        },
        !inactive &&
          (pressed || hovered) && {
            backgroundColor: secondary ? C.blush : C.primaryPressed,
            borderColor: secondary ? C.controlBorder : C.primaryPressed,
          },
        inactive &&
          !loading && { backgroundColor: C.surfaceSubtle, borderColor: C.line },
      ]}
    >
      {loading && secondary ? (
        <BrandMark width={36} />
      ) : (
        <>
          {(loading || icon) && (
            <Icon
              name={loading ? "hourglass-outline" : icon!}
              color={
                inactive && !loading
                  ? C.muted
                  : secondary
                    ? C.brandTextOnTint
                    : C.white
              }
              size={18}
            />
          )}
          <Text
            style={[
              s.buttonText,
              compact && { fontSize: 14 },
              secondary && { color: C.ink },
              inactive && !loading && { color: C.muted },
            ]}
          >
            {title}
          </Text>
        </>
      )}
    </Pressable>
  );
}
export function Chip({
  icon,
  label,
  selected = false,
  onPress,
  disabled = false,
}: {
  label: string;
  icon?: React.ComponentProps<typeof Icon>["name"];
  selected?: boolean;
  onPress?: () => void;
  disabled?: boolean;
}) {
  const { C, s } = useTheme();

  const [hovered, setHovered] = useState(false);
  const content = (
    <Text style={[s.chipText, selected && { color: C.white }]}>
      {icon && (
        <>
          <Icon
            name={icon}
            size={16}
            color={selected ? C.white : C.brandTextOnTint}
          />{" "}
        </>
      )}
      {label}
    </Text>
  );
  if (!onPress)
    return (
      <View style={[s.chip, selected && { backgroundColor: C.primary }]}>
        {content}
      </View>
    );
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={
        Platform.OS === "web" ? { disabled } : { selected, disabled }
      }
      {...(Platform.OS === "web" ? { "aria-pressed": selected } : {})}
      disabled={disabled}
      onPress={onPress}
      onHoverIn={() => setHovered(true)}
      onHoverOut={() => setHovered(false)}
      style={({ pressed }) => [
        s.chip,
        {
          minHeight: 44,
          justifyContent: "center",
          borderWidth: 1,
          borderColor: C.controlBorder,
        },
        selected && { backgroundColor: C.primary, borderColor: C.primary },
        !disabled &&
          (pressed || hovered) && {
            backgroundColor: selected ? C.primaryPressed : C.blush,
          },
        disabled && { opacity: 0.5 },
      ]}
    >
      {content}
    </Pressable>
  );
}
export function Field({
  label,
  value,
  onChangeText,
  placeholder,
  multiline = false,
  secure = false,
  keyboardType = "default",
  editable = true,
  hint,
  error,
  autoComplete,
  returnKeyType,
  onSubmitEditing,
  onFocusChange,
  signupIcon,
}: {
  label?: string;
  value: string;
  onChangeText: (s: string) => void;
  placeholder?: string;
  multiline?: boolean;
  secure?: boolean;
  keyboardType?: React.ComponentProps<typeof TextInput>["keyboardType"];
  editable?: boolean;
  hint?: string;
  error?: string;
  autoComplete?: React.ComponentProps<typeof TextInput>["autoComplete"];
  returnKeyType?: React.ComponentProps<typeof TextInput>["returnKeyType"];
  onSubmitEditing?: React.ComponentProps<typeof TextInput>["onSubmitEditing"];
  onFocusChange?: (focused: boolean) => void;
  signupIcon?: IconName;
}) {
  const { C, s } = useTheme();

  const [focused, setFocused] = useState(false);
  const id = useId();
  const [revealed, setRevealed] = useState(false);
  const description = error || hint;
  return (
    <View style={{ gap: 8, marginBottom: signupIcon ? 14 : 20, minWidth: 0 }}>
      {label && <Text style={s.label}>{label}</Text>}
      <View>
        <TextInput
          accessibilityLabel={label || placeholder}
          accessibilityHint={description}
          accessibilityState={{ disabled: !editable }}
          {...(Platform.OS === "web"
            ? {
                "aria-describedby": description
                  ? `${id}-description`
                  : undefined,
                "aria-invalid": !!error,
              }
            : {})}
          value={value}
          editable={editable}
          onChangeText={onChangeText}
          placeholder={placeholder}
          placeholderTextColor={C.textOnTint}
          multiline={multiline}
          secureTextEntry={secure && !revealed}
          onFocus={() => {
            setFocused(true);
            onFocusChange?.(true);
          }}
          onBlur={() => {
            setFocused(false);
            onFocusChange?.(false);
          }}
          autoCapitalize={
            secure || keyboardType === "email-address" ? "none" : "sentences"
          }
          keyboardType={keyboardType}
          autoComplete={autoComplete}
          returnKeyType={returnKeyType}
          onSubmitEditing={onSubmitEditing}
          style={[
            s.input,
            signupIcon && {
              paddingLeft: 46,
              minHeight: 52,
              borderRadius: 16,
              borderWidth: 1,
              borderColor: C.line,
              backgroundColor: C.surface,
            },
            secure && { paddingRight: 52 },
            focused && { borderColor: C.focus, backgroundColor: C.bg },
            !editable && {
              backgroundColor: C.surfaceSubtle,
              color: C.textOnTint,
            },
            !!error && { borderColor: C.red },
            multiline && { minHeight: 112, textAlignVertical: "top" },
          ]}
        />
        {signupIcon && (
          <View
            pointerEvents="none"
            style={{
              position: "absolute",
              left: 15,
              top: 0,
              bottom: 0,
              justifyContent: "center",
            }}
          >
            <Icon name={signupIcon} color={C.brandTextOnTint} size={20} />
          </View>
        )}
        {secure && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={revealed ? "Hide password" : "Show password"}
            onPress={() => setRevealed((v) => !v)}
            style={{
              position: "absolute",
              right: 3,
              top: 0,
              bottom: 0,
              width: 46,
              justifyContent: "center",
              alignItems: "center",
            }}
          >
            <Icon
              name={revealed ? "eye-off-outline" : "eye-outline"}
              color={C.muted}
              size={20}
            />
          </Pressable>
        )}
      </View>
      {!!description && (
        <Text
          nativeID={`${id}-description`}
          accessibilityRole={error ? "alert" : undefined}
          style={[s.small, !!error && { color: C.red }]}
        >
          {description}
        </Text>
      )}
    </View>
  );
}
export function Avatar({
  person,
  size = 48,
}: {
  person: Partial<Person>;
  size?: number;
}) {
  const { C } = useTheme();

  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: person.color || C.peach,
        alignItems: "center",
        justifyContent: "center",
        overflow: "hidden",
      }}
    >
      <PersonImage person={person} style={{ width: size, height: size }} />
    </View>
  );
}
export function PersonImage({
  card = false,
  person,
  style,
}: {
  card?: boolean;
  person: Partial<Person>;
  style: StyleProp<ImageStyle>;
}) {
  const { C } = useTheme();

  const frame: StyleProp<ImageStyle> = [
    { width: "100%", height: "100%" },
    style,
  ];
  const width = StyleSheet.flatten(frame).width;
  const portrait =
    person.demo &&
    portraitFor(person.id, typeof width === "number" && width <= 80);
  if (portrait)
    return (
      <Image
        source={portrait}
        style={frame}
        resizeMode="cover"
        fadeDuration={0}
      />
    );
  if (person.avatar_id)
    return (
      <PrivateImage
        id={person.avatar_id}
        card={card}
        portrait
        thumbnail={typeof width === "number" && width <= 96}
        style={frame}
      />
    );
  if (person.demo)
    return (
      <DemoAvatarArt person={person} style={frame as StyleProp<ViewStyle>} />
    );
  return (
    <View
      style={[
        frame,
        {
          backgroundColor: C.blush,
          alignItems: "center",
          justifyContent: "center",
        },
      ]}
    >
      <Text
        style={{ fontSize: 36, fontWeight: "500", color: C.brandTextOnTint }}
      >
        {person.name?.slice(0, 1) || "S"}
      </Text>
    </View>
  );
}
export function Video({
  id,
  style,
  allowFullscreen = true,
}: {
  id: string;
  style?: StyleProp<ViewStyle>;
  allowFullscreen?: boolean;
}) {
  const { url, token } = useMediaSession();
  return Platform.OS === "web" ? (
    <BrowserPrivateVideo
      key={`${url}:${id}:${token}`}
      id={id}
      style={style}
      allowFullscreen={allowFullscreen}
    />
  ) : (
    <VideoPlayerFrame
      source={{
        uri: `${url}/v1/media/${id}`,
        headers: apiHeaders(token),
      }}
      style={style}
      allowFullscreen={allowFullscreen}
    />
  );
}
function BrowserPrivateVideo({
  id,
  style,
  allowFullscreen,
}: {
  id: string;
  style?: StyleProp<ViewStyle>;
  allowFullscreen: boolean;
}) {
  const { C, s } = useTheme();

  const [attempt, setAttempt] = useState(0);
  const { uri, error } = usePrivateMedia(id, attempt, false, false, true);
  return uri ? (
    <VideoPlayerFrame
      source={uri}
      style={style}
      allowFullscreen={allowFullscreen}
    />
  ) : (
    <View
      style={[
        style || s.media,
        { alignItems: "center", justifyContent: "center", gap: 16 },
      ]}
    >
      {error ? (
        <>
          <Icon name="videocam-outline" color={C.muted} />
          <Text style={s.body}>This video couldn’t load.</Text>
          <Button
            title="Retry video"
            secondary
            onPress={() => {
              setAttempt((value) => value + 1);
            }}
          />
        </>
      ) : (
        <Skeleton height="100%" width="100%" radius={18} />
      )}
    </View>
  );
}
function VideoPlayerFrame({
  source,
  style,
  allowFullscreen,
}: {
  source: VideoSource;
  style?: StyleProp<ViewStyle>;
  allowFullscreen: boolean;
}) {
  const { s } = useTheme();

  const player = useVideoPlayer(source, (p) => {
    p.loop = false;
  });
  return (
    <VideoView
      player={player}
      style={style || s.media}
      nativeControls
      fullscreenOptions={{ enable: allowFullscreen }}
      contentFit="contain"
    />
  );
}
export function PrivateImage({
  id,
  style,
  resizeMode = "cover",
  thumbnail = false,
  card = false,
  portrait = false,
  onLoad,
}: {
  onLoad?: React.ComponentProps<typeof Image>["onLoad"];
  id: string;
  style: StyleProp<ImageStyle>;
  resizeMode?: React.ComponentProps<typeof Image>["resizeMode"];
  thumbnail?: boolean;
  card?: boolean;
  portrait?: boolean;
}) {
  const { C, s } = useTheme();

  const [failedKey, setFailedKey] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const { key, uri, error } = usePrivateMedia(
    id,
    attempt,
    thumbnail,
    portrait,
    false,
    card,
  );
  const failed = error || failedKey === key;
  return uri && !failed ? (
    <Image
      onLoad={onLoad}
      source={{ uri }}
      fadeDuration={portrait ? 0 : undefined}
      style={style}
      resizeMode={resizeMode}
      onError={() => setFailedKey(key)}
      accessibilityLabel="Shared photo"
    />
  ) : (
    <Pressable
      style={[style, { alignItems: "center", justifyContent: "center" }]}
      disabled={!failed}
      onPress={() => setAttempt(attempt + 1)}
      accessibilityLabel={failed ? "Photo unavailable. Retry" : "Loading photo"}
    >
      {failed ? (
        <View style={{ alignItems: "center", gap: 8 }}>
          <Icon name="image-outline" color={C.muted} />
          <Text style={s.small}>Photo unavailable · Retry</Text>
        </View>
      ) : (
        <Skeleton height="100%" width="100%" radius={0} />
      )}
    </Pressable>
  );
}
export function Media({
  id,
  kind = "image",
  style,
  resizeMode = "cover",
  allowFullscreen = true,
}: {
  id: string;
  kind?: string;
  style?: StyleProp<ImageStyle>;
  resizeMode?: React.ComponentProps<typeof Image>["resizeMode"];
  allowFullscreen?: boolean;
}) {
  const { s } = useTheme();

  const [loadVideo, setLoadVideo] = useState(false);
  const visible = useMediaVisible();
  return kind === "video" ? (
    loadVideo && visible ? (
      <Video id={id} style={style} allowFullscreen={allowFullscreen} />
    ) : (
      <View
        style={[
          style || s.media,
          { alignItems: "center", justifyContent: "center", gap: 12 },
        ]}
      >
        <Icon name="videocam-outline" size={34} />
        <Button
          title="Load video"
          icon="play-outline"
          onPress={() => setLoadVideo(true)}
        />
        <Text style={s.small}>Video loads only when you choose.</Text>
      </View>
    )
  ) : (
    <PrivateImage id={id} style={style || s.media} resizeMode={resizeMode} />
  );
}
export function Page({
  children,
  refresh = false,
  scrollEnabled = true,
  footer,
  padding,
}: {
  children: React.ReactNode;
  refresh?: boolean;
  scrollEnabled?: boolean;
  footer?: React.ReactNode;
  padding?: number;
}) {
  const { C, T, s } = useTheme();

  const st = useStore();
  const { width: viewport } = useWindowDimensions();
  const gutter = padding ?? (viewport >= 600 ? T.space.xl : T.space.page);
  const insets = useSafeAreaInsets();
  return (
    <SafeAreaView edges={["top"]} style={{ flex: 1, backgroundColor: C.bg }}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={
          Platform.OS === "ios"
            ? "padding"
            : Platform.OS === "android"
              ? "height"
              : undefined
        }
      >
        <ScrollView
          scrollEnabled={scrollEnabled}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          showsVerticalScrollIndicator={Platform.OS === "web"}
          contentContainerStyle={[
            s.page,
            {
              padding: gutter,
              paddingBottom: footer ? 24 : 32 + insets.bottom,
            },
          ]}
          refreshControl={
            refresh ? (
              <RefreshControl
                refreshing={false}
                onRefresh={() => void st.refresh()}
                tintColor={C.primary}
              />
            ) : undefined
          }
        >
          {children}
        </ScrollView>
        {!!footer && (
          <View
            style={{
              padding: gutter || T.space.page,
              paddingBottom: Math.max(insets.bottom, 16),
              backgroundColor: C.bg,
              borderTopWidth: 1,
              borderTopColor: C.line,
            }}
          >
            <View
              style={{
                width: "100%",
                maxWidth: T.layout.content - 2 * gutter,
                alignSelf: "center",
              }}
            >
              {footer}
            </View>
          </View>
        )}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
export function Header({
  title,
  eyebrow,
  back = false,
  action,
  utility,
}: {
  title: string;
  utility?: React.ReactNode;
  eyebrow?: string;
  back?: boolean;
  action?: React.ReactNode;
}) {
  const { s } = useTheme();

  const { data } = useStore();
  return (
    <View style={s.header}>
      {back && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Go back"
          onPress={() =>
            router.canGoBack() ? router.back() : router.replace("/(tabs)")
          }
          style={({ pressed }) => [s.iconButton, pressed && s.chipPressed]}
        >
          <Icon name="arrow-back" size={24} />
        </Pressable>
      )}
      <View style={{ flex: 1, minWidth: 0 }}>
        {!!eyebrow && <Text style={s.eyebrow}>{eyebrow}</Text>}
        <Text accessibilityRole="header" style={s.title}>
          {title}
        </Text>
      </View>
      {utility}
      {action ||
        (!back && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Open activity"
            onPress={() => router.push("/activity")}
            style={({ pressed }) => [s.iconButton, pressed && s.chipPressed]}
          >
            <Icon name="notifications-outline" size={24} />
            {!!data?.notifications.some(
              (n) => !n.read && n.kind !== "request",
            ) && <View style={s.dot} />}
          </Pressable>
        ))}
    </View>
  );
}
export function Empty({
  icon = "leaf-outline",
  title,
  body,
}: {
  icon?: IconName;
  title: string;
  body: string;
}) {
  const { C, s } = useTheme();

  return (
    <View
      style={{
        alignItems: "center",
        paddingVertical: 32,
        paddingHorizontal: 16,
      }}
    >
      <View
        style={{
          width: 60,
          height: 60,
          borderRadius: 20,
          backgroundColor: C.blush,
          alignItems: "center",
          justifyContent: "center",
          marginBottom: 12,
        }}
      >
        <Icon name={icon} size={30} color={C.brandTextOnTint} />
      </View>
      <Text
        accessibilityRole="header"
        style={[s.h2, { marginTop: 8, textAlign: "center" }]}
      >
        {title}
      </Text>
      <Text style={[s.body, { textAlign: "center", marginTop: 8 }]}>
        {body}
      </Text>
    </View>
  );
}
export function Loading() {
  const { C } = useTheme();
  const reduced = useReducedMotion();
  const [progress] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (reduced) return;
    const animation = Animated.loop(
      Animated.timing(progress, {
        toValue: 1,
        duration: 1500,
        easing: Easing.linear,
        useNativeDriver: Platform.OS !== "web",
        isInteraction: false,
      }),
    );
    animation.start();
    return () => animation.stop();
  }, [progress, reduced]);
  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel="Loading Sangai"
      accessibilityState={{ busy: true }}
      style={{
        flex: 1,
        minHeight: 160,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: C.bg,
      }}
    >
      <View
        style={{
          width: 100,
          height: 100,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <Animated.View
          style={{
            position: "absolute",
            width: 100,
            height: 100,
            borderRadius: 50,
            borderWidth: 2,
            borderColor: C.blush,
            borderTopColor: C.primary,
            transform: [
              {
                rotate: reduced
                  ? "0deg"
                  : progress.interpolate({
                      inputRange: [0, 1],
                      outputRange: ["0deg", "360deg"],
                    }),
              },
            ],
          }}
        />
        <BrandMark width={68} />
      </View>
    </View>
  );
}
export function Section({ title, aside }: { title: string; aside?: string }) {
  const { s } = useTheme();

  return (
    <View
      style={[s.row, { justifyContent: "space-between", marginVertical: 17 }]}
    >
      <Text accessibilityRole="header" style={[s.h2, { flexShrink: 1 }]}>
        {title}
      </Text>
      {aside && (
        <Text style={[s.small, { flexShrink: 1, textAlign: "right" }]}>
          {aside}
        </Text>
      )}
    </View>
  );
}
export function IconButton({
  name,
  label,
  onPress,
  variant = "plain",
  disabled = false,
  size = 24,
}: {
  name: IconName;
  label: string;
  onPress: () => void;
  variant?: "plain" | "soft" | "primary";
  disabled?: boolean;
  size?: number;
}) {
  const { C, s } = useTheme();

  const [hovered, setHovered] = useState(false);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      onHoverIn={() => setHovered(true)}
      onHoverOut={() => setHovered(false)}
      style={({ pressed }) => [
        s.iconButton,
        {
          backgroundColor:
            variant === "primary"
              ? !disabled && (pressed || hovered)
                ? C.primaryPressed
                : C.primary
              : !disabled && (pressed || hovered)
                ? C.peach
                : variant === "soft"
                  ? C.blush
                  : "transparent",
          opacity: disabled ? 0.4 : 1,
        },
      ]}
    >
      <Icon
        name={name}
        size={size}
        color={variant === "primary" ? C.white : C.ink}
      />
    </Pressable>
  );
}
export function Skeleton({
  height = 20,
  width = "100%",
  radius = 12,
}: {
  height?: DimensionValue;
  width?: DimensionValue;
  radius?: number;
}) {
  const { C } = useTheme();

  const [opacity] = useState(() => new Animated.Value(0.55));
  const reduced = useReducedMotion();
  useEffect(() => {
    if (reduced) return;
    const motion = Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, {
          toValue: 1,
          duration: 900,
          useNativeDriver: Platform.OS !== "web",
        }),
        Animated.timing(opacity, {
          toValue: 0.55,
          duration: 900,
          useNativeDriver: Platform.OS !== "web",
        }),
      ]),
    );
    motion.start();
    return () => motion.stop();
  }, [opacity, reduced]);
  return (
    <Animated.View
      accessibilityLabel="Loading"
      style={{
        height,
        width,
        borderRadius: radius,
        backgroundColor: C.line,
        opacity: reduced ? 1 : opacity,
      }}
    />
  );
}
export function BottomSheet({
  fullScreen = false,
  visible,
  onClose,
  title,
  children,
  footer,
}: {
  visible: boolean;
  onClose: () => void;
  title?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  fullScreen?: boolean;
}) {
  const { C, T, s } = useTheme();

  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const titleId = useId();
  const heading = useRef<Text>(null);
  const { width, fontScale } = useWindowDimensions();
  const centered = Platform.OS === "web" && width >= 768;
  return (
    <Modal
      visible={visible}
      transparent
      accessibilityLabel={title || "Options"}
      {...(Platform.OS === "web" && title
        ? { "aria-labelledby": titleId }
        : {})}
      animationType={reduced ? "none" : centered ? "fade" : "slide"}
      onRequestClose={onClose}
      onShow={() => {
        if (Platform.OS === "web") heading.current?.focus();
      }}
      statusBarTranslucent
    >
      <KeyboardAvoidingView
        behavior={
          Platform.OS === "ios"
            ? "padding"
            : Platform.OS === "android"
              ? "height"
              : undefined
        }
        style={{
          flex: 1,
          justifyContent: centered ? "center" : "flex-end",
          padding: centered ? 24 : 0,
        }}
      >
        <Pressable
          accessible={false}
          importantForAccessibility="no"
          tabIndex={-1}
          onPress={onClose}
          style={[StyleSheet.absoluteFill, { backgroundColor: C.scrim }]}
        />
        <View
          accessibilityViewIsModal
          style={[
            T.shadow.raised,
            {
              width: "100%",
              maxWidth: T.layout.sheet,
              alignSelf: "center",
              maxHeight: fontScale > 1.3 ? "94%" : "90%",
              height: footer ? "85%" : undefined,
              flexShrink: 1,
              minHeight: 0,
              backgroundColor: C.bg,
              borderRadius: centered ? T.radius.sheet : 0,
              borderTopLeftRadius: T.radius.sheet,
              borderTopRightRadius: T.radius.sheet,
              paddingTop: centered ? 20 : 8,
              ...(fullScreen && !centered
                ? {
                    maxHeight: "100%" as const,
                    height: "100%" as const,
                    maxWidth: "100%" as const,
                    paddingTop: Math.max(12, insets.top),
                    borderTopLeftRadius: 0,
                    borderTopRightRadius: 0,
                  }
                : {}),
              paddingBottom: centered ? 20 : Math.max(insets.bottom, 16),
            },
          ]}
        >
          {!centered && (
            <View
              style={{
                width: 36,
                height: 4,
                borderRadius: 2,
                backgroundColor: C.controlBorder,
                alignSelf: "center",
                marginBottom: 8,
              }}
            />
          )}
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 12,
              paddingHorizontal: 16,
              marginBottom: 12,
            }}
          >
            <Text
              ref={heading}
              nativeID={titleId}
              {...(Platform.OS === "web" ? { tabIndex: -1 } : {})}
              accessibilityRole="header"
              style={[s.title, { flex: 1, minWidth: 0 }]}
            >
              {title}
            </Text>
            <IconButton
              name="close"
              label="Close sheet"
              variant="soft"
              onPress={onClose}
            />
          </View>
          <ScrollView
            style={{ flexShrink: 1, minHeight: 0 }}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={Platform.OS === "web"}
            contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 12 }}
          >
            {children}
          </ScrollView>
          {!!footer && (
            <View
              style={{
                flexShrink: 0,
                paddingHorizontal: 16,
                paddingTop: 16,
                borderTopWidth: 1,
                borderTopColor: C.line,
              }}
            >
              {footer}
            </View>
          )}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
export function SelectionTile({
  title,
  subtitle,
  icon,
  selected = false,
  onPress,
}: {
  title: string;
  subtitle?: string;
  icon?: IconName;
  selected?: boolean;
  onPress: () => void;
}) {
  const { C, s } = useTheme();

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityState={Platform.OS === "web" ? undefined : { selected }}
      {...(Platform.OS === "web" ? { "aria-pressed": selected } : {})}
      onPress={onPress}
      style={({ pressed }) => ({
        flexDirection: "row",
        gap: 16,
        alignItems: "center",
        padding: 20,
        marginBottom: 12,
        minHeight: 72,
        borderRadius: 16,
        backgroundColor: selected ? C.blush : C.surface,
        borderWidth: 1,
        borderColor: selected ? C.primary : C.controlBorder,
        opacity: pressed ? 0.75 : 1,
      })}
    >
      {icon && <Icon name={icon} color={C.brandTextOnTint} size={24} />}
      <View style={{ flex: 1 }}>
        <Text style={[s.label, { fontSize: 16 }]}>{title}</Text>
        {!!subtitle && (
          <Text style={[s.small, { marginTop: 4 }]}>{subtitle}</Text>
        )}
      </View>
      <Icon
        name={selected ? "checkmark-circle" : "ellipse-outline"}
        color={selected ? C.brandTextOnTint : C.controlBorder}
      />
    </Pressable>
  );
}
export function StepProgress({
  current,
  total,
}: {
  current: number;
  total: number;
}) {
  const { C } = useTheme();

  return (
    <View
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 0, max: total, now: current }}
      accessibilityLabel={`Step ${current} of ${total}`}
      style={{ flexDirection: "row", gap: 6, marginBottom: 24 }}
    >
      {Array.from({ length: total }, (_, i) => (
        <View
          key={i}
          style={{
            height: 3,
            flex: 1,
            borderRadius: 2,
            backgroundColor: i < current ? C.primary : C.line,
          }}
        />
      ))}
    </View>
  );
}
export function Notice({
  title,
  body,
  onRetry,
}: {
  title: string;
  body?: string;
  onRetry?: () => void;
}) {
  const { s } = useTheme();

  return (
    <View accessibilityRole="alert" style={[s.note, { gap: 8 }]}>
      <Text style={s.label}>{title}</Text>
      {!!body && <Text style={s.small}>{body}</Text>}
      {onRetry && <Button title="Try again" onPress={onRetry} secondary />}
    </View>
  );
}
