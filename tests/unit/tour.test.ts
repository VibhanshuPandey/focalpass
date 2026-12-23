import { describe, expect, test } from "vitest";
import cinema from "@/venue/venues/grand-cinema.json";
import { parseVenue } from "@/venue/schema";
import { layoutVenue } from "@/venue/layout";
import { BEST_SEAT_EXPOSURE, RECLINE_DELAY_MS, TOUR, tourState } from "@/showcase/tour";

const layout = layoutVenue(parseVenue(cinema));

describe("showcase tour", () => {
  test("four stops in story order on real seats", () => {
    expect(TOUR.map((b) => b.seatId)).toEqual(["recliners-L-6", "stalls-A-11", "stalls-F-9", "recliners-L-6"]);
    expect(TOUR.map((b) => b.recline)).toEqual([1, 0, 0, 1]);
    expect(TOUR.map((b) => b.lighting)).toEqual(["film", "preshow", "preshow", "film"]);
    // "Your turn" is on the cinema screen; the last stop gives the controls back
    expect(TOUR.map((b) => b.picture)).toEqual(["film", "film", "film", "yourturn"]);
    expect(TOUR.map((b) => b.controls)).toEqual([false, false, false, true]);
    for (const b of TOUR) expect(layout.seats.some((s) => s.id === b.seatId)).toBe(true);
    expect(RECLINE_DELAY_MS).toBe(1400);
  });

  test("only Row L (the best seat and Your turn) lifts the hall exposure", () => {
    expect(TOUR.map((b) => b.exposure ?? 1)).toEqual([BEST_SEAT_EXPOSURE, 1, 1, BEST_SEAT_EXPOSURE]);
    expect(BEST_SEAT_EXPOSURE).toBeGreaterThan(1);
    expect(BEST_SEAT_EXPOSURE).toBeLessThanOrEqual(4);
  });

  test("tour starts as card 1 enters, a beat fires when its card reaches the middle", () => {
    const vh = 800;
    expect(tourState([{ top: 900, bottom: 1300 }, { top: 1700, bottom: 2100 }, { top: 2500, bottom: 2900 }, { top: 3300, bottom: 3700 }], vh, true)).toEqual({ mode: "free", beat: null });
    expect(tourState([{ top: 700, bottom: 1100 }, { top: 1500, bottom: 1900 }, { top: 2300, bottom: 2700 }, { top: 3100, bottom: 3500 }], vh, true)).toEqual({ mode: "tour", beat: null });
    expect(tourState([{ top: 350, bottom: 750 }, { top: 1150, bottom: 1550 }, { top: 1950, bottom: 2350 }, { top: 2750, bottom: 3150 }], vh, true)).toEqual({ mode: "tour", beat: 0 });
  });

  test("a fast scroll lands on the last card reached, not a queue", () => {
    expect(tourState([{ top: -2800, bottom: -2400 }, { top: -2000, bottom: -1600 }, { top: -1200, bottom: -800 }, { top: -400, bottom: 0 }], 800, true)).toEqual({ mode: "tour", beat: 3 });
  });

  test("after the last card has scrolled away the tour holds its last beat", () => {
    expect(tourState([{ top: -3800, bottom: -3400 }, { top: -3000, bottom: -2600 }, { top: -2200, bottom: -1800 }, { top: -1400, bottom: -1000 }], 800, true)).toEqual({ mode: "tour", beat: 3 });
  });

  test("disarmed (Your turn's scroll back up) is always free", () => {
    expect(tourState([{ top: 350, bottom: 750 }, { top: 1150, bottom: 1550 }, { top: 1950, bottom: 2350 }, { top: 2750, bottom: 3150 }], 800, false)).toEqual({ mode: "free", beat: null });
  });

});
