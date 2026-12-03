import { expect, test } from "@playwright/test";

test("home page opens on the FocalPass opening", async ({ page }) => {
  const res = await page.goto("/");
  expect(res?.status()).toBe(200);
  await expect(page).toHaveTitle("FocalPass");
  await expect(page.getByTestId("opening")).toBeVisible();
});
