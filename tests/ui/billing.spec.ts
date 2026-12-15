import { expect, test, type Page } from "@playwright/test";
import { installAuditFixture } from "./reform-audit.fixture";
import { catalog } from "../../apps/api/src/billing-catalog";
import type { BillingStatus } from "../../apps/mobile/src/lib/pricing";

// Every account and payment is synthetic. All provider navigation is intercepted
// before the browser can contact Stripe or any application server.
async function fixture(
  page: Page,
  options: {
    configured?: boolean;
    demo?: boolean;
    paid?: boolean;
    rejectCheckout?: boolean;
  } = {},
) {
  const audit = await installAuditFixture(page);
  audit.current.state.me.demo = !!options.demo;
  const data: BillingStatus = {
    ...structuredClone(catalog()),
    configured: options.configured !== false,
    nativeCheckout: false,
    mode: "test",
    demo: !!options.demo,
    plan: options.paid ? "premium" : "free",
    quotasEnabled: true,
    allowance: {
      likes: 20,
      undos: 1,
      savedFilters: 0,
      advancedFilters: false,
      incognito: false,
    },
    usage: { likes: 0, undos: 0 },
    subscription: options.paid
      ? {
          plan: "premium",
          period: "monthly",
          country: "NP",
          currency: "npr",
          amount: 39900,
          status: "active",
          paid_until: "2099-01-01T00:00:00Z",
          cancel_at_period_end: false,
          updated_at: "2026-12-01T00:00:00Z",
        }
      : null,
  };
  const writes: { path: string; body: any }[] = [];
  await page.route("**/v1/billing**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (route.request().method() !== "GET")
      writes.push({ path, body: route.request().postDataJSON() });
    if (path === "/v1/billing/checkout")
      return route.fulfill(
        options.rejectCheckout
          ? {
              status: 503,
              json: {
                message:
                  "Synthetic payment provider interruption. Please try again.",
              },
            }
          : {
              status: 201,
              json: {
                url: "https://checkout.stripe.com/c/pay/synthetic_checkout",
                sessionId: "cs_test_synthetic_checkout",
              },
            },
      );
    if (path === "/v1/billing/portal")
      return route.fulfill({
        status: 201,
        json: { url: "https://billing.stripe.com/p/session/synthetic_portal" },
      });
    return route.fulfill({ json: data });
  });
  await page.route("https://checkout.stripe.com/**", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: "<h1>Synthetic Stripe Checkout</h1>",
    }),
  );
  await page.route("https://billing.stripe.com/**", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: "<h1>Synthetic subscription portal</h1>",
    }),
  );
  return { data, writes, audit };
}
test("Nepal and international prices, annual totals and Premium remain responsive", async ({
  page,
}) => {
  const control = await fixture(page);
  for (const width of [360, 1440]) {
    await page.setViewportSize({ width, height: 960 });
    await page.goto("/subscriptions");
    await expect(page.getByText("NPR 2,870 billed yearly")).toBeVisible();
    await page.getByRole("button", { name: "Monthly", exact: true }).click();
    await expect(page.getByLabel("Sangai Plus price")).toHaveText("NPR 299");
    await expect(page.getByLabel("Sangai Premium price")).toHaveText("NPR 399");
    await page
      .getByRole("button", { name: "Annual · save 20%", exact: true })
      .click();
    await expect(page.getByLabel("Sangai Premium price")).toHaveText("NPR 319");
    await expect(page.getByText("Save NPR 718 a year")).toBeVisible();
    await expect(page.getByText("Save NPR 958 a year")).toBeVisible();
    await page
      .getByRole("button", { name: "Nepal · change country", exact: true })
      .click();
    await page.getByRole("button", { name: "Australia", exact: true }).click();
    await expect(page.getByLabel("Sangai Plus price")).toHaveText("AUD 6.39");
    await expect(page.getByLabel("Sangai Premium price")).toHaveText(
      "AUD 7.99",
    );
    await expect(page.getByText("AUD 95.90 billed yearly")).toBeVisible();
    expect(
      await page.evaluate(
        () =>
          document.documentElement.scrollWidth -
          document.documentElement.clientWidth,
      ),
    ).toBeLessThanOrEqual(1);
    await page
      .getByRole("button", { name: "Choose Premium", exact: true })
      .scrollIntoViewIfNeeded();
    await page.screenshot({
      path: `artifacts/ui/billing-premium-${width}.png`,
    });
  }
  expect(control.writes).toHaveLength(0);
  expect(control.audit.current.unexpected).toEqual([]);
});
test("checkout requires clear consent and passes only a plan selection with an idempotency key", async ({
  page,
}) => {
  const control = await fixture(page);
  await page.goto(
    "/subscription-preview?country=NP&plan=premium&period=monthly",
  );
  const button = page.getByRole("button", {
    name: "Continue to secure checkout",
    exact: true,
  });
  await expect(page.getByLabel("Selected plan price")).toHaveText("NPR 399.00");
  await expect(button).toBeDisabled();
  await expect(
    page.getByText(/Renews automatically at NPR 399.00 every month/),
  ).toBeVisible();
  await page
    .getByRole("switch", {
      name: "I agree to the recurring membership price and billing country",
    })
    .click();
  await button.click();
  await expect(page).toHaveURL(
    "https://checkout.stripe.com/c/pay/synthetic_checkout",
  );
  expect(control.writes).toHaveLength(1);
  expect(control.writes[0].body).toMatchObject({
    country: "NP",
    plan: "premium",
    period: "monthly",
    source: "web",
  });
  expect(Object.keys(control.writes[0].body).sort()).toEqual([
    "clientId",
    "country",
    "period",
    "plan",
    "source",
  ]);
  expect(control.writes[0].body.clientId).toMatch(/^[a-f0-9-]{36}$/);
});
test("retrying a provider interruption retains the checkout idempotency key", async ({
  page,
}) => {
  const control = await fixture(page, { rejectCheckout: true });
  await page.goto("/subscription-preview?country=AU&plan=plus&period=annual");
  await expect(page.getByLabel("Selected plan price")).toHaveText("AUD 76.70");
  await page.getByRole("switch").click();
  const button = page.getByRole("button", {
    name: "Continue to secure checkout",
    exact: true,
  });
  await button.click();
  await expect(page.getByRole("alert")).toContainText(
    "Synthetic payment provider interruption",
  );
  await button.click();
  await expect.poll(() => control.writes.length).toBe(2);
  expect(control.writes[0].body.clientId).toEqual(
    control.writes[1].body.clientId,
  );
});
for (const scenario of [{ configured: false }, { demo: true }])
  test(`unconfigured checkout and demo purchases fail closed: ${JSON.stringify(scenario)}`, async ({
    page,
  }) => {
    const control = await fixture(page, scenario);
    await page.goto("/subscription-preview?country=NP&plan=plus");
    await expect(page.getByLabel("Selected plan price")).toHaveText(
      "NPR 299.00",
    );
    await page.getByRole("switch").click();
    await expect(
      page.getByRole("button", {
        name: "Continue to secure checkout",
        exact: true,
      }),
    ).toBeDisabled();
    expect(control.writes).toHaveLength(0);
  });
test("a forged success URL cannot manufacture paid membership", async ({
  page,
}) => {
  await fixture(page);
  await page.goto("/subscription-return?paid=true&plan=premium");
  await expect(
    page.getByRole("heading", {
      name: "Let’s confirm your membership",
      exact: true,
    }),
  ).toBeVisible();
  await expect(
    page.getByText("Sangai Premium is active", { exact: true }),
  ).toHaveCount(0);
});
test("verified membership exposes account-owned subscription management", async ({
  page,
}) => {
  const control = await fixture(page, { paid: true });
  await page.goto("/subscriptions");
  await page
    .getByRole("button", { name: "Manage subscription", exact: true })
    .click();
  await expect(page).toHaveURL(
    "https://billing.stripe.com/p/session/synthetic_portal",
  );
  expect(control.writes[0]).toEqual({
    path: "/v1/billing/portal",
    body: { source: "web" },
  });
});
test("membership refresh can recover a provider-confirmed payment without starting another checkout", async ({
  page,
}) => {
  const control = await fixture(page);
  await page.route("**/v1/billing/refresh", async (route) => {
    control.writes.push({
      path: "/v1/billing/refresh",
      body: route.request().postDataJSON(),
    });
    control.data.plan = "premium";
    return route.fulfill({ json: control.data });
  });
  await page.goto("/subscriptions");
  await expect(page.getByLabel("Current membership")).toHaveText("Sangai Free");
  await page
    .getByRole("button", { name: "Refresh membership", exact: true })
    .click();
  await expect(page.getByLabel("Current membership")).toHaveText(
    "Sangai Premium",
  );
  expect(control.writes).toEqual([{ path: "/v1/billing/refresh", body: {} }]);
});
