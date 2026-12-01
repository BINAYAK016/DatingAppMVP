import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
  ServiceUnavailableException,
} from "@nestjs/common";
import Stripe from "stripe";
import { z } from "zod";
import { DB, one, pool, rows } from "./db";
import { uuid } from "./validation";
import {
  billingCountry,
  billingPeriod,
  catalog,
  limits,
  paidPlan,
  quote,
  regionFor,
} from "./billing-catalog";
import {
  billingConfiguration,
  stripe,
  stripeId,
  hostedUrl,
  assertMode,
  ensurePrices,
  identifyPrice,
} from "./stripe-provider";
import { billingLock, effectivePlan, billingTx as tx } from "./plan-access";

async function eligible(db: DB, actor: string) {
  const user = await one(
    db,
    "SELECT id,demo,suspended FROM users WHERE id=$1",
    [actor],
  );
  if (!user || user.suspended || user.demo)
    throw new ForbiddenException(
      "Use your own verified account for billing. Demo profiles cannot make purchases.",
    );
  const customer = await one(
    db,
    "SELECT * FROM billing_customers WHERE user_id=$1",
    [actor],
  );
  if (customer?.deleting)
    throw new ConflictException(
      "Account deletion is in progress. Purchases are disabled.",
    );
  if (customer && customer.mode !== billingConfiguration().mode)
    throw new ConflictException(
      "This account belongs to a different billing mode. Contact support before purchasing.",
    );
  return customer;
}
export async function billingStatus(actor: string) {
  const config = billingConfiguration(),
    plan = await effectivePlan(pool, actor);
  const sub = await one(
    pool,
    "SELECT plan,period,country,currency,amount,status,paid_until,cancel_at_period_end,updated_at FROM billing_subscriptions WHERE user_id=$1",
    [actor],
  );
  const usage = await one(
    pool,
    "SELECT likes,undos FROM billing_usage WHERE user_id=$1 AND day=(now() AT TIME ZONE 'UTC')::date",
    [actor],
  );
  const demo = !!(
    await one(pool, "SELECT demo FROM users WHERE id=$1", [actor])
  )?.demo;
  const lastCheckout = await one(
    pool,
    "SELECT state FROM billing_checkouts WHERE user_id=$1 ORDER BY created_at DESC LIMIT 1",
    [actor],
  );
  return {
    ...catalog(),
    configured: config.configured && config.enabled,
    mode: config.mode,
    nativeCheckout: config.nativeCheckout,
    demo,
    plan,
    subscription: sub || null,
    lastCheckout: lastCheckout || null,
    allowance: limits[plan],
    usage: { likes: usage?.likes || 0, undos: usage?.undos || 0 },
    quotasEnabled: config.enabled && !demo,
  };
}
const checkoutInput = z
  .object({
    plan: paidPlan,
    period: billingPeriod,
    country: billingCountry,
    clientId: uuid,
    source: z.enum(["web", "native"]),
  })
  .strict();
export async function createCheckout(actor: string, body: unknown) {
  const input = checkoutInput.parse(body),
    config = billingConfiguration();
  if (!config.enabled)
    throw new ServiceUnavailableException(
      "New subscriptions are unavailable. No new charge was initiated.",
    );
  const api = stripe();
  if (input.source === "native" && !config.nativeCheckout)
    throw new ForbiddenException(
      "Stripe checkout in native beta builds requires the server's test-checkout opt-in. Store billing is required before native store release.",
    );
  const amount = quote(input.country, input.plan, input.period);
  return tx(async (db) => {
    await billingLock(db, actor);
    let customer = await eligible(db, actor);
    const existing = await one(
      db,
      "SELECT id,user_id,plan,period,country,stripe_session_id,state FROM billing_checkouts WHERE id=$1",
      [input.clientId],
    );
    if (
      existing &&
      (existing.user_id !== actor ||
        existing.plan !== input.plan ||
        existing.period !== input.period ||
        existing.country !== input.country)
    )
      throw new ConflictException(
        "This checkout retry belongs to another selection.",
      );
    if (existing?.stripe_session_id) {
      const session = await api.checkout.sessions.retrieve(
        existing.stripe_session_id,
      );
      if (session.status === "open")
        return {
          url: hostedUrl(session.url, "checkout"),
          sessionId: session.id,
        };
      throw new ConflictException(
        "This checkout has finished or expired. Refresh your subscription status before trying again.",
      );
    }
    const active = await one(
      db,
      "SELECT status FROM billing_subscriptions WHERE user_id=$1",
      [actor],
    );
    if (active && !["canceled", "incomplete_expired"].includes(active.status))
      throw new ConflictException(
        "You already have a subscription. Use Manage subscription to change or cancel it.",
      );
    const pending = await rows(
      db,
      "SELECT stripe_session_id FROM billing_checkouts WHERE user_id=$1 AND state='open' AND stripe_session_id IS NOT NULL",
      [actor],
    );
    for (const row of pending) {
      const session = await api.checkout.sessions.retrieve(
        row.stripe_session_id,
      );
      if (session.status === "complete")
        throw new ConflictException(
          "A payment is being confirmed. Refresh your subscription status.",
        );
      if (session.status === "open")
        await api.checkout.sessions.expire(session.id);
      await db.query(
        "UPDATE billing_checkouts SET state='expired' WHERE stripe_session_id=$1",
        [session.id],
      );
    }
    if (!customer) {
      const created = await api.customers.create(
        { metadata: { sangai_account: actor } },
        { idempotencyKey: `sangai-${config.mode}-customer-${actor}` },
      );
      await db.query(
        "INSERT INTO billing_customers(user_id,stripe_customer_id,mode) VALUES($1,$2,$3)",
        [actor, created.id, config.mode],
      );
      customer = { stripe_customer_id: created.id };
    }
    const prices = await ensurePrices(amount.region);
    const price = prices.find(
      (p) => p.plan === input.plan && p.period === input.period,
    )!;
    const session = await api.checkout.sessions.create(
      {
        mode: "subscription",
        customer: customer.stripe_customer_id,
        client_reference_id: actor,
        line_items: [{ price: price.id, quantity: 1 }],
        allowed_payment_method_types: ["card"],
        billing_address_collection: "required",
        customer_update: { address: "auto" },
        adaptive_pricing: { enabled: false },
        allow_promotion_codes: false,
        automatic_tax: { enabled: process.env.STRIPE_AUTOMATIC_TAX === "true" },
        success_url: `${config.origin}/subscription-return?session_id={CHECKOUT_SESSION_ID}&source=${input.source}`,
        cancel_url: `${config.origin}/subscription-return?canceled=1&source=${input.source}`,
        metadata: { sangai_checkout: input.clientId },
        subscription_data: { metadata: { sangai_checkout: input.clientId } },
        custom_text: {
          submit: {
            message: `Your billing address must be in ${input.country}. A country mismatch cancels the subscription and refunds its initial payment. Membership renews until canceled. Safety and mutual-match rules always apply.`,
          },
        },
      },
      { idempotencyKey: `sangai-checkout-${actor}-${input.clientId}` },
    );
    assertMode(session.livemode);
    await db.query(
      "INSERT INTO billing_checkouts(id,user_id,country,plan,period,currency,amount,stripe_session_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8)",
      [
        input.clientId,
        actor,
        input.country,
        input.plan,
        input.period,
        amount.currency,
        amount.amount,
        session.id,
      ],
    );
    return { url: hostedUrl(session.url, "checkout"), sessionId: session.id };
  });
}
async function refundInvoice(invoiceId: string, reason: string) {
  const api = stripe();
  for await (const payment of api.invoicePayments.list({
    invoice: invoiceId,
    status: "paid",
    limit: 100,
  })) {
    const intent = stripeId(payment.payment.payment_intent),
      charge = stripeId(payment.payment.charge);
    if (intent || charge)
      try {
        await api.refunds.create(
          {
            ...(intent ? { payment_intent: intent } : { charge: charge! }),
            metadata: { sangai_reason: reason },
          },
          { idempotencyKey: `sangai-refund-${reason}-${payment.id}` },
        );
      } catch (e: any) {
        if (e.code !== "charge_already_refunded") throw e;
      }
  }
}
// Always retrieve current provider state under the account lock. Delayed/out-of-
// order signed events therefore cannot overwrite a newer cancellation/renewal.
async function syncCustomer(db: DB, customer: any) {
  const api = stripe();
  const checkouts = await rows(
    db,
    "SELECT * FROM billing_checkouts WHERE user_id=$1 AND state IN ('open','complete') ORDER BY created_at DESC LIMIT 1",
    [customer.user_id],
  );
  const previous = await one(
    db,
    "SELECT * FROM billing_subscriptions WHERE user_id=$1",
    [customer.user_id],
  );
  let subId = previous?.stripe_subscription_id as string | undefined;
  let country = previous?.country as string | undefined;
  const checkout = checkouts[0];
  if (checkout?.stripe_session_id) {
    const session = await api.checkout.sessions.retrieve(
      checkout.stripe_session_id,
    );
    assertMode(session.livemode);
    if (
      stripeId(session.customer) !== customer.stripe_customer_id ||
      session.client_reference_id !== customer.user_id
    )
      throw new Error("Checkout ownership mismatch.");
    if (session.status === "expired")
      await db.query(
        "UPDATE billing_checkouts SET state='expired' WHERE id=$1",
        [checkout.id],
      );
    if (session.status === "complete" && stripeId(session.subscription)) {
      const completedId = stripeId(session.subscription)!;
      if (session.customer_details?.address?.country !== checkout.country) {
        const rejected = await api.subscriptions.retrieve(completedId);
        if (rejected.status !== "canceled")
          await api.subscriptions.cancel(completedId, {
            invoice_now: false,
            prorate: false,
          });
        const invoiceId = stripeId(rejected.latest_invoice);
        if (invoiceId) await refundInvoice(invoiceId, "billing-country");
        await db.query(
          "UPDATE billing_checkouts SET state='rejected' WHERE id=$1",
          [checkout.id],
        );
        if (previous?.stripe_subscription_id === completedId)
          await db.query(
            "UPDATE billing_subscriptions SET status='canceled',paid_until=now(),updated_at=now() WHERE user_id=$1",
            [customer.user_id],
          );
        return;
      }
      if (
        !previous ||
        previous.stripe_subscription_id === completedId ||
        ["canceled", "incomplete_expired"].includes(previous.status)
      ) {
        subId = completedId;
        country = checkout.country;
        await db.query(
          "UPDATE billing_checkouts SET state='complete' WHERE id=$1",
          [checkout.id],
        );
      }
    }
  }
  if (!subId || !country) return;
  const sub = await api.subscriptions.retrieve(subId, {
    expand: ["latest_invoice"],
  });
  assertMode(sub.livemode);
  if (
    stripeId(sub.customer) !== customer.stripe_customer_id ||
    sub.items.data.length !== 1 ||
    sub.items.has_more
  )
    throw new Error("Subscription ownership or item mismatch.");
  const item = sub.items.data[0],
    price = identifyPrice(item.price);
  if (price.region !== regionFor(country) || item.quantity !== 1)
    throw new Error("Subscription market mismatch.");
  const invoice =
    typeof sub.latest_invoice === "object" ? sub.latest_invoice : null;
  const paid =
    invoice?.status === "paid" &&
    stripeId(invoice.customer) === customer.stripe_customer_id;
  // Failed upgrades/renewals never grant a higher tier or extend paid access.
  if (!paid && previous?.stripe_subscription_id === subId) {
    await db.query(
      "UPDATE billing_subscriptions SET status=$2,cancel_at_period_end=$3,updated_at=now() WHERE user_id=$1",
      [customer.user_id, sub.status, sub.cancel_at_period_end],
    );
    return;
  }
  const until =
    paid && ["active", "past_due"].includes(sub.status)
      ? new Date(item.current_period_end * 1000)
      : null;
  await db.query(
    `INSERT INTO billing_subscriptions(user_id,stripe_subscription_id,country,plan,period,currency,amount,status,paid_until,cancel_at_period_end)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) ON CONFLICT(user_id) DO UPDATE SET stripe_subscription_id=EXCLUDED.stripe_subscription_id,country=EXCLUDED.country,plan=EXCLUDED.plan,period=EXCLUDED.period,currency=EXCLUDED.currency,amount=EXCLUDED.amount,status=EXCLUDED.status,paid_until=EXCLUDED.paid_until,cancel_at_period_end=EXCLUDED.cancel_at_period_end,updated_at=now()`,
    [
      customer.user_id,
      sub.id,
      country,
      price.plan,
      price.period,
      price.currency,
      price.amount,
      sub.status,
      until,
      sub.cancel_at_period_end,
    ],
  );
}
export async function refreshBilling(actor: string, body: unknown) {
  const input = z
    .object({
      sessionId: z
        .string()
        .regex(/^cs_(test_|live_)?[A-Za-z0-9_]+$/)
        .max(240)
        .optional(),
    })
    .strict()
    .parse(body);
  await tx(async (db) => {
    await billingLock(db, actor);
    const customer = await eligible(db, actor);
    if (
      input.sessionId &&
      !(await one(
        db,
        "SELECT 1 FROM billing_checkouts WHERE user_id=$1 AND stripe_session_id=$2",
        [actor, input.sessionId],
      ))
    )
      throw new NotFoundException("Checkout unavailable for this account.");
    if (customer) await syncCustomer(db, customer);
  });
  return billingStatus(actor);
}
export async function createPortal(actor: string, body: unknown) {
  const input = z
    .object({ source: z.enum(["web", "native"]).default("web") })
    .strict()
    .parse(body);
  return tx(async (db) => {
    await billingLock(db, actor);
    const customer = await eligible(db, actor);
    if (!customer)
      throw new BadRequestException("There is no subscription to manage.");
    await syncCustomer(db, customer);
    const sub = await one(
      db,
      "SELECT country FROM billing_subscriptions WHERE user_id=$1",
      [actor],
    );
    if (!sub)
      throw new BadRequestException("There is no subscription to manage.");
    const api = stripe(),
      region = regionFor(sub.country),
      prices = await ensurePrices(region);
    const configuration = await api.billingPortal.configurations.create({
      business_profile: { headline: "Manage your Sangai subscription" },
      features: {
        customer_update: { enabled: false },
        invoice_history: { enabled: true },
        payment_method_update: { enabled: true },
        subscription_cancel: { enabled: true, mode: "at_period_end" },
        subscription_update: {
          enabled:
            billingConfiguration().enabled &&
            (input.source === "web" || billingConfiguration().nativeCheckout),
          default_allowed_updates: ["price"],
          proration_behavior: "always_invoice",
          schedule_at_period_end: {
            conditions: [
              { type: "decreasing_item_amount" },
              { type: "shortening_interval" },
            ],
          },
          products: ["plus", "premium"].map((plan) => ({
            product: `sangai_${plan}_v1`,
            prices: prices.filter((p) => p.plan === plan).map((p) => p.id),
          })),
        },
      },
    });
    const session = await api.billingPortal.sessions.create({
      customer: customer.stripe_customer_id,
      configuration: configuration.id,
      return_url: `${billingConfiguration().origin}/subscription-return?portal=1&source=${input.source}`,
    });
    return { url: hostedUrl(session.url, "portal") };
  });
}
export async function receiveWebhook(
  raw: Buffer,
  signature: string | undefined,
) {
  if (!signature || !Buffer.isBuffer(raw))
    throw new BadRequestException("A signed Stripe webhook is required.");
  let event: Stripe.Event;
  try {
    event = stripe().webhooks.constructEvent(
      raw,
      signature,
      process.env.STRIPE_WEBHOOK_SECRET!,
    );
    assertMode(event.livemode);
  } catch (e) {
    if (e instanceof ServiceUnavailableException) throw e;
    throw new BadRequestException("Invalid Stripe webhook signature or mode.");
  }
  const supported = new Set([
    "checkout.session.completed",
    "checkout.session.async_payment_succeeded",
    "checkout.session.expired",
    "customer.subscription.created",
    "customer.subscription.updated",
    "customer.subscription.deleted",
    "invoice.paid",
    "invoice.payment_failed",
    "charge.refunded",
    "charge.dispute.created",
  ]);
  if (!supported.has(event.type)) return { received: true };
  const object = event.data.object as any;
  let refundedOrDisputedCharge: any =
    event.type === "charge.refunded" && object.refunded ? object : undefined;
  let customerId = stripeId(object.customer);
  if (event.type === "charge.dispute.created") {
    const charge = await stripe().charges.retrieve(stripeId(object.charge)!);
    customerId = stripeId(charge.customer);
    refundedOrDisputedCharge = charge;
  }
  if (!customerId) return { received: true };
  await tx(async (db) => {
    const customer = await one(
      db,
      "SELECT * FROM billing_customers WHERE stripe_customer_id=$1",
      [customerId],
    );
    if (!customer || customer.deleting) return;
    await billingLock(db, customer.user_id);
    if (
      !(await one(
        db,
        "SELECT 1 FROM billing_customers WHERE user_id=$1 AND NOT deleting",
        [customer.user_id],
      ))
    )
      return;
    if (await one(db, "SELECT 1 FROM billing_events WHERE id=$1", [event.id]))
      return;
    if (refundedOrDisputedCharge) {
      const sub = await one(
        db,
        "SELECT stripe_subscription_id FROM billing_subscriptions WHERE user_id=$1",
        [customer.user_id],
      );
      if (sub) {
        const current = await stripe().subscriptions.retrieve(
          sub.stripe_subscription_id,
        );
        const invoice = stripeId(current.latest_invoice);
        // A refund for an old invoice must not cancel a different/newer paid
        // subscription. Only a payment of the current invoice can revoke it.
        let applies = false;
        if (invoice)
          for await (const payment of stripe().invoicePayments.list({
            invoice,
            status: "paid",
            limit: 100,
          })) {
            if (
              (stripeId(payment.payment.payment_intent) &&
                stripeId(payment.payment.payment_intent) ===
                  stripeId(refundedOrDisputedCharge.payment_intent)) ||
              stripeId(payment.payment.charge) === refundedOrDisputedCharge.id
            )
              applies = true;
          }
        if (applies && current.status !== "canceled")
          await stripe().subscriptions.cancel(current.id, {
            invoice_now: false,
            prorate: false,
          });
      }
    }
    await syncCustomer(db, customer);
    await db.query("INSERT INTO billing_events(id,event_type) VALUES($1,$2)", [
      event.id,
      event.type,
    ]);
  });
  return { received: true };
}
export async function cancelBeforeAccountDeletion(actor: string) {
  await tx(async (db) => {
    await billingLock(db, actor);
    const customer = await one(
      db,
      "SELECT * FROM billing_customers WHERE user_id=$1",
      [actor],
    );
    if (!customer) return;
    const api = stripe(); // Fail closed when billing is unavailable: never orphan recurring charges.
    for (const checkout of await rows(
      db,
      "SELECT stripe_session_id FROM billing_checkouts WHERE user_id=$1 AND state='open'",
      [actor],
    )) {
      if (!checkout.stripe_session_id) continue;
      const session = await api.checkout.sessions.retrieve(
        checkout.stripe_session_id,
      );
      if (session.status === "open")
        await api.checkout.sessions.expire(session.id);
    }
    for await (const sub of api.subscriptions.list({
      customer: customer.stripe_customer_id,
      status: "all",
      limit: 100,
    })) {
      if (!["canceled", "incomplete_expired"].includes(sub.status))
        await api.subscriptions.cancel(sub.id, {
          invoice_now: false,
          prorate: false,
        });
    }
    await db.query(
      "UPDATE billing_customers SET deleting=true WHERE user_id=$1",
      [actor],
    );
  });
}
