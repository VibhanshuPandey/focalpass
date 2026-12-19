import { describe, expect, test } from "vitest";
import cinema from "@/venue/venues/grand-cinema.json";
import { rowFloorY, parseVenue } from "@/venue/schema";
import { layoutVenue, type Seat } from "@/venue/layout";

const venue = parseVenue(cinema);
const { seats, sections } = layoutVenue(venue);
const byId = new Map(seats.map((s) => [s.id, s]));
const get = (id: string): Seat => {
  const s = byId.get(id);
  if (!s) throw new Error("missing seat " + id);
  return s;
};
const dist = (a: Seat, b: Seat) => Math.hypot(a.position[0] - b.position[0], a.position[2] - b.position[2]);

describe("layoutVenue", () => {
  test("one seat per schema seat", () => {
    const total = venue.tiers.flatMap((t) => t.rows).reduce((n, r) => n + r.seats, 0);
    expect(seats).toHaveLength(total);
  });

  test("ids are unique and follow tier-row-number", () => {
    expect(new Set(seats.map((s) => s.id)).size).toBe(seats.length);
    for (const s of seats) expect(s.id).toBe(`${s.tierId}-${s.row}-${s.number}`);
    expect(byId.has("stalls-A-1")).toBe(true);
    expect(byId.has("stalls-A-22")).toBe(true);
    expect(byId.has("recliners-L-10")).toBe(true);
  });

  test("a row's own rise overrides the tier rake; rows after it keep the rake", () => {
    const raw = structuredClone(cinema) as typeof cinema & { tiers: { rows: { rise?: number }[] }[] };
    raw.tiers[0].rows[3].rise = 0.5;
    const v = parseVenue(raw);
    const y = (row: string) => layoutVenue(v).seats.find((s) => s.id === `stalls-${row}-1`)!.position[1];
    const t = v.tiers[0];
    expect(y("D") - y("C")).toBeCloseTo(0.5, 9);
    expect(y("E") - y("D")).toBeCloseTo(t.rows[4].rise ?? t.rakeStepY, 9);
    expect(rowFloorY(t, 3)).toBeCloseTo(y("D"), 9);
  });

  test("each row sits higher and further back than the row in front", () => {
    for (const tier of venue.tiers) {
      for (let r = 1; r < tier.rows.length; r++) {
        const front = get(`${tier.id}-${tier.rows[r - 1].label}-1`);
        const back = get(`${tier.id}-${tier.rows[r].label}-1`);
        expect(back.position[1]).toBeGreaterThan(front.position[1]);
        expect(back.position[2]).toBeGreaterThan(front.position[2]);
      }
    }
  });

  test("seat 1 is on the audience's left (negative x)", () => {
    expect(get("stalls-A-1").position[0]).toBeLessThan(0);
  });

  test("symmetric rows are mirrored about x = 0", () => {
    const a = get("stalls-C-1");
    const b = get("stalls-C-22");
    expect(a.position[0]).toBeCloseTo(-b.position[0], 6);
    expect(a.position[2]).toBeCloseTo(b.position[2], 6);
  });

  test("rows curve toward the screen at the ends", () => {
    expect(get("stalls-C-1").position[2]).toBeLessThan(get("stalls-C-11").position[2]);
  });

  test("an aisle leaves a gap wider than 1.5 seat spacings", () => {
    const spacing = venue.tiers[0].seatSpacingX;
    expect(dist(get("stalls-A-5"), get("stalls-A-6"))).toBeGreaterThan(1.5 * spacing);
    expect(dist(get("stalls-A-6"), get("stalls-A-7"))).toBeLessThan(1.1 * spacing);
  });

  test("a 1.2 m aisle adds 1.2 m of arc between blocks", () => {
    const tier = venue.tiers[0];
    expect(tier.aisleWidth).toBe(1.2);
    const a5 = get("stalls-A-5");
    const a6 = get("stalls-A-6");
    const radius = tier.curveRadius;
    const chord = dist(a5, a6);
    const arc = 2 * radius * Math.asin(chord / (2 * radius));
    expect(arc).toBeCloseTo(1.2 + tier.seatSpacingX, 2);
  });

  test("seats know where their block starts and ends", () => {
    expect(get("stalls-A-1").blockStart).toBe(true);
    expect(get("stalls-A-6").blockStart).toBe(true);
    expect(get("stalls-A-5").blockEnd).toBe(true);
    expect(get("stalls-A-22").blockEnd).toBe(true);
    expect(get("stalls-A-7").blockStart).toBe(false);
    expect(get("stalls-A-7").blockEnd).toBe(false);
  });

  test("seats carry their seat type and variant", () => {
    expect(get("recliners-K-1").seatType).toBe("recliner");
    expect(get("stalls-A-1").seatType).toBe("standard");
    expect(get("stalls-E-3").variant).toBe("gold");
    expect(get("stalls-A-3").variant).toBe("silver");
  });

  test("every seat is in exactly one section", () => {
    const counts = new Map<string, number>();
    for (const sec of sections) for (const id of sec.seatIds) counts.set(id, (counts.get(id) ?? 0) + 1);
    expect(counts.size).toBe(seats.length);
    for (const n of counts.values()) expect(n).toBe(1);
    for (const s of seats) expect(sections.find((x) => x.id === s.sectionId)?.seatIds).toContain(s.id);
  });

  test("stalls split into Left, Centre and Right sections", () => {
    const labels = sections.filter((s) => s.tierId === "stalls").map((s) => s.label);
    expect(labels).toEqual(["Stalls Left", "Stalls Centre", "Stalls Right"]);
  });

  test("every seat faces the screen centre within 1 degree", () => {
    for (const s of seats) {
      const want = Math.atan2(-s.position[0], -s.position[2]);
      let diff = Math.abs(s.rotationY - want) % (2 * Math.PI);
      if (diff > Math.PI) diff = 2 * Math.PI - diff;
      expect(diff).toBeLessThan((1 * Math.PI) / 180);
    }
  });
});
