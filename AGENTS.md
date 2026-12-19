<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# FocalPass rules

Design: docs/superpowers/specs/2026-11-25-focalpass-design.md. Plans: docs/superpowers/plans/.

- Git user "Vibhanshu Pandey" <pandeyvibhanshu007@gmail.com>. No AI co-author or attribution lines in commits. No remote, no push unless the owner asks. Not hosted until every phase is done.
- TypeScript strict, no `any` (eslint error).
- Eye height 1.15 m above the seat; look-at = screen centre; FOV 70 deg.
- Seat tap targets at least 44 x 44 CSS px in the 2D grid.
- One InstancedMesh per tier: seat draw calls = number of tiers.
- Camera moves are eased, never snapped (except prefers-reduced-motion).
- The 3D canvas never traps vertical page scroll on phones.
- Every UI change: check desktop 1440x900 and phones 360x640, 390x664 before commit; name the UX law behind each UI decision in the commit body.
- Dev tools (leva, stats) load only in development.
- Seats and hall come from the Blender kit (`public/models/kit`, rebuilt by `pnpm art:build`); no crowds or video until phase 6.
- Browser tests render on the machine's GPU; set `E2E_SWIFTSHADER=1` to force software WebGL (about 1 FPS with the kit, so time-bound tests fail there).

## Seat scores

Seat scores come from the seat inspector (`pnpm inspect`, headless Blender, art/inspector). After any venue change, run it and commit `src/venue/scores/<venue>.json`; until then the site shows no scores (the file's venueHash no longer matches). Never edit the scores file by hand.
