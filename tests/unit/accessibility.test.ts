import { describe, expect, test } from "vitest";
import cinema from "@/venue/venues/grand-cinema.json";
import { parseVenue, VenueError } from "@/venue/schema";
import { layoutVenue } from "@/venue/layout";

const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
const pathOf = (data: unknown) => {
  try {
    parseVenue(data);
  } catch (e) {
    if (e instanceof VenueError) return e.path;
    throw e;
  }
  throw new Error("expected parseVenue to throw");
};
const seats = new Map(layoutVenue(parseVenue(cinema)).seats.map((s) => [s.id, s]));

describe("accessibility", () => {
  test("wheelchair spaces and companion seats are marked", () => {
    expect(seats.get("stalls-A-1")!.access).toBe("wheelchair");
    expect(seats.get("stalls-A-22")!.access).toBe("wheelchair");
    expect(seats.get("stalls-A-2")!.access).toBe("companion");
    expect(seats.get("stalls-A-21")!.access).toBe("companion");
    expect(seats.get("stalls-F-7")!.access).toBeNull();
  });

  test("aisle seats are the first and last of each block", () => {
    expect(seats.get("stalls-A-5")!.aisle).toBe(true);
    expect(seats.get("stalls-A-6")!.aisle).toBe(true);
    expect(seats.get("stalls-A-7")!.aisle).toBe(false);
  });

  test("a wheelchair space must be step-free (floor-level row)", () => {
    const bad = clone(cinema) as unknown as { accessibility: { wheelchair: string[] } };
    bad.accessibility.wheelchair = ["stalls-C-1"];
    expect(pathOf(bad)).toBe("accessibility.wheelchair.0");
  });

  test("unknown seat ids are rejected", () => {
    const bad = clone(cinema) as unknown as { accessibility: { companion: string[] } };
    bad.accessibility.companion = ["stalls-Z-99"];
    expect(pathOf(bad)).toBe("accessibility.companion.0");
  });

  test("a seat cannot be both a wheelchair space and a companion seat", () => {
    const bad = clone(cinema) as unknown as { accessibility: { companion: string[] } };
    bad.accessibility.companion = ["stalls-A-1"];
    expect(pathOf(bad)).toBe("accessibility.companion.0");
  });

  test("accessibility is optional", () => {
    const v = clone(cinema) as unknown as Record<string, unknown>;
    delete v.accessibility;
    expect(() => parseVenue(v)).not.toThrow();
  });
});
