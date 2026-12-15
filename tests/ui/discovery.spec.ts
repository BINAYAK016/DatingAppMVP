import { TEST_API_ORIGIN } from "./test-environment";
import { test, expect } from "@playwright/test";

test("a card drag records a Pass, Undo restores it, and a tap opens its profile", async ({
  page,
  request,
}) => {
  const accounts = await (
    await request.get(TEST_API_ORIGIN + "/v1/demo/users?group=men&limit=6")
  ).json();
  let accountName = "",
    candidateName = "";
  for (const account of accounts.items) {
    const session = await (
      await request.post(TEST_API_ORIGIN + "/v1/auth/demo", {
        data: { id: account.id },
      })
    ).json();
    const state = await (
      await request.get(TEST_API_ORIGIN + "/v1/state", {
        headers: { Authorization: `Bearer ${session.token}` },
      })
    ).json();
    const candidate=state.discover?.find((p:{id:string})=>[2,5,25,27].some(index=>p.id===`10000000-0000-4000-8000-${String(index).padStart(12,"0")}`));
    if (candidate && ["Aarav","Rohan"].includes(account.name)) {
      accountName = account.name;
      candidateName = candidate.name;
      break;
    }
  }
  expect(
    accountName,
    "A fictional demo needs an eligible card for this reversible gesture journey",
  ).not.toBe("");
  await page.goto("/");
  await page
    .getByRole("button", {
      name: `Enter as ${accountName}`,
      exact: true,
    })
    .click();
  const card = page.getByTestId("discovery-profile");
  await expect(card).toBeVisible();

  const initial = page
    .getByTestId("discovery-profile")
    .filter({ hasText: candidateName, visible: true });
  await expect(initial).toBeVisible();
  const box = (await card.boundingBox())!;
  await page.mouse.move(box.x + box.width * 0.85, box.y + box.height * 0.35);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.1, box.y + box.height * 0.35, {
    steps: 15,
  });
  await page.mouse.up();
  await expect(initial).toHaveCount(0);
  await page
    .getByRole("button", { name: "Undo last decision", exact: true })
    .click();
  await expect(initial).toBeVisible();
  await initial.click();
  await expect(page).toHaveURL(/\/profile\//);
  await expect(
    page.getByRole("button", { name: "Go back", exact: true }),
  ).toBeVisible();
});
