import { useTheme, themedStyles } from "../theme";
import { SignupButton, SignupScene, Squish } from "../components/SignupScene";
import { AppearanceToggle } from "../components/AppearanceToggle";
import React, { useEffect, useRef, useState } from "react";
import { View, Text, Pressable, Linking, StyleSheet } from "react-native";
import { Redirect, router, useLocalSearchParams } from "expo-router";
import { BrandMark, WelcomeBrand } from "../components/WelcomeBrand";
import { GoogleAuth } from "../components/GoogleAuth";
import { DemoConfigRecovery } from "../components/DemoConnection";
import { authMessage } from "../lib/authMessage";
import { useStore } from "../lib/store";
import { connectionSettingsEnabled } from "../lib/connection";
import {
  BottomSheet,
  Button,
  Field,
  Icon,
  IconButton,
  Loading,
  Page,
} from "../components/ui";

export default function Welcome() {
  const { s, C } = useTheme();
  const styles = useStyles();

  const { account, entry } = useLocalSearchParams<{
    account?: string;
    entry?: string;
  }>();
  const st = useStore();
  const [mode, setMode] = useState<"welcome" | "login" | "register">(
      entry === "login" || entry === "register" ? entry : "welcome",
    ),
    [email, setEmail] = useState(""),
    [password, setPassword] = useState(""),
    [accepted, setAccepted] = useState(false),
    [settings, setSettings] = useState(false),
    [server, setServer] = useState(st.url);
  const [privateFocus, setPrivateFocus] = useState(false);
  const [formError, setFormError] = useState("");
  const previousToken = useRef(st.token);
  useEffect(() => {
    const signedOut = !!previousToken.current && !st.token;
    previousToken.current = st.token;
    if (!signedOut) return;
    const reset = setTimeout(() => {
      setMode("welcome");
      setEmail("");
      setPassword("");
      setAccepted(false);
      setFormError("");
      setSettings(false);
    }, 0);
    return () => clearTimeout(reset);
  }, [st.token]);
  if (!st.ready || st.bootstrapError) return <Loading />;
  if (st.token && st.data) return <Redirect href="/(tabs)" />;
  if (st.token) return <Loading />;
  if (st.demoMode === null) return <DemoConfigRecovery />;
  if (st.demoMode && account !== "1") return <Redirect href="/demo" />;
  const submit = async () => {
    setFormError("");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()))
      return setFormError("Enter a valid email address.");
    if (!password || (mode === "register" && password.length < 10))
      return setFormError(
        mode === "register"
          ? "Use a password with at least 10 characters."
          : "Enter your password.",
      );
    if (mode === "register" && !accepted)
      return setFormError(
        "Confirm you’re 18 or older and accept the beta policies to continue.",
      );
    try {
      await st.signIn(
        "/auth/" + mode,
        mode === "register"
          ? { email: email.trim(), password, acceptedPolicies: accepted }
          : { email: email.trim(), password },
      );
    } catch (e: any) {
      setFormError(authMessage(e));
    }
  };
  const back = () => {
    setPrivateFocus(false);
    setMode("welcome");
  };

  const footer = (
    <View style={{ marginTop: mode === "register" ? 4 : 24 }}>
      {st.demoMode && mode !== "welcome" && (
        <Pressable
          accessibilityRole="button"
          onPress={() => router.replace("/demo?profiles=1")}
          style={styles.footerLink}
        >
          <Text style={[s.link, { textAlign: "center" }]}>
            Explore demo accounts
          </Text>
        </Pressable>
      )}
      <Pressable
        accessibilityRole="link"
        onPress={() => void Linking.openURL(st.url + "/policies")}
        style={styles.footerLink}
      >
        <Text style={[s.small, { textAlign: "center" }]}>
          Privacy, safety & beta terms
        </Text>
      </Pressable>
      {connectionSettingsEnabled && (
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            setServer(st.url);
            setSettings(!settings);
          }}
          style={styles.footerLink}
        >
          <Text style={[s.small, { textAlign: "center" }]}>
            Local beta · Connection settings
          </Text>
        </Pressable>
      )}
    </View>
  );
  const accountFields = (
    <>
      <GoogleAuth />
      <Field
        label="Email"
        signupIcon={mode === "register" ? "mail-outline" : undefined}
        value={email}
        onChangeText={setEmail}
        autoComplete="email"
        keyboardType="email-address"
        placeholder="you@example.com"
      />
      <Field
        label={
          mode === "register" ? "Password · at least 10 characters" : "Password"
        }
        hint={
          mode === "register" && password.length
            ? password.length >= 10
              ? "Length requirement met"
              : `${10 - password.length} more characters needed`
            : undefined
        }
        value={password}
        onChangeText={setPassword}
        autoComplete={mode === "register" ? "new-password" : "current-password"}
        returnKeyType="go"
        onSubmitEditing={() => {
          if (!st.loading) void submit();
        }}
        secure
        signupIcon={mode === "register" ? "lock-closed-outline" : undefined}
        onFocusChange={mode === "register" ? setPrivateFocus : undefined}
        placeholder="Your password"
      />
      {mode === "register" && !!password && (
        <PassphraseMeter value={password} />
      )}
      {mode === "register" && (
        <Squish
          label="I am 18 or older and agree to the beta terms, privacy policy and community rules."
          checked={accepted}
          onPress={() => setAccepted(!accepted)}
        >
          <View
            style={[
              styles.policyRow,
              accepted && { backgroundColor: C.blush, borderColor: C.primary },
            ]}
          >
            <Icon
              name={accepted ? "checkbox" : "square-outline"}
              color={accepted ? C.brandTextOnTint : C.muted}
              size={24}
            />
            <Text style={[s.small, { flex: 1 }]}>
              I am 18 or older and agree to the beta terms, privacy policy and
              community rules.
            </Text>
          </View>
        </Squish>
      )}

      {mode === "login" && (
        <Pressable
          accessibilityRole="button"
          onPress={() => router.push("/reset-password")}
          style={[styles.textAction, { alignItems: "flex-end", paddingTop: 0 }]}
        >
          <Text style={s.link}>Forgot password?</Text>
        </Pressable>
      )}

      {mode === "register" ? (
        <SignupButton
          title={st.loading ? "Signing in…" : "Create account"}
          loading={st.loading}
          disabled={st.loading}
          onPress={() => void submit()}
        />
      ) : (
        <Button
          title={st.loading ? "Signing in…" : "Sign in"}
          loading={st.loading}
          disabled={st.loading}
          onPress={() => void submit()}
        />
      )}
      {!!formError && (
        <Text
          accessibilityRole="alert"
          style={[s.small, { color: C.red, marginTop: 12 }]}
        >
          {formError}
        </Text>
      )}
    </>
  );
  const switchMode = (
    <Pressable
      accessibilityRole="button"
      onPress={() => {
        setPrivateFocus(false);
        setMode(mode === "register" ? "login" : "register");
      }}
      style={styles.textAction}
    >
      <Text style={s.body}>
        {mode === "register" ? "Already a member? " : "New to Sangai? "}
        <Text style={s.link}>
          {mode === "register" ? "Log in" : "Create an account"}
        </Text>
      </Text>
    </Pressable>
  );
  const mood = privateFocus
    ? "shy"
    : accepted
      ? "cheer"
      : email.includes("@")
        ? "wink"
        : "hello";
  const line = privateFocus
    ? "Use at least 10 characters."
    : accepted
      ? "Ready to create your account."
      : mood === "wink"
        ? "We’ll send a code to this email."
        : "Use an email you can check now.";
  return (
    <>
      {mode === "register" ? (
        <SignupScene
          mood={mood}
          line={line}
          onBack={back}
          footer={
            <>
              {switchMode}
              {footer}
            </>
          }
        >
          {accountFields}
        </SignupScene>
      ) : (
        <Page padding={mode === "welcome" ? 0 : 16}>
          {mode === "welcome" ? (
            <WelcomeBrand
              onRegister={() => setMode("register")}
              onLogin={() => setMode("login")}
              onExplore={
                st.demoMode
                  ? () => router.replace("/demo?profiles=1")
                  : undefined
              }
            />
          ) : (
            <>
              <View style={styles.topbar}>
                <IconButton name="arrow-back" label="Back" onPress={back} />
                <BrandMark width={36} />
                <Text style={[s.h2, { flex: 1 }]}>Sangai</Text>
                <AppearanceToggle compact />
              </View>
              <Text
                accessibilityRole="header"
                style={[s.title, styles.formTitle]}
              >
                Welcome back
              </Text>
              <Text style={[s.body, { marginBottom: 16 }]}>
                A good conversation could be waiting.
              </Text>

              {accountFields}
              {switchMode}
            </>
          )}
          {footer}
        </Page>
      )}
      <BottomSheet
        visible={settings}
        onClose={() => setSettings(false)}
        title="Connection settings"
      >
        <Text style={[s.body, { marginBottom: 20 }]}>
          Connect this local beta to your running Sangai server.
        </Text>
        <Field label="Backend URL" value={server} onChangeText={setServer} />
        <Button
          title="Save & reconnect"
          onPress={() => {
            st.setUrl(server);
            setSettings(false);
            st.toast("Server address updated.");
          }}
        />
        <Text style={[s.small, { marginTop: 20 }]}>
          Android emulator: http://10.0.2.2:4100{"\n"}iOS Simulator:
          http://localhost:4100
        </Text>
      </BottomSheet>
    </>
  );
}
const useStyles = themedStyles(({ C }) =>
  StyleSheet.create({
    topbar: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      paddingVertical: 8,
      marginBottom: 20,
    },
    textAction: {
      minHeight: 48,
      justifyContent: "center",
      alignItems: "center",
      paddingVertical: 12,
    },
    formTitle: { marginTop: 12, marginBottom: 12 },
    policyRow: {
      flexDirection: "row",
      alignItems: "flex-start",
      gap: 12,
      padding: 12,
      backgroundColor: C.surfaceSubtle,
      borderWidth: 1,
      borderColor: C.line,
      borderRadius: 16,
      marginBottom: 16,
      minHeight: 48,
    },

    footerLink: { minHeight: 44, justifyContent: "center" },
  }),
);

function PassphraseMeter({ value }: { value: string }) {
  const { C, s } = useTheme();
  const varied = new Set(value).size >= 7;
  const level = value.length < 10 || !varied ? 1 : value.length < 15 ? 2 : 3;
  return (
    <View style={{ gap: 5, marginBottom: 12 }}>
      <View style={[s.row, { gap: 4 }]}>
        {[1, 2, 3].map((i) => (
          <View
            key={i}
            style={{
              flex: 1,
              height: 4,
              borderRadius: 4,
              backgroundColor: i <= level ? C.primary : C.line,
            }}
          />
        ))}
      </View>
      <Text style={s.meta}>
        {level === 1
          ? "Try several unrelated words."
          : level === 2
            ? "Good length. Add a word for extra strength."
            : "Long passphrase. Use it only here."}
      </Text>
    </View>
  );
}
