import { markets, Region } from "../src/billing-catalog";
import { billingConfiguration, ensurePrices } from "../src/stripe-provider";

async function main() {
  const config = billingConfiguration();
  if (!config.configured)
    throw new Error(
      "Configure BILLING_ENABLED, BILLING_MODE, BILLING_WEB_ORIGIN, STRIPE_SECRET_KEY and STRIPE_WEBHOOK_SECRET in the ignored root .env first.",
    );
  console.log(
    `Preparing Sangai products and regional prices in ${config.mode} mode. No customer is charged.`,
  );
  for (const region of Object.keys(markets) as Region[]) {
    const prices = await ensurePrices(region);
    console.log(`${region}: ${prices.length} recurring prices verified.`);
  }
}
main().catch(() => {
  console.error(
    "Catalog preparation failed. Check the Stripe account, keys, permissions, supported currencies and existing lookup keys. No secret values were printed.",
  );
  process.exitCode = 1;
});
