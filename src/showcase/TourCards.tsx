import type { RefObject } from "react";
import type { Scores } from "@/venue/scores";
import type { TourBeat } from "./tour";

type Props = {
  beats: readonly TourBeat[];
  cardRefs: RefObject<(HTMLElement | null)[]>;
  scores: Scores | null;
  /** class name of the display face (Big Shoulders, loaded by the opening) */
  display: string;
  /** false: no 3D on this device, each card shows its seat's still (public/showcase) instead of the live hall */
  webgl?: boolean;
  /** the stop on screen (useTour's beat); once it hands the controls back, the cards before it fade so they never sit over them */
  beat?: number | null;
};

/**
 * The caption cards that scroll over the pinned hall, one screen tall each. Text sits low and to the left on
 * desktop and at the bottom on phones, under the seat's view of the screen (the screen fills the upper part of a
 * seat view), so the card never covers what it is talking about. Proximity: number, seat and line in one block;
 * Von Restorff: any flagged seat's score line turns amber with its flags; the best seat's says so in gold.
 */
export function TourCards({ beats, cardRefs, scores, display, webgl = true, beat = null }: Props) {
  // Your turn starts while the card before it is still in the top half, over the view bar and seat map
  const clearBefore = beat !== null && beats[beat]?.controls ? beat : -1;
  return (
    <div className="pointer-events-none relative z-10">
      <h1 className="sr-only">FocalPass: see the view from your seat before you book</h1>
      {beats.map((b, i) => {
        const s = scores?.seats[b.seatId];
        return (
          <section
            key={b.id}
            data-testid={`tour-card-${b.id}`}
            ref={(el) => {
              if (cardRefs.current) cardRefs.current[i] = el;
            }}
            className={`relative flex min-h-svh px-4 md:items-center md:px-16 md:pt-0 md:pb-0 ${
              // phones: under the seat's view of the screen
              // screen-message stops: the screen fills the middle of a phone, so their card is compact and sits low
              b.picture === "film" ? "items-end pb-28" : "items-end pb-6"
            } ${webgl ? "" : "bg-[#0b0d12]"}`}
          >
            {!webgl && (
              b.picture === "film" ? (
                <picture>
                  <source media="(orientation: portrait)" srcSet={`/showcase/${b.id}-portrait.webp`} />
                  <img data-testid="tour-still" src={`/showcase/${b.id}-16x9.webp`} alt={b.title} loading="lazy" className="absolute inset-0 h-full w-full object-cover" />
                </picture>
              ) : (
                // the stops whose message is on the cinema screen show that screen card itself
                // eslint-disable-next-line @next/next/no-img-element -- a plain still, nothing to optimise
                <img data-testid="tour-still" src={`/pictures/${b.picture}.webp`} alt={b.title} loading="lazy" className="absolute inset-0 h-full w-full object-contain" />
              )
            )}
            <div
              data-testid="tour-caption"
              // the last stop's message is on the screen and its controls are back: the card stays out of the way
              // (screen readers still get it)
              className={`${b.controls && webgl ? "sr-only" : ""} ${i < clearBefore ? "invisible opacity-0" : "opacity-100"} pointer-events-auto relative transition-[opacity,visibility] duration-300 w-full max-w-sm rounded-2xl bg-[#0b0d12]/75 p-5 text-white ring-1 ring-white/10 backdrop-blur-md md:mt-[28svh]`}
            >
              <p className="text-xs font-medium tracking-[0.2em] text-white/55 uppercase">
                {i + 1} / {beats.length}
              </p>
              <h2 className={`${display} mt-1 text-3xl font-extrabold tracking-wide uppercase md:text-4xl`}>{b.title}</h2>
              <p className="mt-2 text-base leading-6 text-white/85">{b.body}</p>
              {s && b.id !== "your-turn" && (
                <p data-testid="tour-score" className={`mt-3 text-sm font-semibold ${s.flags.length ? "text-[#f5a142]" : "text-[#f5c542]"}`}>
                  View {s.score}/100
                  {b.id === "best-seat" ? " · best in the house" : s.flags.length > 0 && ` · ${s.flags.join(" · ")}`}
                </p>
              )}
            </div>
          </section>
        );
      })}
    </div>
  );
}
