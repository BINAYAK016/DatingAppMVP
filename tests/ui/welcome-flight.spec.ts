import { expect, test } from "@playwright/test";
import { installAuditFixture } from "./reform-audit.fixture";

test("two birds converge once without moving the sign-up action", async ({
  page,
}) => {
  const audit = await installAuditFixture(page);
  audit.reset({ active: false });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/welcome?account=1");
  const getStarted = page.getByRole("button", { name: "Continue with email" });
  const left = page.getByTestId("crane-left");
  const right = page.getByTestId("crane-right");
  await expect(left).toBeAttached();
  const initial = await getStarted.boundingBox();
  const separation = () =>
    page.evaluate(() => {
      const rect = (id: string) =>
        document
          .querySelector(`[data-testid="${id}"]`)!
          .getBoundingClientRect();
      return rect("crane-right").left - rect("crane-left").right;
    });
  await expect.poll(separation).toBeGreaterThan(30);
  await page.screenshot({ path: "artifacts/ui/cranes-flight.png" });
  await expect.poll(separation, { intervals: [50] }).toBeLessThan(15);
  await expect(left).toHaveCount(0);
  await expect(right).toHaveCount(0);
  await expect(page.getByTestId("joined-cranes")).toHaveCSS("opacity", "1");
  expect(await getStarted.boundingBox()).toEqual(initial);
  await page.screenshot({ path: "artifacts/ui/cranes-joined.png" });
  await getStarted.click();
  await expect(page.getByText("Make yourself at home")).toBeVisible();
});

test("log in is usable during flight and reduced motion shows the final logo immediately", async ({
  page,
}) => {
  const audit = await installAuditFixture(page);
  audit.reset({ active: false });
  await page.setViewportSize({ width: 360, height: 680 });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/welcome?account=1");
  await expect(page.getByTestId("crane-left")).toBeAttached();
  await page.getByRole("button", { name: "I already have an account" }).click();
  await expect(page.getByText("Welcome back")).toBeVisible();
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.getByRole("button", { name: "Back", exact: true }).click();
  await expect(page.getByTestId("joined-cranes")).toHaveCSS("opacity", "1");
  await expect(page.getByTestId("crane-left")).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Continue with email" }),
  ).toBeEnabled();
});
