import { expect, test } from "@playwright/test";
import { openCinema } from "./helpers";

const F9 = "stalls-F-9";

type OpeningHooks = {
  playOpening(delayMs: number): void;
  endOpening(): void;
  script(): { active: boolean; elapsed: number | null };
  setPicture(p: "film" | "title" | "dark"): void;
  picture(): { picture: string; level: number; url: string | null };
};
const gapToSeat = () => {
  const h = window.__focalpass!;
  const want = h.seatPose("stalls-F-9");
  const got = h.camera();
  const dp = Math.hypot(...got.position.map((v, i) => v - want.position[i]) as [number, number, number]);
  const dd = Math.hypot(...got.direction.map((v, i) => v - want.direction[i]) as [number, number, number]);
  return { dp, dd, fov: got.fov };
};

test("the beam ride ends exactly on the seat view and hands over without a fly-in", async ({ page }) => {
  await openCinema(page);
  await page.evaluate(() => (window.__focalpass as unknown as OpeningHooks).playOpening(0));
  const calls: number[] = [];
  for (let i = 0; i < 21; i++) {
    calls.push(await page.evaluate(() => window.__focalpass!.renderInfo().calls));
    await page.waitForTimeout(250);
  }
  expect(Math.max(...calls)).toBeLessThanOrEqual(60);
  await expect.poll(() => page.evaluate(() => (window.__focalpass as unknown as OpeningHooks).script().elapsed ?? 0), { timeout: 10_000 }).toBeGreaterThanOrEqual(5);
  let g = await page.evaluate(gapToSeat);
  expect(g.dp).toBeLessThan(0.01);
  expect(g.dd).toBeLessThan(0.01);
  const flyBefore = await page.evaluate(() => window.__focalpass!.fly()?.startMs ?? null);
  await page.evaluate(() => (window.__focalpass as unknown as OpeningHooks).endOpening());
  await page.waitForTimeout(400);
  expect(await page.evaluate(() => window.__focalpass!.view())).toMatchObject({ mode: "seat", seatId: F9 });
  expect(await page.evaluate(() => window.__focalpass!.fly()?.startMs ?? null)).toBe(flyBefore);
  g = await page.evaluate(gapToSeat);
  expect(g.dp).toBeLessThan(0.01);
  expect(g.fov).toBeCloseTo(70, 0);
});

test("the beam leaves the port for the ride: one extra draw call, gone once the ride lands", async ({ page }) => {
  await openCinema(page);
  // held at the port (script waiting to start): the beam is there at its full faint level
  await page.evaluate(() => (window.__focalpass as unknown as OpeningHooks).playOpening(60_000));
  await page.waitForTimeout(400);
  const held = await page.evaluate(() => window.__focalpass!.portBeam());
  expect(held.meshes).toBe(1);
  expect(held.opacity).toBeGreaterThan(0.05);
  expect(held.opacity).toBeLessThanOrEqual(0.2);
  // same camera, same frame state: the beam costs exactly one draw call, and the total stays inside the cap
  const withBeam = await page.evaluate(() => window.__focalpass!.renderInfo().calls);
  await page.evaluate(() => window.__focalpass!.setPortBeamVisible(false));
  await page.waitForTimeout(300);
  const without = await page.evaluate(() => window.__focalpass!.renderInfo().calls);
  console.log(`draw calls at the ride start (held at the port): ${withBeam} with the hall beam, ${without} without`);
  expect(withBeam - without).toBe(1);
  expect(withBeam).toBeLessThanOrEqual(60);
  await page.evaluate(() => window.__focalpass!.setPortBeamVisible(true));
  await page.evaluate(() => (window.__focalpass as unknown as OpeningHooks).endOpening());
  await page.waitForTimeout(300);
  expect((await page.evaluate(() => window.__focalpass!.portBeam())).meshes).toBe(0);
  // a running ride: seam level while inside the beam, brighter once the camera has dropped out under it, removed as it lands
  await page.evaluate(() => (window.__focalpass as unknown as OpeningHooks).playOpening(0));
  await page.waitForTimeout(250);
  const early = await page.evaluate(() => window.__focalpass!.portBeam());
  expect(early.meshes).toBe(1);
  expect(early.opacity).toBeCloseTo(held.opacity, 2);
  await expect.poll(() => page.evaluate(() => window.__focalpass!.portBeam().opacity), { timeout: 4_000 }).toBeGreaterThan(0.3);
  await expect.poll(() => page.evaluate(() => (window.__focalpass as unknown as OpeningHooks).script().elapsed ?? 0), { timeout: 6_000 }).toBeGreaterThanOrEqual(4.3);
  await page.waitForTimeout(200);
  expect(await page.evaluate(() => window.__focalpass!.portBeam())).toEqual({ meshes: 0, opacity: 0 });
  // later calls stay inside the cap with no beam
  expect(await page.evaluate(() => window.__focalpass!.renderInfo().calls)).toBeLessThanOrEqual(60);
});

test("ending the ride early cuts straight to the seat", async ({ page }) => {
  await openCinema(page);
  await page.evaluate(() => (window.__focalpass as unknown as OpeningHooks).playOpening(0));
  await page.waitForTimeout(1500);
  await page.evaluate(() => (window.__focalpass as unknown as OpeningHooks).endOpening());
  await page.waitForTimeout(300);
  const g = await page.evaluate(gapToSeat);
  expect(g.dp).toBeLessThan(0.01);
});

test("a delayed script holds the camera at the port", async ({ page }) => {
  await openCinema(page);
  await page.evaluate(() => (window.__focalpass as unknown as OpeningHooks).playOpening(60_000));
  await page.waitForTimeout(500);
  const p = await page.evaluate(() => window.__focalpass!.camera().position);
  expect(p[1]).toBeCloseTo(8.9, 2);
  expect(p[2]).toBeCloseTo(21.15, 2);
  expect(await page.evaluate(() => (window.__focalpass as unknown as OpeningHooks).script())).toMatchObject({ active: true, elapsed: null });
});

test("the screen switches between dark, title and film", async ({ page }) => {
  await openCinema(page);
  await page.evaluate(() => (window.__focalpass as unknown as OpeningHooks).setPicture("dark"));
  await expect.poll(() => page.evaluate(() => (window.__focalpass as unknown as OpeningHooks).picture().level)).toBeLessThan(0.01);
  await page.evaluate(() => (window.__focalpass as unknown as OpeningHooks).setPicture("title"));
  await expect.poll(() => page.evaluate(() => (window.__focalpass as unknown as OpeningHooks).picture())).toMatchObject({ picture: "title", level: 1 });
  await page.evaluate(() => (window.__focalpass as unknown as OpeningHooks).setPicture("film"));
  await expect.poll(() => page.evaluate(() => (window.__focalpass as unknown as OpeningHooks).picture())).toMatchObject({ picture: "film", level: 1 });
  expect(await page.evaluate(() => (window.__focalpass as unknown as OpeningHooks).picture().url)).toContain("screen.webp");
});
