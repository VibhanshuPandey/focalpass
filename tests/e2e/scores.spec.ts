import { expect, test, type Page } from "@playwright/test";
import scores from "../../src/venue/scores/grand-cinema.json";
import { cameraSettled, openCinema } from "./helpers";

type Seat = { score: number; rankInCategory: number; rankInVenue: number; category: string; flags: string[] };
const seats = scores.seats as Record<string, Seat>;
const bestGold = Object.entries(seats).filter(([, s]) => s.category === "gold" && s.rankInCategory === 1).map(([id]) => id);

declare global {
  interface Window {
    __focalpassScores?: { set(on: boolean): void };
  }
}

async function openGrid(page: Page, tab: string) {
  await page.getByRole("group", { name: "View mode" }).getByRole("button", { name: "Seats" }).click();
  await page.getByRole("tab", { name: tab }).click();
  return page.getByTestId("seat-grid");
}

const label = (id: string) => {
  const [, row, n] = id.split("-");
  return new RegExp(`Row ${row} Seat ${n}\\b`);
};

test("the best Gold seats carry a star and say so; every seat gives its view score", async ({ page }) => {
  await openCinema(page);
  expect(bestGold.length).toBeGreaterThan(0);
  const grid = await openGrid(page, "Stalls Centre");
  for (const id of bestGold) {
    const b = grid.getByRole("button", { name: label(id) });
    await expect(b).toHaveAccessibleName(new RegExp(`view score ${seats[id].score}, best view in Gold`));
    await expect(b.getByTestId("best-star")).toBeVisible();
  }
  // one star per best seat of any category in this block (Stalls Centre = seats 6-17)
  const inCentre = (id: string) => id.startsWith("stalls-") && Number(id.split("-")[2]) >= 6 && Number(id.split("-")[2]) <= 17;
  const starred = Object.entries(seats).filter(([id, s]) => s.rankInCategory === 1 && inCentre(id));
  await expect(grid.getByTestId("best-star")).toHaveCount(starred.length);
  await expect(grid.getByRole("button", { name: /Row F Seat 9\b/ })).toHaveAccessibleName(new RegExp(`view score ${seats["stalls-F-9"].score}`));
});

test("Best views dims every seat outside the top 10% of its category; starred seats stay lit", async ({ page }) => {
  await openCinema(page);
  const grid = await openGrid(page, "Stalls Centre");
  const chip = page.getByRole("button", { name: "Best views" });
  await expect(chip).toHaveAttribute("aria-pressed", "false");
  await chip.click();
  await expect(chip).toHaveAttribute("aria-pressed", "true");
  const count = (c: string) => Object.values(seats).filter((s) => s.category === c).length;
  const ids = Object.keys(seats).filter((id) => id.startsWith("stalls-") && Number(id.split("-")[2]) >= 6 && Number(id.split("-")[2]) <= 17);
  const lit = ids.filter((id) => seats[id].rankInCategory <= Math.ceil(count(seats[id].category) * 0.1));
  expect(lit.some((id) => seats[id].category === "silver")).toBe(true);
  for (const id of [...lit, ...ids.slice(0, 30)]) {
    const dim = lit.includes(id) ? "false" : "true";
    await expect(grid.getByRole("button", { name: label(id) })).toHaveAttribute("data-dim", dim);
  }
});

test("F9's view bar gives its score and says it is very close to the screen", async ({ page }) => {
  await openCinema(page);
  await page.evaluate(() => window.__focalpass!.selectSeat("stalls-F-9"));
  await cameraSettled(page);
  const bar = page.getByTestId("view-score");
  await expect(bar).toContainText(`View score ${seats["stalls-F-9"].score}`);
  await expect(bar).toContainText("Very close to the screen");
});

test("without a scores file nothing about scores is shown", async ({ page }) => {
  await openCinema(page);
  await page.evaluate(() => window.__focalpassScores!.set(false));
  const grid = await openGrid(page, "Stalls Centre");
  await expect(grid.getByTestId("best-star")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Best views" })).toHaveCount(0);
  await expect(grid.getByRole("button", { name: /view score/ })).toHaveCount(0);
  await page.getByRole("group", { name: "View mode" }).getByRole("button", { name: "3D" }).click();
  await page.evaluate(() => window.__focalpass!.selectSeat("stalls-F-9"));
  await expect(page.getByTestId("view-bar")).toContainText("Row F · Seat 9");
  await expect(page.getByTestId("view-score")).toHaveCount(0);
  await expect(page.locator("body")).not.toContainText(/View score/);
});

test("Best views on a block with no top seats jumps to the block that has them", async ({ page }) => {
  await openCinema(page);
  await openGrid(page, "Stalls Right");
  await page.getByRole("button", { name: "Best views" }).click();
  await expect(page.getByRole("tab", { name: "Stalls Centre" })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByTestId("seat-grid").locator('[data-dim="false"]').first()).toBeVisible();
  // the tabs holding top seats are marked while Best views is on
  await expect(page.getByRole("tab", { name: /Stalls Centre/ }).getByTestId("tab-best")).toBeVisible();
  await expect(page.getByRole("tab", { name: /Stalls Right/ }).getByTestId("tab-best")).toHaveCount(0);
});

test("the view bar names the block whose tab is open", async ({ page }) => {
  await openCinema(page);
  await openGrid(page, "Stalls Centre");
  await expect(page.getByTestId("view-bar")).toContainText("Stalls Centre");
  await page.getByRole("tab", { name: "Stalls Right" }).click();
  await expect(page.getByTestId("view-bar")).toContainText("Stalls Right");
});
