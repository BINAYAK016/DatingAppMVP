import { useTheme, themedStyles } from "../theme";
import React, { useRef, useState } from "react";
import { Platform, StyleSheet, Switch, Text, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { randomUUID } from "expo-crypto";
import { Button, Header, Icon, Loading, Page } from "../components/ui";
import { useStore } from "../lib/store";
import { useBilling } from "../lib/useBilling";
import { money, PAID_BENEFITS, planName, selectedPrice } from "../lib/pricing";
import { openCheckout } from "../lib/checkout";

export default function SubscriptionPreview() {
  const { C, s } = useTheme();
  const styles = useStyles();

  const params = useLocalSearchParams<{
    country?: string;
    region?: string;
    plan?: string;
    period?: string;
  }>();
  const billing = useBilling(),
    st = useStore();
  const plan = params.plan === "premium" ? "premium" : "plus";
  const period = params.period === "annual" ? "annual" : "monthly";
  const country = params.country || (params.region === "AU" ? "AU" : "NP");
  const [accepted, setAccepted] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const attempt = useRef<{ selection: string; id: string } | null>(null),
    inFlight = useRef(false);
  const data = billing.data;
  if (!data)
    return (
      <Page>
        <Header back title="Review membership" />
        {billing.loading ? (
          <Loading />
        ) : (
          <>
            <Text accessibilityRole="alert" style={s.body}>
              {billing.error}
            </Text>
            <Button
              title="Retry loading plans"
              onPress={() => void billing.reload()}
            />
          </>
        )}
      </Page>
    );
  if (!data.countries.some((c) => c.code === country))
    return (
      <Page>
        <Header back title="Review membership" />
        <Text style={s.body}>
          Choose a supported billing country from Sangai plans.
        </Text>
        <Button
          title="Back to plans"
          onPress={() => router.replace("/subscriptions")}
        />
      </Page>
    );
  const price = selectedPrice(data, country, plan, period);
  const disabledReason = data.demo
    ? "Demo profiles cannot purchase. Sign in with your own verified account."
    : !data.configured
      ? "Checkout is not available yet. No payment can be taken."
      : Platform.OS !== "web" && !data.nativeCheckout
        ? "Mobile checkout is not available in this build."
        : data.subscription &&
            !["canceled", "incomplete_expired"].includes(
              data.subscription.status,
            )
          ? "You already have a subscription. Use Manage subscription to change plans."
          : "";
  const checkout = async () => {
    if (inFlight.current || !accepted || disabledReason) return;
    inFlight.current = true;
    setBusy(true);
    setError("");
    const selection = `${st.data?.me.id}:${country}:${plan}:${period}`;
    if (attempt.current?.selection !== selection)
      attempt.current = { selection, id: randomUUID() };
    try {
      const result = await st.request<{ url: string }>("/billing/checkout", {
        country,
        plan,
        period,
        clientId: attempt.current.id,
        source: Platform.OS === "web" ? "web" : "native",
      });
      await openCheckout(result.url);
    } catch (e: unknown) {
      setError(
        e instanceof Error
          ? e.message
          : "Checkout could not open. Please try again.",
      );
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  };
  return (
    <Page
      footer={
        <View style={{ gap: 12 }}>
          <Button
            title={
              busy ? "Opening secure checkout…" : "Continue to secure checkout"
            }
            loading={busy}
            disabled={!accepted || !!disabledReason}
            onPress={() => void checkout()}
          />
          <Button
            title="Back to plans"
            secondary
            disabled={busy}
            onPress={() => router.back()}
          />
        </View>
      }
    >
      <Header back title="Review membership" />
      <View style={styles.summary}>
        <Icon
          name={plan === "premium" ? "diamond-outline" : "sparkles-outline"}
          size={34}
          color={C.brandTextOnTint}
        />
        <Text accessibilityRole="header" style={[s.h2, { marginTop: 20 }]}>
          {planName(plan)}
        </Text>
        <Text accessibilityLabel="Selected plan price" style={styles.price}>
          {money(price.currency, price.amount)}
        </Text>
        <Text style={s.body}>
          {period === "annual"
            ? "Full annual charge, paid upfront"
            : "Monthly charge"}
        </Text>
        <Text style={[s.small, { marginTop: 12 }]}>
          Billing country:{" "}
          {data.countries.find((c) => c.code === country)!.label}
        </Text>
        {PAID_BENEFITS[plan].map((b) => (
          <Text key={b} style={[s.body, { marginTop: 16, color: C.ink }]}>
            {b}
          </Text>
        ))}
      </View>
      {data.mode === "test" && (
        <Text style={[s.label, { marginTop: 24 }]}>
          Test mode · no real money is charged
        </Text>
      )}
      <Text style={[s.body, { marginTop: 24 }]}>
        Renews automatically at {money(price.currency, price.amount)} every{" "}
        {period === "annual" ? "year" : "month"}, unless canceled. Cancel
        renewal through Manage subscription; access continues until the end of
        the paid period.
      </Text>
      <Text style={[s.body, { marginTop: 16 }]}>
        Stripe securely collects your payment details and billing address. Your
        billing country must match this selection. A mismatch cancels the
        subscription and refunds the initial payment; your bank may take time to
        show the refund.
      </Text>
      <Text style={[s.small, { marginTop: 16 }]}>
        Prices include any configured inclusive taxes. Your bank may apply its
        own currency or international transaction fees. No membership guarantees
        a match or another person’s response.
      </Text>
      <View style={[s.row, { marginVertical: 24 }]}>
        <Switch
          accessibilityLabel="I agree to the recurring membership price and billing country"
          value={accepted}
          disabled={busy}
          onValueChange={setAccepted}
          trackColor={{ true: C.primary }}
        />
        <Text style={[s.body, { flex: 1 }]}>
          I understand the recurring charge and confirm this is my billing
          country.
        </Text>
      </View>
      {!!disabledReason && (
        <Text accessibilityRole="alert" style={s.body}>
          {disabledReason}
        </Text>
      )}
      {!!error && (
        <Text
          accessibilityRole="alert"
          style={[s.body, { color: C.brandTextOnTint }]}
        >
          {error}
        </Text>
      )}
    </Page>
  );
}
const useStyles = themedStyles(({ C }) =>
  StyleSheet.create({
    summary: { backgroundColor: C.blush, padding: 24, borderRadius: 28 },
    price: {
      fontSize: 34,
      lineHeight: 44,
      fontWeight: "600",
      color: C.ink,
      marginVertical: 16,
    },
  }),
);
