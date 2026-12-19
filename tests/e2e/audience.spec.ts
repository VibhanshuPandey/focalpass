import { expect, test } from "@playwright/test";
import cinema from "../../src/venue/venues/grand-cinema.json";
import { parseVenue } from "../../src/venue/schema";
import { layoutVenue } from "../../src/venue/layout";
import { demoOccupancy } from "../../src/state/occupancy";
import { cameraSettled, openCinema } from "./helpers";

test.beforeEach(({}, info) => {
  test.skip(info.project.name !== "desktop", "same audience on every size; screenshots cover phones");
});

const layout = layoutVenue(parseVenue(cinema));
const occ = demoOccupancy(layout);
const soldSeats = layout.seats.filter((s) => occ.seats[s.id] === "sold" && s.access !== "wheelchair");

test("seats start empty; switched on, every sold seat has a moviegoer except the one you sit in", async ({ page }) => {
  await openCinema(page);
  await expect.poll(() => page.evaluate(() => window.__focalpass!.audienceInstances()?.drawn), { timeout: 30_000 }).toBe(0);
  await page.evaluate(() => window.__focalpass!.setAudience(true));
  await expect.poll(() => page.evaluate(() => window.__focalpass!.audienceInstances()), { timeout: 30_000 }).toMatchObject({ placed: soldSeats.length });

  const mine = soldSeats.find((s) => s.tierId === "stalls")!;
  await page.evaluate((id) => window.__focalpass!.selectSeat(id), mine.id);
  await cameraSettled(page);
  expect((await page.evaluate(() => window.__focalpass!.audienceInstances()))!.placed).toBe(soldSeats.length - 1);
  expect(await page.evaluate(() => window.__focalpass!.nearestSilhouette())).toBeGreaterThan(0.3);
  expect((await page.evaluate(() => window.__focalpass!.audienceInstances()))!.drawn).toBeGreaterThan(0);

  await page.evaluate(() => window.__focalpass!.setAudience(false));
  await expect.poll(() => page.evaluate(() => window.__focalpass!.audienceInstances()!.drawn)).toBe(0);
  await page.evaluate(() => window.__focalpass!.setAudience(true));
  await expect.poll(() => page.evaluate(() => window.__focalpass!.audienceInstances()!.drawn)).toBeGreaterThan(0);
});
