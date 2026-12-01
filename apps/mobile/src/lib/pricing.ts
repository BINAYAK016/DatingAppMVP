export type Plan = "free" | "plus" | "premium";
export type PaidPlan = Exclude<Plan, "free">;
export type BillingPeriod = "monthly" | "annual";
export type PriceRegion = "NP" | "AU" | "US" | "CA" | "GB" | "EU" | "NZ";
export type Allowance = {
  likes: number | null;
  undos: number | null;
  savedFilters: number | null;
  advancedFilters: boolean;
  incognito: boolean;
};
export type BillingStatus = {
  configured: boolean;
  mode: "test" | "live";
  nativeCheckout: boolean;
  demo: boolean;
  plan: Plan;
  allowance: Allowance;
  usage: { likes: number; undos: number };
  quotasEnabled: boolean;
  limits: Record<Plan, Allowance>;
  countries: { code: string; label: string; region: PriceRegion }[];
  markets: Record<
    PriceRegion,
    { label: string; currency: string; plus: number[]; premium: number[] }
  >;
  subscription: null | {
    plan: PaidPlan;
    period: BillingPeriod;
    country: string;
    currency: string;
    amount: number;
    status: string;
    paid_until: string | null;
    cancel_at_period_end: boolean;
    updated_at: string;
  };
  lastCheckout?: { state: string } | null;
};
export const planName = (plan: Plan) =>
  plan === "premium"
    ? "Sangai Premium"
    : plan === "plus"
      ? "Sangai Plus"
      : "Sangai Free";
export const money = (currency: string, amount: number) =>
  `${currency.toUpperCase()} ${(amount / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
export function selectedPrice(
  data: BillingStatus,
  country: string,
  plan: PaidPlan,
  period: BillingPeriod,
) {
  const region = data.countries.find((c) => c.code === country)?.region;
  if (!region) throw new Error("Choose a supported billing country.");
  const market = data.markets[region];
  return {
    amount: market[plan][period === "annual" ? 1 : 0],
    currency: market.currency,
  };
}
export const FREE_BENEFITS = [
  "Discover, mutually match and chat",
  "Match-only posts, stories and snaps",
  "All seven standard dating games",
  "Plan a Date",
  "Blocking, reporting and basic privacy",
];
export const PAID_BENEFITS = {
  plus: [
    "100 Likes each day",
    "10 eligible Pass undos each day",
    "Optional lifestyle filters",
    "Three saved filter combinations",
    "Incognito discovery",
  ],
  premium: [
    "Unlimited Likes",
    "Unlimited eligible Pass undos",
    "Unlimited saved filter combinations",
    "Every Plus feature included",
  ],
};
