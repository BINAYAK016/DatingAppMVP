import { useFonts } from "expo-font";
import { BrandMark } from "../components/WelcomeBrand";
import { useTheme } from "../theme";
import {
  AppearanceProvider,
  useAppearance,
} from "../components/AppearanceProvider";
import React, { useEffect } from "react";
import {
  ThemeProvider,
  DefaultTheme,
  DarkTheme,
  Stack,
  router,
  usePathname,
  useSegments,
} from "expo-router";
import { StatusBar } from "expo-status-bar";
import { Text, View } from "react-native";
import { AppFrame } from "../components/AppFrame";
import { NotificationListener } from "../components/NotificationListener";
import { IncomingCalls } from "../components/IncomingCalls";
import { ForegroundUpdates } from "../components/ForegroundUpdates";
import { AuthRecovery } from "../components/AuthRecovery";
import {
  SafeAreaProvider,
  useSafeAreaInsets,
} from "react-native-safe-area-context";
import { Provider, useStore } from "../lib/store";
import { humanMessage, Button, Loading } from "../components/ui";
import { useReducedMotion } from "../lib/useReducedMotion";
import { GestureRoot } from "../components/GestureRoot";
function Shell() {
  const { mode } = useAppearance();
  const { C, T, s } = useTheme();

  const {
    notice,
    token,
    sessionKey,
    data,
    ready,
    storageWarning,
    clearSavedSignIn,
    bootstrapError,
    retryBootstrap,
  } = useStore();
  const covered = !ready || !!bootstrapError || (!!token && !data);
  const pathname = usePathname();
  const segments = useSegments();
  const group = segments[0];
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  useEffect(() => {
    const publicRoute =
      (pathname === "/" && group !== "(tabs)") ||
      pathname === "/welcome" ||
      pathname === "/demo" ||
      pathname === "/subscription-return" ||
      pathname === "/reset-password";
    if (ready && !bootstrapError && !token && !publicRoute)
      router.replace("/welcome");
  }, [ready, token, pathname, group, bootstrapError]);
  return (
    <>
      <StatusBar style={mode === "dark" ? "light" : "dark"} />
      <NotificationListener />
      <ForegroundUpdates key={sessionKey} />
      <View
        style={{ flex: 1 }}
        aria-hidden={covered}
        importantForAccessibility={covered ? "no-hide-descendants" : "auto"}
        pointerEvents={covered ? "none" : "auto"}
      >
        <ThemeProvider value={mode === "dark" ? DarkTheme : DefaultTheme}>
          <Stack
            screenOptions={{
              headerShown: false,
              contentStyle: { backgroundColor: C.bg },
              animation: reduced ? "none" : "slide_from_right",
            }}
          >
            <Stack.Screen
              name="games"
              options={{
                presentation: "transparentModal",
                animation: "none",
                contentStyle: { backgroundColor: "transparent" },
              }}
            />
          </Stack>
        </ThemeProvider>
      </View>
      {covered && !bootstrapError && (
        <View
          style={{
            position: "absolute",
            inset: 0,
            backgroundColor: C.bg,
            zIndex: 200,
          }}
        >
          {ready && token ? <AuthRecovery /> : <Loading />}
        </View>
      )}
      {!!bootstrapError && (
        <View
          style={{
            position: "absolute",
            inset: 0,
            backgroundColor: C.bg,
            zIndex: 200,
            justifyContent: "center",
            padding: 28,
            gap: 20,
          }}
        >
          <Text accessibilityRole="header" style={s.title}>
            Let’s reconnect
          </Text>
          <Text
            accessibilityRole="alert"
            style={{ color: C.muted, fontSize: 16, lineHeight: 25 }}
          >
            {bootstrapError}
          </Text>
          <Button title="Retry connection" onPress={retryBootstrap} />
        </View>
      )}
      {!token && storageWarning && (
        <View
          style={{
            position: "absolute",
            bottom: insets.bottom + 20,
            left: 16,
            right: 16,
            padding: 16,
            borderRadius: 16,
            backgroundColor: C.peach,
            zIndex: 101,
            gap: 12,
          }}
        >
          <Text accessibilityRole="alert" style={s.body}>
            Signed out here. This device could not clear the saved sign-in.
            Retry before closing the app.
          </Text>
          <Button
            title="Clear saved sign-in"
            onPress={() => void clearSavedSignIn()}
          />
        </View>
      )}
      {!!notice && (
        <View
          pointerEvents="none"
          style={{
            position: "absolute",
            bottom: insets.bottom + 82,
            left: 16,
            right: 16,
            padding: 16,
            borderRadius: T.radius.card,
            backgroundColor: C.primary,
            ...T.shadow.raised,
            zIndex: 100,
          }}
        >
          <Text accessibilityRole="alert" style={[s.small, { color: C.white }]}>
            {humanMessage(notice)}
          </Text>
        </View>
      )}
    </>
  );
}
export default function Layout() {
  const [loaded, error] = useFonts({
    Lora: require("../../assets/fonts/Lora.ttf"),
    Mukta: require("../../assets/fonts/Mukta-Regular.ttf"),
    MuktaSemiBold: require("../../assets/fonts/Mukta-SemiBold.ttf"),
  });
  if (!loaded && !error)
    return (
      <View
        accessibilityLabel="Loading Sangai"
        style={{
          flex: 1,
          backgroundColor: "#FFFBF8",
          justifyContent: "center",
          alignItems: "center",
        }}
      >
        <BrandMark width={80} />
      </View>
    );
  return (
    <GestureRoot>
      <AppearanceProvider>
        <SafeAreaProvider>
          <Provider>
            <IncomingCalls>
              <AppFrame>
                <Shell />
              </AppFrame>
            </IncomingCalls>
          </Provider>
        </SafeAreaProvider>
      </AppearanceProvider>
    </GestureRoot>
  );
}
