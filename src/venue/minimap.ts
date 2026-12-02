import type { Layout, Seat } from "./layout";
import type { Scores } from "./scores";

/** "Best views" keeps the top tenth of each category (Pareto, per price tier). */
export const TOP_SHARE = 0.1;

export type MapBox = { minX: number; maxX: number; minZ: number; maxZ: number };

/** Hall-space bounds (x across, z away from the screen) of every seat plus the screen line z = 0, padded. */
export function mapBox(layout: Layout, pad = 0.6): MapBox {
  let minX = Infinity, maxX = -Infinity, minZ = 0, maxZ = -Infinity;
  for (const s of layout.seats) {
    const [x, , z] = s.position;
    minX = Math.min(minX, x); maxX = Math.max(maxX, x);
    minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z);
  }
  return { minX: minX - pad, maxX: maxX + pad, minZ: minZ - pad, maxZ: maxZ + pad };
}

/** The seat whose floor point is nearest (x, z), or null when none is within maxDist metres. */
export function nearestSeat(layout: Layout, x: number, z: number, maxDist = 0.6): Seat | null {
  let best: Seat | null = null;
  let bestD = maxDist;
  for (const s of layout.seats) {
    const d = Math.hypot(s.position[0] - x, s.position[2] - z);
    if (d <= bestD) { best = s; bestD = d; }
  }
  return best;
}

/** Seats inside the top 10% of their category (ties at the cut included). */
export function topSeatIds(scores: Scores): Set<string> {
  const n: Record<string, number> = {};
  for (const s of Object.values(scores.seats)) n[s.category] = (n[s.category] ?? 0) + 1;
  const ids = new Set<string>();
  for (const [id, s] of Object.entries(scores.seats)) if (s.rankInCategory <= Math.ceil((n[s.category] ?? 0) * TOP_SHARE)) ids.add(id);
  return ids;
}
