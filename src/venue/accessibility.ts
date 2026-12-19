export type Access = "wheelchair" | "companion";

import { rowFloorY } from "./rake";

type TierShape = { id: string; baseY: number; rakeStepY: number; rows: { label: string; seats: number; rise?: number }[] };
type Shape = { tiers: TierShape[]; accessibility?: { wheelchair: string[]; companion: string[] } };

/** Every seat id of a venue, with whether its row is at floor level (reachable without steps). */
export function seatFloors(venue: { tiers: TierShape[] }): Map<string, boolean> {
  const out = new Map<string, boolean>();
  for (const tier of venue.tiers)
    tier.rows.forEach((row, r) => {
      const floor = rowFloorY(tier, r) === 0;
      for (let n = 1; n <= row.seats; n++) out.set(`${tier.id}-${row.label}-${n}`, floor);
    });
  return out;
}

/** Seat id -> wheelchair space / companion seat. */
export function accessOf(venue: Shape): Map<string, Access> {
  const out = new Map<string, Access>();
  for (const id of venue.accessibility?.wheelchair ?? []) out.set(id, "wheelchair");
  for (const id of venue.accessibility?.companion ?? []) out.set(id, "companion");
  return out;
}
