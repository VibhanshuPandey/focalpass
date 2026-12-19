import { describe, expect, test } from "vitest";
import cinema from "@/venue/venues/grand-cinema.json";
import committed from "@/venue/scores/grand-cinema.json";
import { bestInCategory, canonicalJson, loadScores, sha1, type Scores } from "@/venue/scores";
import { parseVenue } from "@/venue/schema";
import { layoutVenue } from "@/venue/layout";

const venue = parseVenue(cinema);
const layout = layoutVenue(venue);

describe("seat scores", () => {
  test("sha1 and canonical JSON match the Python side", () => {
    expect(sha1("abc")).toBe("a9993e364706816aba3e25717850c26c9cd0d89d");
    expect(sha1("")).toBe("da39a3ee5e6b4b0d3255bfef95601890afd80709");
    expect(canonicalJson({ b: 1, a: [0.5, "x"] })).toBe('{"a":[0.5,"x"],"b":1}');
  });

  test("the committed scores file loads for grand-cinema", () => {
    const s = loadScores(cinema);
    expect(s).not.toBeNull();
    expect(Object.keys(s!.seats).length).toBe(240);
    expect(s!.seats["stalls-F-9"].flags).toContain("too close");
  });

  test("a changed venue (a seat moved) makes the scores stale", () => {
    const moved = structuredClone(cinema) as typeof cinema;
    moved.tiers[0].baseZ += 0.1;
    expect(loadScores(moved)).toBeNull();
  });

  test("scores go stale when what they measured changes, even if the venue JSON does not", () => {
    expect(loadScores(cinema, undefined, { venue, layout })).not.toBeNull();
    // e.g. a kit change moves an eye point: same venue JSON, different seat geometry
    const seats = layout.seats.map((s, i) => (i === 7 ? { ...s, position: [s.position[0], s.position[1] + 0.05, s.position[2]] as typeof s.position } : s));
    expect(loadScores(cinema, undefined, { venue, layout: { ...layout, seats } })).toBeNull();
  });

  test("no scores file means no scores", () => {
    expect(loadScores(cinema, null)).toBeNull();
  });

  test("bestInCategory returns every seat tied at rank 1", () => {
    const s = loadScores(cinema)!;
    const gold = bestInCategory(s, "gold");
    expect(gold.length).toBeGreaterThan(0);
    const top = Math.max(...Object.values(s.seats).filter((x) => x.category === "gold").map((x) => x.score));
    for (const id of gold) expect(s.seats[id].score).toBe(top);
    const tied: Scores = {
      ...s,
      seats: {
        a: { score: 80, rankInCategory: 1, rankInVenue: 1, category: "gold", flags: [] },
        b: { score: 80, rankInCategory: 1, rankInVenue: 1, category: "gold", flags: [] },
        c: { score: 70, rankInCategory: 3, rankInVenue: 3, category: "gold", flags: [] },
      },
    };
    expect(bestInCategory(tied, "gold").sort()).toEqual(["a", "b"]);
    expect(committed.venue).toBe("grand-cinema");
  });
});
