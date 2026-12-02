# Apex Ember GP — a racing game

[![make.fun](https://make.fun/badge/best-racing-game-20261202-2000.svg)](https://make.fun/c/best-racing-game-20261202-2000?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)
[![rank](https://make.fun/badge/best-racing-game-20261202-2000/Auuuaa/best-racing-game-20261202-2000-entry/rank.svg)](https://make.fun/c/best-racing-game-20261202-2000/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)
[![reward](https://make.fun/badge/best-racing-game-20261202-2000/Auuuaa/best-racing-game-20261202-2000-entry/reward.svg)](https://make.fun/c/best-racing-game-20261202-2000?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)

Referral code: `j8zsssgk`

A complete top-down racing game that runs offline in a desktop browser from
static files. Pick a track, pick a car, and race three laps against three
rivals — Nova, Kip and Rook — to the checkered flag.

## Play

Serve `game/` with any static server (or run `node serve.ts`) and open
http://localhost:8080 in desktop Chrome.

- **Drive:** Arrow keys or WASD — up accelerates, down brakes/reverses,
  left/right steer.
- **Drift:** hold **Space** while steering through a corner to slide, build
  boost, and release for a speed burst. Corners reward braking early; the
  hairpin bites.
- **Race:** 3 laps, 4 cars, live position, lap counter, speed readout, race
  timer, best/last lap, minimap and a results table at the flag.
- **Keys:** `R` restart, `P` pause, `M` mute, `Enter` start from the title.

## Two tracks, three cars

- **Ember Circuit** — hairpin, S-curves and a long back straight.
- **Crescent Bay** — fast sweepers, a chicane and a seaside straight.
- **Ember Comet** (balanced), **Azure Vortex** (top speed),
  **Jade Dart** (grip and launch) — each drives differently.

Rivals brake for bends, hold their own racing line, and rubber-band so the
field stays close for a whole race. Going off the road onto the grass costs
speed; scraping the outside throws sparks.

## Tech

- Plain HTML5 canvas + ES modules, no libraries, no network requests, no
  build step. All art is drawn in code; all sound is synthesised with
  WebAudio (engine hum, skid hiss, countdown beeps, finish fanfare).
- Source is split by job: `config.js` (tuning), `track.js` (circuit
  geometry), `physics.js` (car handling and drift), `ai.js` (rival drivers),
  `race.js` (laps, checkpoints, positions), `render.js` (world, cars, HUD,
  menus), `input.js`, `audio.js`, `shots.js` (deterministic screenshot
  scenes), `main.js` (loop and screens).
- Screenshots are real renders of the game's own code, staged by running the
  real race forward with the autopilot (`?shot=start|play|drift|finish`).

## Hand-in

`main.ts` (Node 22, standard library only) copies `game/` and `screenshots/`
to `/output` and writes `/output/dossier.json` with the vendored
`vendor/makefun-game.ts`:

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```
