import { expect, test } from "@playwright/test";
import { cameraGap, cameraSettled, openCinema } from "./helpers";
import cinema from "../../src/venue/venues/grand-cinema.json";
import { parseVenue } from "../../src/venue/schema";
import { layoutVenue } from "../../src/venue/layout";
import { FLY_ASPECTS, overviewFlyIn } from "../../src/venue/flyPath";

const venue = parseVenue(cinema);
const layout = layoutVenue(venue);

test.beforeEach(({}, info) => {
  test.skip(info.project.name === "phone-360", "desktop and phone-390 cover both aspects");
});

const flying = () => window.__focalpass!.fly()?.endMs === null;

test("the camera follows the shared fly-in path", async ({ page }) => {
  await openCinema(page);
  await page.evaluate(() => window.__focalpass!.selectSeat("stalls-F-7"));
  await expect.poll(() => page.evaluate(() => window.__focalpass!.fly() !== null)).toBe(true);
  const gaps: number[] = [];
  while (await page.evaluate(flying)) {
    const gap = await page.evaluate(() => {
      const h = window.__focalpass!;
      const f = h.fly()!;
      if (f.frameElapsed === null) return null;
      const want = h.flyAt(f.frameElapsed)!;
      const got = h.camera().position;
      return Math.hypot(got[0] - want[0], got[1] - want[1], got[2] - want[2]);
    });
    if (gap !== null) gaps.push(gap);
    await page.waitForTimeout(100);
  }
  expect(gaps.length).toBeGreaterThanOrEqual(4);
  expect(Math.max(...gaps)).toBeLessThan(0.05);
  await cameraSettled(page);
  expect((await cameraGap(page, "stalls-F-7")).pos).toBeLessThan(0.05);
  expect(await page.evaluate(() => window.__focalpass!.camera().fov)).toBeCloseTo(70, 0);
});

test("the site flies the exact path exported for the inspector at this viewport", async ({ page }, info) => {
  await openCinema(page);
  const aspect = info.project.name === "desktop" ? FLY_ASPECTS.desktop : FLY_ASPECTS.phone;
  const path = overviewFlyIn(venue, layout, layout.seats.find((s) => s.id === "stalls-F-7")!, aspect);
  await page.evaluate(() => window.__focalpass!.selectSeat("stalls-F-7"));
  await expect.poll(() => page.evaluate(() => window.__focalpass!.fly() !== null)).toBe(true);
  const gaps: number[] = [];
  while (await page.evaluate(flying)) {
    const r = await page.evaluate(() => ({ t: window.__focalpass!.fly()!.frameElapsed, p: window.__focalpass!.camera().position }));
    if (r.t !== null) {
      const want = path.at(r.t).position;
      gaps.push(Math.hypot(r.p[0] - want[0], r.p[1] - want[1], r.p[2] - want[2]));
    }
    await page.waitForTimeout(100);
  }
  expect(gaps.length).toBeGreaterThanOrEqual(4);
  expect(Math.max(...gaps)).toBeLessThan(0.05);
});

test("a stalled frame skips ahead instead of slowing the flight", async ({ page }) => {
  await openCinema(page);
  await page.evaluate(() => window.__focalpass!.selectSeat("stalls-F-7"));
  await expect.poll(() => page.evaluate(() => window.__focalpass!.fly() !== null)).toBe(true);
  await page.waitForTimeout(400);
  await page.evaluate(() => {
    const until = performance.now() + 500;
    while (performance.now() < until) {
      /* block the main thread */
    }
  });
  await expect.poll(() => page.evaluate(flying), { timeout: 10_000 }).toBe(false);
  const f = await page.evaluate(() => window.__focalpass!.fly()!);
  expect(f.endMs! - f.startMs - f.duration * 1000).toBeLessThan(100);
});
