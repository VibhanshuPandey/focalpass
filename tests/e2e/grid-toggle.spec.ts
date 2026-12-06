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
