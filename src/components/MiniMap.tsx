"use client";

import { useMemo, useRef, useState } from "react";
import { useStore } from "zustand";
import type { Layout, Seat } from "@/venue/layout";
import type { Venue } from "@/venue/schema";
import type { ViewStore } from "@/state/view";
import type { Occupancy } from "@/state/occupancy";
import type { Scores } from "@/venue/scores";
import { mapBox, nearestSeat, topSeatIds } from "@/venue/minimap";
import { ACCESS_BLUE } from "@/scene/AccessMarkers";
import { SeatGrid } from "./SeatGrid";

const SOLD = "#2a2d35";
const SEAT_R = 0.24;
/** Millimetres: server (Node) and browser trig differ in the last digits, which breaks hydration. */
const mm = (v: number) => Math.round(v * 1000) / 1000;

type Props = {
  venue: Venue;
  layout: Layout;
  store: ViewStore;
  occupancy: Occupancy;
  scores?: Scores | null;
  onPick(seat: Seat): void;
};

/** Top-down seat dots in hall metres (x across, z away from the screen, so the screen sits on top). */
export function MiniMapSvg({ venue, layout, store, occupancy, scores, onPick, hover = true, className = "", onHot }: Props & { hover?: boolean; className?: string; onHot?: (seat: Seat | null) => void }) {
  const mode = useStore(store, (s) => s.mode);
  const sectionId = useStore(store, (s) => s.sectionId);
  const seatId = useStore(store, (s) => s.seatId);
  const bestOnly = useStore(store, (s) => s.bestOnly);
  const box = useMemo(() => mapBox(layout), [layout]);
  const top = useMemo(() => (scores ? topSeatIds(scores) : null), [scores]);
  const svg = useRef<SVGSVGElement>(null);
  const [hot, setHotState] = useState<Seat | null>(null);
  const setHot = (s: Seat | null) => {
    setHotState(s);
    onHot?.(s);
  };

  const toHall = (e: React.PointerEvent | React.MouseEvent) => {
    const m = svg.current?.getScreenCTM();
    if (!m) return null;
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
    return nearestSeat(layout, p.x, p.y);
  };
  const w = box.maxX - box.minX;
  const h = box.maxZ - box.minZ;
  const screenHalf = venue.screen.width / 2;
  const current = layout.seats.find((s) => s.id === seatId);

  return (
    <svg
      ref={svg}
      viewBox={`${mm(box.minX)} ${mm(box.minZ)} ${mm(w)} ${mm(h)}`}
      className={`block w-full ${hover ? "cursor-pointer" : ""} ${className}`}
      aria-hidden
      onPointerMove={hover ? (e) => setHot(toHall(e)) : undefined}
      onPointerLeave={hover ? () => setHot(null) : undefined}
      onClick={(e) => {
        const s = toHall(e);
        if (s) onPick(s);
      }}
    >
      <rect x={mm(-screenHalf)} y={mm(box.minZ + 0.15)} width={mm(screenHalf * 2)} height={0.25} rx={0.12} fill="#e8e6e1" opacity={0.85} />
      {layout.seats.map((s) => {
        const status = occupancy.seats[s.id] ?? "available";
        const isCurrent = s.id === seatId;
        const dim = bestOnly && !!top && !top.has(s.id);
        const off = mode === "section" && !!sectionId && s.sectionId !== sectionId;
        const fill = status === "sold" ? SOLD : s.access === "wheelchair" ? ACCESS_BLUE : venue.categories[s.category]?.color;
        return (
          <circle
            key={s.id}
            data-seat={s.id}
            data-current={isCurrent ? "true" : "false"}
            data-dim={dim ? "true" : "false"}
            data-status={status}
            cx={mm(s.position[0])}
            cy={mm(s.position[2])}
            r={SEAT_R}
            fill={fill}
            opacity={dim ? 0.18 : off ? 0.45 : 1}
          />
        );
      })}
      {current && (
        <circle cx={current.position[0]} cy={current.position[2]} r={0.42} fill="#ffffff" stroke="#0b0d12" strokeWidth={0.1} pointerEvents="none" />
      )}
      {hot && hot.id !== seatId && (
        <circle cx={hot.position[0]} cy={hot.position[2]} r={0.4} fill="none" stroke="#ffffff" strokeWidth={0.12} pointerEvents="none" />
      )}
    </svg>
  );
}

const chip = (on: boolean) =>
  `h-9 rounded-full px-3 text-xs font-semibold ring-1 transition ${on ? "bg-[#f5c542] text-[#0b0d12] ring-[#f5c542]" : "text-white/85 ring-white/25 hover:bg-white/10"}`;

/**
 * Desktop mini seat map under the view bar (Fitts's law / minimize target distance: one click from 3D to any
 * seat; Jakob's law: the corner minimap people know from games and maps). Your seat is the one white dot
 * (Von Restorff). Phones get the thumbnail + full grid sheet instead (MiniMapPhone).
 */
export function MiniMap(props: Props) {
  const [open, setOpen] = useState(true);
  const [hot, setHot] = useState<Seat | null>(null);
  const bestOnly = useStore(props.store, (s) => s.bestOnly);
  if (!open)
    return (
      <div data-testid="minimap" className="pointer-events-auto absolute top-20 left-3 z-10 hidden md:block">
        <button type="button" aria-label="Show seat map" onClick={() => setOpen(true)} className={`${chip(false)} bg-black/60 backdrop-blur`}>
          Seat map <span aria-hidden>+</span>
        </button>
      </div>
    );
  return (
    <div
      data-testid="minimap"
      className="pointer-events-auto absolute top-20 left-3 z-10 hidden w-64 rounded-xl bg-black/60 p-2 ring-1 ring-white/10 backdrop-blur md:block"
    >
      <div className="flex items-center gap-2">
        <span className="flex-1 pl-1 text-xs font-semibold whitespace-nowrap text-white/80">Seat map</span>
        {props.scores && (
          <button type="button" aria-pressed={bestOnly} onClick={() => props.store.getState().setBestOnly(!bestOnly)} className={`${chip(bestOnly)} whitespace-nowrap`}>
            <span aria-hidden className="mr-1">★</span>Best views
          </button>
        )}
        <button
          type="button"
          aria-label="Hide seat map"
          onClick={() => setOpen(false)}
          className="size-9 rounded-full text-base font-semibold text-white/80 ring-1 ring-white/25 hover:bg-white/10"
        >
          <span aria-hidden>−</span>
        </button>
      </div>
      {/* Height capped to the stage: below the view bar and above the dock + toggle (~19rem in all), so short
          screens (landscape phones, 600 px laptops) shrink the map instead of running it into the dock. */}
      <div className="mt-2">
        <MiniMapSvg {...props} onHot={setHot} className="max-h-[calc(100svh-21rem)]" />
      </div>
      {/* The hovered seat's readout sits on its own line under the map (it used to be drawn inside the map, over the
          back rows); the line is always there so the panel does not jump as the pointer moves (Proximity). */}
      <p data-testid="minimap-hot" aria-live="polite" className="mt-1 h-5 truncate pl-1 text-xs text-white/85">
        {hot ? `Row ${hot.row} · Seat ${hot.number}${props.scores?.seats[hot.id] ? ` · view ${props.scores.seats[hot.id].score}` : ""}` : <span className="text-white/45">Point at a seat</span>}
      </p>
    </div>
  );
}

/**
 * Phones: the map's dots are far below a 44 px target (Fitts's law), so the corner shows a thumbnail that
 * opens the full seat grid as a sheet over the 3D view. Picking a seat flies there and closes the sheet.
 */
export function MiniMapPhone(props: Props) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        aria-label="Open seat map"
        onClick={() => setOpen(true)}
        className="pointer-events-auto absolute top-24 left-3 z-10 w-14 rounded-lg bg-black/60 p-1.5 ring-1 ring-white/15 backdrop-blur md:hidden"
      >
        <span className="pointer-events-none block">
          <MiniMapSvg {...props} hover={false} onPick={() => {}} />
        </span>
      </button>
      {open && (
        <div role="dialog" aria-modal="true" aria-label="Seat map" className="absolute inset-0 z-30 flex flex-col bg-[#0b0d12]/95 backdrop-blur md:hidden">
          {/* Close on the left, like Back and where the thumbnail was tapped (minimize target distance). */}
          <div className="flex items-center gap-3 p-3">
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="h-11 min-w-11 rounded-full bg-white/10 px-4 text-sm font-medium text-white hover:bg-white/20"
            >
              Close
            </button>
            <p className="flex-1 text-base font-semibold text-white">Seat map</p>
          </div>
          <SeatGrid
            venue={props.venue}
            layout={props.layout}
            store={props.store}
            occupancy={props.occupancy}
            scores={props.scores}
            onPick={(seat) => {
              props.onPick(seat);
              setOpen(false);
            }}
            followTab={false}
            className="min-h-0 flex-1 overflow-y-auto"
          />
        </div>
      )}
    </>
  );
}
