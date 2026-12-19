import { expect, test, type Page } from "@playwright/test";
import { openCinema } from "./helpers";

// the real walls of grand-cinema (width 19.2, height 11, back wall 21.5, screen wall at z 0): the free camera
// never goes beyond them (owner 2026-12-06)
const BOX = { min: [-9.6, 0, 0], max: [9.6, 11, 21.5] };
const TOL = 0.05;

async function expectInside(page: Page, what: string) {
  await page.waitForTimeout(900); // camera-controls damping settles
  const p = (await page.evaluate(() => window.__focalpass!.camera())).position;
  for (let i = 0; i < 3; i++) {
    expect(p[i], `${what}: axis ${i} = ${p[i]}`).toBeGreaterThanOrEqual(BOX.min[i] - TOL);
    expect(p[i], `${what}: axis ${i} = ${p[i]}`).toBeLessThanOrEqual(BOX.max[i] + TOL);
  }
}

async function zoomOutAndOrbit(page: Page) {
  const box = (await page.getByTestId("venue-canvas").boundingBox())!;
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  await page.mouse.move(cx, cy);
  for (let i = 0; i < 20; i++) await page.mouse.wheel(0, 5000);
  await expectInside(page, "zoomed out");
  await page.mouse.down();
  await page.mouse.move(cx - 600, cy - 300, { steps: 20 });
  await page.mouse.up();
  await expectInside(page, "orbited");
  await page.mouse.down();
  await page.mouse.move(cx + 600, cy + 300, { steps: 20 });
  await page.mouse.up();
  await expectInside(page, "orbited back");
}

test.describe("the camera stays inside the theatre", () => {
  test.beforeEach(({}, info) => test.skip(info.project.name !== "desktop", "mouse wheel + drag; phones: the pinch test below"));

  test("overview: zoom out and orbit stop at the walls", async ({ page }) => {
    await openCinema(page);
    await expectInside(page, "overview");
    await zoomOutAndOrbit(page);
  });

  test("section view: zoom out and orbit stop at the walls", async ({ page }) => {
    await openCinema(page);
    await page.evaluate(() => window.__focalpass!.selectSection("stalls-0"));
    await expectInside(page, "section");
    await zoomOutAndOrbit(page);
  });
});

test("phone: a two-finger pinch out stays inside", async ({ page }, info) => {
  test.skip(info.project.name !== "phone-390");
  await openCinema(page);
  const b = (await page.getByTestId("venue-canvas").boundingBox())!;
  const cx = b.x + b.width / 2;
  const cy = b.y + b.height / 2;
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: cx - 60, y: cy, id: 1 }, { x: cx + 60, y: cy, id: 2 }] });
  for (let i = 1; i <= 15; i++)
    await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: cx - 60 + 3 * i, y: cy, id: 1 }, { x: cx + 60 - 3 * i, y: cy, id: 2 }] });
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await expectInside(page, "pinched out");
});
