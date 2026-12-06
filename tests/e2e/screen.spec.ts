import { expect, test, type Page } from "@playwright/test";
import cinema from "../../src/venue/venues/grand-cinema.json";
import { parseVenue } from "../../src/venue/schema";
import { cameraSettled, meanLuminance, openCinema } from "./helpers";

test.beforeEach(({}, info) => {
  test.skip(info.project.name !== "desktop", "masking is the same on every size; screenshots cover phones");
});

const { screen } = parseVenue(cinema);
/** A point on the curved screen: s = arc position from the centre (m, + = audience right), y above the floor. */
const onScreen = (s: number, y: number): [number, number, number] => {
  const t = s / screen.curveRadius;
  return [screen.curveRadius * Math.sin(t), y, screen.curveRadius - screen.curveRadius * Math.cos(t) - 0.02];
};
const TOP_BAND = onScreen(0, screen.elevation + screen.height - 0.07);
const LEFT_EDGE = onScreen(-(screen.width / 2 - 0.6), screen.elevation + screen.height * 0.75);
const SKY = onScreen(0.8, screen.elevation + screen.height * 0.8);

async function lumAt(page: Page, p: [number, number, number]) {
  const c = await page.evaluate((w) => window.__focalpass!.worldScreen(w), p);
  return meanLuminance(page, { x: c.x - 2, y: c.y - 2, width: 4, height: 4 });
}

async function setFormat(page: Page, f: "scope" | "flat") {
  await page.evaluate((x) => window.__focalpass!.setFormat(x), f);
  await expect.poll(() => page.evaluate(() => window.__focalpass!.format()), { timeout: 5_000 }).toEqual({ format: f, settled: true });
  await page.waitForTimeout(150);
}

async function seatF9(page: Page) {
  await openCinema(page);
  await expect.poll(() => page.evaluate(() => window.__focalpass!.hallInstances()), { timeout: 30_000 }).not.toBeNull();
  await page.evaluate(() => window.__focalpass!.selectSeat("stalls-F-9"));
  await cameraSettled(page);
  await page.evaluate(() => window.__focalpass!.setLighting("film"));
  await expect.poll(() => page.evaluate(() => window.__focalpass!.lighting()?.settled)).toBe(true);
}

test("Scope: thin dark border at the top, picture across the full width", async ({ page }) => {
  await seatF9(page);
  await setFormat(page, "scope");
  expect(await lumAt(page, TOP_BAND)).toBeLessThan(0.1);
  expect(await lumAt(page, SKY)).toBeGreaterThan(0.2);
  expect(await lumAt(page, LEFT_EDGE)).toBeGreaterThan(0.2);
});

test("Flat: the sides close in, the picture fills the height", async ({ page }) => {
  await seatF9(page);
  await setFormat(page, "flat");
  expect(await lumAt(page, LEFT_EDGE)).toBeLessThan(0.1);
  expect(await lumAt(page, TOP_BAND)).toBeGreaterThan(0.2);
  expect(await lumAt(page, SKY)).toBeGreaterThan(0.2);
});

test("the picture is not mirrored (its warm, brighter sky is on the audience's right)", async ({ page }) => {
  await seatF9(page);
  await setFormat(page, "scope");
  const y = screen.elevation + screen.height * 0.85;
  const left = await lumAt(page, onScreen(-6, y));
  const right = await lumAt(page, onScreen(6, y));
  expect(right).toBeGreaterThan(left + 0.02);
});

test("rapid Scope -> Flat -> Scope ends fully open", async ({ page }) => {
  await seatF9(page);
  await page.evaluate(() => {
    const h = window.__focalpass!;
    h.setFormat("flat");
    h.setFormat("scope");
  });
  await page.waitForTimeout(100);
  await page.evaluate(() => window.__focalpass!.setFormat("flat"));
  await page.waitForTimeout(300);
  await setFormat(page, "scope");
  expect(await lumAt(page, LEFT_EDGE)).toBeGreaterThan(0.2);
  expect(await page.evaluate(() => window.__focalpass!.curtainTravel())).toBeCloseTo(0, 3);
});

test("the screen shows the showcase cards by name: scroll, facts, your turn", async ({ page }) => {
  await openCinema(page);
  for (const p of ["scroll", "facts", "yourturn"] as const) {
    await page.evaluate((x) => (window.__focalpass as unknown as { setPicture(p: string): void }).setPicture(x), p);
    await expect
      .poll(() => page.evaluate(() => (window.__focalpass as unknown as { picture(): { url: string | null } }).picture().url ?? ""), { timeout: 5_000 })
      .toContain(`/pictures/${p}.webp`);
  }
});
