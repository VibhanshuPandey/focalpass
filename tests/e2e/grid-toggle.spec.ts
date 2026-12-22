import { expect, test, type Page } from "@playwright/test";
import { openCinema } from "./helpers";

async function gridClearOfToggle(page: Page) {
  await page.getByRole("button", { name: "Seats" }).click();
  const grid = page.getByTestId("seat-grid");
  await expect(grid).toBeVisible();
  const g = (await grid.boundingBox())!;
  const t = (await page.getByRole("group", { name: "View mode" }).boundingBox())!;
  // the grid's own scroll area ends above the 3D/Seats switch, so no seat can sit under it
  expect(g.y + g.height).toBeLessThanOrEqual(t.y + 0.5);
  // and starts below the top bar, so scrolled seats never slide under its text
  const bar = (await page.getByTestId("view-bar").boundingBox())!;
  expect(g.y).toBeGreaterThanOrEqual(bar.y + bar.height - 0.5);
}

// Real phone (Adreno 619, Chrome 159, 2026-12-22): hiding a live WebGL canvas (display:none or visibility:hidden)
// and showing it again loses the context ~2.3 s later (3 of 3 runs), which dropped the page to the no-3D fallback.
// Covering it did not (4 of 4). So Seats covers the 3D view and never hides it; headless cannot lose a context,
// so this pins the rule instead.
test("Seats covers the 3D canvas instead of hiding it, and 3D comes back to the same canvas", async ({ page }) => {
  await openCinema(page);
  const canvas = page.getByTestId("venue-canvas").locator("canvas");
  await canvas.evaluate((c) => ((c as unknown as { __mark: number }).__mark = 1));
  await page.getByRole("button", { name: "Seats" }).click();
  await expect(page.getByTestId("seat-grid")).toBeVisible();
  expect(await canvas.evaluate((c) => c.checkVisibility({ visibilityProperty: true }))).toBe(true);
  const b = (await canvas.boundingBox())!;
  expect(b.width).toBeGreaterThan(100);
  // nothing of the 3D view shows through: the middle of the stage is not the canvas
  expect(await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.tagName, [b.x + b.width / 2, b.y + b.height / 2])).not.toBe("CANVAS");
  await page.getByRole("button", { name: "3D" }).click();
  expect(await canvas.evaluate((c) => (c as unknown as { __mark?: number }).__mark)).toBe(1);
});

test("cinema: the seat grid never runs under the 3D/Seats switch", async ({ page }) => {
  await openCinema(page);
  await gridClearOfToggle(page);
});

test("home: the seat grid never runs under the 3D/Seats switch", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("focalpass.opening.seen", "1"));
  await page.goto("/");
  await page.waitForFunction(() => window.__focalpass?.ready === true, null, { timeout: 30_000 });
  await gridClearOfToggle(page);
});
