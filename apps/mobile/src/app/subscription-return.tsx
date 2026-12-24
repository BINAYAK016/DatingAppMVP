import { useTheme } from "../theme";
import React, { useEffect, useState } from "react";
import { Platform, Text, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { Button, Header, Icon, Page } from "../components/ui";
import { useStore } from "../lib/store";
import { BillingStatus, planName } from "../lib/pricing";
import { openNativeReturn } from "../lib/checkout";

export default function SubscriptionReturn() {
  const st = useStore();
  const params = useLocalSearchParams<{ session_id?: string }>();
  return (
    <ReturnDetails
      key={`${st.sessionKey}:${st.token ? "signed-in" : "signed-out"}:${params.session_id || ""}`}
    />
  );
}
function ReturnDetails() {
  const { C, s } = useTheme();

  const params = useLocalSearchParams<{
    session_id?: string;
    source?: string;
    canceled?: string;
  }>();
  const { request, token, sessionKey } = useStore();
  const [data, setData] = useState<BillingStatus | null>(null),
    [error, setError] = useState("");
  const [busy, setBusy] = useState(!!token),
    [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!token) return;
    let active = true;
    request<BillingStatus>(
      "/billing/refresh",
      params.session_id ? { sessionId: params.session_id } : {},
    )
      .then((result) => {
        if (active) setData(result);
      })
      .catch((e: unknown) => {
        if (active)
          setError(
            e instanceof Error
              ? e.message
              : "Could not confirm your membership.",
          );
      })
      .finally(() => {
        if (active) setBusy(false);
      });
    return () => {
      active = false;
    };
  }, [request, token, sessionKey, params.session_id, attempt]);
  const rejected = data?.lastCheckout?.state === "rejected";
  return (
    <Page>
      <Header title="Your membership" />
      <View style={{ gap: 20, paddingVertical: 28 }}>
        <Icon
          name={
            data && data.plan !== "free"
              ? "checkmark-circle-outline"
              : "shield-checkmark-outline"
          }
          color={C.brandTextOnTint}
          size={44}
        />
        <Text accessibilityRole="header" style={s.title}>
          {busy
            ? "Checking your membership…"
            : rejected
              ? "Billing country did not match"
              : data && data.plan !== "free"
                ? `${planName(data.plan)} is active`
                : params.canceled
                  ? "Checkout closed"
                  : "Let’s confirm your membership"}
        </Text>
        <Text style={s.body}>
          {rejected
            ? "The subscription was canceled and a refund was requested for its initial payment. Choose the country that matches your billing address before trying again."
            : data && data.plan !== "free"
              ? "Your membership is confirmed with the payment provider. Manage your renewal and invoices from Sangai plans."
              : "Paid benefits appear only after the server confirms payment with Stripe. You can check again if confirmation is still processing."}
        </Text>
        {!token && (
          <Text style={s.body}>
            Return to the app, or sign in with the account used for checkout, to
            check your membership.
          </Text>
        )}
        {!!error && (
          <Text accessibilityRole="alert" style={s.body}>
            {error}
          </Text>
        )}
        {Platform.OS === "web" && params.source === "native" && (
          <Button
            title="Return to Sangai app"
            onPress={() =>
              void openNativeReturn(params.session_id).catch(() =>
                setError(
                  "Open Sangai on your device and check your membership in Sangai plans.",
                ),
              )
            }
          />
        )}
        {!!token && (
          <Button
            title="Check payment status" secondary={Platform.OS==="web" && params.source==="native"}
            loading={busy}
            onPress={() => {
              setBusy(true);
              setError("");
              setAttempt((v) => v + 1);
            }}
          />
        )}
        <Button
          title={token ? "Back to Sangai plans" : "Sign in to Sangai"}
          secondary
          onPress={() => router.replace(token ? "/subscriptions" : "/welcome")}
        />
      </View>
    </Page>
  );
}
