import { expect, test, type Page } from "@playwright/test";
import cinema from "../../src/venue/venues/grand-cinema.json";
import { parseVenue } from "../../src/venue/schema";
import { portPose } from "../../src/venue/beamRide";

/**
 * The seam (rendered video -> live hall, spec 2026-12-04 v3): normally a short crossfade while both show
 * the same moving shot (never white); if the live scene is late, the old white bloom holds instead.
 */
const port = portPose(parseVenue(cinema)).position;

/** Mean luma of the screen, or of its middle band (y 30-70 %, never under the letterbox bars). */
async function luma(page: Page, middle = false): Promise<number> {
  const png = await page.screenshot({ scale: "css", type: "png" });
  return page.evaluate(async ([b64, mid]) => {
    const img = new Image();
    img.src = "data:image/png;base64," + b64;
    await img.decode();
    const c = document.createElement("canvas");
    c.width = 64;
    c.height = 36;
    const x = c.getContext("2d")!;
    x.drawImage(img, 0, 0, 64, 36);
    const d = mid ? x.getImageData(0, 11, 64, 14).data : x.getImageData(0, 0, 64, 36).data;
    let s = 0;
    for (let i = 0; i < d.length; i += 4) s += 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
    return s / (d.length / 4) / 255;
  }, [png.toString("base64"), middle] as const);
}

test("a late scene: the bloom covers the hold, then the ride starts at the port", async ({ page }, info) => {
  test.skip(info.project.name === "phone-360", "desktop and 390 cover both video aspects");
  // record every frame: phase, whether the video is showing, and the bloom's opacity
  await page.addInitScript(() => {
    const log: { phase: string; video: boolean; bloom: number; vt: number; bar: number }[] = [];
    (window as unknown as { __seamLog: typeof log }).__seamLog = log;
    const step = () => {
      const o = window.__focalpassOpening;
      const v = document.querySelector("video") as HTMLVideoElement | null;
      const b = document.querySelector('[data-testid="bloom"]') as HTMLElement | null;
      if (o && v && b) {
        const bt = document.querySelector('[data-testid="bars-top"]') as HTMLElement | null;
        log.push({ phase: o.phase(), video: getComputedStyle(v).visibility !== "hidden", bloom: Number(getComputedStyle(b).opacity), vt: v.currentTime, bar: bt ? bt.getBoundingClientRect().height : -1 });
      }
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
    // hold the seam so a screenshot can see it
    window.__focalpassOpeningTest = { delayReadyMs: 60_000 };
  });
  await page.goto("/");
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  const start = page.getByRole("button", { name: "Start the show" });
  await expect(start).toBeEnabled({ timeout: 30_000 });
  await start.click();
  await expect.poll(() => page.evaluate(() => window.__focalpassOpening!.phase()), { timeout: 6_000, intervals: [50] }).toBe("hold");
  // during the hold the whole screen is the white bloom
  expect(await luma(page)).toBeGreaterThan(0.9);
  await expect.poll(() => page.evaluate(() => window.__focalpassOpening!.phase()), { timeout: 3_000, intervals: [16] }).toBe("ride");
  const firstRide = await page.evaluate(() => window.__focalpass!.camera().position);
  await page.waitForTimeout(400);
  const log = await page.evaluate(() => (window as unknown as { __seamLog: { phase: string; video: boolean; bloom: number; vt: number; bar: number }[] }).__seamLog);
  // once held, the bars are open and stay open into the ride (no snap back over the fading bloom)
  const firstHold = log.findIndex((f) => f.phase === "hold");
  for (const f of log.slice(firstHold)) expect(f.bar).toBeLessThan(0.5);
  // every frame after the film where the video is gone and the ride has not started is fully bloomed
  const gap = log.filter((f) => !f.video && (f.phase === "film" || f.phase === "hold"));
  expect(gap.length).toBeGreaterThan(0);
  for (const f of gap) expect(f.bloom).toBe(1);
  // the video was at the seam when it went
  const lastFilm = log.filter((f) => f.video && f.phase === "film").at(-1)!;
  expect(lastFilm.vt).toBeGreaterThan(3.8); // the video clock trails the story clock by about a frame
  // the live camera starts at the port, where the video's camera ended
  const d = Math.hypot(firstRide[0] - port[0], firstRide[1] - port[1], firstRide[2] - port[2]);
  expect(d).toBeLessThan(0.3);
});

type CrossLog = { phase: string; t: number; bloom: number; vop: number; vis: boolean };

test("hand-over is a crossfade, never white", async ({ page }, info) => {
  test.skip(info.project.name === "phone-360", "desktop and 390 cover both video aspects");
  await page.addInitScript(() => {
    const log: { phase: string; t: number; bloom: number; vop: number; vis: boolean }[] = [];
    (window as unknown as { __crossLog: typeof log }).__crossLog = log;
    const step = () => {
      const o = window.__focalpassOpening;
      const v = document.querySelector("video") as HTMLVideoElement | null;
      const b = document.querySelector('[data-testid="bloom"]') as HTMLElement | null;
      if (o && v && b) {
        const cs = getComputedStyle(v);
        const phase = o.phase();
        const w = window as unknown as { __rideStartPos?: number[]; __rideStartVt?: number };
        if (phase === "ride" && !w.__rideStartPos) w.__rideStartPos = window.__focalpass!.camera().position;
        if (phase === "ride" && w.__rideStartVt === undefined) (w as unknown as { __rideStartVt: number }).__rideStartVt = v.currentTime;
        log.push({ phase, t: performance.now(), bloom: Number(getComputedStyle(b).opacity), vop: Number(cs.opacity), vis: cs.visibility !== "hidden" });
      }
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  });
  await page.goto("/");
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  const start = page.getByRole("button", { name: "Start the show" });
  await expect(start).toBeEnabled({ timeout: 30_000 });
  await page.waitForFunction(() => window.__focalpass?.ready === true, undefined, { timeout: 30_000 });
  await start.click();
  await expect.poll(() => page.evaluate(() => window.__focalpassOpening!.phase()), { timeout: 8_000, intervals: [16] }).toBe("ride");
  await page.waitForTimeout(700);
  // the camera on the first frame the page reports "ride" (read in the page: the camera is already moving)
  const firstRide = await page.evaluate(() => (window as unknown as { __rideStartPos: number[] }).__rideStartPos);
  const log = await page.evaluate(() => (window as unknown as { __crossLog: CrossLog[] }).__crossLog);
  expect(log.some((f) => f.phase === "hold")).toBe(false);
  for (const f of log) expect(f.bloom).toBe(0);
  const rideAt = log.find((f) => f.phase === "ride")!.t;
  // the video is still showing as the ride starts, then fades out over the overlap
  const atStart = log.filter((f) => f.phase === "ride" && f.t - rideAt < 50);
  expect(atStart.some((f) => f.vis && f.vop > 0.6)).toBe(true);
  const gone = log.find((f) => f.phase === "ride" && (!f.vis || f.vop === 0))!;
  expect(gone).toBeTruthy();
  expect((gone.t - rideAt) / 1000).toBeGreaterThan(0.2);
  expect((gone.t - rideAt) / 1000).toBeLessThan(0.5);
  const d = Math.hypot(firstRide[0] - port[0], firstRide[1] - port[1], firstRide[2] - port[2]);
  expect(d).toBeLessThan(0.1); // one rendered frame at the ride's 1 m/s start speed
  // the film is put back on the story clock at the seam, so the crossfade blends matching frames
  const vt = await page.evaluate(() => (window as unknown as { __rideStartVt: number }).__rideStartVt);
  expect(Math.abs(vt - 4.0)).toBeLessThan(0.1);
});

test("seam luma matches", async ({ page }, info) => {
  test.skip(info.project.name === "phone-360", "desktop and 390 cover both video aspects");
  await page.goto("/");
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  const start = page.getByRole("button", { name: "Start the show" });
  await expect(start).toBeEnabled({ timeout: 30_000 });
  await page.waitForFunction(() => window.__focalpass?.ready === true, undefined, { timeout: 30_000 });
  await start.click();
  await page.waitForFunction(() => (window.__focalpassOpening?.t() ?? 0) >= 3.95, undefined, { polling: 16, timeout: 8_000 });
  const film = await luma(page, true);
  await page.waitForFunction(() => (window.__focalpassOpening?.t() ?? 0) >= 4.15, undefined, { polling: 16, timeout: 3_000 });
  const cross = await luma(page, true);
  console.log(`seam luma ${info.project.name}: film ${film.toFixed(3)} cross ${cross.toFixed(3)}`);
  expect(Math.abs(cross - film)).toBeLessThan(Math.max(0.03, 0.3 * film));
});
