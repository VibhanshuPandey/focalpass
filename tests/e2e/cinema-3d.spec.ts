import { expect, test } from "@playwright/test";
import { cameraGap, openCinema, cameraSettled } from "./helpers";

test.beforeEach(({}, info) => {
  test.skip(info.project.name !== "desktop", "desktop 3D behaviour");
});

test("cinema renders with one seat mesh per tier and no console errors", async ({ page }) => {
  const errors = await openCinema(page);
  await expect(page.getByTestId("venue-canvas").locator("canvas")).toBeVisible();
  expect(await page.evaluate(() => window.__focalpass!.seatMeshes())).toBe(2);
  expect(errors).toEqual([]);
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
  await expect(back).toBeDisabled();
});

test("clicking a section then a seat with the mouse works", async ({ page }) => {
  await openCinema(page);
  await cameraSettled(page);
  const at = () => page.evaluate(() => window.__focalpass!.seatScreen("stalls-F-11"));
  let p = await at();
  await page.mouse.click(p.x, p.y);
  await expect.poll(() => page.evaluate(() => window.__focalpass!.view().mode)).toBe("section");
  await cameraSettled(page);
  p = await at();
  await page.mouse.click(p.x, p.y);
  await expect.poll(() => page.evaluate(() => window.__focalpass!.view().seatId)).toBe("stalls-F-11");
});
