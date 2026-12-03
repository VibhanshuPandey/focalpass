import { expect, test, type Page } from "@playwright/test";
import cinema from "../../src/venue/venues/grand-cinema.json";
import { parseVenue } from "../../src/venue/schema";
import { portPose } from "../../src/venue/beamRide";

/**
 * The seam (rendered video -> live hall) must never show a dark frame or a jump: the video ends on
 * white, the bloom is already white when the video goes, and the live camera starts at the port.
 */
const port = portPose(parseVenue(cinema)).position;

async function luma(page: Page): Promise<number> {
  const png = await page.screenshot({ scale: "css", type: "png" });
  return page.evaluate(async (b64) => {
    const img = new Image();
    img.src = "data:image/png;base64," + b64;
    await img.decode();
    const c = document.createElement("canvas");
    c.width = 64;
    c.height = 36;
    const x = c.getContext("2d")!;
    x.drawImage(img, 0, 0, 64, 36);
    const d = x.getImageData(0, 0, 64, 36).data;
    let s = 0;
    for (let i = 0; i < d.length; i += 4) s += 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
    return s / (d.length / 4) / 255;
  }, png.toString("base64"));
}

test("no dark flash and no jump at the hand-over", async ({ page }, info) => {
  test.skip(info.project.name === "phone-360", "desktop and 390 cover both video aspects");
  // record every frame: phase, whether the video is showing, and the bloom's opacity
  await page.addInitScript(() => {
    const log: { phase: string; video: boolean; bloom: number; vt: number }[] = [];
    (window as unknown as { __seamLog: typeof log }).__seamLog = log;
    const step = () => {
      const o = window.__focalpassOpening;
      const v = document.querySelector("video") as HTMLVideoElement | null;
      const b = document.querySelector('[data-testid="bloom"]') as HTMLElement | null;
      if (o && v && b) {
        log.push({ phase: o.phase(), video: getComputedStyle(v).visibility !== "hidden", bloom: Number(getComputedStyle(b).opacity), vt: v.currentTime });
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
  const log = await page.evaluate(() => (window as unknown as { __seamLog: { phase: string; video: boolean; bloom: number; vt: number }[] }).__seamLog);
  // every frame after the film where the video is gone and the ride has not started is fully bloomed
  const gap = log.filter((f) => !f.video && (f.phase === "film" || f.phase === "hold"));
  expect(gap.length).toBeGreaterThan(0);
  for (const f of gap) expect(f.bloom).toBe(1);
  // the video was at its (white) end when it went
  const lastFilm = log.filter((f) => f.video && f.phase === "film").at(-1)!;
  expect(lastFilm.vt).toBeGreaterThan(2.9);
  // the live camera starts at the port, where the video's camera ended
  const d = Math.hypot(firstRide[0] - port[0], firstRide[1] - port[1], firstRide[2] - port[2]);
  expect(d).toBeLessThan(0.3);
});
