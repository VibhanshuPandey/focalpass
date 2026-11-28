"use client";

import { useStore } from "zustand";
import type { Layout } from "@/venue/layout";
import type { ViewStore } from "@/state/view";
import type { LightingState } from "@/venue/lighting";
import type { PictureFormat } from "@/venue/screen";

type Option<T extends string> = { value: T; label: string };

const pill = (on: boolean, accent = false) =>
  `h-11 shrink-0 rounded-full px-4 text-sm font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white ${
    on ? (accent ? "bg-[#ffb347] text-[#0b0d12]" : "bg-white text-[#0b0d12]") : "text-white/80 hover:text-white"
  }`;

/** A segmented control as a radio group: arrow keys are left to the browser's button focus order. */
function Segmented<T extends string>(props: { label: string; value: T; options: Option<T>[]; onChange(v: T): void; accent?: boolean }) {
  return (
    <div role="radiogroup" aria-label={props.label} className="flex shrink-0 gap-1 rounded-full bg-black/55 p-1 ring-1 ring-white/10 backdrop-blur">
      {props.options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={props.value === o.value}
          onClick={() => props.onChange(o.value)}
          className={pill(props.value === o.value, props.accent)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

const LIGHTS: Option<LightingState>[] = [
  { value: "preshow", label: "Pre-show" },
  { value: "trailers", label: "Trailers" },
  { value: "film", label: "Film" },
];
const PICTURE: Option<PictureFormat>[] = [
  { value: "scope", label: "Scope" },
  { value: "flat", label: "Flat" },
];
const RECLINE: Option<"up" | "down">[] = [
  { value: "up", label: "Upright" },
  { value: "down", label: "Reclined" },
];

/**
 * Seat view controls in the bottom thumb zone (Fitts's law), most used first (Serial position):
 * Recline (recliners only, accented: Von Restorff), Lights, Picture, Audience. Each control has at
 * most three choices (Hick's law) and looks like a phone settings switch (Jakob's law). On narrow
 * phones the row scrolls sideways.
 */
export function SeatDock({ layout, store }: { layout: Layout; store: ViewStore }) {
  const seatId = useStore(store, (s) => s.seatId);
  const recline = useStore(store, (s) => s.recline);
  const lighting = useStore(store, (s) => s.lighting);
  const format = useStore(store, (s) => s.format);
  const audience = useStore(store, (s) => s.audience);
  const seat = layout.seats.find((s) => s.id === seatId);
  const st = store.getState();

  return (
    <div
      role="toolbar"
      aria-label="Seat view controls"
      className="pointer-events-auto flex max-w-full gap-2 overflow-x-auto px-3 pb-1 select-none [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
    >
      {seat?.seatType === "recliner" && (
        <Segmented label="Recline" value={recline > 0.5 ? "down" : "up"} options={RECLINE} accent onChange={(v) => st.setRecline(v === "down" ? 1 : 0)} />
      )}
      <Segmented label="Lights" value={lighting} options={LIGHTS} onChange={(v) => st.setLighting(v)} />
      <Segmented label="Picture" value={format} options={PICTURE} onChange={(v) => st.setFormat(v)} />
      <div className="flex shrink-0 rounded-full bg-black/55 p-1 ring-1 ring-white/10 backdrop-blur">
        <button type="button" aria-pressed={audience} onClick={() => st.setAudience(!audience)} className={pill(audience)}>
          Audience
        </button>
      </div>
    </div>
  );
}
