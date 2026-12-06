import { expect, test } from "@playwright/test";
import { openCinema } from "./helpers";

test("the full cinema's top level has a Back to the home page, in 3D and in the seat grid", async ({ page }) => {
  await openCinema(page);
  const back = page.getByTestId("view-bar").getByRole("link", { name: "Back" });
  await expect(back).toBeVisible();
  await expect(back).toHaveAttribute("href", "/");
  await page.getByRole("button", { name: "Seats" }).click();
  await expect(back).toBeVisible();
  // inside a block or a seat, Back still walks out one level (a button, not the home link)
  await page.evaluate(() => window.__focalpass!.selectSection("stalls-1"));
  await expect(page.getByTestId("view-bar").getByRole("link", { name: "Back" })).toHaveCount(0);
  await expect(page.getByTestId("view-bar").getByRole("button", { name: "Back" })).toBeVisible();
});

test("the home page's overview has no Back (it is the top of the page)", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("focalpass.opening.seen", "1"));
  await page.goto("/");
  await page.waitForFunction(() => window.__focalpass?.ready === true, null, { timeout: 30_000 });
  await page.waitForFunction(() => (window as unknown as { __focalpassOpening?: { phase(): string } }).__focalpassOpening?.phase() === "done");
  await expect(page.getByTestId("view-bar").getByRole("link", { name: "Back" })).toHaveCount(0);
});
