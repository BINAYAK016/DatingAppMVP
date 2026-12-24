import { useTheme } from "../theme";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { useReducedMotion } from "../lib/useReducedMotion";
import { Animated, Pressable, Text, View } from "react-native";
import { Redirect } from "expo-router";
import { useStore } from "../lib/store";
import { SignupScene, SignupButton } from "../components/SignupScene";
import { AuthRecovery } from "../components/AuthRecovery";
import { maskEmail, OTPInput } from "../components/OTPInput";
import { countdownLabel, useCountdown } from "../lib/useCountdown";
import { authMessage } from "../lib/authMessage";
import { Confetti } from "../components/SignupPieces";
import { nativeMotion } from "../components/PaperSky";
import { Button, Loading } from "../components/ui";
import {
  cleanDraft,
  draftFrom,
  ProfileForm,
  SECTIONS,
} from "../components/ProfileForm";
export default function Onboarding() {
  const st = useStore();
  if (!st.ready) return <Loading />;
  if (st.token && !st.data) return <AuthRecovery />;
  if (!st.token || !st.data) return <Loading />;
  if (
    st.data.me.demo ||
    (st.data.me.email_verified_at && st.data.me.onboarded_at)
  )
    return <Redirect href="/(tabs)" />;
  return <Setup key={st.data.me.id} />;
}
function Setup() {
  const { C, s } = useTheme();

  const st = useStore(),
    me = st.data!.me;
  const { request, toast } = st;
  const [draft, setDraft] = useState(() => draftFrom(me));
  const [step, setStep] = useState(Math.min(me.onboarding_step, 4));
  const reduce = useReducedMotion();
  const [privateFocus, setPrivateFocus] = useState(false);
  const [finished, setFinished] = useState(false);
  const [progress] = useState(() => new Animated.Value(1));
  useEffect(() => {
    if (reduce) {
      progress.setValue(1);
      return;
    }
    progress.setValue(0);
    const animation = Animated.timing(progress, {
      toValue: 1,
      duration: 180,
      useNativeDriver: nativeMotion,
    });
    animation.start();
    return () => animation.stop();
  }, [step, progress, reduce]);
  const [code, setCode] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [resendAt, setResendAt] = useState<string | null>(null);
  const [verifyError, setVerifyError] = useState("");
  const initialSend = useRef(false);
  const seconds = useCountdown(resendAt);
  const sendCode = useCallback(
    async (notify = false) => {
      setBusy(true);
      setVerifyError("");
      try {
        const result = await request<{
          sent?: boolean;
          sending?: boolean;
          resendAt?: string;
        }>("/verification/send", {});
        setSent(!result.sending);
        setResendAt(result.resendAt || null);
        if (result.sent) {
          setCode("");
          if (notify) toast("Code sent. Check your inbox.");
        } else if (result.sending)
          setVerifyError("Your email is being sent. Check your inbox shortly.");
      } catch (e: any) {
        setVerifyError(authMessage(e));
      } finally {
        setBusy(false);
      }
    },
    [request, toast],
  );
  useEffect(() => {
    if (!me.email_verified_at && !initialSend.current) {
      initialSend.current = true;
      void sendCode();
    }
  }, [me.email_verified_at, sendCode]);
  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    try {
      await fn();
    } catch (e: any) {
      st.toast(e.message);
    } finally {
      setBusy(false);
    }
  };

  const signOut = (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Sign out"
      onPress={() => void st.signOut()}
      style={{
        minHeight: 44,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Text style={s.small}>Sign out</Text>
    </Pressable>
  );
  if (!me.email_verified_at)
    return (
      <SignupScene
        verify
        mood={code.length === 6 ? "cheer" : code.length ? "shy" : "wink"}
        line={
          code.length === 6
            ? "All six! Let’s check them."
            : code.length
              ? "Your secret’s safe with me."
              : "You’ve got a little love letter."
        }
        footer={
          <View style={{ marginTop: 16 }}>
            <Text
              style={[s.small, { textAlign: "center", paddingHorizontal: 22 }]}
            >
              This confirms access to your inbox. Identity verification comes
              later.
            </Text>
            {signOut}
          </View>
        }
      >
        <Text style={[s.body, { textAlign: "center", marginBottom: 5 }]}>
          {sent
            ? "We sent a six-digit code to"
            : "We’ll send a six-digit code to"}
        </Text>
        <Text style={[s.h2, { textAlign: "center" }]}>
          {maskEmail(me.email)}
        </Text>
        <OTPInput
          playful
          value={code}
          onChange={(value) => {
            setCode(value);
            setVerifyError("");
          }}
          disabled={busy}
        />
        {!!verifyError && (
          <Text
            accessibilityRole="alert"
            style={[s.small, { color: C.red, marginBottom: 16 }]}
          >
            {verifyError}
          </Text>
        )}

        <SignupButton
          title="Verify email"
          loading={busy}
          disabled={busy || code.length !== 6}
          onPress={() =>
            void (async () => {
              setBusy(true);
              setVerifyError("");
              try {
                await st.request("/verification/confirm", { code });
                st.toast("Email verified. Let’s build your profile.");
                await st.refresh();
              } catch (e: any) {
                setVerifyError(authMessage(e));
              } finally {
                setBusy(false);
              }
            })()
          }
        />

        <View style={{ height: 12 }} />
        <Button
          title={
            busy
              ? "Please wait…"
              : seconds
                ? `Resend in ${countdownLabel(seconds)}`
                : sent
                  ? "Resend code"
                  : "Send verification code"
          }
          secondary
          disabled={busy || seconds > 0}
          onPress={() => void sendCode(true)}
        />
        <Text style={[s.small, { textAlign: "center", marginTop: 16 }]}>
          Check spam, too. Codes expire after 15 minutes.
        </Text>
      </SignupScene>
    );

  const shy = step === 3 || (step === 0 && privateFocus);
  const cheer =
    finished ||
    (step === 0 && draft.adult) ||
    (step === 1 && !!me.avatar_id) ||
    (step === 2 && draft.interests.length > 0) ||
    (step === 4 && !!draft.prompt.trim());
  const lines = [
    privateFocus
      ? "No peeking, promise!"
      : draft.adult
        ? "Your date of birth stays private."
        : draft.name.trim()
          ? "Nice to meet you!"
          : "Let’s start with a hello.",
    me.avatar_id ? "Profile photo saved." : "Choose a clear photo of yourself.",
    draft.interests.length
      ? "Choose the interests you want to share."
      : draft.intent
        ? "What else makes you smile?"
        : "What makes your heart tick?",
    "Who would you love to meet?",
    finished
      ? "You’re ready to discover!"
      : draft.prompt.trim()
        ? "Here’s how your answer looks to a match."
        : "Give your match a way to say hello.",
  ];
  const save = () =>
    void run(async () => {
      await st.request(
        "/onboarding",
        { step, data: cleanDraft(draft) },
        "PATCH",
      );
      if (step === 4 && !reduce) {
        setFinished(true);
        await new Promise((resolve) => setTimeout(resolve, 700));
      }
      try {
        await st.refresh();
        setPrivateFocus(false);
        setStep(Math.min(step + 1, 4));
      } finally {
        setFinished(false);
      }
    });
  return (
    <SignupScene
      key={step}
      profileStep={step}
      title={SECTIONS[step]}
      line={lines[step]}
      mood={
        shy
          ? "shy"
          : cheer
            ? "cheer"
            : step > 0 || draft.name.trim()
              ? "wink"
              : "hello"
      }
      onBack={step > 0 && !busy ? () => setStep(step - 1) : undefined}
      actions={
        <View style={{ width: "100%", maxWidth: 448, alignSelf: "center" }}>
          {finished && <Confetti />}
          <SignupButton
            title={
              finished
                ? "Profile complete!"
                : busy
                  ? "Saving…"
                  : step === 4
                    ? "Finish profile & Discover"
                    : "Save & continue"
            }
            loading={busy && !finished}
            disabled={busy}
            onPress={save}
          />
        </View>
      }
      footer={
        <View style={{ marginTop: 14 }}>
          <Text style={[s.small, { textAlign: "center", color: C.ink }]}>
            Saved after each step. Make yourself at home.
          </Text>
          {signOut}
        </View>
      }
    >
      <Animated.View
        style={{
          opacity: progress,
          transform: [
            {
              translateY: progress.interpolate({
                inputRange: [0, 1],
                outputRange: [8, 0],
              }),
            },
          ],
        }}
      >
        <ProfileForm
          step={step}
          draft={draft}
          setDraft={setDraft}
          me={me}
          onPrivateFocus={setPrivateFocus}
        />
      </Animated.View>
    </SignupScene>
  );
}
