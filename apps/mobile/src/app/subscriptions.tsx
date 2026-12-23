import { useAppearance } from "../components/AppearanceProvider";
import { useTheme, themedStyles } from "../theme";
import React, { useState } from "react";
import { Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import {
  Button,
  Chip,
  Field,
  Header,
  Icon,
  Loading,
  Page,
} from "../components/ui";
import { LinearGradient } from "expo-linear-gradient";
import { BrandMark } from "../components/WelcomeBrand";
import { useBilling } from "../lib/useBilling";
import { BillingPeriod, planName, selectedPrice } from "../lib/pricing";
import { useStore } from "../lib/store";
import { openCheckout } from "../lib/checkout";

export default function Subscriptions() {
  const { t } = useAppearance();
  const { C, s } = useTheme();
  const styles = useStyles();

  const billing = useBilling(),
    st = useStore();
  const [chosenCountry, setCountry] = useState<string>(),
    [period, setPeriod] = useState<BillingPeriod>("annual");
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
        <Header back title="Membership" />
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
  const country = chosenCountry ?? data.subscription?.country ?? "NP";
  const previewOnly =
    data.demo ||
    !data.configured ||
    (Platform.OS !== "web" && !data.nativeCheckout);
  const actualCountry = data.countries.some((c) => c.code === country)
    ? country
    : data.countries[0].code;
  const selected = data.countries.find((c) => c.code === actualCountry)!;

  const market = data.markets[selected.region];
  const savings = Math.min(
    ...(["plus", "premium"] as const).map((plan) =>
      Math.round(100 * (1 - market[plan][1] / (12 * market[plan][0]))),
    ),
  );
  const annualLabel = savings > 0 ? `Annual · save ${savings}%` : "Annual";
  return (
    <Page padding={16}>
      <View style={styles.header}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Go back"
          style={styles.back}
          onPress={() =>
            router.canGoBack()
              ? router.back()
              : router.replace("/(tabs)/profile")
          }
        >
          <Icon name="chevron-back" size={20} />
        </Pressable>
        <Text accessibilityRole="header" style={styles.heading}>
          {t("Membership")}
        </Text>
      </View>
      {data.plan !== "free" && (
        <View
          style={[s.row, { justifyContent: "space-between", marginBottom: 14 }]}
        >
          <Text style={s.label}>{planName(data.plan)}</Text>
          {data.subscription && (
            <Text style={s.small}>
              {data.subscription.status.replaceAll("_", " ")}
            </Text>
          )}
        </View>
      )}
      {data.demo ? (
        <Text style={[s.small, { marginBottom: 12 }]}>
          Demo profiles cannot make purchases. Use your own verified account to
          subscribe.
        </Text>
      ) : !data.configured ? (
        <Text style={[s.small, { marginBottom: 12 }]}>
          Checkout is not available yet. No payment can be taken.
        </Text>
      ) : data.mode === "test" ? (
        <Text style={[s.small, { marginBottom: 12 }]}>
          Test checkout only. Use Stripe test payment details; no real money is
          charged.
        </Text>
      ) : null}
      {!data.demo &&
        data.configured &&
        Platform.OS !== "web" &&
        !data.nativeCheckout && (
          <Text style={[s.small, { marginBottom: 20 }]}>
            Mobile checkout is not available in this build.
          </Text>
        )}
      <View style={styles.segment}>
        {(["monthly", "annual"] as const).map((value) => {
          const active = period === value;
          return (
            <Pressable
              key={value}
              accessibilityRole="button"
              aria-pressed={active}
              accessibilityState={{ selected: active }}
              onPress={() => setPeriod(value)}
              style={[styles.segmentItem, active && styles.selected]}
            >
              <Text style={[styles.segmentText, active && { color: C.ink }]}>
                {value === "monthly" ? "Monthly" : annualLabel}
              </Text>
            </Pressable>
          );
        })}
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${selected.label} · change country`}
        accessibilityState={{ expanded: chooseCountry }}
        aria-expanded={chooseCountry}
        onPress={() => setChooseCountry((value) => !value)}
        style={styles.country}
      >
        <Icon name="location-outline" size={14} color={C.textOnTint} />
        <Text style={styles.fine}>
          Prices for {selected.label} billing addresses.{" "}
          <Text style={styles.countryLink}>Change</Text>
        </Text>
      </Pressable>
      {chooseCountry && (
        <View style={styles.picker}>
          <Field
            label="Find your billing country"
            value={search}
            onChangeText={setSearch}
            placeholder="Country name"
          />
          {data.countries
            .filter((c) =>
              c.label.toLowerCase().includes(search.trim().toLowerCase()),
            )
            .map((c) => (
              <Chip
                key={c.code}
                label={c.label}
                selected={actualCountry === c.code}
                onPress={() => {
                  setCountry(c.code);
                  setSearch("");
                  setChooseCountry(false);
                }}
              />
            ))}
        </View>
      )}
      {(["plus", "premium"] as const).map((plan) => {
        const premium = plan === "premium";
        const title = premium ? "Premium" : "Plus";
        const price = selectedPrice(data, actualCountry, plan, period);
        const annual = period === "annual";
        const saved = market[plan][0] * 12 - price.amount;
        const amount = displayAmount(
          price.currency,
          price.amount / (annual ? 12 : 1),
          annual && price.currency.toUpperCase() === "NPR",
        );
        return (
          <View key={plan} style={[styles.card, premium && styles.premium]}>
            {premium && (
              <LinearGradient
                pointerEvents="none"
                colors={[C.surface, C.blush]}
                start={{ x: 0, y: 0 }}
                end={{ x: 0.8, y: 0.8 }}
                style={StyleSheet.absoluteFill}
              />
            )}
            <View style={styles.cardHeader}>
              <View style={styles.planDetails}>
                <View style={[s.row, { gap: 6 }]}>
                  <Text accessibilityRole="header" style={styles.planTitle}>
                    {title}
                  </Text>
                  {premium && <BrandMark width={30} />}
                </View>
                <Text style={styles.fine}>
                  {premium ? "No daily limits" : "More room to explore"}
                </Text>
              </View>
              <View style={styles.priceDetails}>
                <Text style={styles.priceLine}>
                  <Text
                    accessibilityLabel={`${planName(plan)} price`}
                    style={styles.planTitle}
                  >
                    {amount}
                  </Text>
                  <Text style={styles.unit}> /mo</Text>
                </Text>
                <Text style={styles.billing}>
                  {annual
                    ? `${displayAmount(price.currency, price.amount)} billed yearly`
                    : "Billed monthly"}
                </Text>
                {annual && saved > 0 && (
                  <Text style={[s.meta, { color: C.brandTextOnTint }]}>
                    Save {displayAmount(price.currency, saved)} a year
                  </Text>
                )}
              </View>
            </View>
            <View style={styles.benefits}>
              {features[plan].map(([icon, label]) => (
                <View key={label} style={styles.benefit}>
                  <Icon name={icon} size={17} color={C.brandTextOnTint} />
                  <Text style={styles.feature}>{label}</Text>
                </View>
              ))}
            </View>
            <Pressable
              accessibilityRole="button"
              onPress={() =>
                router.push({
                  pathname: "/subscription-preview",
                  params: { country: actualCountry, plan, period },
                })
              }
              style={({ pressed }) => [
                styles.choose,
                premium && styles.choosePremium,
                pressed && { opacity: 0.8 },
              ]}
            >
              <Text style={[styles.chooseText, premium && { color: C.white }]}>
                {previewOnly ? "Preview" : "Choose"} {title}
              </Text>
            </Pressable>
          </View>
        );
      })}
      <Text style={styles.footer}>
        Chat, stories, snaps, games, date invitations and safety stay free for
        everyone.
      </Text>

      <View style={s.card}>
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
            {data.allowance.likes == null
              ? "Unlimited Likes"
              : `${Math.max(0, data.allowance.likes - data.usage.likes)} Likes left`}{" "}
            ·{" "}
            {data.allowance.undos == null
              ? "Unlimited undos"
              : `${Math.max(0, data.allowance.undos - data.usage.undos)} undos left`}
            . Daily allowances reset at midnight UTC.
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
    </Page>
  );
}

const features = {
  plus: [
    ["heart-outline", "100 Likes a day"],
    ["arrow-undo-outline", "10 Pass undos a day"],
    ["options-outline", "Lifestyle filters"],
    ["eye-off-outline", "Incognito discovery"],
  ],
  premium: [
    ["star-outline", "Everything in Plus"],
    ["heart-outline", "No daily Like limit"],
    ["arrow-undo-outline", "No Pass-undo limit"],
    ["bookmark-outline", "Unlimited saved filters"],
    ["videocam-outline", "Voice and video calls · Beta"],
  ],
} as const;

function displayAmount(currency: string, minorUnits: number, whole = false) {
  const n = minorUnits / 100;
  const digits = whole || Number.isInteger(n) ? 0 : 2;
  return `${currency.toUpperCase()} ${n.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits })}`;
}
const useStyles = themedStyles(({ C, T, s }) =>
  StyleSheet.create({
    header: {
      flexDirection: "row",
      alignItems: "center",
      gap: 2,
      marginBottom: 8,
    },
    back: {
      width: 40,
      minHeight: 44,
      alignItems: "center",
      justifyContent: "center",
    },
    heading: { ...s.h2, fontWeight: "600", fontSize: 24 },
    segment: {
      flexDirection: "row",
      padding: 4,
      backgroundColor: C.blush,
      borderRadius: 16,
    },
    segmentItem: {
      flex: 1,
      minHeight: 44,
      borderRadius: 12,
      justifyContent: "center",
      alignItems: "center",
      paddingHorizontal: 6,
    },
    segmentText: { ...s.label, color: C.brandTextOnTint, textAlign: "center" },
    selected: { backgroundColor: C.surface, ...T.shadow.card },
    country: {
      minHeight: 40,
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
      paddingHorizontal: 2,
    },
    countryLink: { fontWeight: "600", color: C.brandTextOnTint },
    picker: { gap: 8, marginBottom: 14 },
    card: {
      backgroundColor: C.surface,
      borderWidth: 1,
      borderColor: C.line,
      borderRadius: 20,
      padding: 16,
      marginBottom: 10,
      gap: 12,
    },
    premium: {
      overflow: "hidden",
      backgroundColor: C.blush,
      borderColor: C.primary,
    },
    cardHeader: {
      flexDirection: "row",
      flexWrap: "wrap",
      alignItems: "flex-start",
      justifyContent: "space-between",
      gap: 6,
    },
    planDetails: { flexGrow: 1, gap: 2 },
    priceDetails: { flexGrow: 1, alignItems: "flex-end", gap: 2 },
    planTitle: {
      fontFamily: T.font.editorial,
      color: C.ink,
      fontSize: 24,
      lineHeight: 29,
      fontWeight: "600",
    },
    priceLine: { textAlign: "right", color: C.ink },
    unit: { ...s.meta, color: C.ink },
    billing: { ...s.meta, textAlign: "right" },
    fine: { ...s.meta, flexShrink: 1 },
    benefits: { gap: 6 },
    benefit: { flexDirection: "row", alignItems: "center", gap: 10 },
    feature: { ...s.small, color: C.ink, flexShrink: 1 },
    choose: {
      backgroundColor: C.blush,
      borderRadius: 14,
      minHeight: 48,
      paddingHorizontal: 12,
      paddingVertical: 10,
      justifyContent: "center",
      alignItems: "center",
    },
    choosePremium: { backgroundColor: C.primary },
    chooseText: { ...s.label, color: C.brandTextOnTint },
    footer: {
      ...s.meta,
      textAlign: "center",
      paddingHorizontal: 12,
      marginTop: 3,
      marginBottom: 22,
    },
  }),
);
