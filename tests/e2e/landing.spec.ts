import { expect, test } from "@playwright/test";

test("landing has one primary action that opens the cinema", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("FocalPass");
  await expect(page.getByText("See the view from your seat before you book.")).toBeVisible();
  const cta = page.getByRole("link", { name: "Open the cinema" });
  const box = (await cta.boundingBox())!;
  expect(box.height).toBeGreaterThanOrEqual(44);
  await cta.click();
  await expect(page).toHaveURL(/\/cinema$/);
});
