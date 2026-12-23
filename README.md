[![make.fun · best-kart-racer-game-20261222-1600](https://make.fun/badge/best-kart-racer-game-20261222-1600.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)
[![rank](https://make.fun/badge/best-kart-racer-game-20261222-1600/gdd-sys/best-kart-racer-game-20261222-1600/rank.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)
[![reward](https://make.fun/badge/best-kart-racer-game-20261222-1600/gdd-sys/best-kart-racer-game-20261222-1600/reward.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)

# 🍊 Sunset Citrus Grand Prix — a kart racer

Eight karts on a sunset grid, three laps of the **Citrus Bowl Circuit**, and
one very slippery peel between you and the trophy. An original kart racer
that plays offline in a desktop browser from static files — no build step,
no network requests, no assets: every tree, kart and engine note is drawn or
synthesised in code.

Bounty page: https://make.fun/bounty/best-kart-racer-game-20261222-1600

## The race

- **The grid** — you start 5th of 8 under the start gantry, countdown lights
  running, Mango, Pesto, Berry, Sorbet, Lagoon, Cocoa and Pepper around you.
- **The circuit** — a Catmull-Rom loop past citrus groves, a pond, striped
  tents, a grandstand and billboards, with red-and-white curbs, tyre lines
  and a chequered start/finish you cross three times.
- **Items you pick up** — six rows of glowing `?` boxes deal by race
  position: leaders get Peel Slicks and Bubble Shields, trailers get
  Citrus Turbo, Magnet Charms and the untouchable Comet Star.
- **Lap counter & standings** — live position, lap `2/3`, race clock, a
  minimap with every kart, a speed gauge and a drift-charge meter.
- **A finish you can cross first** — final-lap call, chequered flag,
  confetti, podium and a full results table with your best lap.

## How to play

| Input | Action |
| --- | --- |
| `W` / `↑` | Accelerate |
| `A` `D` / `←` `→` | Steer (or hold either side of the screen) |
| `S` / `↓` | Brake / reverse |
| `Shift` + steer | Drift — release charged for a boost |
| `Space` / click item slot | Use item |
| `P` / `Esc` | Pause · `R` restart · `M` mute · `F` fullscreen · `1–3` difficulty |

Mouse clicks every menu button; three rival paces (Cruise / Grand / Blaze)
scale AI speed and rubber-banding. Grass is slow, curbs are grippy, and a
peel slick spins anyone who touches it — unless a Bubble Shield eats it.

## Run it

```sh
node serve.ts          # then open http://localhost:8080
node tools/test-race.mjs   # headless proof: full races on all difficulties
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts   # build the dossier
```

## Structure

- `game/` — the playable game (`index.html`, `style.css`, `src/*.js`):
  `config.js` tuning/racers/items, `track.js` circuit geometry and scenery,
  `race.js` pure simulation (physics, AI, items, laps), `render.js` canvas
  renderer and HUD, `input.js` keyboard+mouse, `audio.js` WebAudio synth.
- `main.ts` — copies `game/` + `screenshots/` to `/output` and writes
  `dossier.json` via the vendored `vendor/makefun-game.ts` (unchanged).
- `screenshots/` — four real 1280×720 renders: grid, racing with items,
  final lap, finish/results (`shots.json` lists the staging queries).

## Screenshots

1. `1-grid.jpg` — eight karts on the grid under the gantry, countdown at 3.
2. `2-racing-items.jpg` — lap 2, Citrus Turbo burning, `?` boxes and a peel
   slick ahead, minimap and standings live.
3. `3-final-lap.jpg` — crossing into the final lap, Bubble Shield up.
4. `4-finish.jpg` — first across the line: confetti and the results board.

MIT licensed. Original names, art, sounds and track — no commercial game
was copied.
