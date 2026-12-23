"use client";

import { useStore } from "zustand";
import type { Layout } from "@/venue/layout";
import type { Venue } from "@/venue/schema";
import type { ViewStore } from "@/state/view";
import { accessNotes } from "./seatLabel";
import { flagWords } from "./scoreWords";
import type { Scores } from "@/venue/scores";
import type { Occupancy } from "@/state/occupancy";

const titleCase = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Top bar: Back on the left (thumb/mouse start point), what you are looking at in the middle. */
/** lookHint: how to look around in a seat view, worded for the input that does it there. */
/** homeHref: at the top level (the whole hall), Back leaves for this page instead of hiding (the full cinema -> home). */
/** pick: the word for choosing in 3D, "Tap" on touch screens, "Click" with a mouse. */
/** occupancy: a sold seat can still be previewed; the bar says so first. */
type Props = { venue: Venue; layout: Layout; store: ViewStore; in3d: boolean; scores?: Scores | null; lookHint?: string; homeHref?: string; pick?: "Tap" | "Click"; occupancy?: Occupancy };

export function ViewBar({ venue, layout, store, in3d, scores, lookHint = "drag to look around", homeHref, pick = "Tap", occupancy }: Props) {
  const mode = useStore(store, (s) => s.mode);
  const sectionId = useStore(store, (s) => s.sectionId);
  const seatId = useStore(store, (s) => s.seatId);
  const back = useStore(store, (s) => s.back);

  const section = layout.sections.find((s) => s.id === sectionId);
  const seat = layout.seats.find((s) => s.id === seatId);

  let title = venue.name;
  let hint = in3d ? `${pick} a block of seats` : "Pick a seat";
  if (mode === "section" && section) {
    title = section.label;
    hint = in3d ? `${pick} a seat to see its view` : "Pick a seat";
  }
  if (mode === "seat" && seat) {
    const cat = venue.categories[seat.category];
    title = `${titleCase(seat.category)} · Row ${seat.row} · Seat ${seat.number}`;
    const price = cat ? `₹${cat.price}` : "";
    const notes = accessNotes(seat);
    const sold = occupancy?.seats[seat.id] === "sold" ? "Sold, preview only" : "";
    hint = (in3d ? [sold, price, ...notes, lookHint] : [sold, price, ...notes]).filter(Boolean).join(" · ");
  }
  const sc = mode === "seat" && seat ? scores?.seats[seat.id] : undefined;
  const scoreLine = sc ? [`View score ${sc.score}`, ...flagWords(sc.flags)].join(" · ") : null;

  return (
    <div
      data-testid="view-bar"
      tabIndex={-1}
      className="pointer-events-none absolute inset-x-0 top-0 z-10 flex items-center gap-3 bg-gradient-to-b from-black/80 via-black/50 to-transparent p-3 pb-8"
    >
      {mode === "overview" && homeHref ? (
        // the top of this page: Back goes to where the visitor came from (Jakob's law: Back is always top-left)
        <a href={homeHref} className="pointer-events-auto flex h-11 min-w-11 items-center rounded-full bg-white/10 px-4 text-sm font-medium text-white backdrop-blur transition hover:bg-white/20">
          Back
        </a>
      ) : (
        <button
          type="button"
          onClick={back}
          disabled={mode === "overview"}
          className="pointer-events-auto h-11 min-w-11 rounded-full bg-white/10 px-4 text-sm font-medium text-white backdrop-blur transition hover:bg-white/20 disabled:opacity-0"
        >
          Back
        </button>
      )}
      <div className="min-w-0 flex-1 text-white" aria-live="polite">
        <p className="truncate text-base font-semibold [text-shadow:0_1px_3px_rgba(0,0,0,0.9)]">{title}</p>
        {/* sits over a bright ceiling in seat view: near-white plus a soft shadow keeps it readable */}
        <p className="truncate text-xs text-white/90 [text-shadow:0_1px_3px_rgba(0,0,0,0.95)]">{hint}</p>
        {scoreLine && (
          <p data-testid="view-score" className="line-clamp-2 text-xs text-[#f5c542] [text-shadow:0_1px_3px_rgba(0,0,0,0.95)]">
            {scoreLine}
          </p>
        )}
      </div>
    </div>
  );
}
