import { z } from "zod";

export const paidPlan = z.enum(["plus", "premium"]);
export const billingPeriod = z.enum(["monthly", "annual"]);
export type Plan = "free" | z.infer<typeof paidPlan>;
export type Period = z.infer<typeof billingPeriod>;
// Independently approved regional amounts, in minor currency units. Never accept
// prices, currency, entitlements or Stripe price IDs from a client.
export const markets = {
  NP: {
    label: "Nepal",
    currency: "npr",
    plus: [29900, 287000],
    premium: [39900, 383000],
  },
  AU: {
    label: "Australia",
    currency: "aud",
    plus: [799, 7670],
    premium: [999, 9590],
  },
  US: {
    label: "United States",
    currency: "usd",
    plus: [599, 5750],
    premium: [799, 7670],
  },
  CA: {
    label: "Canada",
    currency: "cad",
    plus: [799, 7670],
    premium: [999, 9590],
  },
  GB: {
    label: "United Kingdom",
    currency: "gbp",
    plus: [499, 4790],
    premium: [599, 5750],
  },
  EU: {
    label: "Euro area",
    currency: "eur",
    plus: [599, 5750],
    premium: [799, 7670],
  },
  NZ: {
    label: "New Zealand",
    currency: "nzd",
    plus: [899, 8630],
    premium: [1099, 10550],
  },
} as const;
export type Region = keyof typeof markets;
const euroCountries = [
  "AT",
  "BE",
  "CY",
  "EE",
  "FI",
  "FR",
  "DE",
  "GR",
  "HR",
  "IE",
  "IT",
  "LT",
  "LU",
  "LV",
  "MT",
  "NL",
  "PT",
  "SI",
  "SK",
  "ES",
];
export const billingCountries = [
  "NP",
  "AU",
  "US",
  "CA",
  "GB",
  "NZ",
  ...euroCountries,
];
export const billingCountry = z
  .string()
  .refine(
    (c) => billingCountries.includes(c),
    "Select a supported billing country.",
  );
export function regionFor(country: string): Region {
  billingCountry.parse(country);
  return euroCountries.includes(country) ? "EU" : (country as Region);
}
export function quote(
  country: string,
  plan: "plus" | "premium",
  period: Period,
) {
  const region = regionFor(country),
    market = markets[region];
  return {
    country,
    region,
    plan,
    period,
    currency: market.currency,
    amount: market[plan][period === "annual" ? 1 : 0],
  };
}
export function lookupKey(
  region: Region,
  plan: "plus" | "premium",
  period: Period,
) {
  return `sangai_v1_${region.toLowerCase()}_${plan}_${period}`;
}
export const limits = {
  free: {
    likes: 20,
    undos: 1,
    savedFilters: 0,
    advancedFilters: false,
    incognito: false,
  },
  plus: {
    likes: 100,
    undos: 10,
    savedFilters: 3,
    advancedFilters: true,
    incognito: true,
  },
  premium: {
    likes: null,
    undos: null,
    savedFilters: null,
    advancedFilters: true,
    incognito: true,
  },
} as const;
export function catalog() {
  const names = new Intl.DisplayNames(["en"], { type: "region" });
  return {
    markets,
    limits,
    countries: billingCountries.map((code) => ({
      code,
      label: names.of(code) || code,
      region: regionFor(code),
    })),
  };
}
