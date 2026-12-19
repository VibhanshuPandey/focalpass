import { expect, test, type Page } from "@playwright/test";
import cinema from "../../src/venue/venues/grand-cinema.json";
import { parseVenue } from "../../src/venue/schema";
import { layoutVenue } from "../../src/venue/layout";
import { layoutHall } from "../../src/venue/hall";
import { cameraSettled, meanLuminance, openCinema, regionStats } from "./helpers";

test.beforeEach(({}, info) => {
  test.skip(info.project.name !== "desktop", "lighting is the same on every size");
});

const venue = parseVenue(cinema);
const hall = layoutHall(venue, layoutVenue(venue));
const W = venue.hall.width / 2;
// front exit on the audience's right: in view from F9 (the left one sits on the frame edge)
const exit = hall.placements.filter((p) => p.module === "SM_ExitSign").sort((a, b) => a.position[2] - b.position[2] || b.position[0] - a.position[0])[0];

async function at(page: Page, state: "preshow" | "trailers" | "film") {
  await page.evaluate((s) => window.__focalpass!.setLighting(s), state);
  await expect.poll(() => page.evaluate(() => window.__focalpass!.lighting()), { timeout: 5_000 }).toEqual({ state, settled: true });
  await page.waitForTimeout(200);
}

async function screenRegion(page: Page) {
  const { width, height, elevation } = venue.screen;
  const a = await page.evaluate((p) => window.__focalpass!.worldScreen(p), [-width * 0.25, elevation + height * 0.7, 0.5] as [number, number, number]);
  const b = await page.evaluate((p) => window.__focalpass!.worldScreen(p), [width * 0.25, elevation + height * 0.3, 0.5] as [number, number, number]);
  return { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), width: Math.abs(b.x - a.x), height: Math.abs(b.y - a.y) };
}

async function greenPixels(page: Page, x: number, y: number) {
  const png = await page.screenshot({ clip: { x: x - 10, y: y - 10, width: 20, height: 20 } });
  return page.evaluate(async (b64) => {
    const img = new Image();
    img.src = "data:image/png;base64," + b64;
    await img.decode();
    const c = document.createElement("canvas");
    c.width = img.width;
    c.height = img.height;
    const ctx = c.getContext("2d")!;
    ctx.drawImage(img, 0, 0);
    const d = ctx.getImageData(0, 0, c.width, c.height).data;
    let n = 0;
    for (let i = 0; i < d.length; i += 4) if (d[i + 1] > 70 && d[i + 1] > 1.3 * d[i] && d[i + 1] > d[i + 2]) n++;
    return n;
  }, png.toString("base64"));
}

test("from F9 the screen reads well in every state, the rows stay visible in film, the exits stay lit", async ({ page }) => {
  await openCinema(page);
  await expect.poll(() => page.evaluate(() => window.__focalpass!.hallInstances()), { timeout: 30_000 }).not.toBeNull();
  await page.evaluate(() => window.__focalpass!.selectSeat("stalls-F-9"));
  await cameraSettled(page);
  const vp = page.viewportSize()!;
  const seats = { x: vp.width * 0.08, y: vp.height * 0.8, width: vp.width * 0.27, height: vp.height * 0.12 };
  const lum: Record<string, { screen: number; clipped: number; seats: number }> = {};
  for (const state of ["preshow", "trailers", "film"] as const) {
    await at(page, state);
    const s = await regionStats(page, await screenRegion(page));
    lum[state] = { screen: s.mean, clipped: s.clipped, seats: await meanLuminance(page, seats) };
  }
  console.log(JSON.stringify(lum));
  // the screen shows a picture: readable, never near black, never clipped (spec "Lighting" check)
  for (const s of Object.values(lum)) {
    expect(s.screen).toBeGreaterThan(0.12);
    expect(s.screen).toBeLessThan(0.9);
    expect(s.clipped).toBeLessThan(0.02);
  }
  expect(lum.film.seats).toBeGreaterThanOrEqual(0.02);
  expect(lum.preshow.seats).toBeGreaterThan(lum.film.seats);

  const e = await page.evaluate(
    (p) => window.__focalpass!.worldScreen(p),
    [exit.position[0] + Math.sign(-exit.position[0]) * 0.06, exit.position[1], exit.position[2]] as [number, number, number],
  );
  expect(e.x).toBeGreaterThan(0);
  expect(e.x).toBeLessThan(vp.width);
  expect(await greenPixels(page, e.x, e.y)).toBeGreaterThanOrEqual(3);
  expect(W).toBeGreaterThan(0);
});
