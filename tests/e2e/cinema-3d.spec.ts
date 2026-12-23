import { expect, test } from "@playwright/test";
import { cameraGap, openCinema, cameraSettled } from "./helpers";

test.beforeEach(({}, info) => {
  test.skip(info.project.name !== "desktop", "desktop 3D behaviour");
});

test("cinema renders with one seat mesh per tier and no console errors", async ({ page }) => {
  const errors = await openCinema(page);
  await expect(page.getByTestId("venue-canvas").locator("canvas")).toBeVisible();
  expect(await page.evaluate(() => window.__focalpass!.seatMeshes())).toBeGreaterThan(0);
  expect(errors).toEqual([]);
});

test("with a mouse the top bar says click, not tap", async ({ page }) => {
  await openCinema(page);
  const bar = page.getByTestId("view-bar");
  await expect(bar).toContainText("Click a block of seats");
  await page.evaluate(() => window.__focalpass!.selectSection("stalls-1"));
  await expect(bar).toContainText("Click a seat to see its view");
});

test("selecting a seat flies the camera to its eye-level view", async ({ page }) => {
  await openCinema(page);
  await page.evaluate(() => window.__focalpass!.selectSeat("stalls-F-7"));
  await expect(page.getByTestId("view-bar")).toContainText("Row F · Seat 7");
  await expect.poll(async () => (await cameraGap(page, "stalls-F-7")).pos, { timeout: 5_000 }).toBeLessThan(0.05);
  await cameraSettled(page);
  expect((await cameraGap(page, "stalls-F-7")).dir).toBeLessThan(0.02);
  expect(await page.evaluate(() => window.__focalpass!.camera().fov)).toBeCloseTo(70, 0);
});

test("picking another seat mid-flight ends at the new seat", async ({ page }) => {
  await openCinema(page);
  await page.evaluate(() => window.__focalpass!.selectSeat("stalls-F-7"));
  await page.waitForTimeout(300);
  await page.evaluate(() => window.__focalpass!.selectSeat("stalls-A-1"));
  await expect.poll(async () => (await cameraGap(page, "stalls-A-1")).pos, { timeout: 5_000 }).toBeLessThan(0.05);
  await expect(page.getByTestId("view-bar")).toContainText("Row A · Seat 1");
});

test("reduced motion jumps straight to the seat", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openCinema(page);
  await page.evaluate(() => window.__focalpass!.selectSeat("stalls-F-7"));
  await page.waitForTimeout(150);
  expect((await cameraGap(page, "stalls-F-7")).pos).toBeLessThan(0.05);
});

test("Back goes seat -> section -> overview", async ({ page }) => {
  await openCinema(page);
  await page.evaluate(() => window.__focalpass!.selectSeat("stalls-F-7"));
  const back = page.getByRole("button", { name: "Back" });
  await back.click();
  expect(await page.evaluate(() => window.__focalpass!.view().mode)).toBe("section");
  await back.click();
  expect(await page.evaluate(() => window.__focalpass!.view().mode)).toBe("overview");
  // the top of the full cinema: Back now leaves for the home page (owner 2026-12-06)
  await expect(page.getByTestId("view-bar").getByRole("link", { name: "Back" })).toHaveAttribute("href", "/");
});

test("clicking a section then a seat with the mouse works", async ({ page }) => {
  await openCinema(page);
  await cameraSettled(page);
  // click only once a raycast at that pixel really finds F-11 (the kit can still be swapping LODs under load)
  const at = async () => {
    let p = { x: 0, y: 0 };
    await expect
      .poll(async () => {
        p = await page.evaluate(() => window.__focalpass!.seatScreen("stalls-F-11"));
        return (await page.evaluate(({ x, y }) => window.__focalpass!.hitAt(x, y), p))?.seatId;
      }, { timeout: 20_000 })
      .toBe("stalls-F-11");
    return p;
  };
  let p = await at();
  await page.mouse.click(p.x, p.y);
  await expect.poll(() => page.evaluate(() => window.__focalpass!.view().mode)).toBe("section");
  await cameraSettled(page);
  p = await at();
  await page.mouse.click(p.x, p.y);
  await expect.poll(() => page.evaluate(() => window.__focalpass!.view().seatId)).toBe("stalls-F-11");
});

test("Back during a fly-in settles on the section view", async ({ page }) => {
  await openCinema(page);
  await page.evaluate(() => window.__focalpass!.selectSeat("stalls-F-7"));
  await page.waitForTimeout(300);
  await page.evaluate(() => window.__focalpass!.back());
  await cameraSettled(page);
  const gap = await page.evaluate(() => {
    const h = window.__focalpass!;
    const c = h.camera().position;
    const p = h.sectionPose("stalls-1").position;
    return Math.hypot(c[0] - p[0], c[1] - p[1], c[2] - p[2]);
  });
  expect(gap).toBeLessThan(0.05);
  expect(await page.evaluate(() => window.__focalpass!.view().mode)).toBe("section");
});

test("dragging to look around and releasing over a seat does not change seat", async ({ page }) => {
  await openCinema(page);
  await page.evaluate(() => window.__focalpass!.selectSeat("stalls-F-7"));
  await cameraSettled(page);
  const front = await page.evaluate(() => window.__focalpass!.seatScreen("stalls-E-8"));
  await page.mouse.move(720, 200);
  await page.mouse.down();
  await page.mouse.move(front.x, front.y, { steps: 12 });
  await page.mouse.up();
  await page.waitForTimeout(400);
  expect(await page.evaluate(() => window.__focalpass!.view().seatId)).toBe("stalls-F-7");
});

test("orbit-dragging across seats in overview does not open a section", async ({ page }) => {
  await openCinema(page);
  const a = await page.evaluate(() => window.__focalpass!.seatScreen("stalls-F-3"));
  const b = await page.evaluate(() => window.__focalpass!.seatScreen("stalls-F-20"));
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps: 12 });
  await page.mouse.up();
  await page.waitForTimeout(400);
  expect(await page.evaluate(() => window.__focalpass!.view().mode)).toBe("overview");
});

test("a small height change (phone URL bar) keeps where you are looking in seat view", async ({ page }) => {
  await openCinema(page);
  await page.evaluate(() => window.__focalpass!.selectSeat("stalls-F-7"));
  await cameraSettled(page);
  // look around: drag sideways in empty space above the seats
  await page.mouse.move(500, 150);
  await page.mouse.down();
  await page.mouse.move(800, 150, { steps: 10 });
  await page.mouse.up();
  await cameraSettled(page);
  const before = await page.evaluate(() => window.__focalpass!.camera().direction);
  await page.setViewportSize({ width: 1440, height: 840 });
  await page.waitForTimeout(300);
  await cameraSettled(page);
  const after = await page.evaluate(() => window.__focalpass!.camera().direction);
  expect(Math.hypot(before[0] - after[0], before[1] - after[1], before[2] - after[2])).toBeLessThan(0.01);
});
