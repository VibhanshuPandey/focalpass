"use client";

export type Display = "3d" | "grid";

/** Segmented 3D / Seats switch, placed in the thumb zone at the bottom (Fitts's law). */
export function ModeToggle({ value, onChange }: { value: Display; onChange(v: Display): void }) {
  const item = (v: Display, label: string) => (
    <button
      type="button"
      aria-pressed={value === v}
      onClick={() => onChange(v)}
      className={`h-11 min-w-20 rounded-full px-5 text-sm font-semibold transition ${
        value === v ? "bg-white text-[#0b0d12]" : "text-white/80 hover:text-white"
      }`}
    >
      {label}
    </button>
  );
  return (
    <div
      role="group"
      aria-label="View mode"
      className="pointer-events-auto flex gap-1 rounded-full bg-black/55 p-1 shadow-lg ring-1 ring-white/10 backdrop-blur"
    >
      {item("3d", "3D")}
      {item("grid", "Seats")}
    </div>
  );
}
