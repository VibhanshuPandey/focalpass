import { expect, test } from "@playwright/test";
import { openCinema, cameraSettled } from "./helpers";

test.beforeEach(({}, info) => {
  test.skip(!info.project.name.startsWith("phone"), "phone layout");
});

test("3D / Seats toggle is visible and the grid has 44 px seats", async ({ page }) => {
  await openCinema(page);
  const toggle = page.getByRole("group", { name: "View mode" });
  await expect(toggle).toBeVisible();
  await toggle.getByRole("button", { name: "Seats" }).tap();
  const seats = page.getByTestId("seat-grid").getByRole("button", { name: /Row [A-Z] Seat \d+/ });
  await expect(seats.first()).toBeVisible();
  const n = await seats.count();
  expect(n).toBeGreaterThan(0);
  for (let i = 0; i < n; i++) {
    const b = (await seats.nth(i).boundingBox())!;
    expect(b.width).toBeGreaterThanOrEqual(44);
    expect(b.height).toBeGreaterThanOrEqual(44);
  }
});

test("tapping a grid seat opens its 3D seat view", async ({ page }) => {
  await openCinema(page);
  await page.getByRole("button", { name: "Seats" }).tap();
  await page.getByRole("tab", { name: "Stalls Left" }).tap();
  await page.getByRole("button", { name: "Gold Row F Seat 5" }).tap();
  await expect(page.getByTestId("view-bar")).toContainText("Row F · Seat 5");
  await expect(page.getByTestId("venue-canvas")).toBeVisible();
  expect(await page.evaluate(() => window.__focalpass!.view().seatId)).toBe("stalls-F-5");
});

test("a vertical swipe on the 3D view in overview scrolls the page", async ({ page }) => {
  await openCinema(page);
  const box = (await page.getByTestId("venue-canvas").boundingBox())!;
  const x = box.x + box.width / 2;
  const y0 = box.y + box.height * 0.8;
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y: y0 }] });
  for (let i = 1; i <= 10; i++) {
    await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y: y0 - 22 * i }] });
    await page.waitForTimeout(16);
  }
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(50);
});

test("rotating the phone keeps the seat and resizes the canvas", async ({ page }) => {
  await openCinema(page);
  await page.evaluate(() => window.__focalpass!.selectSeat("stalls-F-7"));
  const vp = page.viewportSize()!;
  await page.setViewportSize({ width: vp.height, height: vp.width });
  await page.waitForTimeout(800);
  expect(await page.evaluate(() => window.__focalpass!.view().seatId)).toBe("stalls-F-7");
  const canvas = (await page.getByTestId("venue-canvas").locator("canvas").boundingBox())!;
  expect(Math.abs(canvas.width - vp.height)).toBeLessThan(2);
  await expect(page.getByTestId("view-bar")).toContainText("Row F · Seat 7");
});

test("no horizontal overflow", async ({ page }) => {
  await openCinema(page);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.getByRole("button", { name: "Seats" }).tap();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test("without WebGL the seat grid shows with a note", async ({ page }) => {
  await page.addInitScript(() => {
    const orig = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...rest: unknown[]) {
      if (type.startsWith("webgl")) return null;
      return (orig as (...a: unknown[]) => unknown).call(this, type, ...rest);
    } as typeof orig;
  });
  await page.goto("/cinema");
  await expect(page.getByText("3D view is not available on this device")).toBeVisible();
  await expect(page.getByTestId("seat-grid")).toBeVisible();
  await page.getByRole("tab", { name: "Stalls Centre" }).tap();
  await page.getByRole("button", { name: "Gold Row F Seat 7" }).tap();
  await expect(page.getByTestId("view-bar")).toContainText("Row F · Seat 7");
});

test("tapping seats in 3D still selects a section, then a seat", async ({ page }) => {
  await openCinema(page);
  await cameraSettled(page);
  const at = () => page.evaluate(() => window.__focalpass!.seatScreen("stalls-F-11"));
  let p = await at();
  await page.touchscreen.tap(p.x, p.y);
  await expect.poll(() => page.evaluate(() => window.__focalpass!.view().mode)).toBe("section");
  await cameraSettled(page);
  p = await at();
  await page.touchscreen.tap(p.x, p.y);
  await expect.poll(() => page.evaluate(() => window.__focalpass!.view().seatId)).toBe("stalls-F-11");
});

test("if 3D fails after the WebGL check, the grid shows instead of a blank page", async ({ page }) => {
  await page.addInitScript(() => {
    let webglCalls = 0;
    const orig = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...rest: unknown[]) {
      if (type.startsWith("webgl") && ++webglCalls > 1) return null;
      return (orig as (...a: unknown[]) => unknown).call(this, type, ...rest);
    } as typeof orig;
  });
  await page.goto("/cinema");
  await expect(page.getByText("3D view is not available on this device")).toBeVisible();
  await expect(page.getByTestId("seat-grid")).toBeVisible();
});

test("on a touch screen the top bar says tap", async ({ page }) => {
  await openCinema(page);
  await expect(page.getByTestId("view-bar")).toContainText("Tap a block of seats");
});

test("without 3D the top bar does not tell you to drag or tap blocks", async ({ page }) => {
  await page.addInitScript(() => {
    const orig = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...rest: unknown[]) {
      if (type.startsWith("webgl")) return null;
      return (orig as (...a: unknown[]) => unknown).call(this, type, ...rest);
    } as typeof orig;
  });
  await page.goto("/cinema");
  const bar = page.getByTestId("view-bar");
  await expect(bar).not.toContainText("Tap a block");
  await page.getByRole("tab", { name: "Stalls Centre" }).tap();
  await page.getByRole("button", { name: "Gold Row F Seat 7" }).tap();
  await expect(bar).toContainText("Row F · Seat 7");
  await expect(bar).not.toContainText("drag");
});
