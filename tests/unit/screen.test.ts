import { describe, expect, test } from "vitest";
import cinema from "@/venue/venues/grand-cinema.json";
import { parseVenue } from "@/venue/schema";
import { ASPECT, curtainTravel, pictureRect } from "@/venue/screen";

const { screen } = parseVenue(cinema);

describe("picture formats (constant-height masking)", () => {
  test("aspect ratios", () => {
    expect(ASPECT).toEqual({ scope: 2.39, flat: 1.85 });
  });

  test("Scope fills the width: 16 x 6.69 m, centred vertically", () => {
    const r = pictureRect("scope", screen);
    expect(r.width).toBeCloseTo(16, 6);
    expect(Math.abs(r.height - 6.69)).toBeLessThan(0.01);
    expect(r.bottom).toBeCloseTo(screen.elevation + (screen.height - r.height) / 2, 6);
  });

  test("Flat fills the height: 12.95 x 7 m", () => {
    const r = pictureRect("flat", screen);
    expect(Math.abs(r.width - 12.95)).toBeLessThan(0.01);
    expect(r.height).toBeCloseTo(7, 6);
    expect(r.bottom).toBeCloseTo(screen.elevation, 6);
  });

  test("side curtains travel in only for Flat", () => {
    expect(curtainTravel("scope", screen)).toBe(0);
    expect(Math.abs(curtainTravel("flat", screen) - 1.525)).toBeLessThan(0.01);
  });
});
