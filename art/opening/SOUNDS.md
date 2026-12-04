# Opening sound sources

All sources are CC0 (public domain). Downloaded 2026-12-03 into `art/opening/raw/<layer>/` (git-ignored);
`python art/opening/build_audio.py` turns them into `public/opening/audio/`. Freesound files are the
site's HQ OGG previews (API token download); the licence was read from the Freesound API `license` field.

| Layer | File | Source | Author | Licence | Use |
|---|---|---|---|---|---|
| clack | 407318.ogg | https://freesound.org/people/kyles/sounds/407318/ | kyles | CC0 1.0 | not used since 2026-12-04 (reel already mounted) |
| clack (edge) | 536781.ogg | https://freesound.org/people/egomassive/sounds/536781/ | egomassive | CC0 1.0 | not used since 2026-12-04 |
| reel | bigsoundbank-0065.ogg | https://bigsoundbank.com/35mm-cinema-projector-1-s0065.html | Joseph Sardin (BigSoundBank) | CC0 | its switch click = the press, then the motor spin-up (0.01-2.51 s); the same click (0.01-0.31 s) is the lights-off layer at 2.0 s |
| strike | 800355.ogg | https://freesound.org/people/MamickaBeeGames/sounds/800355/ | MamickaBeeGames | CC0 1.0 | heavy power switch click (2.42 s) |
| hum | 740085.ogg | https://freesound.org/people/FOSSarts/sounds/740085/ | FOSSarts | CC0 1.0 | transformer hum, looped |
| note | 48025.ogg | https://freesound.org/people/smoseson/sounds/48025/ | smoseson | CC0 1.0 | one bowed cello C2, held + pitched fifth/octave for the closing chord |
| room | (generated) | ffmpeg anoisesrc brown noise, low-passed | - | - | empty-hall air |
