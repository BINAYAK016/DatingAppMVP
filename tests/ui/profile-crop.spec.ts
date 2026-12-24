import { expect, test } from "@playwright/test";
import { resolve, sep } from "node:path";
import sharp from "../../apps/api/node_modules/sharp";
import {
  framePhoto,
  centered,
  avatarRect,
} from "../../apps/mobile/src/lib/profileCrop";

test("portrait, landscape and zoom crops stay inside the source", () => {
  const portrait = { width: 800, height: 1200 };
  const center = centered(portrait);
  expect(framePhoto(portrait, 1, center).rect).toEqual({
    originX: 0,
    originY: 200,
    width: 800,
    height: 800,
  });
  expect(framePhoto(portrait, 0.8, center).rect).toEqual({
    originX: 0,
    originY: 100,
    width: 800,
    height: 1000,
  });
  expect(avatarRect(framePhoto(portrait, 0.8, center).rect)).toEqual(
    framePhoto(portrait, 1, center).rect,
  );
  for (const source of [
    portrait,
    { width: 1201, height: 519 },
    { width: 201, height: 201 },
  ]) {
    for (const ratio of [1, 0.8, source.width / source.height]) {
      for (const zoom of [0.3, 1, 1.75, 4, 12]) {
        const { rect, framing } = framePhoto(source, ratio, {
          x: 5000,
          y: -100,
          zoom,
        });
        expect(rect.originX + rect.width).toBe(source.width);
        expect(rect.originY).toBe(0);
        expect(framing.zoom).toBeGreaterThanOrEqual(1);
        expect(framing.zoom).toBeLessThanOrEqual(4);
      }
    }
  }
});

// Use the local export and a synthetic session. No real profile or media is changed.
for (const kind of ["avatar", "gallery"]) {
  test(`${kind} crop previews, resets and uploads the selected region`, async ({
    page,
  }) => {
    const avatar = kind === "avatar";
    const root = resolve("apps/mobile/dist");
    let uploaded: Buffer | undefined;
    let attached = false;
    await page.route("**/*", async (route) => {
      const req = route.request();
      const { pathname } = new URL(req.url());
      if (pathname === "/compose")
        return route.fulfill({ path: resolve(root, "index.html") });
      if (pathname.startsWith("/_expo/") || pathname.startsWith("/assets/")) {
        const path = resolve(root, pathname.slice(1));
        if (path.startsWith(root + sep)) return route.fulfill({ path });
      }
      if (pathname === "/v1/auth/session")
        return route.fulfill({ json: { csrfToken: "synthetic-crop-session" } });
      if (pathname === "/v1/demo/config")
        return route.fulfill({ json: { enabled: false } });
      if (pathname === "/v1/state")
        return route.fulfill({
          json: {
            me: {
              id: "10000000-0000-4000-8000-000000000001",
              name: "Crop Fixture",
              media: [],
              interests: [],
              preferences: {},
              demo: false,
            },
            discover: [],
            matches: [],
            stories: [],
            feed: [],
            notifications: [],
            games: [],
          },
        });
      if (pathname === "/v1/media" && req.method() === "POST") {
        const body = req.postDataBuffer()!;
        uploaded = body.subarray(
          body.indexOf(Buffer.from([255, 216])),
          body.lastIndexOf(Buffer.from([255, 217])) + 2,
        );
        return route.fulfill({
          json: { id: "synthetic-photo", kind: "image" },
        });
      }
      if (pathname === (avatar ? "/v1/profile/photo" : "/v1/profile/media")) {
        attached = req.postDataJSON().mediaId === "synthetic-photo";
        return route.fulfill({ json: { ok: true } });
      }
      return route.fulfill({ status: 404, json: {} });
    });
    const button = (name: string) =>
      page.getByRole("button", { name, exact: true });
    await page.goto("/compose?kind=" + kind);
    const chooser = page.waitForEvent("filechooser");
    await button("Choose a photo").click();
    // Red left half, blue right half. Dragging the image right reveals only red.
    const source = await sharp({
      create: { width: 800, height: 400, channels: 3, background: "#0000ff" },
    })
      .composite([
        {
          input: {
            create: {
              width: 400,
              height: 400,
              channels: 3,
              background: "#ff0000",
            },
          },
          left: 0,
          top: 0,
        },
      ])
      .png()
      .toBuffer();
    await (
      await chooser
    ).setFiles({ name: "fixture.png", mimeType: "image/png", buffer: source });
    const frame = page.getByTestId("profile-crop-frame");
    await expect(frame).toBeVisible();
    const initial = (await frame.boundingBox())!;
    expect(initial.width / initial.height).toBeCloseTo(avatar ? 1 : 2, 2);
    if (!avatar) {
      await button("Add to profile").click();
      await expect.poll(() => attached).toBe(true);
      const saved = await sharp(uploaded!).metadata();
      expect([saved.width, saved.height]).toEqual([800, 400]);
      return;
    }
    const slider = page.getByLabel("Photo zoom", { exact: true });
    await slider.click();
    await expect(button("Zoom out")).toBeEnabled();
    await button("Reset crop").click();
    await page.screenshot({ path: test.info().outputPath("crop.png") });
    // Simulate a two-finger spread on the same touch surface as a phone.
    await frame.evaluate((element) => {
      const frame = element.getBoundingClientRect();
      const send = (type: string, distance: number) => {
        const touches = [-1, 1].map(
          (direction, identifier) =>
            new Touch({
              identifier,
              target: element,
              clientX: frame.left + frame.width / 2 + direction * distance,
              clientY: frame.top + frame.height / 2,
              pageX: frame.left + frame.width / 2 + direction * distance,
              pageY: frame.top + frame.height / 2,
            }),
        );
        element.dispatchEvent(
          new TouchEvent(type, {
            bubbles: true,
            cancelable: true,
            changedTouches: touches,
            touches: type === "touchend" ? [] : touches,
          }),
        );
      };
      send("touchstart", 30);
      send("touchmove", 45);
      send("touchmove", 60);
      send("touchend", 60);
    });
    await expect(button("Zoom out")).toBeEnabled();
    await button("Reset crop").click();
    await button("Portrait").click();
    const portrait = (await frame.boundingBox())!;
    expect(portrait.width / portrait.height).toBeCloseTo(0.8, 2);
    await button("Original").click();
    const original = (await frame.boundingBox())!;
    expect(original.width / original.height).toBeCloseTo(2, 2);
    await button("Square").click();
    await button("Zoom in").click();
    await expect(button("Zoom out")).toBeEnabled();
    await button("Reset crop").click();
    await expect(button("Zoom out")).toBeDisabled();
    await button("Zoom in").click();
    const box = (await frame.boundingBox())!;
    const y = box.y + box.height / 2;
    await page.mouse.move(box.x + 10, y);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width - 10, y, { steps: 12 });
    await page.mouse.up();
    const preview = await frame.screenshot();
    await button("Use this photo").click();
    await expect.poll(() => attached).toBe(true);
    const saved = await sharp(uploaded!).metadata();
    expect([saved.width, saved.height]).toEqual([320, 320]);
    for (const bytes of [preview, uploaded!]) {
      const [r, g, b] = (await sharp(bytes).stats()).channels;
      expect(r.mean).toBeGreaterThan(245);
      expect(g.mean).toBeLessThan(10);
      expect(b.mean).toBeLessThan(10);
    }
  });
}
