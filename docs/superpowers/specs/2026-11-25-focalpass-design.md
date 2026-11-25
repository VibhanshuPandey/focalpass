# FocalPass: design

Date: 2026-11-25. Owner: Vibhanshu Pandey. Status: approved by owner 2026-11-25.
Sources: `Documents/Projects/agent-session-handoff.md`, `portfolio-roadmap-and-session-notes.md`, `ticketing-research-2026-11-22.md`, `ticketing-handoff-prompt.md`.

## Intent

A 3D "view from your seat" ticket booking web app. Personal learning project and flagship portfolio piece. A visitor picks a venue, sees it in 3D, taps a section, flies down to a seat's eye level, sees exactly what that seat sees, then holds and buys it (test payments).

Why it exists: the commercial products (Preevue, 3D Digital Venue, seats.io, SeatLayer) prove the idea sells, and the ~8 open-source attempts all fail in the same three places: they break on phones, they do one venue type, and none has a real tested booking backend. FocalPass is the one that does all three properly.

## Goals

1. One engine, four venues: cinema, basketball arena, cricket stadium, theatre with balcony. Each venue is a JSON file; geometry is generated from it. No per-venue 3D models.
2. Seat view: camera at seat position + 1.15 m, looking at the screen/stage/pitch centre, FOV 65-75 deg, eased fly-in (no snaps).
3. Three-step navigation: venue overview -> section focus -> seat view. Nobody picks one seat out of thousands directly (Hick's law).
4. Phones are first-class: a one-tap toggle between the 3D section view and a 2D pan/pinch seat grid like BookMyShow (Jakob's law). Seat tap targets at least 44 px (Fitts's law). The canvas never traps page scroll.
5. Real booking: 10-minute seat holds with a countdown, live seat status for every viewer, Razorpay TEST checkout, QR e-ticket, a scanner page.
6. Proof it is not a toy ("kill metric"): an automated test where 50 simultaneous buyers try to hold the same seat and exactly one wins.
7. 60 FPS on a mid-range phone at 390 px: one InstancedMesh per tier.

## Non-goals

Real payments, real events, real venues' exact layouts, user accounts beyond what checkout needs, native apps, translation.

## Anti-goals (would make it a failure even if it works)

- Looks like a three.js tech demo with a form bolted on.
- Unusable on a phone (scroll trap, tiny seats, overheating).
- Copies the ascenta.studio reel's design; only the idea is borrowed.
- Concurrency claims without the test that proves them.

## Constraints

- Free tiers only: Vercel Hobby + Supabase free. No paid services.
- Private GitHub repo under VibhanshuPandey; push only when the owner asks; commit email pandeyvibhanshu007@gmail.com; no AI attribution in commits.
- Every UI change checked on desktop (1440) and phone (360x640, 390x664) before commit; UI decisions name the UX law behind them.

## Approaches considered

1. **All TypeScript in one Next.js repo (chosen).** Booking logic in Next route handlers over Supabase Postgres with row locks. One deploy, fastest path to the 3D part, which is the point. Seat-hold code lives in one isolated module so it can be ported later.
2. Rust booking server (Axum + sqlx) beside a Next.js frontend. Good for learning Rust, but two deploys and a second free host (Fly/Render) before anything visible exists. Deferred: can replace the isolated module later.
3. Use seats.io / SeatLayer for the map. Rejected: paid, closed, and it removes the part that makes this a portfolio piece.

## Decided

- Name: **focalpass** (seatorbit is taken by a 3D arena repo; focalpass is free on GitHub, npm and .com as of 2026-11-25; trademark not checked).
- Folder `C:\Users\pande\Documents\Projects\focalpass`.
- Stack: Next.js 15 App Router, TypeScript strict (no `any`), Tailwind; React Three Fiber + drei; r3f-perf + leva in dev only; Supabase Postgres + Drizzle + Supabase Realtime; Razorpay test mode; `qrcode` + `html5-qrcode`; Vitest + Playwright.
- Holds: Postgres `SELECT ... FOR UPDATE` (or a unique partial index on active holds) with a 10-minute TTL.
- Build order:
  1. Cinema in 3D + view from any seat, desktop and phone. No backend.
  2. Arena, cricket oval, theatre with balcony from the same engine.
  3. Booking: holds + countdown, Realtime status, Razorpay test checkout, 50-buyer test.
  4. QR tickets + scanner page.
  5. Admin: create event, paint price zones, sales view.
  6. Polish, performance pass, portfolio case study.
- Each phase ends with a running demo shown to the owner on desktop and phone before commit.

## Venue data (sketch)

```json
{
  "name": "Grand Cinema", "type": "cinema",
  "screen": { "width": 16, "height": 7, "curveRadius": 22, "elevation": 1.2 },
  "tiers": [{
    "name": "Stalls", "rakeStepY": 0.32, "rowSpacingZ": 1.0, "curveRadius": 20,
    "rows": [{ "label": "A", "seats": 16, "aisles": [4, 12], "category": "Silver", "price": 250 }]
  }]
}
```

Arena and cricket need sections arranged around a centre (bowl), not rows facing one screen; the schema gets a section/bowl form in phase 2. The same data drives the 3D view and the 2D grid, and seat ids are stable so bookings survive layout edits.

## Look of the seat view (owner, 2026-11-25)

Clean first: plain procedural shapes, good lighting, coloured seats, a recognisable screen/stage/pitch. Realism (textures, crowds, screen content, blocked views from pillars and balcony overhangs) is a phase 6 polish item.

## Builder's calls (settled during review, owner can override)

- **Venue sizes:** cinema ~250, theatre with balcony ~900, basketball arena ~18,000, cricket stadium ~30,000. Big venues need level of detail (far sections drawn as blocks until focused) and the 2D grid shows one section at a time.
- **Group booking:** one buyer holds 1-6 seats at once, all or nothing, inside one transaction with seats locked in id order (no deadlocks).
- **Buyers:** anonymous guest session (Supabase anonymous auth) owns the hold and survives refresh; email asked at checkout for the ticket. Admin and scanner pages need a staff email login.
- **Payment after expiry:** opening checkout extends the hold once, to 15 minutes total. The Razorpay webhook, not the browser, confirms the sale. If payment lands after the hold is gone, the order is marked refund-due (test mode, no real refund).
- **50-buyer test:** runs against the route handlers on local Supabase in CI-style runs, plus one manual run against the deployed site at the end of phase 3.
- **Events:** seat status and prices belong to an event (showtime), not the venue. Venue JSON gives default price categories; an event copies and overrides them. Events are seeded by a script until the admin page exists.
- **Live status:** one Realtime channel per event; updates are batched, so the free tier's message limits hold.

## Left to the builder

Exact schema field names, geometry maths, camera easing curve, colour/material style, component structure, DB table design, hold implementation detail (lock vs unique index), test tooling layout.
