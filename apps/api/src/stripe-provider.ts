import Stripe from "stripe";
import { ServiceUnavailableException } from "@nestjs/common";
import { Region, Period, markets, lookupKey } from "./billing-catalog";

export function billingConfiguration() {
  const mode = process.env.BILLING_MODE === "live" ? "live" : "test";
  const enabled = process.env.BILLING_ENABLED === "true";
  const key = process.env.STRIPE_SECRET_KEY || "";
  const signingSecret = process.env.STRIPE_WEBHOOK_SECRET || "";
  let origin = "";
  try {
    const u = new URL(process.env.BILLING_WEB_ORIGIN || "");
    const local = ["localhost", "127.0.0.1"].includes(u.hostname);
    if (
      u.username ||
      u.password ||
      u.search ||
      u.hash ||
      u.pathname !== "/" ||
      !(
        u.protocol === "https:" ||
        (local && mode === "test" && u.protocol === "http:")
      )
    )
      throw new Error();
    origin = u.origin;
  } catch {
    /* Missing configuration is a disabled checkout, never a fake purchase. */
  }
  // Sales can be paused while renewals and cancellation remain available.
  const configured =
    key.startsWith(`sk_${mode}_`) &&
    signingSecret.startsWith("whsec_") &&
    !!origin;
  return {
    mode,
    enabled,
    configured,
    origin,
    nativeCheckout:
      configured &&
      mode === "test" &&
      process.env.BILLING_NATIVE_TEST_CHECKOUT === "true",
  };
}
let cached: { identity: string; client: Stripe } | undefined;
export function stripe() {
  const config = billingConfiguration();
  if (!config.configured)
    throw new ServiceUnavailableException(
      "Payments are temporarily unavailable. Please try again later.",
    );
  const key = process.env.STRIPE_SECRET_KEY!;
  let host: string | undefined, port: number | undefined;
  if (process.env.STRIPE_TEST_API_ORIGIN) {
    const u = new URL(process.env.STRIPE_TEST_API_ORIGIN);
    if (
      process.env.NODE_ENV !== "test" ||
      config.mode !== "test" ||
      u.protocol !== "http:" ||
      !["127.0.0.1", "localhost"].includes(u.hostname)
    )
      throw new Error(
        "Stripe API overrides are restricted to isolated loopback tests.",
      );
    host = u.hostname;
    port = Number(u.port);
  }
  const identity = `${key}:${host}:${port}`;
  if (cached?.identity !== identity)
    cached = {
      identity,
      client: new Stripe(key, {
        timeout: 8000,
        maxNetworkRetries: 1,
        ...(host ? { host, port, protocol: "http" as const } : {}),
        appInfo: { name: "Sangai", version: "1.0.0" },
      }),
    };
  return cached.client;
}
export const stripeId = (value: string | { id: string } | null | undefined) =>
  typeof value === "string" ? value : value?.id;
export function assertMode(livemode: boolean) {
  if (livemode !== (billingConfiguration().mode === "live"))
    throw new Error("Stripe mode mismatch.");
}
export function identifyPrice(price: Stripe.Price) {
  for (const region of Object.keys(markets) as Region[])
    for (const plan of ["plus", "premium"] as const)
      for (const period of ["monthly", "annual"] as const) {
        const market = markets[region];
        if (
          price.lookup_key === lookupKey(region, plan, period) &&
          price.currency === market.currency &&
          price.unit_amount === market[plan][period === "annual" ? 1 : 0] &&
          price.recurring?.interval ===
            (period === "annual" ? "year" : "month") &&
          price.recurring.interval_count === 1 &&
          price.tax_behavior === "inclusive" &&
          !price.transform_quantity &&
          !price.tiers_mode
        ) {
          assertMode(price.livemode);
          return {
            region,
            plan,
            period,
            currency: price.currency,
            amount: price.unit_amount,
          };
        }
      }
  throw new Error("Unrecognized Sangai subscription price.");
}
export async function ensurePrices(region: Region) {
  const api = stripe(),
    result: {
      plan: "plus" | "premium";
      period: Period;
      id: string;
      product: string;
    }[] = [];
  for (const plan of ["plus", "premium"] as const) {
    const product = `sangai_${plan}_v1`;
    try {
      await api.products.retrieve(product);
    } catch (e: any) {
      if (e.statusCode !== 404) throw e;
      await api.products.create(
        { id: product, name: `Sangai ${plan === "plus" ? "Plus" : "Premium"}` },
        { idempotencyKey: product },
      );
    }
    for (const period of ["monthly", "annual"] as const) {
      const key = lookupKey(region, plan, period);
      let price = (
        await api.prices.list({ lookup_keys: [key], active: true, limit: 2 })
      ).data[0];
      if (!price)
        price = await api.prices.create(
          {
            product,
            lookup_key: key,
            currency: markets[region].currency,
            unit_amount: markets[region][plan][period === "annual" ? 1 : 0],
            tax_behavior: "inclusive",
            recurring: { interval: period === "annual" ? "year" : "month" },
          },
          { idempotencyKey: key },
        );
      identifyPrice(price);
      result.push({ plan, period, id: price.id, product });
    }
  }
  return result;
}
export function hostedUrl(value: string | null, kind: "checkout" | "portal") {
  const u = new URL(value || "");
  if (
    u.protocol !== "https:" ||
    u.hostname !==
      (kind === "checkout" ? "checkout.stripe.com" : "billing.stripe.com")
  )
    throw new Error("Unexpected checkout provider URL.");
  return u.href;
}
