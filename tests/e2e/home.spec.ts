import { expect, test } from "@playwright/test";

test("home page shows the FocalPass title", async ({ page }) => {
  const res = await page.goto("/");
  expect(res?.status()).toBe(200);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("FocalPass");
});
