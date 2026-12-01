import * as Linking from "expo-linking";
export async function openCheckout(value: string) {
  const u = new URL(value);
  if (
    u.protocol !== "https:" ||
    !["checkout.stripe.com", "billing.stripe.com"].includes(u.hostname)
  )
    throw new Error("The secure checkout address could not be verified.");
  await Linking.openURL(u.href);
}
export async function openNativeReturn(sessionId?: string) {
  await Linking.openURL(
    `sangai://subscription-return${sessionId && /^cs_[A-Za-z0-9_]+$/.test(sessionId) ? `?session_id=${encodeURIComponent(sessionId)}` : ""}`,
  );
}
