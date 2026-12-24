import { expect, test } from "@playwright/test";

test("demo deep links decode profile selection and tolerate malformed extra values", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  for (const extra of [encodeURIComponent("संगै"), "%E0%A4%A"]) {
    await page.goto(`/demo?profiles=%31&invite=${extra}`);
    await expect(
      page.getByRole("button", { name: "Enter as Aarav", exact: true }),
    ).toBeVisible();
  }
  expect(errors).toEqual([]);
});

test("branded entry opens registration, login, and the fictional account picker", async ({
  page,
}) => {
  for (const choice of ["register", "login", "demo"] as const) {
    await page.goto("/");
    await expect(
      page.getByRole("heading", { name: "Sangai", exact: true }),
    ).toBeVisible();
    if (choice === "demo") {
      await page.getByRole("button", { name: "Explore demo accounts" }).click();
      await expect(
        page.getByRole("button", { name: "Enter as Aarav" }),
      ).toBeVisible();
    } else {
      const register = choice === "register";
      await page
        .getByRole("button", {
          name: register ? "Continue with email" : "I already have an account",
        })
        .click();
      await expect(
        page.getByRole("heading", {
          name: register ? "Make yourself at home" : "Welcome back",
        }),
      ).toBeVisible();
    }
  }
});

test("demo entry can retry the first profile request and enter without signup", async ({
  page,
}) => {
  let demoRequests = 0;
  await page.route("**/v1/demo/users?*", async (route) => {
    if (route.request().method() === "GET" && demoRequests++ === 0) {
      await route.abort();
      return;
    }
    await route.continue();
  });

  await page.goto("/welcome?account=1");
  await page.getByRole("button", { name: "Explore demo accounts" }).click();
  await expect(
    page.getByText("Choose a profile", { exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Retry loading demos", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Enter as Aarav", exact: true }),
  ).toBeVisible();
  const switchDemo = page.getByRole("button", { name: "Switch demo user" });
  for (const name of ["Aarav", "Rohan"]) {
    await page
      .getByRole("button", { name: `Enter as ${name}`, exact: true })
      .click();
    // The selector can show a signed-in user too. Require actual navigation.
    await expect(page).toHaveURL("/");
    await expect(page.getByRole("tab", { name: /Discover/ })).toBeVisible();
    await expect(
      page.getByText(`DEMO MODE · ${name}`, { exact: true }),
    ).toBeVisible();
    await switchDemo.click();
  }
  await page.getByRole("button", { name: "Use my own account" }).click();
  await expect(page).toHaveURL("/welcome?account=1");
  await expect(
    page.getByRole("button", { name: "Continue with email" }),
  ).toBeVisible();
});
