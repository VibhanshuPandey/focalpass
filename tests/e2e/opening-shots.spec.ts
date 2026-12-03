import { expect, test } from "@playwright/test";
const dir = process.env.SHOT_DIR!;

/** Screenshots of every beat of the opening for review: SHOT_DIR=<folder> pnpm exec playwright test opening-shots */
test("opening shots", async ({ page }, info) => {
  test.skip(!dir, "set SHOT_DIR to take screenshots");
  const n = info.project.name;
  await page.goto("/");
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  const start = page.getByRole("button", { name: "Start the show" });
  await expect(start).toBeEnabled({ timeout: 30_000 });
  await page.screenshot({ path: `${dir}/${n}-0-gate.png` });
  await start.click();
  const at = async (t: number, name: string) => {
    await page.waitForFunction((t) => (window.__focalpassOpening?.t() ?? 0) >= t || window.__focalpassOpening?.phase() === "done", t, { polling: 16, timeout: 15_000 });
    await page.screenshot({ path: `${dir}/${n}-${name}.png` });
  };
  await at(1.2, "1-reel");
  await at(2.6, "2-strike");
  await at(4.0, "3-ride");
  await at(6.5, "4-ride");
  await at(9.2, "5-title");
  await page.waitForFunction(() => window.__focalpassOpening?.phase() === "done");
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${dir}/${n}-6-done.png` });
});
