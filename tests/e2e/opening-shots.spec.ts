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
  await page.waitForFunction(() => window.__focalpass?.ready === true, undefined, { timeout: 30_000 }).catch(() => undefined);
  await page.screenshot({ path: `${dir}/${n}-0-gate.png` });
  await start.click();
  const at = async (t: number, name: string) => {
    await page.waitForFunction((t) => (window.__focalpassOpening?.t() ?? 0) >= t || window.__focalpassOpening?.phase() === "done", t, { polling: 16, timeout: 15_000 });
    await page.screenshot({ path: `${dir}/${n}-${name}.png` });
  };
  // wait for the live scene so the shots show the normal crossfade, not the late-scene bloom
  await page.waitForFunction(() => window.__focalpass?.ready === true, undefined, { timeout: 30_000 }).catch(() => undefined);
  await at(1.0, "1-reel");
  await at(2.2, "2-dark");
  await at(3.0, "3-beam");
  await at(3.5, "3b-port-pass");
  await at(3.8, "4-port");
  await at(4.1, "5-cross");
  await at(4.3, "5b-seam-plus-0.3-hall-beam");
  await at(6.0, "6-ride");
  await at(9.0, "7-title");
  await page.waitForFunction(() => window.__focalpassOpening?.phase() === "done");
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${dir}/${n}-8-done.png` });
});
