// All people, tokens, keys and provider objects in this file are synthetic.
// The real Stripe SDK talks only to a loopback contract fixture; no Stripe
// account, payment, customer email or application database is used.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { createServer, Server } from "node:http";
import { randomUUID, createHash } from "node:crypto";
import { spawn, ChildProcess } from "node:child_process";
import { once } from "node:events";
import { Pool } from "pg";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve, dirname, basename } from "node:path";
import Stripe from "stripe";
import { dropIsolatedDatabase } from "./database-cleanup";
import { catalog, quote, lookupKey, regionFor } from "../src/billing-catalog";
import { billingConfiguration, identifyPrice } from "../src/stripe-provider";
import { createCheckout } from "../src/billing";

const base =
  process.env.TEST_DATABASE_URL ||
  "postgres://sangai:local-beta-only@localhost:15432/sangai";
const admin = new Pool({ connectionString: base });
const dbName = "sangai_test_" + randomUUID().replaceAll("-", "");
const url = new URL(base);
url.pathname = "/" + dbName;
const db = new Pool({ connectionString: url.toString() });
const port = Number(process.env.BILLING_TEST_PORT || 4317),
  api = `http://127.0.0.1:${port}/v1`;
const signing = "whsec_synthetic_billing_fixture_only";
const signer = new Stripe("sk_test_synthetic_fixture_only");
let server: ChildProcess,
  provider: Server,
  uploads = "",
  logs = "",
  sequence = 0;
const customers = new Map<string, any>(),
  products = new Map<string, any>(),
  prices = new Map<string, any>();
const sessions = new Map<string, any>(),
  subscriptions = new Map<string, any>();
const refunds: string[] = [],
  portalConfigurations: URLSearchParams[] = [];
const requests: { path: string; params: URLSearchParams; key?: string }[] = [];
const idempotent = new Map<string, any>();
let cancellationUnavailable = false;
let heldSubscription:
  { entered: () => void; released: Promise<void> } | undefined;
const users: { id: string; token: string }[] = [];
function json(res: any, value: any, status = 200) {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(value));
}
function list(data: any[]) {
  return { object: "list", data, has_more: false, url: "/fixture" };
}
async function fixture() {
  provider = createServer(async (req, res) => {
    let body = "";
    for await (const c of req) body += c;
    const params = new URLSearchParams(body),
      address = new URL(req.url!, "http://127.0.0.1");
    const path = address.pathname,
      key = String(req.headers["idempotency-key"] || "");
    requests.push({ path, params, key });
    if (key && idempotent.has(key)) return json(res, idempotent.get(key));
    let result: any;
    if (path.startsWith("/v1/products/")) {
      result = products.get(path.split("/").at(-1)!);
      if (!result)
        return json(
          res,
          {
            error: {
              type: "invalid_request_error",
              code: "resource_missing",
              message: "Synthetic product missing",
            },
          },
          404,
        );
    } else if (path === "/v1/products") {
      result = { id: params.get("id"), object: "product" };
      products.set(result.id, result);
    } else if (path === "/v1/prices" && req.method === "GET") {
      result = list(
        [...prices.values()].filter(
          (p) => p.lookup_key === address.searchParams.get("lookup_keys[0]"),
        ),
      );
    } else if (path === "/v1/prices") {
      result = {
        id: `price_fixture_${++sequence}`,
        object: "price",
        livemode: false,
        lookup_key: params.get("lookup_key"),
        product: params.get("product"),
        currency: params.get("currency"),
        unit_amount: Number(params.get("unit_amount")),
        recurring: {
          interval: params.get("recurring[interval]"),
          interval_count: 1,
        },
        tax_behavior: "inclusive",
        transform_quantity: null,
        tiers_mode: null,
      };
      prices.set(result.id, result);
    } else if (path === "/v1/customers") {
      result = { id: `cus_fixture_${++sequence}`, object: "customer" };
      customers.set(result.id, result);
    } else if (path === "/v1/checkout/sessions") {
      result = {
        id: `cs_test_fixture_${++sequence}`,
        object: "checkout.session",
        customer: params.get("customer"),
        client_reference_id: params.get("client_reference_id"),
        livemode: false,
        status: "open",
        payment_status: "unpaid",
        url: "https://checkout.stripe.com/c/pay/synthetic_fixture",
        subscription: null,
        fixture_price: params.get("line_items[0][price]"),
        fixture_country: "NP",
      };
      sessions.set(result.id, result);
    } else if (/^\/v1\/checkout\/sessions\/.+\/expire$/.test(path)) {
      result = sessions.get(path.split("/").at(-2)!);
      result.status = "expired";
    } else if (/^\/v1\/checkout\/sessions\//.test(path)) {
      result = sessions.get(path.split("/").at(-1)!);
    } else if (path === "/v1/subscriptions") {
      result = list(
        [...subscriptions.values()].filter(
          (s) => s.customer === address.searchParams.get("customer"),
        ),
      );
    } else if (path.startsWith("/v1/subscriptions/")) {
      if (req.method === "GET" && heldSubscription) {
        const held = heldSubscription;
        held.entered();
        await held.released;
      }
      result = subscriptions.get(path.split("/").at(-1)!);
      if (req.method === "DELETE" && cancellationUnavailable)
        return json(
          res,
          {
            error: {
              type: "api_error",
              message: "Synthetic provider interruption",
            },
          },
          503,
        );
      if (req.method === "DELETE") result.status = "canceled";
    } else if (path === "/v1/invoice_payments") {
      const invoice = address.searchParams.get("invoice");
      result = list([
        {
          id: `inpay_${invoice}`,
          status: "paid",
          payment: { type: "payment_intent", payment_intent: `pi_${invoice}` },
        },
      ]);
    } else if (path === "/v1/refunds") {
      refunds.push(params.get("payment_intent") || params.get("charge")!);
      result = { id: `re_fixture_${++sequence}`, status: "succeeded" };
    } else if (path === "/v1/billing_portal/configurations") {
      portalConfigurations.push(params);
      result = { id: `bpc_fixture_${++sequence}` };
    } else if (path === "/v1/billing_portal/sessions") {
      result = {
        id: `bps_fixture_${++sequence}`,
        url: "https://billing.stripe.com/p/session/synthetic_fixture",
      };
    }
    if (!result)
      return json(
        res,
        {
          error: {
            type: "invalid_request_error",
            message: `Unimplemented fixture route ${path}`,
          },
        },
        400,
      );
    if (key) idempotent.set(key, structuredClone(result));
    json(res, result);
  });
  provider.listen(0, "127.0.0.1");
  await once(provider, "listening");
  return `http://127.0.0.1:${(provider.address() as any).port}`;
}
async function call(
  path: string,
  user = users[0],
  body?: unknown,
  method?: string,
) {
  const response = await fetch(api + path, {
    method: method || (body === undefined ? "GET" : "POST"),
    headers: {
      "Content-Type": "application/json",
      ...(user ? { Authorization: "Bearer " + user.token } : {}),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  return { status: response.status, data: await response.json() };
}
async function webhook(
  type: string,
  object: any,
  id = "evt_" + randomUUID().replaceAll("-", ""),
  signature?: string,
) {
  const payload = JSON.stringify({
    id,
    object: "event",
    livemode: false,
    type,
    data: { object },
    created: Math.floor(Date.now() / 1000),
  });
  const response = await fetch(api + "/billing/webhook", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Stripe-Signature":
        signature ||
        signer.webhooks.generateTestHeaderString({ payload, secret: signing }),
    },
    body: payload,
  });
  return { status: response.status, data: await response.json(), id };
}
async function checkout(
  user = users[0],
  country = "NP",
  plan = "plus",
  period = "monthly",
  clientId = randomUUID(),
) {
  const result = await call("/billing/checkout", user, {
    country,
    plan,
    period,
    clientId,
    source: "web",
  });
  assert.equal(result.status, 201, JSON.stringify(result.data));
  return { ...result.data, clientId } as {
    sessionId: string;
    url: string;
    clientId: string;
  };
}
function complete(sessionId: string, country = "NP") {
  const session = sessions.get(sessionId),
    price = prices.get(session.fixture_price);
  const id = `sub_fixture_${++sequence}`,
    end = Math.floor(Date.now() / 1000) + 86400 * 30;
  const sub = {
    id,
    object: "subscription",
    customer: session.customer,
    livemode: false,
    status: "active",
    cancel_at_period_end: false,
    items: list([
      { id: `si_${id}`, quantity: 1, price, current_period_end: end },
    ]),
    latest_invoice: {
      id: `in_${id}`,
      customer: session.customer,
      status: "paid",
    },
  };
  subscriptions.set(id, sub);
  Object.assign(session, {
    status: "complete",
    payment_status: "paid",
    subscription: id,
    customer_details: { address: { country } },
  });
  return sub;
}
before(async () => {
  await admin.query(`CREATE DATABASE ${dbName}`);
  uploads = await mkdtemp(join(tmpdir(), "sangai-billing-"));
  const providerOrigin = await fixture();
  server = spawn(process.execPath, ["dist/main.js"], {
    cwd: resolve("."),
    env: {
      ...process.env,
      NODE_ENV: "test",
      DATABASE_URL: url.toString(),
      PORT: String(port),
      ENABLE_DEMO: "false",
      DEMO_MODE: "false",
      ENABLE_PUSH: "false",
      UPLOAD_DIR: uploads,
      BILLING_ENABLED: "true",
      BILLING_MODE: "test",
      BILLING_WEB_ORIGIN: "http://localhost:8081",
      STRIPE_SECRET_KEY: "sk_test_synthetic_fixture_only",
      STRIPE_WEBHOOK_SECRET: signing,
      STRIPE_TEST_API_ORIGIN: providerOrigin,
      RATE_BILLING_PER_MINUTE: "10000",
      RATE_API_PER_MINUTE: "10000",
      RATE_DISCOVERY_PER_MINUTE: "10000",
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  server.stdout?.on("data", (d) => (logs += d));
  server.stderr?.on("data", (d) => (logs += d));
  let ready = false;
  for (let i = 0; i < 150; i++) {
    try {
      if ((await fetch(`http://127.0.0.1:${port}/ready`)).ok) {
        ready = true;
        break;
      }
    } catch {}
    await new Promise((r) => setTimeout(r, 100));
  }
  assert.ok(ready, logs);
  for (let i = 0; i < 8; i++) {
    const id = randomUUID(),
      token = "synthetic-billing-" + randomUUID();
    users.push({ id, token });
    await db.query(
      "INSERT INTO users(id,email,password_hash,name,birth_date,city,gender,intent,email_verified_at,adult_declared_at,onboarded_at,lifestyle) VALUES($1,$2,'fixture','Synthetic Billing','1995-01-01','Kathmandu','Other','Serious relationship',now(),now(),now(),'{\"smoking\":\"Never\"}')",
      [id, id + "@example.test"],
    );
    await db.query(
      "INSERT INTO sessions(token_hash,user_id,expires_at) VALUES($1,$2,now()+interval '1 day')",
      [createHash("sha256").update(token).digest("hex"), id],
    );
  }
});
after(async () => {
  if (server && server.exitCode === null) {
    const exited = once(server, "exit");
    server.kill();
    await exited;
  }
  if (provider) await new Promise<void>((r) => provider.close(() => r()));
  await db.end();
  await dropIsolatedDatabase(admin, dbName);
  await admin.end();
  if (uploads) {
    assert.equal(dirname(resolve(uploads)), resolve(tmpdir()));
    assert.ok(basename(uploads).startsWith("sangai-billing-"));
    await rm(uploads, { recursive: true, force: true });
  }
});
test("catalog, authentication, price tampering, demo exclusion and native release guard", async () => {
  assert.equal((await fetch(api + "/billing")).status, 401);
  const status = await call("/billing");
  assert.equal(status.data.plan, "free");
  assert.equal(status.data.markets.NP.plus[0], 29900);
  assert.equal(status.data.markets.NP.premium[0], 39900);
  for (const country of catalog().countries)
    for (const plan of ["plus", "premium"] as const)
      for (const period of ["monthly", "annual"] as const)
        assert.ok(quote(country.code, plan, period).amount > 0);
  assert.equal(quote("NP", "premium", "annual").amount, 383000);
  assert.equal(quote("AU", "premium", "monthly").amount, 999);
  assert.equal(
    (
      await call("/billing/checkout", users[0], {
        country: "NP",
        plan: "premium",
        period: "monthly",
        clientId: randomUUID(),
        source: "web",
        amount: 1,
      })
    ).status,
    400,
  );
  assert.equal(
    (
      await call("/billing/checkout", users[0], {
        country: "NP",
        plan: "premium",
        period: "monthly",
        clientId: randomUUID(),
        source: "native",
      })
    ).status,
    403,
  );
  await db.query("UPDATE users SET demo=true WHERE id=$1", [users[7].id]);
  assert.equal(
    (
      await call("/billing/checkout", users[7], {
        country: "NP",
        plan: "plus",
        period: "monthly",
        clientId: randomUUID(),
        source: "web",
      })
    ).status,
    403,
  );
});
test("pausing sales keeps existing payment configuration available without allowing a new checkout", async () => {
  const values = {
    BILLING_ENABLED: "false",
    BILLING_MODE: "test",
    BILLING_WEB_ORIGIN: "http://localhost:8081",
    STRIPE_SECRET_KEY: "sk_test_synthetic_fixture_only",
    STRIPE_WEBHOOK_SECRET: signing,
  };
  const old = Object.fromEntries(
    Object.keys(values).map((k) => [k, process.env[k]]),
  );
  try {
    Object.assign(process.env, values);
    assert.equal(billingConfiguration().configured, true);
    assert.equal(billingConfiguration().enabled, false);
    await assert.rejects(
      createCheckout(users[0].id, {
        country: "NP",
        plan: "plus",
        period: "monthly",
        clientId: randomUUID(),
        source: "web",
      }),
      /New subscriptions are unavailable/,
    );
  } finally {
    for (const [key, value] of Object.entries(old)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});
test("checkout is idempotent, hosted, server-priced and never grants access on redirect alone", async () => {
  const c = await checkout();
  const retry = await checkout(users[0], "NP", "plus", "monthly", c.clientId);
  assert.equal(retry.sessionId, c.sessionId);
  assert.equal(
    requests.filter((r) => r.path === "/v1/checkout/sessions").length,
    1,
  );
  const sent = requests.find((r) => r.path === "/v1/checkout/sessions")!.params;
  const providerPrice = prices.get(sent.get("line_items[0][price]")!);
  assert.throws(
    () => identifyPrice({ ...providerPrice, tax_behavior: "exclusive" }),
    /Unrecognized/,
  );
  assert.equal(sent.get("billing_address_collection"), "required");
  assert.equal(sent.get("adaptive_pricing[enabled]"), "false");
  assert.equal(sent.get("allow_promotion_codes"), "false");
  assert.equal(sent.get("allowed_payment_method_types[0]"), "card");
  assert.equal((await call("/billing")).data.plan, "free");
  assert.equal(
    (await call("/billing/refresh", users[1], { sessionId: c.sessionId }))
      .status,
    404,
  );
  assert.equal(
    (
      await call("/billing/refresh", users[0], {
        sessionId: c.sessionId,
        paid: true,
      })
    ).status,
    400,
  );
  assert.equal(
    (
      await webhook(
        "checkout.session.completed",
        sessions.get(c.sessionId),
        undefined,
        "t=1,v1=forged",
      )
    ).status,
    400,
  );
  const sub = complete(c.sessionId);
  const event = await webhook(
    "checkout.session.completed",
    sessions.get(c.sessionId),
  );
  assert.equal(event.status, 200, JSON.stringify(event.data));
  assert.equal((await call("/billing")).data.plan, "plus");
  await webhook(
    "checkout.session.completed",
    sessions.get(c.sessionId),
    event.id,
  );
  assert.equal(
    (
      await db.query("SELECT count(*)::int n FROM billing_events WHERE id=$1", [
        event.id,
      ])
    ).rows[0].n,
    1,
  );
  assert.equal(
    (
      await call("/billing/checkout", users[0], {
        country: "NP",
        plan: "premium",
        period: "monthly",
        clientId: randomUUID(),
        source: "web",
      })
    ).status,
    409,
  );
  const portal = await call("/billing/portal", users[0], {});
  assert.equal(portal.status, 201);
  const configured = portalConfigurations.at(-1)!;
  for (const [key, value] of configured)
    if (/\[prices\]/.test(key))
      assert.match(prices.get(value).lookup_key, /^sangai_v1_np_/);
  assert.equal(
    configured.get("features[subscription_cancel][mode]"),
    "at_period_end",
  );
  const premiumPrice = [...prices.values()].find(
    (p) => p.lookup_key === lookupKey("NP", "premium", "monthly"),
  );
  sub.items.data[0].price = premiumPrice;
  sub.latest_invoice.status = "open";
  await webhook("customer.subscription.updated", sub);
  assert.equal(
    (await call("/billing")).data.plan,
    "plus",
    "an unpaid upgrade cannot elevate access",
  );
  sub.latest_invoice.status = "paid";
  await webhook("invoice.paid", { customer: sub.customer });
  assert.equal((await call("/billing")).data.plan, "premium");
  sub.cancel_at_period_end = true;
  await webhook("customer.subscription.updated", sub);
  assert.equal(
    (await call("/billing")).data.plan,
    "premium",
    "scheduled cancellation retains paid access",
  );
  sub.status = "canceled";
  await webhook("customer.subscription.deleted", sub);
  await webhook("customer.subscription.updated", { ...sub, status: "active" });
  assert.equal(
    (await call("/billing")).data.plan,
    "free",
    "an older payload cannot reactivate canceled provider state",
  );
});
test("a slow Stripe request does not hold the global social write lock", async () => {
  let release!: () => void, entered!: () => void;
  const released = new Promise<void>((resolve) => {
    release = resolve;
  });
  const started = new Promise<void>((resolve) => {
    entered = resolve;
  });
  heldSubscription = { entered, released };
  const refresh = call("/billing/refresh", users[0], {});
  await started;
  const post = call("/posts", users[4], {
    body: "Synthetic independent social write",
    clientId: randomUUID(),
  });
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const result = await Promise.race([
      post,
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () =>
            reject(
              new Error("A payment request blocked an unrelated social write."),
            ),
          2000,
        );
      }),
    ]);
    assert.equal(result.status, 201, JSON.stringify(result.data));
  } finally {
    if (timer) clearTimeout(timer);
    heldSubscription = undefined;
    release();
    await refresh;
    await post;
  }
});
test("billing country mismatch cancels, refunds once and does not grant a paid tier", async () => {
  const c = await checkout(users[1]);
  const sub = complete(c.sessionId, "AU");
  const event = await webhook(
    "checkout.session.completed",
    sessions.get(c.sessionId),
  );
  assert.equal(event.status, 200, JSON.stringify(event.data));
  assert.equal(sub.status, "canceled");
  assert.equal((await call("/billing", users[1])).data.plan, "free");
  assert.equal(
    (await call("/billing", users[1])).data.lastCheckout.state,
    "rejected",
  );
  assert.equal(refunds.length, 1);
  await webhook(
    "checkout.session.completed",
    sessions.get(c.sessionId),
    event.id,
  );
  assert.equal(refunds.length, 1);
});
test("daily allowances are atomic, Premium is uncapped, and retries do not consume twice", async () => {
  const actor = users[2];
  const targets: string[] = [];
  for (let i = 0; i < 23; i++) {
    const id = randomUUID();
    targets.push(id);
    await db.query(
      "INSERT INTO users(id,email,password_hash,name,birth_date,city,email_verified_at,adult_declared_at,onboarded_at) VALUES($1,$2,'fixture','Synthetic Candidate','1995-01-01','Kathmandu',now(),now(),now())",
      [id, id + "@example.test"],
    );
  }
  for (let i = 0; i < 19; i++)
    assert.equal(
      (
        await call(`/discovery/${targets[i]}`, actor, {
          action: "like",
          clientId: randomUUID(),
        })
      ).status,
      201,
    );
  const concurrent = await Promise.all(
    [19, 20].map((i) =>
      call(`/discovery/${targets[i]}`, actor, {
        action: "like",
        clientId: randomUUID(),
      }),
    ),
  );
  assert.deepEqual(concurrent.map((r) => r.status).sort(), [201, 429]);
  const actionId = randomUUID();
  assert.equal(
    (
      await call(`/discovery/${targets[21]}`, actor, {
        action: "pass",
        clientId: actionId,
      })
    ).status,
    201,
  );
  assert.equal(
    (
      await call(`/discovery/${targets[21]}`, actor, {
        action: "pass",
        clientId: actionId,
      })
    ).status,
    201,
  );
  assert.equal(
    (await call(`/discovery-undo/${actionId}`, actor, {})).status,
    201,
  );
  assert.equal(
    (await call(`/discovery-undo/${actionId}`, actor, {})).status,
    400,
  );
  const second = randomUUID();
  await call(`/discovery/${targets[22]}`, actor, {
    action: "pass",
    clientId: second,
  });
  assert.equal(
    (await call(`/discovery-undo/${second}`, actor, {})).status,
    429,
  );
  const c = await checkout(actor, "NP", "premium"),
    sub = complete(c.sessionId);
  await webhook("checkout.session.completed", sessions.get(c.sessionId));
  assert.equal(
    (await call(`/discovery-undo/${second}`, actor, {})).status,
    201,
  );
  assert.equal(
    (
      await call(`/discovery/${targets[22]}`, actor, {
        action: "like",
        clientId: randomUUID(),
      })
    ).status,
    201,
  );
  const usage = (await call("/billing", actor)).data;
  assert.equal(usage.plan, "premium");
  assert.equal(usage.allowance.likes, null);
  assert.equal(usage.usage.likes, 20);
  sub.latest_invoice.status = "open";
  sub.status = "past_due";
  await db.query(
    "UPDATE billing_subscriptions SET paid_until=now()-interval '1 second' WHERE user_id=$1",
    [actor.id],
  );
  await webhook("invoice.payment_failed", { customer: sub.customer });
  assert.equal((await call("/billing", actor)).data.plan, "free");
});
test("paid filters, Incognito, saved-filter ownership and expired privacy stay server-owned", async () => {
  const actor = users[3],
    viewer = users[4];
  assert.equal(
    (
      await call(
        "/billing/preferences",
        actor,
        { incognito: true, lifestyle: {} },
        "PATCH",
      )
    ).status,
    403,
  );
  const c = await checkout(actor);
  const sub = complete(c.sessionId);
  await webhook("checkout.session.completed", sessions.get(c.sessionId));
  assert.equal(
    (
      await call(
        "/billing/preferences",
        actor,
        { incognito: true, lifestyle: {} },
        "PATCH",
      )
    ).status,
    200,
  );
  assert.equal((await call(`/profiles/${actor.id}`, viewer)).status, 404);
  assert.equal(
    (
      await call(`/discovery/${viewer.id}`, actor, {
        action: "like",
        clientId: randomUUID(),
      })
    ).status,
    201,
  );
  assert.equal((await call(`/profiles/${actor.id}`, viewer)).status, 200);
  const savedId = randomUUID();
  for (let i = 0; i < 3; i++)
    assert.equal(
      (
        await call("/billing/filters", actor, {
          id: i === 0 ? savedId : randomUUID(),
          name: "Synthetic combination " + i,
        })
      ).status,
      201,
    );
  assert.equal(
    (
      await call("/billing/filters", actor, {
        id: randomUUID(),
        name: "Fourth",
      })
    ).status,
    403,
  );
  assert.equal(
    (await call(`/billing/filters/${savedId}/apply`, viewer, {})).status,
    403,
  );
  assert.equal(
    (
      await call(
        "/billing/preferences",
        actor,
        { incognito: true, lifestyle: { smoking: "Sometimes" } },
        "PATCH",
      )
    ).status,
    200,
  );
  assert.equal(
    (await call(`/profiles/${viewer.id}`, actor)).status,
    404,
    "voluntary lifestyle filtering applies on the server",
  );
  sub.status = "canceled";
  await webhook("customer.subscription.deleted", sub);
  assert.equal(
    (await call(`/profiles/${actor.id}`, viewer)).status,
    404,
    "expiration must not silently reveal Incognito profiles",
  );
  assert.equal(
    (
      await call(
        "/billing/preferences",
        actor,
        { incognito: false, lifestyle: {} },
        "PATCH",
      )
    ).status,
    200,
  );
  assert.equal((await call(`/profiles/${actor.id}`, viewer)).status, 200);
  assert.equal(
    (await call(`/billing/filters/${savedId}`, actor, undefined, "DELETE"))
      .status,
    200,
  );
});
test("account deletion cancels the provider subscription before removing billing and personal data", async () => {
  const actor = users[5],
    c = await checkout(actor),
    sub = complete(c.sessionId);
  await webhook("checkout.session.completed", sessions.get(c.sessionId));
  cancellationUnavailable = true;
  const blocked = await call(
    "/account",
    actor,
    { confirm: "DELETE" },
    "DELETE",
  );
  assert.equal(blocked.status, 500);
  assert.equal(
    (await db.query("SELECT 1 FROM users WHERE id=$1", [actor.id])).rowCount,
    1,
    "failed cancellation cannot orphan a deleted customer's recurring charges",
  );
  cancellationUnavailable = false;
  const result = await call("/account", actor, { confirm: "DELETE" }, "DELETE");
  assert.equal(result.status, 200, JSON.stringify(result.data));
  assert.equal(sub.status, "canceled");
  assert.equal(
    (
      await db.query("SELECT 1 FROM billing_customers WHERE user_id=$1", [
        actor.id,
      ])
    ).rowCount,
    0,
  );
  assert.equal(
    (
      await webhook("customer.subscription.updated", {
        ...sub,
        status: "active",
      })
    ).status,
    200,
  );
  assert.equal(
    (
      await db.query("SELECT 1 FROM billing_subscriptions WHERE user_id=$1", [
        actor.id,
      ])
    ).rowCount,
    0,
  );
});
test("full current-invoice refunds revoke access without letting an old refund cancel a newer membership", async () => {
  const actor = users[6],
    firstCheckout = await checkout(actor),
    first = complete(firstCheckout.sessionId);
  await webhook(
    "checkout.session.completed",
    sessions.get(firstCheckout.sessionId),
  );
  first.status = "canceled";
  await webhook("customer.subscription.deleted", first);
  const secondCheckout = await checkout(actor, "AU", "premium"),
    second = complete(secondCheckout.sessionId, "AU");
  await webhook(
    "checkout.session.completed",
    sessions.get(secondCheckout.sessionId),
  );
  await webhook("charge.refunded", {
    id: "ch_old_fixture",
    customer: first.customer,
    payment_intent: `pi_${first.latest_invoice.id}`,
    refunded: true,
  });
  assert.equal(second.status, "active");
  assert.equal((await call("/billing", actor)).data.plan, "premium");
  await webhook("charge.refunded", {
    id: "ch_current_fixture",
    customer: second.customer,
    payment_intent: `pi_${second.latest_invoice.id}`,
    refunded: true,
  });
  assert.equal(second.status, "canceled");
  assert.equal((await call("/billing", actor)).data.plan, "free");
});
