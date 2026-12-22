import { expect, test } from "@playwright/test";

test("live state reconnects after transport loss and falls back to a conditional read", async ({
  page,
}) => {
  // Interrupt the real preview transport without exposing session or ticket data.
  await page.addInitScript(() => {
    const Original = window.WebSocket;
    const fixture = { opened: 0, ready: 0, drop: () => {} };
    Object.assign(window, { liveTest: fixture });
    window.WebSocket = class extends Original {
      constructor(url: string | URL, protocols?: string | string[]) {
        super(url, protocols);
        if (!String(url).endsWith("/v1/live")) return;
        fixture.opened++;
        fixture.drop = () => this.close();
        this.addEventListener("message", (event) => {
          if (JSON.parse(event.data).mode === "ready") fixture.ready++;
        });
      }
    };
  });
  await page.goto("/demo");
  await page
    .getByRole("button", { name: "Enter as Aarav", exact: true })
    .click();
  await expect(page.getByTestId("discovery-profile")).toBeVisible();
  const ready = () => page.evaluate(() => (window as any).liveTest.ready);
  await expect.poll(ready, { timeout: 10000 }).toBeGreaterThan(0);
  const previous = await ready();
  await page.evaluate(() => (window as any).liveTest.drop());
  await expect.poll(ready, { timeout: 10000 }).toBeGreaterThan(previous);
  await page.route("**/v1/live/ticket", (route) =>
    route.fulfill({ status: 503, json: {} }),
  );
  const next = page.waitForResponse(
    (response) => response.url().includes("/v1/state?since="),
    { timeout: 20000 },
  );
  await page.evaluate(() => (window as any).liveTest.drop());
  const response = await next;
  expect(response.status()).toBe(200);
  expect((await response.json()).unchanged).toBe(true);
  await expect(page.getByTestId("discovery-profile")).toBeVisible();
});
