import { expect, test, type Page } from "@playwright/test";
import { FACTS } from "../../src/showcase/facts";
import { TOUR } from "../../src/showcase/tour";

type Tour = { mode: "free" | "tour"; beat: number | null };
const tour = (page: Page) => page.evaluate(() => (window as unknown as { __focalpassOpening: { tour(): Tour } }).__focalpassOpening.tour());

async function openHome(page: Page) {
  await page.addInitScript(() => localStorage.setItem("focalpass.opening.seen", "1"));
  await page.goto("/");
  await page.waitForFunction(() => window.__focalpass?.ready === true, null, { timeout: 30_000 });
  await page.waitForFunction(() => (window as unknown as { __focalpassOpening?: { phase(): string } }).__focalpassOpening?.phase() === "done");
}

test("three facts, each linked to its source, labelled as other products' results", async ({ page }) => {
  await openHome(page);
  const facts = page.getByTestId("fact");
  await expect(facts).toHaveCount(3);
  for (let i = 0; i < 3; i++) {
    const a = facts.nth(i).getByRole("link");
    await expect(a).toHaveAttribute("href", FACTS[i].url);
    await expect(a).toHaveAttribute("target", "_blank");
    expect(await a.getAttribute("rel")).toContain("noopener");
    await expect(facts.nth(i)).toContainText(FACTS[i].figure);
  }
  await expect(page.getByTestId("why")).toContainText("other view-from-seat products");
});

test("one line on what FocalPass adds", async ({ page }) => {
  await openHome(page);
  await expect(page.getByTestId("why")).toContainText("a score for every seat");
  await expect(page.getByTestId("why")).toContainText("phone");
});

test("Your turn hands the hall back without replaying the tour", async ({ page }, info) => {
  await openHome(page);
  await page.getByTestId("tour-card-" + TOUR[2].id).evaluate((el) => el.scrollIntoView());
  await expect.poll(() => page.evaluate(() => window.__focalpass!.view().seatId), { timeout: 5_000 }).toBe("recliners-L-6");
  await page.waitForTimeout(2600);
  const before = await page.evaluate(() => window.__focalpass!.fly()?.startMs ?? null);
  await page.getByRole("button", { name: "Pick any seat" }).click();
  await expect.poll(() => page.evaluate(() => window.scrollY), { timeout: 5_000 }).toBe(0);
  await expect.poll(() => tour(page)).toEqual({ mode: "free", beat: null });
  expect(await page.evaluate(() => window.__focalpass!.view().seatId)).toBe("recliners-L-6");
  expect(await page.evaluate(() => window.__focalpass!.fly()?.startMs ?? null)).toBe(before);
  if (info.project.name === "desktop") await expect(page.getByTestId("minimap")).toBeVisible();
  // scrolling back down into the cards starts the tour again
  await page.getByTestId("tour-card-" + TOUR[0].id).evaluate((el) => el.scrollIntoView());
  await expect.poll(() => page.evaluate(() => window.__focalpass!.view().seatId), { timeout: 5_000 }).toBe("stalls-F-9");
});

test("keyboard: Your turn is reachable and lands focus on the stage controls", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "keyboard");
  await openHome(page);
  // reach it with Tab from the last source link, as a keyboard visitor would
  const last = page.getByTestId("fact").nth(2).getByRole("link");
  await last.scrollIntoViewIfNeeded();
  await last.focus();
  let found = false;
  for (let i = 0; i < 4 && !found; i++) {
    await page.keyboard.press("Tab");
    found = await page.evaluate(() => document.activeElement?.textContent === "Pick any seat");
  }
  expect(found).toBe(true);
  await page.keyboard.press("Enter");
  await expect.poll(() => page.evaluate(() => window.scrollY), { timeout: 5_000 }).toBe(0);
  await expect.poll(() => page.evaluate(() => !!document.activeElement?.closest('[data-testid="view-bar"]'))).toBe(true);
});

test("signature links to the owner's site", async ({ page }) => {
  await openHome(page);
  await expect(page.getByTestId("signature")).toContainText("Built by Vibhanshu Pandey");
  await expect(page.getByRole("link", { name: "vibhanshupandey.com" })).toHaveAttribute("href", "https://vibhanshupandey.com");
  await expect(page.getByRole("link", { name: "Open the full cinema" })).toHaveAttribute("href", "/cinema");
});

test("no how-it-was-built, no form, no venue notes", async ({ page }) => {
  await openHome(page);
  await expect(page.locator("form")).toHaveCount(0);
  const text = (await page.locator("main").innerText()).toLowerCase();
  for (const w of ["blender", "inspector", "built with", "three.js"]) expect(text).not.toContain(w);
});

test("the 3D view stops drawing once the hall has scrolled away", async ({ page }) => {
  await openHome(page);
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await page.waitForTimeout(600);
  const a = await page.evaluate(() => window.__focalpass!.frame());
  await page.waitForTimeout(600);
  expect(await page.evaluate(() => window.__focalpass!.frame())).toBe(a);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(300);
  const b = await page.evaluate(() => window.__focalpass!.frame());
  await page.waitForTimeout(500);
  expect(await page.evaluate(() => window.__focalpass!.frame())).toBeGreaterThan(b);
});

test("no WebGL: each card shows its seat still", async ({ page }) => {
  await page.addInitScript(() => {
    const orig = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...rest: unknown[]) {
      if (type.startsWith("webgl")) return null;
      return (orig as (...a: unknown[]) => unknown).call(this, type, ...rest);
    } as typeof orig;
    localStorage.setItem("focalpass.opening.seen", "1");
  });
  await page.goto("/");
  const stills = page.getByTestId("tour-still");
  await expect(stills).toHaveCount(3);
  for (let i = 0; i < 3; i++) {
    await stills.nth(i).evaluate((el) => el.scrollIntoView());
    await expect.poll(() => stills.nth(i).evaluate((el) => (el as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
    expect(await stills.nth(i).evaluate((el) => (el as HTMLImageElement).currentSrc)).toContain("/showcase/" + TOUR[i].id + "-");
    await expect(stills.nth(i)).toHaveAttribute("alt", TOUR[i].title);
  }
});

test("after Your turn: focus is on the seat bar itself, not a button that leaves, and the Scroll hint stays gone", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "keyboard");
  await openHome(page);
  await page.getByTestId("tour-card-" + TOUR[2].id).evaluate((el) => el.scrollIntoView());
  await expect.poll(() => page.evaluate(() => window.__focalpass!.view().seatId), { timeout: 5_000 }).toBe("recliners-L-6");
  const btn = page.getByRole("button", { name: "Pick any seat" });
  await btn.evaluate((el) => el.scrollIntoView());
  await btn.focus();
  await page.keyboard.press("Enter");
  await expect.poll(() => page.evaluate(() => window.scrollY), { timeout: 5_000 }).toBe(0);
  await expect.poll(() => page.evaluate(() => document.activeElement?.getAttribute("data-testid"))).toBe("view-bar");
  await expect(page.getByTestId("scroll-hint")).toBeHidden();
});

test("one page heading, a heading for the figures, scores out of 100", async ({ page }) => {
  await openHome(page);
  await expect(page.locator("h1")).toHaveCount(1);
  await expect(page.locator("h1")).toHaveText(/FocalPass/);
  await expect(page.getByTestId("why").locator("h2")).toHaveCount(1);
  await expect(page.getByTestId("tour-score").first()).toContainText("/100");
});
