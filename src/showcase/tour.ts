import type { LightingState } from "@/venue/lighting";
import type { ScreenPicture } from "@/state/view";

/**
 * The guided tour under the opening (specs 2026-12-06-showcase-page-design.md and showcase-v2-design.md): a normal
 * seat, a bad one, the best one (Serial position: the strongest beat last), then the figures and "Your turn" on
 * the cinema screen from the best seat. The last stop gives the visitor the controls back.
 */
export type TourBeat = {
  id: "your-seat" | "too-close" | "best-seat" | "facts" | "your-turn";
  seatId: string;
  recline: 0 | 1;
  lighting: LightingState;
  /** what the cinema screen shows at this stop */
  picture: ScreenPicture;
  /** true: the visitor's controls (map, view bar, dock, input) are back at this stop */
  controls: boolean;
  title: string;
  body: string;
};

export const TOUR: readonly TourBeat[] = [
  { id: "your-seat", seatId: "stalls-F-9", recline: 0, lighting: "preshow", picture: "film", controls: false, title: "Row F, Seat 9", body: "This is your view. Before you pay." },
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
  { id: "best-seat", seatId: "recliners-L-6", recline: 1, lighting: "film", picture: "film", controls: false, title: "Row L, Seat 6", body: "The best seat in the house. Lean back." },
  {
    id: "facts",
    seatId: "recliners-L-6",
    recline: 1,
    lighting: "film",
    picture: "facts",
    controls: false,
    title: "Why it matters",
    body: "What other view-from-seat products have measured:",
  },
  { id: "your-turn", seatId: "recliners-L-6", recline: 1, lighting: "film", picture: "yourturn", controls: true, title: "Your turn", body: "Pick any seat on the map." },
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
