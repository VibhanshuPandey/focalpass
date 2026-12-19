import { describe, expect, test } from "vitest";
import cinema from "@/venue/venues/grand-cinema.json";
import { parseVenue } from "@/venue/schema";
import { layoutVenue } from "@/venue/layout";
import { loadScores } from "@/venue/scores";
import { mapBox, nearestSeat, topSeatIds } from "@/venue/minimap";

const venue = parseVenue(cinema);
const layout = layoutVenue(venue);
const f9 = layout.seats.find((s) => s.id === "stalls-F-9")!;

describe("mini map helpers", () => {
  test("mapBox holds every seat and the screen line, padded", () => {
    const b = mapBox(layout);
    for (const s of layout.seats) {
      expect(s.position[0]).toBeGreaterThan(b.minX);
      expect(s.position[0]).toBeLessThan(b.maxX);
      expect(s.position[2]).toBeGreaterThan(b.minZ);
      expect(s.position[2]).toBeLessThan(b.maxZ);
    }
    expect(b.minZ).toBeLessThanOrEqual(-0.6);
  });

  test("nearestSeat finds the seat under a point and nothing outside the hall", () => {
    expect(nearestSeat(layout, f9.position[0] + 0.1, f9.position[2] - 0.1)?.id).toBe("stalls-F-9");
    expect(nearestSeat(layout, f9.position[0] + 30, f9.position[2])).toBeNull();
  });

  test("topSeatIds keeps the top 10% of each category (ties included)", () => {
    const scores = loadScores(cinema)!;
    const top = topSeatIds(scores);
    const all = Object.values(scores.seats);
    const cut = (c: string) => Math.ceil(all.filter((s) => s.category === c).length * 0.1);
    const expected = Object.entries(scores.seats).filter(([, s]) => s.rankInCategory <= cut(s.category)).map(([id]) => id);
    expect([...top].sort()).toEqual(expected.sort());
    expect(top.size).toBeGreaterThanOrEqual(9 + 14 + 2);
  });
});
