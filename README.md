# FocalPass

See the screen from your seat before you book it.

FocalPass is a 3D seat-view demo for ticketing. Open a cinema, tap any seat, and the
camera flies there and shows you the real view at eye level: how big the screen is,
how far you have to look up, whose head is in the way. Every seat also gets a score,
so "is Row F too close?" has an answer before you pay.

## What it does

- **The hall is built from data.** One venue JSON (240 seats, two tiers, aisles,
  recliners, wheelchair and companion spaces) drives the 3D hall, the 2D seat map and
  the scores.
- **Fly to any seat and look around** at eye level, with a recline toggle on recliner
  seats. Desktop goes overview, then section, then seat; phones get a 3D view and a
  thumb-sized 2D seat map.
- **Seat scores, 0 to 100**, from sightline clearance (C-value), vertical and
  horizontal viewing angle, and distance off-centre.
- **A 10-second opening**, rendered in Blender and cross-faded frame-exact into the
  live WebGL hall, followed by a short guided tour of the best and worst seats.
- **It degrades properly.** Reduced motion skips the animation, and a phone without
  WebGL gets the full 2D seat map instead of a blank canvas.

## Stack

Next.js 16, React 19, TypeScript, three.js with react-three-fiber and drei, zustand,
zod. The seat and hall kit and the opening are built by Python scripts that drive
Blender, so every asset can be rebuilt from source.

## Testing

- 186 unit tests (Vitest): layout, scores, camera paths, tour state.
- Browser tests (Playwright) at desktop 1440 and phone widths 360 and 390.
- Production-build budget tests for draw calls and triangle counts.
- Checked on a budget Android phone (Adreno 619): 50 to 60 fps through the opening
  and the tour.

## Run it

```bash
pnpm install
pnpm dev          # http://localhost:3100
pnpm test         # unit tests
pnpm e2e          # browser tests
pnpm e2e:prod     # production build checks
```

## Status

The cinema is done. Next: an arena, a cricket stadium and a theatre with a balcony from
the same engine, then booking with seat holds.

## Credits

Sounds are CC0 from Freesound, and the title font is Big Shoulders (SIL OFL 1.1). Full
list in [art/opening/SOUNDS.md](art/opening/SOUNDS.md) and
[art/opening/CREDITS.md](art/opening/CREDITS.md).

## Licence

Copyright (c) 2026 Vibhanshu Pandey. All rights reserved. The code is public to read;
no licence is granted to copy, modify or redistribute it.
