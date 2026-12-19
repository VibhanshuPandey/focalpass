import { expect, test, type Page } from "@playwright/test";
import { TOUR } from "../../src/showcase/tour";
import scores from "../../src/venue/scores/grand-cinema.json";

async function openHome(page: Page) {
  await page.addInitScript(() => localStorage.setItem("focalpass.opening.seen", "1"));
  await page.goto("/");
  await page.waitForFunction(() => window.__focalpass?.ready === true, null, { timeout: 30_000 });
  await page.waitForFunction(() => (window as unknown as { __focalpassOpening?: { phase(): string } }).__focalpassOpening?.phase() === "done");
}

test("the page ends in a footer only: signature, the full cinema link", async ({ page }) => {
  await openHome(page);
  await expect(page.getByTestId("signature")).toContainText("Built by Vibhanshu Pandey");
  await expect(page.getByRole("link", { name: "vibhanshupandey.com" })).toHaveAttribute("href", "https://vibhanshupandey.com");
  await expect(page.getByRole("link", { name: "Open the full cinema" })).toHaveAttribute("href", "/cinema");
  // showcase v2: Your turn lives on the cinema screen, not in a flat section
  await expect(page.getByTestId("why")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Pick any seat" })).toHaveCount(0);
});

test("no how-it-was-built, no form", async ({ page }) => {
  await openHome(page);
  await expect(page.locator("form")).toHaveCount(0);
  const text = (await page.locator("main").innerText()).toLowerCase();
  for (const w of ["blender", "inspector", "built with", "three.js"]) expect(text).not.toContain(w);
});

test("one page heading, scores out of 100", async ({ page }) => {
  await openHome(page);
  await expect(page.locator("h1")).toHaveCount(1);
  await expect(page.locator("h1")).toHaveText(/FocalPass/);
  await expect(page.getByTestId("tour-score").first()).toContainText("/100");
});

test("each film stop's card carries its seat's score; the best seat says so, flagged seats show their flags", async ({ page }) => {
  await openHome(page);
  const film = TOUR.filter((b) => b.picture === "film");
  expect(film.map((b) => b.id)).toEqual(["best-seat", "too-close", "your-seat"]);
  for (const b of film) {
    const s = (scores.seats as Record<string, { score: number; flags: string[] }>)[b.seatId];
    const line = page.getByTestId("tour-card-" + b.id).getByTestId("tour-score");
    await expect(line).toContainText(`View ${s.score}/100`);
    if (b.id === "best-seat") {
      await expect(line).toContainText("best in the house");
      // no flag word the inspector uses anywhere in the hall
      for (const f of new Set(Object.values(scores.seats as Record<string, { flags: string[] }>).flatMap((x) => x.flags))) await expect(line).not.toContainText(f);
      expect(s.flags).toEqual([]);
    } else for (const f of s.flags) await expect(line).toContainText(f);
  }
  // the bad seat is flagged at all (it is the tour's warning)
  expect((scores.seats as Record<string, { flags: string[] }>)["stalls-A-11"].flags.length).toBeGreaterThan(0);
  // Your turn has no score line
  await expect(page.getByTestId("tour-card-your-turn").getByTestId("tour-score")).toHaveCount(0);
});

test("no WebGL: each stop shows its still", async ({ page }) => {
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
  await expect(stills).toHaveCount(TOUR.length);
  for (let i = 0; i < TOUR.length; i++) {
    await stills.nth(i).evaluate((el) => el.scrollIntoView());
    await expect.poll(() => stills.nth(i).evaluate((el) => (el as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
    const want = TOUR[i].picture === "film" ? "/showcase/" + TOUR[i].id + "-" : "/pictures/" + TOUR[i].picture + ".webp";
    expect(await stills.nth(i).evaluate((el) => (el as HTMLImageElement).currentSrc)).toContain(want);
    await expect(stills.nth(i)).toHaveAttribute("alt", TOUR[i].title);
  }
});
