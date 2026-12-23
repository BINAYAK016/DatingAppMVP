import { expect, test } from "@playwright/test";
import { createReadStream } from "node:fs";
import { randomUUID } from "node:crypto";
import { TEST_API_ORIGIN } from "./test-environment";

test.use({
  launchOptions: {
    args: [
      "--use-fake-device-for-media-stream",
      "--use-fake-ui-for-media-stream",
    ],
  },
});
const peer = "10000000-0000-4000-8000-000000000002";
const actor = "10000000-0000-4000-8000-000000000001";
test("gallery and photo editor stay in chat and preserve the draft", async ({
  page,
}) => {
  await page.goto("/demo");
  await page
    .getByRole("button", { name: "Enter as Aarav", exact: true })
    .click();
  await expect(page.getByRole("tab", { name: /Discover/ })).toBeVisible();
  await page.goto("/chat/" + peer);
  const draft = page.getByPlaceholder("A thought, a question, a hello…");
  await draft.fill("Keep this unsent draft");
  const choose = page.waitForEvent("filechooser");
  await page.getByLabel("Choose photo or video", { exact: true }).click();
  await (await choose).setFiles("apps/mobile/assets/portraits/aarav-small.jpg");
  await expect(page.getByRole("button", { name: /Photo timer/ })).toHaveCount(
    0,
  );
  await page.getByRole("button", { name: "Add text to photo" }).click();
  await expect(
    page
      .frameLocator('iframe[title="Photo editor"]')
      .getByPlaceholder("Add text"),
  ).toBeVisible();
  const firstEditor = page.frameLocator('iframe[title="Photo editor"]');
  await firstEditor.getByPlaceholder("Add text").fill("Hello");
  await firstEditor.getByRole("button", { name: "Rose", exact: true }).click();
  await firstEditor.getByRole("button", { name: "Add", exact: true }).click();
  await firstEditor.getByRole("button", { name: "Undo", exact: true }).click();
  await firstEditor.getByRole("button", { name: "Redo", exact: true }).click();
  await firstEditor.getByRole("button", { name: "More tools" }).click();
  await firstEditor.getByRole("button", { name: "Blur" }).click();
  await expect(
    firstEditor.getByRole("slider", { name: "Brush" }),
  ).toBeVisible();
  await firstEditor.getByRole("button", { name: "Cancel edits" }).click();
  await page.getByRole("button", { name: "Edit photo" }).click();
  const editor = page.frameLocator('iframe[title="Photo editor"]');
  await editor.getByRole("button", { name: "Noir" }).click();
  await editor.getByRole("button", { name: "Crop" }).click();
  await editor.getByRole("button", { name: "1:1" }).click();
  await editor.getByRole("button", { name: "Done", exact: true }).click();
  await expect(page.getByText("Stays in your conversation.")).toBeVisible();
  const sent = page.waitForResponse(
    (r) =>
      r.request().method() === "POST" && r.url().endsWith("/v1/chat/" + peer),
  );
  await page.getByRole("button", { name: "Send to chat" }).click();
  expect((await sent).ok()).toBeTruthy();
  await expect(draft).toHaveValue("Keep this unsent draft");
  await expect(page).toHaveURL(new RegExp("/chat/" + peer + "$"));
  await page.getByLabel("Chat camera", { exact: true }).click();
  await expect(page.getByLabel("Open gallery", { exact: true })).toBeVisible();
  await page.getByLabel("Close camera", { exact: true }).click();
  await expect(draft).toHaveValue("Keep this unsent draft");
});
test("message ownership, mute, replay authorization and media expiry", async ({
  request,
}) => {
  const api = TEST_API_ORIGIN + "/v1";
  const session = async (id: string) => ({
    Authorization:
      "Bearer " +
      (await (await request.post(api + "/auth/demo", { data: { id } })).json())
        .token,
  });
  const a = await session(actor),
    b = await session(peer);
  const chat = api + "/chat/" + peer;
  const prefs = async (muted: boolean) =>
    request.patch(chat + "/preferences", {
      headers: a,
      data: { muted, pinned: muted },
    });
  expect((await prefs(true)).ok()).toBeTruthy();
  try {
    expect((await (await request.get(chat, { headers: a })).json()).muted).toBe(
      true,
    );
    const data = { body: "First", clientId: randomUUID() };
    const { id } = await (
      await request.post(chat, { headers: a, data })
    ).json();
    expect(id).toBeTruthy();
    expect(
      (await (await request.post(chat, { headers: a, data })).json()).id,
    ).toBe(id);
    const edit = { action: "edit", id, body: "Corrected" };
    expect(
      (
        await request.patch(api + "/chat/" + actor + "/message", {
          headers: b,
          data: edit,
        })
      ).status(),
    ).toBe(400);
    expect(
      (await request.patch(chat + "/message", { headers: a, data: edit })).ok(),
    ).toBeTruthy();
    expect(
      (
        await request.patch(chat + "/message", {
          headers: a,
          data: { action: "unsend", id },
        })
      ).ok(),
    ).toBeTruthy();
    const item = (
      await (await request.get(chat, { headers: a })).json()
    ).timeline.find((m: any) => m.id === id);
    expect(item.unsent_at).toBeTruthy();
    expect(item.body).toBe("");
    const upload = await request.post(api + "/media", {
      headers: a,
      multipart: {
        file: createReadStream("apps/mobile/assets/portraits/aarav-small.jpg"),
      },
    });
    const { id: mediaId } = await upload.json();
    const send = {
      mediaId,
      seconds: 3,
      replay: true,
      clientId: randomUUID(),
      caption: "Private test",
    };
    const snap = await (
      await request.post(api + "/snaps/" + peer, { headers: a, data: send })
    ).json();
    expect(snap.id).toBeTruthy();
    const url = api + "/snaps/" + snap.id;
    const open = async (replayToken?: string) =>
      request.post(url + "/open", {
        headers: b,
        data: { waitForDisplay: true, replayToken },
      });
    const first = await (await open()).json();
    expect(first.replayToken).toBeTruthy();
    const action = (name: string, viewingId: string) =>
      request.post(url + "/" + name, { headers: b, data: { viewingId } });
    expect((await action("start", first.viewingId)).ok()).toBeTruthy();
    expect((await action("start", first.viewingId)).status()).toBe(404);
    await action("close", first.viewingId);
    expect(
      (await request.get(api + "/media/" + mediaId, { headers: b })).status(),
    ).toBe(404);
    expect((await open()).status()).toBe(404);
    const results = await Promise.all([
      open(first.replayToken),
      open(first.replayToken),
    ]);
    expect(results.map((r) => r.status()).sort()).toEqual([201, 404]);
    await action(
      "close",
      (await results.find((r) => r.ok())!.json()).viewingId,
    );
    expect((await open(first.replayToken)).status()).toBe(404);
  } finally {
    await prefs(false);
  }
});

test("Discover is usable while the social snapshot is still in transit", async ({
  page,
}) => {
  let unblock!: () => void;
  const gate = new Promise<void>((resolve) => {
    unblock = resolve;
  });
  let waiting = false;
  await page.route("**/v1/state", async (route) => {
    if (route.request().headers()["x-sangai-state"] === "social") {
      waiting = true;
      await gate;
    }
    await route.continue();
  });
  try {
    await page.goto("/demo");
    await page
      .getByRole("button", { name: "Enter as Aarav", exact: true })
      .click();
    await expect.poll(() => waiting).toBe(true);
    await expect(page.getByTestId("discovery-profile")).toBeVisible();
  } finally {
    unblock();
  }
});

test.describe("browser camera and microphone", () => {
  test("Story shutter opens the photo editor directly and keeps sharing explicit", async ({
    page,
    browserName,
  }) => {
    test.skip(browserName !== "chromium", "Uses Chromium media fixtures");
    const posts: string[] = [];
    page.on("request", (r) => {
      if (r.method() === "POST" && /\/v1\/(stories|media)$/.test(r.url()))
        posts.push(r.url());
    });
    await page.goto("/demo");
    await page
      .getByRole("button", { name: "Enter as Aarav", exact: true })
      .click();
    await expect(page.getByRole("tab", { name: /Discover/ })).toBeVisible();
    await page.goto("/compose?kind=story");
    await page.getByRole("button", { name: "Camera", exact: true }).click();
    await expect
      .poll(() =>
        page
          .locator("#chat-viewfinder video")
          .evaluateAll((v) =>
            v.some((n) => (n as HTMLVideoElement).readyState >= 2),
          ),
      )
      .toBe(true);
    await page.getByLabel("Take photo", { exact: true }).click();
    const frame = page.frameLocator('iframe[title="Photo editor"]');
    await frame.getByRole("button", { name: "Noir" }).click();
    await frame.getByRole("button", { name: "Done", exact: true }).click();
    await expect(
      page.getByRole("button", { name: "Share story", exact: true }),
    ).toBeEnabled();
    await page.getByRole("button", { name: "Edit photo", exact: true }).click();
    await frame.getByRole("button", { name: "Cancel edits" }).click();
    await expect(
      page.getByRole("button", { name: "Edit photo", exact: true }),
    ).toBeVisible();
    expect(posts).toEqual([]);
  });
  test("capture, cancel and send a voice note without losing the conversation", async ({
    page,
    browserName,
  }) => {
    test.skip(browserName !== "chromium", "Uses Chromium media fixtures");
    await page.goto("/demo");
    await page
      .getByRole("button", { name: "Enter as Aarav", exact: true })
      .click();
    await expect(page.getByRole("tab", { name: /Discover/ })).toBeVisible();
    await page.goto("/chat/" + peer);
    await page.getByLabel("Chat camera", { exact: true }).click();
    await expect
      .poll(() =>
        page
          .locator("#chat-viewfinder video")
          .evaluateAll((v) =>
            v.some((n) => (n as HTMLVideoElement).readyState >= 2),
          ),
      )
      .toBe(true);
    await page.getByLabel("Show grid", { exact: true }).click();
    await page.getByLabel("Shutter timer, off").click();
    await page.getByLabel("Take photo", { exact: true }).click();
    await page.getByLabel("Cancel timer", { exact: true }).click();
    await expect(page.getByLabel("Hide grid", { exact: true })).toBeVisible();
    await page.screenshot({ path: "artifacts/camera-live.png" });
    await page.getByLabel("Take photo", { exact: true }).click();
    await expect(page.getByRole("button", { name: "Send snap" })).toBeVisible();
    const control = (name: string) =>
      page.getByRole("button", { name, exact: true });
    await expect(control("One replay")).toHaveCount(0);
    await control("Viewing options").click();
    await control("One replay").click();
    await control("Photo timer, 5 seconds").click();
    await control("10 seconds").click();
    await expect(page.getByText("One replay · 10s")).toBeVisible();
    await control("Viewing options").click();
    await control("Keep in chat").click();
    await expect(control("Send to chat")).toBeVisible();
    await expect(page.getByRole("button", { name: /Photo timer/ })).toHaveCount(
      0,
    );
    await control("Viewing options").click();
    await control("View once").click();
    await expect(control("Photo timer, 10 seconds")).toBeVisible();
    await page.getByLabel("Close camera").click();
    await page.getByLabel("Close camera").click();
    await page.getByLabel("Chat camera", { exact: true }).click();
    await expect
      .poll(() =>
        page
          .locator("#chat-viewfinder video")
          .evaluateAll((v) =>
            v.some((n) => (n as HTMLVideoElement).readyState >= 2),
          ),
      )
      .toBe(true);
    const shutter = page.getByLabel("Take photo", { exact: true });
    await shutter.hover();
    await page.mouse.down();
    await expect(page.getByText("Release to finish")).toBeVisible();
    await expect(page.getByText(/● +0:01/)).toBeVisible();
    await page.mouse.up();
    await page.getByRole("button", { name: "Edit video" }).click();
    await expect(page.getByPlaceholder("Text on video")).toBeVisible();
    await page.getByPlaceholder("Text on video").fill("Hello");
    await page.getByRole("button", { name: "Mute", exact: true }).click();
    await page.getByRole("button", { name: "Close tools" }).click();
    const snap = page.waitForResponse(
      (r) =>
        r.request().method() === "POST" &&
        r.url().endsWith("/v1/snaps/" + peer),
      { timeout: 15000 },
    );
    await page.getByRole("button", { name: "Send snap" }).click();
    expect((await snap).ok()).toBeTruthy();
    await page.getByLabel("Record voice note", { exact: true }).click();
    await expect(page.getByText(/Recording · [1-9]/)).toBeVisible({
      timeout: 12000,
    });
    await page.getByRole("button", { name: "Stop and preview" }).click();
    const delivered = page.waitForResponse(
      (r) =>
        r.request().method() === "POST" && r.url().endsWith("/v1/chat/" + peer),
      { timeout: 15000 },
    );
    await page.getByRole("button", { name: "Send voice note" }).click();
    expect((await delivered).ok()).toBeTruthy();
    await expect(page.getByLabel("Play voice note").last()).toBeVisible();
  });
});

test("retry, edit, search and unsend a chat message", async ({ page }) => {
  await page.goto("/demo");
  await page
    .getByRole("button", { name: "Enter as Aarav", exact: true })
    .click();
  await expect(page.getByRole("tab", { name: /Discover/ })).toBeVisible();
  await page.goto("/chat/" + peer);
  const draft = page.getByPlaceholder("A thought, a question, a hello…");
  const body = "Hello " + randomUUID().slice(0, 8);
  await draft.fill(body);
  let fail = true;
  await page.route("**/v1/chat/" + peer, (route) => {
    if (route.request().method() === "POST" && fail) {
      fail = false;
      return route.abort();
    }
    return route.continue();
  });
  await page.getByLabel("Send message", { exact: true }).click();
  await page.getByText("Not sent · Tap to retry", { exact: true }).click();
  const openActions = async (text: string) => {
    const bubble = page.getByRole("button", { name: text, exact: true });
    await bubble.scrollIntoViewIfNeeded();
    await bubble.click();
    await expect(
      page.getByRole("button", { name: "Delete for everyone", exact: true }),
    ).toBeVisible();
  };
  await openActions(body);
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  await page.getByRole("textbox", { name: "Edit message" }).fill(body + "!");
  await page.getByRole("button", { name: "Save changes", exact: true }).click();
  await expect(page.getByText(body + "!", { exact: true })).toBeVisible();
  await page.getByLabel("Chat options", { exact: true }).click();
  await page.getByRole("button", { name: "Search conversation" }).click();
  await page.getByLabel("Search messages").fill(body);
  await expect(page.getByText("1/1", { exact: true })).toBeVisible();
  await expect(page.getByText("Search result ↓")).toBeInViewport();
  await page.getByLabel("Close search").click();
  await expect(page.getByLabel("Search messages")).toHaveCount(0);
  await expect(page.getByText("Search result ↓")).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: body + "!", exact: true }),
  ).toBeInViewport({ ratio: 0.9 });
  await openActions(body + "!");
  await page
    .getByRole("button", { name: "Delete for everyone", exact: true })
    .click();
  await page.getByRole("button", { name: "Unsend for both" }).click();
  await expect(page.getByText(body + "!", { exact: true })).toHaveCount(0);
});

test("photo snaps use the entire screen while ordinary shared photos retain their viewer", async ({
  page,
  request,
}) => {
  const api = TEST_API_ORIGIN + "/v1";
  const signIn = await request.post(api + "/auth/demo", {
    data: { id: actor },
  });
  const headers = { Authorization: "Bearer " + (await signIn.json()).token };
  const upload = async () => {
    const result = await request.post(api + "/media", {
      headers,
      multipart: {
        file: createReadStream("apps/mobile/assets/portraits/aarav-small.jpg"),
      },
    });
    expect(result.ok()).toBeTruthy();
    return (await result.json()).id;
  };
  const shared = await request.post(api + "/chat/" + peer, {
    headers,
    data: {
      mediaId: await upload(),
      body: "Synthetic ordinary image",
      clientId: randomUUID(),
    },
  });
  expect(shared.ok()).toBeTruthy();
  const snapAnswer = await request.post(api + "/snaps/" + peer, {
    headers,
    data: {
      mediaId: await upload(),
      caption: "Synthetic fullscreen test",
      clientId: randomUUID(),
      seconds: 30,
      replay: false,
    },
  });
  expect(snapAnswer.ok()).toBeTruthy();
  const snapId = (await snapAnswer.json()).id;
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/demo");
  await page.getByRole("button", { name: "Women", exact: true }).click();
  await page
    .getByRole("button", { name: "Enter as Anaya", exact: true })
    .click();
  await expect(page.getByRole("tab", { name: /Discover/ })).toBeVisible();
  await page.goto("/chat/" + actor);
  await page.getByTestId("snap-" + snapId).click();
  const viewer = page.getByTestId("fullscreen-snap");
  await expect(
    viewer.getByLabel("Shared photo", { exact: true }),
  ).toBeVisible();
  const bounds = (await viewer.boundingBox())!;
  expect(bounds.width).toBeCloseTo(390, 0);
  expect(bounds.height).toBeCloseTo(844, 0);
  await page.getByRole("button", { name: "Close snap", exact: true }).click();
  await expect(viewer).toHaveCount(0);
  const sharedPhoto = page
    .getByRole("button", { name: "Expand shared photo", exact: true })
    .last();
  await sharedPhoto.click();
  await expect(page.getByText("Shared photo", { exact: true })).toBeVisible();
  await expect(viewer).toHaveCount(0);
});
