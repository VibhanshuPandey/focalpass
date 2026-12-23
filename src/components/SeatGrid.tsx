"use client";

import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { useStore } from "zustand";
import type { Layout, Seat } from "@/venue/layout";
import type { Venue } from "@/venue/schema";
import type { ViewStore } from "@/state/view";
import type { Occupancy } from "@/state/occupancy";
import { ACCESS_BLUE } from "@/scene/AccessMarkers";
import { accessNotes } from "./seatLabel";
import type { Scores } from "@/venue/scores";
import { bestInCategory } from "@/venue/scores";
import { topSeatIds } from "@/venue/minimap";
import { PriceLegend } from "./PriceLegend";
import { SELECTED, SOLD, SOLD_STRIKE } from "./seatColours";

const titleCase = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

type Props = {
  venue: Venue;
  layout: Layout;
  store: ViewStore;
  occupancy: Occupancy;
  onPick(seat: Seat): void;
  /** Inspector view scores; null when the venue has none (or they are stale): nothing about scores shows. */
  scores?: Scores | null;
  /** Opening a tab also selects that section (view bar follows). Off in the phone sheet: browsing it must not move the 3D view. */
  followTab?: boolean;
  className?: string;
  style?: CSSProperties;
};

const STAR = "#f5c542";

/**
 * 2D seat map, one section at a time (Hick's law), laid out like the flat grids people already know
 * from ticket apps (Jakob's law). Every seat is a 44 px button (Fitts's law). With inspector scores,
 * the best seat(s) of each category carry the only star (Von Restorff), and one "Best views" chip
 * dims everything outside the top 10% of its category (Hick's law: one choice, no extra screen).
 */
export function SeatGrid({ venue, layout, store, occupancy, onPick, scores, followTab = true, className, style }: Props) {
  const selectedSection = useStore(store, (s) => s.sectionId);
  const seatId = useStore(store, (s) => s.seatId);
  const [tab, setTab] = useState(selectedSection ?? layout.sections[0]?.id);
  // Keep the view bar on the open tab; in seat view the bar names the seat, so the store is left alone.
  const openTab = (id: string) => {
    setTab(id);
    if (followTab && store.getState().mode !== "seat") store.getState().selectSection(id);
  };
  const section = layout.sections.find((s) => s.id === tab) ?? layout.sections[0];
  const bestOnly = useStore(store, (s) => s.bestOnly);
  const setBestOnly = store.getState().setBestOnly;
  const best = useMemo(() => {
    if (!scores) return new Set<string>();
    return new Set(Object.keys(venue.categories).flatMap((c) => bestInCategory(scores, c)));
  }, [scores, venue]);
  const top = useMemo(() => (scores ? topSeatIds(scores) : new Set<string>()), [scores]);

  /** Seats inside the top 10% of their category, per section: where "Best views" has something to show. */
  const topPerSection = useMemo(() => {
    const n: Record<string, number> = {};
    for (const s of layout.seats) if (top.has(s.id)) n[s.sectionId] = (n[s.sectionId] ?? 0) + 1;
    return n;
  }, [layout, top]);
  const toggleBest = () => {
    const on = !bestOnly;
    setBestOnly(on);
    // Nothing to show here: jump to the block holding the most top seats instead of a fully dimmed map.
    if (on && section && !topPerSection[section.id]) {
      const top = Object.entries(topPerSection).sort((a, b) => b[1] - a[1])[0]?.[0];
      if (top) openTab(top);
    }
  };

  // The open tab can sit past the right edge of the strip (the phone sheet opens on Recliners Right):
  // scroll the strip itself so it is in view, never the page.
  const tabs = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const list = tabs.current;
    const el = list?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (!list || !el) return;
    list.scrollLeft = el.offsetLeft - (list.clientWidth - el.offsetWidth) / 2;
  }, [section?.id]);

  const rows = useMemo(() => {
    const ids = new Set(section?.seatIds);
    const byRow = new Map<string, Seat[]>();
    for (const s of layout.seats) if (ids.has(s.id)) byRow.set(s.row, [...(byRow.get(s.row) ?? []), s]);
    return [...byRow.entries()];
  }, [layout, section]);

  return (
    <div className={className} style={style} data-testid="seat-grid">
      <div ref={tabs} role="tablist" aria-label="Sections" className="relative flex gap-2 overflow-x-auto px-3 pb-3">
        {layout.sections.map((s) => (
          <button
            key={s.id}
            role="tab"
            type="button"
            aria-selected={s.id === section?.id}
            onClick={() => openTab(s.id)}
            className={`h-11 shrink-0 rounded-full px-4 text-sm font-medium transition ${
              s.id === section?.id ? "bg-white text-[#0b0d12]" : "bg-white/10 text-white/80 hover:bg-white/15"
            }`}
          >
            {s.label}
            {bestOnly && !!topPerSection[s.id] && (
              <span aria-hidden data-testid="tab-best" className="ml-1.5" style={{ color: s.id === section?.id ? "#0b0d12" : STAR }}>
                ★
              </span>
            )}
          </button>
        ))}
      </div>

      {scores && (
        <div className="flex items-center gap-2 px-3 pb-3">
          <button
            type="button"
            aria-pressed={bestOnly}
            onClick={toggleBest}
            className={`h-11 rounded-full px-4 text-sm font-medium ring-1 transition ${
              bestOnly ? "bg-[#f5c542] text-[#0b0d12] ring-[#f5c542]" : "text-white/85 ring-white/25 hover:bg-white/10"
            }`}
          >
            <span aria-hidden className="mr-1.5">★</span>Best views
          </button>
        </div>
      )}

      <div className="px-3 pb-3">
        <PriceLegend venue={venue} compact />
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
                const sc = scores?.seats[s.id];
                const isBest = best.has(s.id);
                const dim = !!sc && bestOnly && !top.has(s.id);
                const scoreNote = sc ? `, view score ${sc.score}${isBest ? `, best view in ${titleCase(s.category)}` : ""}` : "";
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
                    data-dim={dim ? "true" : "false"}
                    aria-label={`${titleCase(s.category)} Row ${s.row} Seat ${s.number}${notes.length ? ", " + notes.join(", ") : ""}${sold ? ", sold" : ""}${scoreNote}`}
                    aria-pressed={selected}
                    onClick={() => onPick(s)}
                    style={{
                      // a sold wheelchair space must read as sold; the access blue stays as its outline
                      backgroundColor: selected ? SELECTED : sold ? SOLD : wheelchair ? ACCESS_BLUE : cat?.color,
                      backgroundImage: sold && !selected ? SOLD_STRIKE : undefined,
                      boxShadow: edges.join(", ") || undefined,
                    }}
                    className={`relative flex size-11 items-center justify-center rounded-md ${dim ? "opacity-25" : ""} text-xs font-semibold shadow-sm ring-white transition hover:ring-2 focus-visible:ring-2 focus-visible:outline-none ${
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
                    {isBest && (
                      <span
                        aria-hidden
                        data-testid="best-star"
                        className="absolute -top-1.5 -right-1.5 flex size-4 items-center justify-center rounded-full text-[10px] leading-none text-[#0b0d12] shadow"
                        style={{ backgroundColor: STAR }}
                      >
                        ★
                      </span>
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
