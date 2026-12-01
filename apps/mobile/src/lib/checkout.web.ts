export async function openCheckout(value: string) {
  const u = new URL(value);
  if (
    u.protocol !== "https:" ||
    !["checkout.stripe.com", "billing.stripe.com"].includes(u.hostname)
  )
    throw new Error("The secure checkout address could not be verified.");
  window.location.assign(u.href);
}
export async function openNativeReturn(sessionId?: string) {
  window.location.assign(
    `sangai://subscription-return${sessionId && /^cs_[A-Za-z0-9_]+$/.test(sessionId) ? `?session_id=${encodeURIComponent(sessionId)}` : ""}`,
  );
}
