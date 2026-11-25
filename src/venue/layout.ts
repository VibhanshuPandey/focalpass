import type { Venue } from "./schema";

export type Vec3 = [number, number, number];

export type Seat = {
  id: string;
  tierId: string;
  row: string;
  number: number;
  category: string;
  /** Floor point under the seat, metres. Screen centre is on the x = 0, z = 0 line. */
  position: Vec3;
  /** Yaw so that local +z points at the screen centre. */
  rotationY: number;
  sectionId: string;
};

export type Section = {
  id: string;
  tierId: string;
  label: string;
  seatIds: string[];
  center: Vec3;
};

export type Layout = { seats: Seat[]; sections: Section[] };

const BLOCK_NAMES: Record<number, string[]> = {
  1: [""],
  2: ["Left", "Right"],
  3: ["Left", "Centre", "Right"],
};

function blockName(index: number, count: number): string {
  return BLOCK_NAMES[count]?.[index] ?? String(index + 1);
}

/**
 * Builds every seat from the venue data. Row r of a tier lies on an arc of radius
 * curveRadius + r * rowSpacingZ whose apex is baseZ + r * rowSpacingZ from the screen,
 * so the row's ends bend toward the screen. Seats are spaced seatSpacingX along the arc,
 * and each aisle adds one extra spacing.
 */
export function layoutVenue(venue: Venue): Layout {
  const seats: Seat[] = [];
  const sections: Section[] = [];

  for (const tier of venue.tiers) {
    const blockCount = Math.max(...tier.rows.map((r) => r.aisles.length + 1));
    const tierSections: Section[] = Array.from({ length: blockCount }, (_, b) => {
      const suffix = blockName(b, blockCount);
      return {
        id: `${tier.id}-${b}`,
        tierId: tier.id,
        label: suffix ? `${tier.name} ${suffix}` : tier.name,
        seatIds: [],
        center: [0, 0, 0],
      };
    });

    tier.rows.forEach((row, r) => {
      const radius = tier.curveRadius + r * tier.rowSpacingZ;
      const apexZ = tier.baseZ + r * tier.rowSpacingZ;
      const centreZ = apexZ - radius;
      const y = tier.baseY + r * tier.rakeStepY;
      const slots = row.seats + row.aisles.length;

      for (let n = 1; n <= row.seats; n++) {
        const block = row.aisles.filter((a) => a < n).length;
        const slot = n - 1 + block;
        const theta = ((slot - (slots - 1) / 2) * tier.seatSpacingX) / radius;
        const x = radius * Math.sin(theta);
        const z = centreZ + radius * Math.cos(theta);
        const section = tierSections[block];
        const seat: Seat = {
          id: `${tier.id}-${row.label}-${n}`,
          tierId: tier.id,
          row: row.label,
          number: n,
          category: row.category,
          position: [x, y, z],
          rotationY: Math.atan2(-x, -z),
          sectionId: section.id,
        };
        seats.push(seat);
        section.seatIds.push(seat.id);
      }
    });

    const byId = new Map(seats.map((s) => [s.id, s]));
    for (const sec of tierSections) {
      const sum: Vec3 = [0, 0, 0];
      for (const id of sec.seatIds) {
        const p = byId.get(id)!.position;
        sum[0] += p[0];
        sum[1] += p[1];
        sum[2] += p[2];
      }
      const k = sec.seatIds.length || 1;
      sec.center = [sum[0] / k, sum[1] / k, sum[2] / k];
    }
    sections.push(...tierSections.filter((s) => s.seatIds.length > 0));
  }

  return { seats, sections };
}
