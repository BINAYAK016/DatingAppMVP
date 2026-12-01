import React, { useState } from "react";
import { Platform, StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import { LinearGradient } from "expo-linear-gradient";
import {
  Button,
  C,
  Chip,
  Field,
  Header,
  Icon,
  Loading,
  Page,
  s,
  T,
} from "../components/ui";
import { useBilling } from "../lib/useBilling";
import {
  BillingPeriod,
  FREE_BENEFITS,
  money,
  PAID_BENEFITS,
  PaidPlan,
  planName,
  selectedPrice,
} from "../lib/pricing";
import { useStore } from "../lib/store";
import { openCheckout } from "../lib/checkout";

export default function Subscriptions() {
  const billing = useBilling(),
    st = useStore();
  const [country, setCountry] = useState("NP"),
    [period, setPeriod] = useState<BillingPeriod>("monthly");
  const [chooseCountry, setChooseCountry] = useState(false),
    [search, setSearch] = useState("");
  const [busy, setBusy] = useState(false);
  const data = billing.data;
  const manage = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const result = await st.request<{ url: string }>("/billing/portal", {
        source: Platform.OS === "web" ? "web" : "native",
      });
      await openCheckout(result.url);
    } catch (e: unknown) {
      st.toast(
        e instanceof Error
          ? e.message
          : "Subscription management could not open.",
      );
    } finally {
      setBusy(false);
    }
  };
  const refreshMembership = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await st.request("/billing/refresh", {});
      await st.refresh();
      billing.reload();
    } catch (e: unknown) {
      st.toast(
        e instanceof Error
          ? e.message
          : "Your membership could not be refreshed.",
      );
    } finally {
      setBusy(false);
    }
  };
  if (!data)
    return (
      <Page>
        <Header back title="Sangai plans" />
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
  const actualCountry = data.countries.some((c) => c.code === country)
    ? country
    : data.countries[0].code;
  const selected = data.countries.find((c) => c.code === actualCountry)!;
  return (
    <Page>
      <Header back title="Sangai plans" />
      <LinearGradient colors={[C.blush, C.peach]} style={styles.hero}>
        <Icon name="sparkles-outline" size={34} color={C.primary} />
        <Text accessibilityRole="header" style={styles.headline}>
          A little more possibility.
        </Text>
        <Text style={s.body}>Find your together, at your pace.</Text>
      </LinearGradient>
      <View style={[s.card, { marginTop: 20 }]}>
        <Text style={s.meta}>YOUR MEMBERSHIP</Text>
        <Text
          accessibilityLabel="Current membership"
          style={[s.h2, { marginTop: 8 }]}
        >
          {planName(data.plan)}
        </Text>
        {data.subscription ? (
          <>
            <Text style={[s.body, { marginTop: 8 }]}>
              Billing status: {data.subscription.status.replaceAll("_", " ")}
            </Text>
            {!!data.subscription.paid_until && (
              <Text style={s.body}>
                {data.subscription.cancel_at_period_end
                  ? "Access until"
                  : "Paid through"}{" "}
                {new Date(data.subscription.paid_until).toLocaleDateString()}
              </Text>
            )}
            <Button
              title="Manage subscription"
              loading={busy}
              onPress={() => void manage()}
            />
            <Text style={[s.small, { marginTop: 10 }]}>
              Change plans, view invoices, update payment details or cancel
              renewal securely.
            </Text>
          </>
        ) : (
          <Text style={[s.body, { marginTop: 8 }]}>
            Your dating and match-only social experience stays free.
          </Text>
        )}
        {data.quotasEnabled && (
          <Text style={[s.small, { marginTop: 12 }]}>
            Today: {data.usage.likes} Likes /{" "}
            {data.allowance.likes ?? "unlimited"}; {data.usage.undos} undos /{" "}
            {data.allowance.undos ?? "unlimited"}. Daily allowances reset at
            midnight UTC.
          </Text>
        )}
        <Button
          title="Membership preferences"
          secondary
          onPress={() => router.push("/membership-preferences")}
        />
        {!data.demo && (
          <Button
            title="Refresh membership"
            secondary
            loading={busy}
            onPress={() => void refreshMembership()}
          />
        )}
      </View>
      <View style={styles.controls}>
        <Text style={s.meta}>BILLING COUNTRY</Text>
        <Button
          title={`${selected.label} · change country`}
          secondary
          onPress={() => setChooseCountry((v) => !v)}
        />
        {chooseCountry && (
          <View style={{ gap: 8, marginTop: 12 }}>
            <Field
              label="Find your billing country"
              value={search}
              onChangeText={setSearch}
              placeholder="Country name"
            />
            {data.countries
              .filter((c) =>
                c.label.toLowerCase().includes(search.toLowerCase()),
              )
              .map((c) => (
                <Chip
                  key={c.code}
                  label={c.label}
                  selected={actualCountry === c.code}
                  onPress={() => {
                    setCountry(c.code);
                    setChooseCountry(false);
                    setSearch("");
                  }}
                />
              ))}
          </View>
        )}
        <Text style={[s.small, { marginTop: 10 }]}>
          Nepal pricing is for Nepal billing addresses. Your nationality,
          profile city and travel location do not set your price.
        </Text>
        <View style={[s.wrap, { marginTop: 20 }]}>
          <Chip
            label="Monthly"
            selected={period === "monthly"}
            onPress={() => setPeriod("monthly")}
          />
          <Chip
            label="Annual · about 20% less"
            selected={period === "annual"}
            onPress={() => setPeriod("annual")}
          />
        </View>
      </View>
      {(["plus", "premium"] as PaidPlan[]).map((plan) => {
        const price = selectedPrice(data, actualCountry, plan, period);
        return (
          <View
            key={plan}
            style={[styles.plan, plan === "premium" && styles.premium]}
          >
            <Text style={s.meta}>
              {plan === "premium" ? "MORE FREEDOM" : "A LITTLE EXTRA"}
            </Text>
            <Text accessibilityRole="header" style={[s.h2, { marginTop: 8 }]}>
              {planName(plan)}
            </Text>
            <Text
              accessibilityLabel={`${planName(plan)} price`}
              style={styles.price}
            >
              {money(price.currency, price.amount)}
            </Text>
            <Text style={s.small}>
              {period === "annual"
                ? "Full yearly charge, paid upfront"
                : "Billed monthly"}
            </Text>
            {PAID_BENEFITS[plan].map((benefit) => (
              <View key={benefit} style={[s.row, { marginTop: 16 }]}>
                <Icon name="checkmark" size={18} color={C.primary} />
                <Text style={[s.body, { flex: 1, color: C.ink }]}>
                  {benefit}
                </Text>
              </View>
            ))}
            <View style={{ marginTop: 22 }}>
              <Button
                title={`Review ${plan === "plus" ? "Plus" : "Premium"}`}
                secondary={plan === "plus"}
                onPress={() =>
                  router.push({
                    pathname: "/subscription-preview",
                    params: { country: actualCountry, plan, period },
                  })
                }
              />
            </View>
          </View>
        );
      })}
      {data.demo ? (
        <Text style={[s.body, { marginBottom: 20 }]}>
          Demo profiles cannot make purchases. Use your own verified account to
          subscribe.
        </Text>
      ) : !data.configured ? (
        <Text style={[s.body, { marginBottom: 20 }]}>
          Checkout is not available yet. No payment can be taken.
        </Text>
      ) : data.mode === "test" ? (
        <Text style={[s.body, { marginBottom: 20 }]}>
          Test checkout only. Use Stripe test payment details; no real money is
          charged.
        </Text>
      ) : null}
      {Platform.OS !== "web" && !data.nativeCheckout && (
        <Text style={[s.small, { marginBottom: 20 }]}>
          Mobile checkout is not available in this build.
        </Text>
      )}
      <Text accessibilityRole="header" style={s.h2}>
        Always included with Free
      </Text>
      {FREE_BENEFITS.map((x) => (
        <Text key={x} style={[s.body, { marginTop: 12 }]}>
          {x}
        </Text>
      ))}
      <Text style={[s.small, { marginTop: 24 }]}>
        Likes remain hidden until a mutual match. Every plan respects consent,
        blocks and match-only privacy. Unlimited has no daily plan quota;
        upload-size and anti-spam limits still apply. Bonus game packs and
        themes are not part of the current purchase.
      </Text>
    </Page>
  );
}
const styles = StyleSheet.create({
  hero: { padding: 24, borderRadius: 28, gap: 16 },
  headline: {
    fontFamily: T.font.editorial,
    fontSize: 32,
    lineHeight: 40,
    color: C.ink,
  },
  controls: { marginVertical: 24, gap: 12 },
  plan: {
    padding: 24,
    marginBottom: 20,
    backgroundColor: C.white,
    borderWidth: 1,
    borderColor: C.line,
    borderRadius: 24,
  },
  premium: { backgroundColor: C.blush, borderColor: C.primary },
  price: {
    fontSize: 32,
    lineHeight: 42,
    fontWeight: "600",
    color: C.ink,
    marginTop: 18,
    marginBottom: 8,
  },
});
