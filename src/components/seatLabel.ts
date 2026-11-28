import type { Seat } from "@/venue/layout";

/** Access notes for a seat, in the words the grid, the view bar and screen readers use. */
export function accessNotes(seat: Seat): string[] {
  const out: string[] = [];
  if (seat.access === "wheelchair") out.push("Wheelchair space");
  if (seat.access === "companion") out.push("Companion seat");
  if (seat.aisle) out.push("Aisle seat");
  return out;
}
