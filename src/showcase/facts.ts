/**
 * The only figures on the page (spec: no number we cannot source). Results of other view-from-seat products, not
 * FocalPass's own; each quote was checked on its live page on 2026-12-06.
 */
export type Fact = { figure: string; label: string; source: string; quote: string; url: string };

export const FACTS: readonly Fact[] = [
  {
    figure: "+7.6%",
    label: "more bookings",
    source: "TickX, View from Seat",
    quote: "7.6% Increase in conversion rates",
    url: "https://www.tickx.com/solutions/view-from-seat",
  },
  {
    figure: "1 tier",
    label: "better seats booked",
    source: "Preevue A/B tests, The Stage, May 2026",
    quote: "people book a seat that, on average, is one tier better",
    url: "https://www.thestage.co.uk/promoted-content/ten-years-and-still-going-strong-how-preevue-became-a-quiet-industry-force",
  },
  {
    figure: "~0",
    label: "refund requests",
    source: "Elche CF with 3D Digital Venue",
    quote: "season ticket refund and change requests drop almost to zero",
    url: "https://3ddigitalvenue.com/es/how-elche-cf-eliminated-season-ticket-refunds-with-3d-seat-visualization/",
  },
];
