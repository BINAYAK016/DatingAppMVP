import { expect, test, type Page } from "@playwright/test";
import { installAuditFixture, auditCandidate } from "./reform-audit.fixture";
async function setup(page: Page) {
  const fixture = await installAuditFixture(page);
  fixture.reset();
  fixture.current.state.discover = Array.from({ length: 7 }, (_, i) => ({
    ...structuredClone(auditCandidate),
    id: "91000000-0000-4000-8000-" + String(i + 10).padStart(12, "0"),
    name: "Candidate " + (i + 1),
  }));
  await page.route("**/v1/discovery?*", (route) =>
    route.fulfill({
      json: { items: fixture.current.state.discover, nextCursor: null },
    }),
  );
  await page.emulateMedia({ reducedMotion: "reduce" });
  return fixture;
}
test("a delayed write does not hold the next card and queued choices stay ordered", async ({
  page,
}) => {
  const fixture = await setup(page);
  const requests: { target: string; action: string; clientId: string }[] = [];
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/v1/discovery/*", async (route) => {
    const body = route.request().postDataJSON(),
      target = new URL(route.request().url()).pathname.split("/").at(-1)!;
    requests.push({ target, ...body });
    if (requests.length === 1) await gate;
    fixture.current.state.discover = fixture.current.state.discover.filter(
      (p) => p.id !== target,
    );
    await route.fulfill({ json: { id: body.clientId, matched: false } });
  });
  await page.goto("/");
  await expect(page.getByTestId("discovery-profile")).toContainText(
    "Candidate 1",
  );
  await page.getByRole("button", { name: "Pass", exact: true }).click();
  await expect(page.getByTestId("discovery-profile")).toContainText(
    "Candidate 2",
    { timeout: 1000 },
  );
  await page.getByRole("button", { name: "Like", exact: true }).click();
  await expect(page.getByTestId("discovery-profile")).toContainText(
    "Candidate 3",
    { timeout: 1000 },
  );
  expect(requests).toHaveLength(1);
  // A normal full-state refresh must not resurrect pending cards.
  await page
    .getByRole("button", { name: "Discovery preferences", exact: true })
    .focus();
  release();
  await expect.poll(() => requests.length).toBe(2);
  expect(requests.map((r) => r.action)).toEqual(["pass", "like"]);
  expect(new Set(requests.map((r) => r.clientId)).size).toBe(2);
  await expect(page.getByTestId("discovery-profile")).toContainText(
    "Candidate 3",
  );
});
test("failed saving pauses discovery and retries exactly the same choice", async ({
  page,
}) => {
  const fixture = await setup(page);
  const ids: string[] = [];
  let fail = true;
  await page.route("**/v1/discovery/*", async (route) => {
    const body = route.request().postDataJSON();
    ids.push(body.clientId);
    if (fail)
      return route.fulfill({
        status: 503,
        json: { message: "Synthetic server interruption" },
      });
    const target = new URL(route.request().url()).pathname.split("/").at(-1);
    fixture.current.state.discover = fixture.current.state.discover.filter(
      (p) => p.id !== target,
    );
    return route.fulfill({ json: { id: body.clientId, matched: false } });
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Pass", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Retry saving decisions", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Like", exact: true }),
  ).toBeDisabled();
  fail = false;
  await page
    .getByRole("button", { name: "Retry saving decisions", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Like", exact: true }),
  ).toBeEnabled();
  expect(ids).toHaveLength(2);
  expect(ids[0]).toBe(ids[1]);
});
test("a quota rejection restores the first unconfirmed profile", async ({
  page,
}) => {
  await setup(page);
  await page.route("**/v1/discovery/*", (route) =>
    route.fulfill({
      status: 403,
      json: { message: "Daily allowance limit reached" },
    }),
  );
  await page.goto("/");
  await page.getByRole("button", { name: "Like", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Today’s limit reached", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Back to the profile", exact: true })
    .click();
  await expect(page.getByTestId("discovery-profile")).toContainText(
    "Candidate 1",
  );
});
test("a match appears only after its server receipt", async ({ page }) => {
  await setup(page);
  let release!: () => void;
  const gate = new Promise<void>((resolve) => (release = resolve));
  await page.route("**/v1/discovery/*", async (route) => {
    await gate;
    return route.fulfill({
      json: { id: route.request().postDataJSON().clientId, matched: true },
    });
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Like", exact: true }).click();
  await expect(page.getByTestId("discovery-profile")).toContainText(
    "Candidate 2",
  );
  await expect(page.getByText("It’s a match", { exact: false })).toHaveCount(0);
  release();
  await expect(
    page.getByRole("button", { name: "Keep discovering", exact: true }),
  ).toBeVisible();
});

test("a full stack stays local and starts refilling before a slow write completes", async ({
  page,
}) => {
  const fixture = await setup(page);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  let refills = 0,
    writes = 0;
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/v1/discovery?*", (route) => {
    refills++;
    return route.fulfill({
      json: { items: fixture.current.state.discover, nextCursor: null },
    });
  });
  await page.route("**/v1/discovery/*", async (route) => {
    const body = route.request().postDataJSON();
    writes++;
    if (writes === 2) await gate;
    return route.fulfill({ json: { id: body.clientId, matched: false } });
  });
  await page.goto("/");
  const pass = page.getByRole("button", { name: "Pass", exact: true });
  const card = page.getByTestId("discovery-profile");
  await expect(card).toContainText("Candidate 1");
  try {
    for (const i of [2, 3, 4]) {
      await pass.click();
      await expect(card).toContainText("Candidate " + i, { timeout: 1600 });
      if (i === 3) expect(refills).toBe(0);
    }
    await expect.poll(() => refills).toBe(1);
    expect(writes).toBe(2);
    await expect(card).toContainText("Candidate 4");
  } finally {
    release();
  }
  await expect.poll(() => writes).toBe(3);
});
