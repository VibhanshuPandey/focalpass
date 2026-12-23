import type { Layout } from "@/venue/layout";

export type SeatStatus = "available" | "sold";
export type Occupancy = { eventId: string; seats: Record<string, SeatStatus> };

/** Small seeded PRNG (mulberry32): same seed, same sequence. */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Seats the demo never sells: Row F Seat 9 is where the opening lands and the tour's "your view" stop, so a
 * visitor told "this is your seat" must not find it sold.
 */
export const DEMO_FREE: readonly string[] = ["stalls-F-9"];

/** Demo show: 55% of seats sold, picked by a seeded shuffle (deterministic per seed); keepFree stay available. */
export function demoOccupancy(layout: Layout, seed = 7, keepFree: readonly string[] = DEMO_FREE): Occupancy {
  const next = rng(seed);
  const ids = layout.seats.map((s) => s.id);
  for (let i = ids.length - 1; i > 0; i--) {
    const j = Math.floor(next() * (i + 1));
    [ids[i], ids[j]] = [ids[j], ids[i]];
  }
  const soldCount = Math.round(ids.length * 0.55);
  // swap each kept seat out of the sold part with the next unsold seat, so the sold share stays exact
  let spare = soldCount;
  for (const id of keepFree) {
    const at = ids.indexOf(id);
    if (at < 0 || at >= soldCount) continue;
    while (spare < ids.length && keepFree.includes(ids[spare])) spare++;
    if (spare >= ids.length) break;
    [ids[at], ids[spare]] = [ids[spare], ids[at]];
    spare++;
  }
  const seats: Record<string, SeatStatus> = {};
  ids.forEach((id, i) => {
    seats[id] = i < soldCount ? "sold" : "available";
  });
  return { eventId: `demo-${seed}`, seats };
}
