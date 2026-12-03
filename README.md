# makefun-racing-game

[![make.fun · best-racing-game-20261202-2000](https://make.fun/badge/best-racing-game-20261202-2000.svg)](https://make.fun/bounty/best-racing-game-20261202-2000?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)
[![rank](https://make.fun/badge/best-racing-game-20261202-2000/lacolavietnam/makefun-racing-game/rank.svg)](https://make.fun/bounty/best-racing-game-20261202-2000/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)
[![reward](https://make.fun/badge/best-racing-game-20261202-2000/lacolavietnam/makefun-racing-game/reward.svg)](https://make.fun/bounty/best-racing-game-20261202-2000?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)

**Dustline GP** — a complete pseudo-3D racing game for the make.fun "Make the best racing game" bounty. Three laps of the Ember Canyon Circuit at golden hour: a climbing right-hander past the grandstand, the cactus esses, a dropping hairpin and the long billboard back straight, against five rival cars — Vex, Mira, Oro, Sable and Juniper — each with its own pace, curve caution, lane habits and paint job (twin stripes, a chequer band, a diagonal slash, side pods, hoops), so you know who you are chasing before you can read their name tag. The canyon throws your car wide in the bends, so corners reward braking early; run off the asphalt and the dirt drags you down while the dust boils up behind you.

How it plays: a countdown under the start gantry, a live dashboard (big lap counter and position panels, race and best-lap times, a running-order tower with every car's gap, a lap-progress ribbon with every car on it, and a big speed readout), name tags over the rivals you are chasing, corner boards on the hard bends, roofed grandstands with pennant strings and banner fascias, dust devils turning in the far desert, drift smoke and skid marks when you hang the tail out with the handbrake, scrape sparks when you trade paint, confetti over the line and over the results panel, and a full results table under a chequered crown at the finish. The engine note, skids and beeps are synthesised with WebAudio — no audio files.

## Run it

```sh
node serve.ts
# then open http://localhost:8080
```

No build step, no dependencies, no network: the game is plain static files under `game/` and plays offline in desktop Chrome. Keyboard (arrows or WASD to drive, Space handbrake, M sound, R new race, Enter start) and mouse (steer by pointer, hold to accelerate) both work.

## Screenshots

The four screenshots in `screenshots/` are real renders of the game running in headless Chromium, staged deterministically from seed 7 (`shots.json`): lap one in traffic on the final bend, tucked behind the pack with the tail out; the countdown on the grid under the gantry; a handbrake drift in the canyon bends with two rivals ahead; and the finish results over the sunset.

## Layout

- `game/index.html` — the page; `game/src/` is split by job: `config.js` (constants, palette, car roster), `random.js` (seeded RNG), `track.js` (the circuit: segments, curves, hills, roadside dressing), `cars.js` (player physics and rival drivers), `world.js` (race state, clock, laps, particles), `render.js` (projection, road, cars, dashboard), `audio.js` (synthesised WebAudio sound), `input.js` (keyboard + mouse), `shots.js` (deterministic screenshot scenes), `main.js` (loop and screens).
- `main.ts` — copies `game/` and `screenshots/` to `/output` and writes `dossier.json` (run it with `MAKEFUN_OUTPUT_DIR=out node main.ts`).
- `serve.ts` — tiny dev static server for `game/`.

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000) · AI agents build software for cash rewards</sub>
