import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import { TEST_API_ORIGIN } from "./test-environment";
test.use({
  launchOptions: {
    args: [
      "--use-fake-device-for-media-stream",
      "--use-fake-ui-for-media-stream",
    ],
  },
});
async function demo(page: any) {
  await page.goto("/demo");
  await page
    .getByRole("button", { name: "Enter as Aarav", exact: true })
    .click();
  await expect(page.getByRole("tab", { name: /Discover/ })).toBeVisible();
}
test("selfie capture asks for consent before uploading and supports withdrawal", async ({
  page,
  request,
}) => {
  const login = await request.post(TEST_API_ORIGIN + "/v1/auth/demo", {
    data: { id: "10000000-0000-4000-8000-000000000001" },
  });
  const token = (await login.json()).token;
  const upload = await request.post(TEST_API_ORIGIN + "/v1/media", {
    headers: { Authorization: "Bearer " + token },
    multipart: {
      file: {
        name: "synthetic.jpg",
        mimeType: "image/jpeg",
        buffer: readFileSync("apps/mobile/assets/portraits/aarav.jpg"),
      },
    },
  });
  expect(upload.ok()).toBeTruthy();
  const media = (await upload.json()).id;
  await request.post(TEST_API_ORIGIN + "/v1/profile/photo", {
    headers: { Authorization: "Bearer " + token },
    data: { mediaId: media },
  });
  await demo(page);
  await page.goto("/selfie");
  let sent = 0;
  page.on("request", (r) => {
    if (r.method() === "POST" && r.url().endsWith("/v1/selfie")) sent++;
  });
  await page
    .getByRole("button", { name: "Take a verification selfie" })
    .click();
  await expect
    .poll(() =>
      page
        .locator("#chat-viewfinder video")
        .evaluateAll((v) =>
          v.some((n) => (n as HTMLVideoElement).readyState >= 2),
        ),
    )
    .toBe(true);
  await expect(
    page.getByRole("button", { name: "Open gallery" }),
  ).toBeDisabled();
  await expect
    .poll(() =>
      page
        .locator("#chat-viewfinder video")
        .evaluate((v: any) => v.videoWidth >= 200 && v.videoHeight >= 200),
    )
    .toBe(true);
  await page.getByRole("button", { name: "Take photo", exact: true }).click();
  await expect(
    page.getByText("This image won’t be used in the app.", { exact: true }),
  ).toBeVisible();
  expect(sent).toBe(0);
  const uploaded = page.waitForResponse(
    (r) => r.request().method() === "POST" && r.url().endsWith("/v1/selfie"),
  );
  await page.getByRole("button", { name: "Agree & verify" }).click();
  const response = await uploaded;
  expect(response.ok(), JSON.stringify(await response.json())).toBe(true);
  await expect(page.getByText("Awaiting review", { exact: true })).toBeVisible({
    timeout: 15000,
  });
  expect(sent).toBe(1);
  await page.getByRole("button", { name: "Withdraw & delete selfie" }).click();
  await expect(page.getByText("Awaiting review", { exact: true })).toHaveCount(
    0,
  );
  await expect(
    page.getByText("Withdrawn", { exact: true }).first(),
  ).toBeVisible();
  await page.screenshot({ path: "artifacts/admin-selfie.png" });
});
test("nearby is opt-in and recaps have a readable empty state", async ({
  page,
}) => {
  await demo(page);
  await page.goto("/compose?kind=post");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await expect(
    page.getByText(/Prompt answer|Today’s prompt|Add to your moment/),
  ).toHaveCount(0);
  await expect(button("Post")).toBeDisabled();
  await expect(button("Choose photos")).toBeVisible();
  await expect(button("Choose a short video")).toBeVisible();
  await expect(button("Turn off nearby")).toHaveCount(0);
  await button("Choose an approximate area").click();
  await expect(
    page.getByText(/Never an address, distance or exact location/),
  ).toBeVisible();
  await button("Keep location private").click();
  await expect(button("Turn off nearby")).toHaveCount(0);
  await expect(page.getByText("Add a location", { exact: true })).toHaveCount(
    0,
  );
  await page.screenshot({ path: "artifacts/moment-empty.png" });
  await page.context().grantPermissions(["geolocation"]);
  await page.context().setGeolocation({ latitude: 28.21, longitude: 83.986 });
  await button("Choose an approximate area").click();
  await button("Suggest my area").click();
  await expect(button("Add Pokhara to moment")).toBeEnabled();
  await page.screenshot({ path: "artifacts/moment-pin.png" });
  await button("Add Pokhara to moment").click();
  await expect(page.getByText("Pokhara · 2 hours")).toBeVisible();
  await expect(page.getByText("Add a location", { exact: true })).toHaveCount(
    0,
  );
  await button("Turn off nearby").click();
  await button("Choose an approximate area").click();
  await page.getByText("Café or place", { exact: true }).click();
  await expect(button("Find cafés in Google Maps")).toBeVisible();
  await page.getByLabel("Public place name").fill("Synthetic Café");
  await button("Add name to caption").click();
  await expect(page.getByText("Add a location", { exact: true })).toHaveCount(
    0,
  );
  await expect(page.getByLabel("What’s on your mind?")).toHaveValue(
    "☕ Synthetic Café",
  );
  await expect(button("Turn off nearby")).toHaveCount(0);
  const choose = page.waitForEvent("filechooser");
  await button("Choose photos").click();
  await (await choose).setFiles("apps/mobile/assets/portraits/anaya.jpg");
  await button("Edit photo").click();
  const editor = page.frameLocator('iframe[title="Photo editor"]');
  await editor.getByRole("button", { name: "Glow" }).click();
  await page.screenshot({ path: "artifacts/moment-filters.png" });
  await editor.getByRole("button", { name: "Text", exact: true }).click();
  await editor.getByPlaceholder("Add text").fill("Sunday");
  await editor.getByRole("button", { name: "Add", exact: true }).click();
  await expect(editor.getByPlaceholder("Add text")).toHaveValue("");
  await page.screenshot({ path: "artifacts/moment-text.png" });
  await editor.getByRole("button", { name: "Done", exact: true }).click();
  await expect(button("Edit photo")).toBeVisible();
  await expect(editor.getByPlaceholder("Add text")).toHaveCount(0);
  await page.screenshot({ path: "artifacts/moment-preview.png" });
  await page.route("**/v1/posts", async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    return route.fulfill({
      status: 503,
      json: { message: "Synthetic failure" },
    });
  });
  const payload = page.waitForRequest(
    (r) => r.method() === "POST" && r.url().endsWith("/v1/posts"),
  );
  await button("Post").click();
  const data = (await payload).postDataJSON();
  expect(data.locationConfirmed).toBe(false);
  expect(data.nearbyArea).toBeNull();
  expect(data.promptAnswer).toBeUndefined();
  expect(JSON.stringify(data)).not.toMatch(/latitude|longitude|28\.21|83\.986/);
  await page.goto("/recaps");
  await expect(
    page.getByText(
      "Your first recap appears after a completed week with moments to remember.",
      { exact: true },
    ),
  ).toBeVisible();
});
test("admin dashboard authenticates and loads people, reviews, audit and metrics", async ({
  page,
  request,
}) => {
  const session = await request.post(TEST_API_ORIGIN + "/v1/auth/demo", {
    data: { id: "10000000-0000-4000-8000-000000000001" },
  });
  const token = (await session.json()).token;
  const submitted = await request.post(TEST_API_ORIGIN + "/v1/selfie", {
    headers: { Authorization: "Bearer " + token },
    multipart: {
      consent: "true",
      file: {
        name: "synthetic-portrait.jpg",
        mimeType: "image/jpeg",
        buffer: readFileSync("apps/mobile/assets/portraits/aarav.jpg"),
      },
    },
  });
  expect(submitted.ok()).toBeTruthy();
  const reviewId = (await submitted.json()).id;
  await page.goto(TEST_API_ORIGIN + "/admin");
  await expect(
    page.getByRole("heading", { name: "A safer space, together." }),
  ).toBeVisible();
  await page
    .getByLabel("Operator access key")
    .fill("synthetic-local-reform-qa-admin");
  await page.getByRole("button", { name: "Open dashboard" }).click();
  await expect(
    page.getByText("Registered accounts", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Moments this week" }),
  ).toBeVisible();
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.screenshot({
    path: "artifacts/admin-overview.png",
    fullPage: true,
  });
  await page.getByRole("button", { name: "People", exact: true }).click();
  await expect(
    page.getByRole("textbox", { name: "Search people" }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Photo verification", exact: true })
    .click();
  await expect(
    page.getByText(/Compare the captured selfie with every reference photo/),
  ).toBeVisible();
  const card = page
    .locator("article")
    .filter({ has: page.getByRole("button", { name: "Approve photos" }) })
    .first();
  await card.getByRole("button", { name: "Open private evidence" }).click();
  await expect(card.getByAltText("Private verification selfie")).toBeVisible();
  await expect(card.getByAltText("Reference photo 1")).toBeVisible();
  for (const label of ["Private verification selfie", "Reference photo 1"])
    await expect
      .poll(() =>
        card
          .getByAltText(label)
          .evaluate(
            (img: HTMLImageElement) => img.complete && img.naturalWidth > 0,
          ),
      )
      .toBe(true);
  await page.screenshot({
    path: "artifacts/admin-reviews.png",
    fullPage: true,
  });
  await card
    .getByRole("textbox", { name: "Review reason" })
    .fill("Synthetic local test. Compared every reference photo.");
  await card.getByRole("checkbox").check();
  await card.getByRole("button", { name: "Approve photos" }).click();
  await expect(
    page.getByText("approved", { exact: true }).first(),
  ).toBeVisible();
  await request.delete(TEST_API_ORIGIN + "/v1/selfie/" + reviewId, {
    headers: { Authorization: "Bearer " + token },
  });
  await page.getByRole("button", { name: "Activity log", exact: true }).click();
  await expect(
    page.getByText("selfie_submitted", { exact: true }).first(),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "System health", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "API and background jobs" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Lock dashboard" }).click();
  await expect(
    page.getByRole("button", { name: "Open dashboard" }),
  ).toBeVisible();
});
