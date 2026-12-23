import type { LightingState } from "@/venue/lighting";
import type { ScreenPicture } from "@/state/view";

/**
 * The guided tour under the opening (specs 2026-12-06-showcase-page-design.md and 2026-12-18-showcase-polish-design.md):
 * the best seat first, then an honest bad seat, then a normal one, then the visitor's turn. Peak-end: the visitor
 * ends on the best seat with the controls back.
 */
export type TourBeat = {
  id: "best-seat" | "too-close" | "your-seat" | "your-turn";
  seatId: string;
  recline: 0 | 1;
  lighting: LightingState;
  /** hall exposure at this stop (1 when left out); see BEST_SEAT_EXPOSURE */
  exposure?: number;
  /** what the cinema screen shows at this stop */
  picture: ScreenPicture;
  /** true: the visitor's controls (map, view bar, dock, input) are back at this stop */
  controls: boolean;
  title: string;
  body: string;
};

/**
 * The best seat is at the back with the lights down for the film, so the hall around its (bright) picture went
 * near black and the stop read darker than the bad front-row seat (owner review 2026-12-18). The camera, lens and
 * distance stay honest (a farther screen is smaller); only the hall's exposure is lifted at this stop. Your turn is
 * the same seat and lights, so it gets the same lift (the tour ends as bright as it began, Peak-end) until the
 * visitor picks another seat there. Measured in task 3: see .superpowers/sdd/2026-12-18-showcase-polish/task-3-report.md.
 */
export const BEST_SEAT_EXPOSURE = 3;

export const TOUR: readonly TourBeat[] = [
  { id: "best-seat", seatId: "recliners-L-6", recline: 1, lighting: "film", exposure: BEST_SEAT_EXPOSURE, picture: "film", controls: false, title: "Row L, Seat 6", body: "The best seat in the house. Lean back." },
  {
    id: "too-close",
    seatId: "stalls-A-11",
    recline: 0,
    lighting: "preshow",
    picture: "film",
    controls: false,
    title: "Row A, Seat 11",
    body: "Too close. Neck up the whole film. FocalPass tells you before you book.",
  },
  { id: "your-seat", seatId: "stalls-F-9", recline: 0, lighting: "preshow", picture: "film", controls: false, title: "Row F, Seat 9", body: "A bit close to the screen. Now you know, before you pay." },
  { id: "your-turn", seatId: "recliners-L-6", recline: 1, lighting: "film", exposure: BEST_SEAT_EXPOSURE, picture: "yourturn", controls: true, title: "Your turn", body: "Pick any seat on the map." },
];

/** The recliner starts to lean back once the fly-in has landed (fly-ins take 1.2-2.5 s; a short hop ~1.3 s). */
export const RECLINE_DELAY_MS = 1400;

/** A caption card's position on screen (viewport px, from getBoundingClientRect). */
export type CardRect = { top: number; bottom: number };

/**
 * Free (the visitor drives) or tour (the cards drive), and which card's stop is shown. The tour starts as the
 * first card enters the screen; a card's stop fires once its top reaches the middle; a fast scroll lands on the
 * last card reached (one flight, not a queue: Doherty threshold). Disarmed = always free (Back's scroll up).
 */
export function tourState(cards: CardRect[], viewportH: number, armed: boolean): { mode: "free" | "tour"; beat: number | null } {
  if (!armed || cards.length === 0 || cards[0].top >= viewportH) return { mode: "free", beat: null };
  let beat: number | null = null;
  for (let i = 0; i < cards.length; i++) if (cards[i].top <= viewportH / 2) beat = i;
  return { mode: "tour", beat };
}
