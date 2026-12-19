import { describe, expect, test } from "vitest";
import cinema from "@/venue/venues/grand-cinema.json";
import { parseVenue } from "@/venue/schema";
import { layoutVenue } from "@/venue/layout";
import { demoOccupancy } from "@/state/occupancy";

const layout = layoutVenue(parseVenue(cinema));

describe("demoOccupancy", () => {
  test("same seed gives the same map", () => {
    expect(demoOccupancy(layout, 7)).toEqual(demoOccupancy(layout, 7));
  });

  test("a different seed gives a different map", () => {
    expect(demoOccupancy(layout, 8).seats).not.toEqual(demoOccupancy(layout, 7).seats);
  });

  test("about 55% of seats are sold", () => {
    const occ = demoOccupancy(layout);
    const sold = Object.values(occ.seats).filter((s) => s === "sold").length / layout.seats.length;
    expect(sold).toBeGreaterThanOrEqual(0.5);
    expect(sold).toBeLessThanOrEqual(0.6);
  });

  test("every seat has a status", () => {
    const occ = demoOccupancy(layout);
    expect(Object.keys(occ.seats).sort()).toEqual(layout.seats.map((s) => s.id).sort());
    expect(occ.eventId).toBeTruthy();
  });
});
