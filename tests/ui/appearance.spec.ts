import { expect, test } from "@playwright/test";
import { installAuditFixture } from "./reform-audit.fixture";

test("sign-up and Settings share a persistent appearance choice", async ({
  page,
}) => {
  const audit = await installAuditFixture(page);
  audit.reset({ active: false });
  await page.goto("/welcome?entry=register&account=1");
  const toggle = page.getByRole("switch", { name: "Dark mode" });
  await expect(toggle).not.toBeChecked();
  await page
    .getByLabel("Email", { exact: true })
    .fill("appearance@example.test");
  await toggle.click();
  await expect(toggle).toBeChecked();
  await expect(page.getByLabel("Email", { exact: true })).toHaveValue(
    "appearance@example.test",
  );
  await page.reload();
  await expect(toggle).toBeChecked();
  audit.reset({});
  await page.goto("/subscriptions");
  await expect(
    page.getByRole("heading", { name: "Membership", exact: true }),
  ).toBeVisible();
  await expect(page.getByTestId("sangai-app-frame")).toHaveCSS(
    "background-color",
    "rgb(28, 23, 27)",
  );
  await expect(
    page.getByRole("heading", { name: "Premium", exact: true }),
  ).toHaveCSS("color", "rgb(249, 239, 241)");
  await page.screenshot({ path: "artifacts/ui/membership-dark.png" });
  await page.goto("/profile");
  await page.getByRole("button", { name: "Profile settings" }).click();
  await expect(toggle).toBeChecked();
  await toggle.click();
  await expect(toggle).not.toBeChecked();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.reload();
  await expect(page.getByTestId("sangai-app-frame")).toHaveCSS(
    "background-color",
    "rgb(255, 251, 248)",
  );
  await page.goto("/subscriptions");
  await expect(
    page.getByRole("heading", { name: "Premium", exact: true }),
  ).toHaveCSS("color", "rgb(44, 37, 41)");
  await page.screenshot({ path: "artifacts/ui/membership-light.png" });
});

test("navigation language and editable filters survive a screen change", async ({
  page,
}) => {
  const audit = await installAuditFixture(page);
  audit.reset({});
  await page.goto("/profile");
  await page.getByRole("button", { name: "Profile settings" }).click();
  await page.getByRole("button", { name: "नेपाली", exact: true }).click();
  await page.reload();
  await expect(page.getByText("मेरो प्रोफाइल", { exact: true })).toBeVisible();
  await page.goto("/");
  await page.getByRole("button", { name: "Discovery preferences" }).click();
  await expect(
    page.getByRole("button", { name: "Apply preferences" }),
  ).toBeVisible();
  await expect(page.getByLabel(/Minimum age/).first()).toBeEditable();
});
