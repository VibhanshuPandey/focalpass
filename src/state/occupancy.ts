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

/** Demo show: 55% of seats sold, picked by a seeded shuffle (deterministic per seed). */
export function demoOccupancy(layout: Layout, seed = 7): Occupancy {
  const next = rng(seed);
  const ids = layout.seats.map((s) => s.id);
  for (let i = ids.length - 1; i > 0; i--) {
    const j = Math.floor(next() * (i + 1));
    [ids[i], ids[j]] = [ids[j], ids[i]];
  }
  const soldCount = Math.round(ids.length * 0.55);
  const seats: Record<string, SeatStatus> = {};
  ids.forEach((id, i) => {
    seats[id] = i < soldCount ? "sold" : "available";
  });
  return { eventId: `demo-${seed}`, seats };
}
