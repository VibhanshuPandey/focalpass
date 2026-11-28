import { expect, type Page } from "@playwright/test";

export type Vec = [number, number, number];
export type Hooks = {
  ready: boolean;
  view(): { mode: string; sectionId?: string; seatId?: string };
  selectSeat(id: string): void;
  selectSection(id: string): void;
  back(): void;
  camera(): { position: Vec; direction: Vec; fov: number };
  seatPose(id: string): { position: Vec; direction: Vec; fov: number };
  seatMeshes(): number;
  seatScreen(id: string, local?: Vec): { x: number; y: number };
  sectionPose(id: string): { position: Vec; direction: Vec; fov: number };
  kit(): { standard: number; recliner: number; hallModules: number } | null;
  instancesTotal(): number | null;
  heroInstances(): number | null;
  seatStatus(id: string): "available" | "sold" | null;
  setRecline(t: number): void;
  backDeg(id: string): number | null;
  hitAt(x: number, y: number): { seatId: string; part: string } | null;
  lookAtSeatFront(id: string): void;
  partScreen(id: string, part: string): { x: number; y: number } | null;
  cameraRest(): boolean;
};

declare global {
  interface Window {
    __focalpass?: Hooks;
  }
}

export async function openCinema(page: Page): Promise<string[]> {
  const errors: string[] = [];
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/cinema");
  await page.waitForFunction(() => window.__focalpass?.ready === true, null, { timeout: 30_000 });
  return errors;
}

export async function cameraGap(page: Page, seatId: string): Promise<{ pos: number; dir: number }> {
  return page.evaluate((id) => {
    const h = window.__focalpass!;
    const c = h.camera();
    const p = h.seatPose(id);
    const d = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
    return { pos: d(c.position, p.position), dir: d(c.direction, p.direction) };
  }, seatId);
}

/**
 * Waits until the camera has reached camera-controls' end pose and stopped moving (two reads 250 ms
 * apart within 1 mm). The end-pose check stops one long frame from looking like "settled".
 */
export async function cameraSettled(page: Page): Promise<void> {
  await expect.poll(() => page.evaluate(() => window.__focalpass!.cameraRest()), { timeout: 40_000, intervals: [200] }).toBe(true);
  const read = () => page.evaluate(() => window.__focalpass!.camera().position);
  await expect
    .poll(
      async () => {
        const a = await read();
        await page.waitForTimeout(250);
        const b = await read();
        return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
      },
      { timeout: 40_000, intervals: [300] },
    )
    .toBeLessThan(0.001);
}
