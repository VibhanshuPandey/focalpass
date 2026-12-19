import { expect, test } from "@playwright/test";
import cinema from "../../src/venue/venues/grand-cinema.json";
import { parseVenue } from "../../src/venue/schema";
import { layoutVenue } from "../../src/venue/layout";
import { layoutHall } from "../../src/venue/hall";
import { meanLuminance, openCinema } from "./helpers";

test.beforeEach(({}, info) => {
  test.skip(info.project.name !== "desktop", "same hall on every size; screenshots cover phones");
});

const venue = parseVenue(cinema);
const hall = layoutHall(venue, layoutVenue(venue));
const want: Record<string, number> = {};
for (const p of hall.placements) want[p.module] = (want[p.module] ?? 0) + 1;

test("the hall draws every module placement from the venue layout", async ({ page }) => {
  await openCinema(page);
  await expect.poll(() => page.evaluate(() => window.__focalpass!.hallInstances()), { timeout: 30_000 }).toEqual(want);
});

test("the overview is not blank", async ({ page }) => {
  await openCinema(page);
  await expect.poll(() => page.evaluate(() => window.__focalpass!.hallInstances()), { timeout: 30_000 }).not.toBeNull();
  await page.waitForTimeout(500);
  expect(await meanLuminance(page)).toBeGreaterThan(0.02);
});
