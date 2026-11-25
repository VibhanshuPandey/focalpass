import type { Venue } from "@/venue/schema";

const titleCase = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export function PriceLegend({ venue }: { venue: Venue }) {
  return (
    <ul className="flex flex-wrap gap-x-5 gap-y-2 text-sm text-white/80">
      {Object.entries(venue.categories).map(([key, c]) => (
        <li key={key} className="flex items-center gap-2">
          <span className="size-3 rounded-sm" style={{ backgroundColor: c.color }} />
          {titleCase(key)} <span className="text-white/50">₹{c.price}</span>
        </li>
      ))}
    </ul>
  );
}
