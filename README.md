# Mochi Drop Run: Lead the Ring, Drop Low ×2 — 6 Routes · 18 Islands

![make.fun](https://make.fun/badge/best-flight-game-20261220-1200.svg)
![rank](https://make.fun/badge/best-flight-game-20261220-1200/honeyboo7/nuomici-drop-run/rank.svg)
![reward](https://make.fun/badge/best-flight-game-20261220-1200/honeyboo7/nuomici-drop-run/reward.svg)

**Lead the ring. Drop low ×2. Land home.**

A dusk postal flight game. You fly a little pink mail plane over a glittering
coast at sunset, line the dashed **lead ring** — the honest predicted landing
point, wind and all — up with the glowing drop zone, and let the parcel go.
Drop low for a **LOW PASS ×2**, deliver to three island villages, then come
home and grease the landing on the home strip.

Entered in [make.fun's best flight game](https://make.fun/bounty/best-flight-game-20261220-1200).

## The run

- **6 dusk routes, 18 island drop zones**, each route with its own palette,
  heading and crosswind to correct for.
- **3 parcels per run.** Landing distance judges every drop:
  BULLSEYE / PERFECT / GOOD / MISS, doubled below 70 m.
- **The lead ring never lies** — it is simulated with the same parcel
  physics (canopy drag, wind drift) that the parcel itself falls with.
- **Return leg:** after the third drop, land slow and aligned on the home
  strip. Bounce it and you go around; ditch and the flight is over.
- Chase view over recognisable terrain — lighthouse, villages, glitter path
  on the sea — with altitude, speed and heading always lit on the HUD.

## Controls

- **A / D** or arrow keys (or mouse) — steer
- **W / S** — climb and dive
- **Shift / Ctrl** — throttle
- **SPACE** or click — drop the parcel
- **ENTER** — start / take off / fly again

## Run it

Static files, no build step, no network:

```sh
node serve.ts   # http://localhost:8080
```

Hand-in (writes `game/`, `screenshots/` and `dossier.json` to the output dir):

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

MIT licensed. Built fresh for the competition; all art is drawn in code.
