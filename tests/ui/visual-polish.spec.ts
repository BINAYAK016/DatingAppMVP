import { expect, test, type Page } from "@playwright/test";
import { resolve, sep } from "node:path";
import { gameLabel, revealLabel } from "../../apps/mobile/src/lib/gameLabels";

import { auditIds, installAuditFixture } from "./reform-audit.fixture";
const target = auditIds.match;
const root = resolve("apps/mobile/dist");
async function preview(page: Page, signedIn: boolean) {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const fixture = await installAuditFixture(page);
  fixture.reset({ active: signedIn });
  fixture.current.state.matches[0].name = "निशा";
  await page.route("**/*", async (route) => {
    const req = route.request();
    const { pathname } = new URL(req.url());
    if (req.resourceType() === "document")
      return route.fulfill({ path: resolve(root, "index.html") });
    if (pathname.startsWith("/assets/") || pathname.startsWith("/_expo/")) {
      const path = resolve(root, pathname.slice(1));
      if (path.startsWith(root + sep)) return route.fulfill({ path });
    }
    if (pathname.startsWith("/v1/")) return route.fallback();
    return route.abort();
  });
  return fixture;
}
test("decorative game marks stay separate from player input", () => {
  const label = "Beach 🌊";
  const q = { id: "1", q: "Pick one", options: [] };
  expect(gameLabel(label, q)).toBe("Beach");
  expect(gameLabel(label, { ...q, source: "custom" })).toBe(label);
  expect(revealLabel("Correct ❤️", "guess")).toBe("Correct");
  expect(revealLabel(label, "questions")).toBe(label);
});
for (const width of [320, 390]) {
  test("welcome and signup at " + width, async ({ page }, info) => {
    await page.setViewportSize({ width, height: width === 320 ? 640 : 844 });
    await preview(page, false);
    await page.goto("/welcome");
    const start = page.getByRole("button", {
      name: "Continue with email",
      exact: true,
    });
    await expect(start).toHaveText("Get started");
    await expect(start).toBeVisible();
    await expect(page.getByTestId("joined-cranes")).toBeVisible();
    await expect(page.getByTestId("crane-left")).toHaveCount(0);
    expect((await start.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await page.screenshot({ path: info.outputPath("welcome.png") });
    await start.click();
    await expect(
      page.getByText("Let’s get started", { exact: true }),
    ).toBeVisible();
    await page.screenshot({ path: info.outputPath("signup.png") });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
  });
  test("game art and categories at " + width, async ({ page }, info) => {
    await page.setViewportSize({ width, height: width === 320 ? 640 : 844 });
    await preview(page, true);
    if (width === 320)
      await page.addInitScript(() =>
        localStorage.setItem("sangai-appearance", "dark"),
      );
    await page.goto("/games?target=" + target);
    const play = (name: string) =>
      page.getByRole("button", { name: "Play " + name, exact: true });
    await expect(play("This or That")).toBeVisible();
    await expect(play("Rapid Fire")).toHaveCount(0);
    await page.evaluate(() => document.fonts.ready);
    await expect
      .poll(() =>
        page.evaluate(
          () =>
            performance
              .getEntriesByType("resource")
              .filter(
                (r) => r.name.includes("/games/") && r.name.includes(".png"),
              ).length,
        ),
      )
      .toBeGreaterThanOrEqual(5);
    await page.screenshot({ path: info.outputPath("games.png") });
    await page.getByText("Play Together", { exact: true }).click();
    await expect(play("Rapid Fire")).toBeVisible();
    await expect(play("This or That")).toHaveCount(0);
    await page.screenshot({ path: info.outputPath("live.png") });
    await play("20 Questions").click();
    await expect(
      page.getByText("Your invitation", { exact: true }),
    ).toBeVisible();
  });
}

test("small phone navigation and onboarding", async ({ page }, info) => {
  await page.setViewportSize({ width: 360, height: 740 });
  const fixture = await preview(page, true);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  for (const [route, heading] of [
    ["/", "Discover"],
    ["/chat", "Chat"],
    ["/sangai", "Sangai"],
    ["/profile", "My profile"],
    ["/activity", "Activity"],
    ["/saved-posts", "Saved moments"],
    ["/safety", "Privacy & safety"],
  ]) {
    await page.goto(route);
    await expect(
      page.getByRole("heading", { name: heading, exact: true }).first(),
    ).toBeVisible();
    if (route === "/") {
      const like = page.getByRole("button", { name: "Like", exact: true });
      await expect(like).toBeInViewport({ ratio: 1 });
    }
    if (route === "/chat") {
      await expect(
        page.getByRole("button", { name: "Call history" }),
      ).toBeVisible();
      await expect(
        page.getByRole("button", { name: "Open activity" }),
      ).toBeVisible();
    }
    await page.screenshot({ path: info.outputPath(heading + ".png") });
  }
  for (let i = 0; i < 5; i++) {
    fixture.reset({ onboarding: i });
    await page.goto("/onboarding");
    await expect(page.getByText("STEP " + (i + 1) + " OF 5")).toBeVisible();
    await page.screenshot({ path: info.outputPath("step-" + i + ".png") });
  }
  expect(errors).toEqual([]);
});
