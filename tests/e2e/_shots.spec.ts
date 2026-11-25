import { test } from "@playwright/test";
import { openCinema } from "./helpers";
const dir = process.env.SHOT_DIR!;
test("shots", async ({ page }, info) => {
  await openCinema(page);
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${dir}/${info.project.name}-1-overview.png` });
  await page.evaluate(() => window.__focalpass!.selectSection("stalls-1"));
  await page.waitForTimeout(2500);
  await page.screenshot({ path: `${dir}/${info.project.name}-2-section.png` });
  await page.evaluate(() => window.__focalpass!.selectSeat("stalls-F-12"));
  await page.waitForTimeout(2500);
  await page.screenshot({ path: `${dir}/${info.project.name}-3-seat.png` });
  await page.evaluate(() => window.__focalpass!.selectSeat("recliners-L-2"));
  await page.waitForTimeout(2500);
  await page.screenshot({ path: `${dir}/${info.project.name}-4-recliner.png` });
});
