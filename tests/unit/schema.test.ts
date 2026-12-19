import { describe, expect, test } from "vitest";
import cinema from "@/venue/venues/grand-cinema.json";
import { parseVenue, VenueError } from "@/venue/schema";

const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

function pathOf(fn: () => unknown): string {
  try {
    fn();
  } catch (e) {
    if (e instanceof VenueError) return e.path;
    throw e;
  }
  throw new Error("expected parseVenue to throw");
}

describe("parseVenue", () => {
  test("parses grand-cinema with 230-270 seats", () => {
    const v = parseVenue(cinema);
    const total = v.tiers.flatMap((t) => t.rows).reduce((n, r) => n + r.seats, 0);
    expect(total).toBeGreaterThanOrEqual(230);
    expect(total).toBeLessThanOrEqual(270);
  });

  test("rejects a duplicate row label", () => {
    const bad = clone(cinema);
    bad.tiers[0].rows[1].label = bad.tiers[0].rows[0].label;
    expect(pathOf(() => parseVenue(bad))).toBe("tiers.0.rows.1.label");
  });

  test("rejects an aisle past the end of the row", () => {
    const bad = clone(cinema);
    bad.tiers[0].rows[0].seats = 10;
    bad.tiers[0].rows[0].aisles = [12];
    expect(pathOf(() => parseVenue(bad))).toBe("tiers.0.rows.0.aisles.0");
  });

  test("rejects an unknown category", () => {
    const bad = clone(cinema);
    bad.tiers[0].rows[2].category = "Platinum";
    expect(pathOf(() => parseVenue(bad))).toBe("tiers.0.rows.2.category");
  });

  test("grand-cinema has a hall box", () => {
    const v = parseVenue(cinema);
    expect(v.hall.width).toBeGreaterThanOrEqual(v.screen.width);
    expect(v.hall.backZ).toBeGreaterThan(0);
  });

  test("rejects an aisle narrower than the seat spacing", () => {
    const bad = clone(cinema) as unknown as { tiers: Record<string, unknown>[] };
    bad.tiers[0].aisleWidth = 0.3;
    expect(pathOf(() => parseVenue(bad))).toBe("tiers.0.aisleWidth");
  });

  test("rejects a hall whose back wall is in front of the last row", () => {
    const bad = clone(cinema);
    bad.hall.backZ = 10;
    expect(pathOf(() => parseVenue(bad))).toBe("hall.backZ");
  });

  test("rejects a hall narrower than the screen", () => {
    const bad = clone(cinema);
    bad.hall.width = 10;
    expect(pathOf(() => parseVenue(bad))).toBe("hall.width");
  });

  test("seat type, aisle width and variant default to phase-1 behaviour", () => {
    const old = clone(cinema) as unknown as { tiers: Record<string, unknown>[]; categories: Record<string, Record<string, unknown>> };
    delete old.tiers[0].aisleWidth;
    delete old.tiers[1].seatType;
    delete old.categories.gold.variant;
    const v = parseVenue(old);
    expect(v.tiers[0].aisleWidth).toBe(v.tiers[0].seatSpacingX);
    expect(v.tiers[1].seatType).toBe("standard");
    expect(v.categories.gold.variant).toBe("silver");
  });

  test("error message names the field", () => {
    const bad = clone(cinema);
    bad.tiers[0].rows[2].category = "Platinum";
    expect(() => parseVenue(bad)).toThrow(/tiers\.0\.rows\.2\.category/);
  });
});
