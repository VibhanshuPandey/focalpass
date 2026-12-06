import { describe, expect, test } from "vitest";
import cinema from "@/venue/venues/grand-cinema.json";
import { parseVenue } from "@/venue/schema";
import { layoutVenue } from "@/venue/layout";
import { RECLINE_DELAY_MS, TOUR, tourState } from "@/showcase/tour";
import { FACTS } from "@/showcase/facts";

const layout = layoutVenue(parseVenue(cinema));

describe("showcase tour", () => {
  test("five stops in story order on real seats (showcase v2)", () => {
    expect(TOUR.map((b) => b.seatId)).toEqual(["stalls-F-9", "stalls-A-11", "recliners-L-6", "recliners-L-6", "recliners-L-6"]);
    expect(TOUR.map((b) => b.recline)).toEqual([0, 0, 1, 1, 1]);
    expect(TOUR.map((b) => b.lighting)).toEqual(["preshow", "preshow", "film", "film", "film"]);
    // the figures and "Your turn" are on the cinema screen; the last stop gives the controls back
    expect(TOUR.map((b) => b.picture)).toEqual(["film", "film", "film", "facts", "yourturn"]);
    expect(TOUR.map((b) => b.controls)).toEqual([false, false, false, false, true]);
    for (const b of TOUR) expect(layout.seats.some((s) => s.id === b.seatId)).toBe(true);
    expect(RECLINE_DELAY_MS).toBe(1400);
  });

  test("tour starts as card 1 enters, a beat fires when its card reaches the middle", () => {
    const vh = 800;
    expect(tourState([{ top: 900, bottom: 1300 }, { top: 1700, bottom: 2100 }, { top: 2500, bottom: 2900 }], vh, true)).toEqual({ mode: "free", beat: null });
    expect(tourState([{ top: 700, bottom: 1100 }, { top: 1500, bottom: 1900 }, { top: 2300, bottom: 2700 }], vh, true)).toEqual({ mode: "tour", beat: null });
    expect(tourState([{ top: 350, bottom: 750 }, { top: 1150, bottom: 1550 }, { top: 1950, bottom: 2350 }], vh, true)).toEqual({ mode: "tour", beat: 0 });
  });

  test("a fast scroll lands on the last card reached, not a queue", () => {
    expect(tourState([{ top: -2000, bottom: -1600 }, { top: -1200, bottom: -800 }, { top: -400, bottom: 0 }], 800, true)).toEqual({ mode: "tour", beat: 2 });
  });

  test("after the last card has scrolled away the tour holds its last beat", () => {
    expect(tourState([{ top: -3000, bottom: -2600 }, { top: -2200, bottom: -1800 }, { top: -1400, bottom: -1000 }], 800, true)).toEqual({ mode: "tour", beat: 2 });
  });

  test("disarmed (Your turn's scroll back up) is always free", () => {
    expect(tourState([{ top: 350, bottom: 750 }, { top: 1150, bottom: 1550 }, { top: 1950, bottom: 2350 }], 800, false)).toEqual({ mode: "free", beat: null });
  });

  test("facts: three, linked, sourced", () => {
    expect(FACTS.map((f) => f.figure)).toEqual(["+7.6%", "1 tier", "~0"]);
    for (const f of FACTS) expect(f.url).toMatch(/^https:\/\//);
    expect(FACTS[0].url).toBe("https://www.tickx.com/solutions/view-from-seat");
    expect(FACTS[1].url).toBe("https://www.thestage.co.uk/promoted-content/ten-years-and-still-going-strong-how-preevue-became-a-quiet-industry-force");
    expect(FACTS[2].url).toBe("https://3ddigitalvenue.com/es/how-elche-cf-eliminated-season-ticket-refunds-with-3d-seat-visualization/");
  });
});
