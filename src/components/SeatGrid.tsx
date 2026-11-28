"use client";

import { useMemo, useState } from "react";
import { useStore } from "zustand";
import type { Layout, Seat } from "@/venue/layout";
import type { Venue } from "@/venue/schema";
import type { ViewStore } from "@/state/view";
import type { Occupancy } from "@/state/occupancy";
import { ACCESS_BLUE } from "@/scene/AccessMarkers";
import { accessNotes } from "./seatLabel";

const titleCase = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

type Props = {
  venue: Venue;
  layout: Layout;
  store: ViewStore;
  occupancy: Occupancy;
  onPick(seat: Seat): void;
  className?: string;
};

const SOLD = "#16181d";

/**
 * 2D seat map, one section at a time (Hick's law), laid out like the flat grids people already know
 * from ticket apps (Jakob's law). Every seat is a 44 px button (Fitts's law).
 */
export function SeatGrid({ venue, layout, store, occupancy, onPick, className }: Props) {
  const selectedSection = useStore(store, (s) => s.sectionId);
  const seatId = useStore(store, (s) => s.seatId);
  const [tab, setTab] = useState(selectedSection ?? layout.sections[0]?.id);
  const section = layout.sections.find((s) => s.id === tab) ?? layout.sections[0];

  const rows = useMemo(() => {
    const ids = new Set(section?.seatIds);
    const byRow = new Map<string, Seat[]>();
    for (const s of layout.seats) if (ids.has(s.id)) byRow.set(s.row, [...(byRow.get(s.row) ?? []), s]);
    return [...byRow.entries()];
  }, [layout, section]);

  return (
    <div className={className} data-testid="seat-grid">
      <div role="tablist" aria-label="Sections" className="flex gap-2 overflow-x-auto px-3 pb-3">
        {layout.sections.map((s) => (
          <button
            key={s.id}
            role="tab"
            type="button"
            aria-selected={s.id === section?.id}
            onClick={() => setTab(s.id)}
            className={`h-11 shrink-0 rounded-full px-4 text-sm font-medium transition ${
              s.id === section?.id ? "bg-white text-[#0b0d12]" : "bg-white/10 text-white/80 hover:bg-white/15"
            }`}
          >
            {s.label}
          </button>
        ))}
      </div>

      <div className="mx-3 mb-4 rounded-sm bg-gradient-to-b from-white/70 to-white/10 py-1 text-center text-[10px] font-semibold tracking-[0.3em] text-[#0b0d12]">
        SCREEN
      </div>

      <div className="overflow-x-auto px-3 pb-24">
        <div className="mx-auto flex w-max flex-col gap-1.5">
          {rows.map(([row, seats]) => (
            <div key={row} className="flex items-center gap-1.5">
              <span className="w-5 shrink-0 text-center text-xs font-semibold text-white/50">{row}</span>
              {seats.map((s) => {
                const cat = venue.categories[s.category];
                const selected = s.id === seatId;
                const status = occupancy.seats[s.id] ?? "available";
                const sold = status === "sold";
                const notes = accessNotes(s).map((n) => n.toLowerCase());
                const wheelchair = s.access === "wheelchair";
                // aisle side shown as an inner edge; access seats get the access blue outline
                const edges = [
                  s.blockStart && s.aisle ? "inset 3px 0 0 rgba(255,255,255,0.55)" : "",
                  s.blockEnd && s.aisle ? "inset -3px 0 0 rgba(255,255,255,0.55)" : "",
                  s.access ? `0 0 0 2px ${ACCESS_BLUE}` : "",
                ].filter(Boolean);
                // Sold seats stay tappable: opening one previews its view, it does not book it.
                return (
                  <button
                    key={s.id}
                    type="button"
                    data-status={status}
                    aria-label={`${titleCase(s.category)} Row ${s.row} Seat ${s.number}${notes.length ? ", " + notes.join(", ") : ""}${sold ? ", sold" : ""}`}
                    aria-pressed={selected}
                    onClick={() => onPick(s)}
                    style={{
                      // a sold wheelchair space must read as sold; the access blue stays as its outline
                      backgroundColor: selected ? "#ffffff" : sold ? SOLD : wheelchair ? ACCESS_BLUE : cat?.color,
                      boxShadow: edges.join(", ") || undefined,
                    }}
                    className={`flex size-11 items-center justify-center rounded-md text-xs font-semibold shadow-sm ring-white transition hover:ring-2 focus-visible:ring-2 focus-visible:outline-none ${
                      sold && !selected ? "text-white/35 ring-1 ring-white/10" : "text-[#0b0d12]"
                    }`}
                  >
                    {wheelchair ? (
                      <span
                        aria-hidden
                        className="text-base"
                        style={{ color: selected ? ACCESS_BLUE : sold ? "rgba(255,255,255,0.35)" : "#ffffff" }}
                      >
                        ♿
                      </span>
                    ) : (
                      s.number
                    )}
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
