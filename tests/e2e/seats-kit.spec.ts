import { expect, test, type Page } from "@playwright/test";
import cinema from "../../src/venue/venues/grand-cinema.json";
import { parseVenue } from "../../src/venue/schema";
import { layoutVenue } from "../../src/venue/layout";
import { demoOccupancy } from "../../src/state/occupancy";
import { cameraGap, cameraSettled, openCinema } from "./helpers";

test.beforeEach(({}, info) => {
  test.skip(info.project.name !== "desktop", "desktop 3D behaviour");
});

const layout = layoutVenue(parseVenue(cinema));
const occupancy = demoOccupancy(layout);
/** seats drawn from the kit: wheelchair spaces have no seat */
const DRAWN = layout.seats.filter((s) => s.access !== "wheelchair").length;

async function openKit(page: Page) {
  await openCinema(page);
  await expect.poll(() => page.evaluate(() => window.__focalpass!.instancesTotal()), { timeout: 30_000 }).toBe(DRAWN);
}

test("overview draws every seat once from the kit, with no hero seats", async ({ page }) => {
  await openKit(page);
  expect(await page.evaluate(() => window.__focalpass!.heroInstances())).toBe(0);
});

test("selecting K4 makes it and its 3 nearest seats heroes", async ({ page }) => {
  await openKit(page);
  await page.evaluate(() => window.__focalpass!.selectSeat("recliners-K-4"));
  await expect.poll(() => page.evaluate(() => window.__focalpass!.heroInstances()), { timeout: 5_000 }).toBe(4);
});

test("rapid seat changes never drop or double a seat", async ({ page }) => {
  await openKit(page);
  await page.evaluate(() => {
    const h = window.__focalpass!;
    for (const id of ["stalls-A-3", "recliners-K-4", "stalls-F-9", "stalls-A-3"]) h.selectSeat(id);
  });
  for (let i = 0; i < 12; i++) {
    expect(await page.evaluate(() => window.__focalpass!.instancesTotal())).toBe(DRAWN);
    await page.waitForTimeout(120);
  }
  await cameraSettled(page);
  expect(await page.evaluate(() => window.__focalpass!.instancesTotal())).toBe(DRAWN);
  expect(await page.evaluate(() => window.__focalpass!.heroInstances())).toBe(4);
});

test("clicking a recliner's footrest selects that seat; a drag over it does not", async ({ page }) => {
  await openKit(page);
  await page.evaluate(() => window.__focalpass!.selectSection("recliners-0"));
  await cameraSettled(page);
  // look at K4 from in front (screen side), where its footrest faces the camera
  await page.evaluate(() => window.__focalpass!.lookAtSeatFront("recliners-K-4"));
  await page.waitForTimeout(300);
  const p = (await page.evaluate(() => window.__focalpass!.partScreen("recliners-K-4", "_Footrest")))!;
  expect(p).not.toBeNull();
  expect(await page.evaluate(({ x, y }) => window.__focalpass!.hitAt(x, y), p)).toMatchObject({
    seatId: "recliners-K-4",
    part: expect.stringMatching(/Footrest/),
  });

  await page.mouse.move(p.x, p.y);
  await page.mouse.down();
  await page.mouse.move(p.x + 60, p.y + 10, { steps: 6 });
  await page.mouse.up();
  await page.waitForTimeout(200);
  expect((await page.evaluate(() => window.__focalpass!.view())).mode).toBe("section");

  await page.mouse.click(p.x, p.y);
  await expect.poll(() => page.evaluate(() => window.__focalpass!.view().seatId)).toBe("recliners-K-4");
});

test("a sold seat can be previewed and shows as sold in 3D and in the grid", async ({ page }) => {
  const sold = layout.seats.find((s) => s.tierId === "stalls" && occupancy.seats[s.id] === "sold")!;
  await openKit(page);
  await page.evaluate((id) => window.__focalpass!.selectSeat(id), sold.id);
  await expect.poll(() => page.evaluate(() => window.__focalpass!.view().mode)).toBe("seat");
  // the rendered glow stays sold-dark even while previewing it (Review Focus 5)
  await expect.poll(() => page.evaluate((id) => window.__focalpass!.seatStatus(id), sold.id)).toBe("sold");
  await page.getByRole("group", { name: "View mode" }).getByRole("button", { name: "Seats" }).click();
  const btn = page.getByTestId("seat-grid").getByRole("button", { name: new RegExp(`Row ${sold.row} Seat ${sold.number}\\b`) });
  await expect(btn).toHaveAttribute("data-status", "sold");
  // the view bar says it is sold, not only the colour
  await expect(page.getByTestId("view-bar")).toContainText("Sold, preview only");
});

test("an available seat in seat view glows the selected accent", async ({ page }) => {
  const free = layout.seats.find((s) => s.tierId === "stalls" && s.access !== "wheelchair" && occupancy.seats[s.id] === "available")!;
  await openKit(page);
  await page.evaluate((id) => window.__focalpass!.selectSeat(id), free.id);
  await expect.poll(() => page.evaluate((id) => window.__focalpass!.seatStatus(id), free.id)).toBe("selected");
});

test("reclining K4 tips its back and lowers the eye within 1.5 s", async ({ page }) => {
  await openKit(page);
  await page.evaluate(() => window.__focalpass!.selectSeat("recliners-K-4"));
  await cameraSettled(page);
  expect(await page.evaluate(() => window.__focalpass!.backDeg("recliners-K-4"))).toBeCloseTo(0, 1);
  await page.evaluate(() => window.__focalpass!.setRecline(1));
  await expect.poll(() => page.evaluate(() => window.__focalpass!.backDeg("recliners-K-4")), { timeout: 1_500, intervals: [100] }).toBeLessThan(-49.5);
  const want = await page.evaluate(() => window.__focalpass!.seatPose("recliners-K-4").position);
  const seat = layout.seats.find((s) => s.id === "recliners-K-4")!;
  expect(want[1]).toBeCloseTo(seat.position[1] + 0.95, 3);
  await expect.poll(async () => (await cameraGap(page, "recliners-K-4")).pos, { timeout: 1_500, intervals: [100] }).toBeLessThan(0.05);
});
