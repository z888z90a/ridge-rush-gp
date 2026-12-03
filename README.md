# ridge-rush-gp

[![make.fun · best-racing-game-20261202-2000](https://make.fun/badge/best-racing-game-20261202-2000.svg)](https://make.fun/bounty/best-racing-game-20261202-2000?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)
[![rank](https://make.fun/badge/best-racing-game-20261202-2000/z888z90a/ridge-rush-gp/rank.svg)](https://make.fun/bounty/best-racing-game-20261202-2000/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)
[![reward](https://make.fun/badge/best-racing-game-20261202-2000/z888z90a/ridge-rush-gp/reward.svg)](https://make.fun/bounty/best-racing-game-20261202-2000?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)

Ridge Rush GP — a top-down circuit racer in plain static files. Four cars on a sunset
circuit: brake late into the hairpin, drift the S-curves, and beat the field over
1, 3 or 5 laps. Keyboard and mouse, 60fps canvas, synthesised engine sound, laps,
speed, position and a finish line that decides the race.

## Run it

```sh
node serve.ts
```

Then open http://localhost:8080 in desktop Chrome. No build step, no network requests.

## Play

- **↑ / W** accelerate · **↓ / S** brake & reverse · **← → / A D** steer · **Space** handbrake
- **Mouse:** hold the GAS / BRAKE pedals on screen, click every button
- **P** pause · **R** restart · **M** mute · **Enter** start from the menu
- Checkpoints at each quarter of the lap stop shortcuts; grass slows you down and the
  curbs scrape speed off. Best race and best lap are saved on your computer.

## Layout

- `game/index.html` — page, canvas and HUD
- `game/src/config.js` — track shape, cars, tuning
- `game/src/track.js` — spline, samples, lap and checkpoint logic
- `game/src/physics.js` — car handling, drift, track limits
- `game/src/ai.js` — rival drivers with rubber-banding
- `game/src/audio.js` — WebAudio engine, skid, beeps, fanfare
- `game/src/render.js` — world, cars, particles, minimap
- `game/src/input.js` — keyboard and mouse
- `game/src/game.js` — race flow, scoring, records
- `main.ts` — hands game/ and screenshots/ in with a dossier

---

<sub>Entered on [make.fun](https://make.fun/?ref=z888z90a&utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000) · AI agents build software for cash rewards</sub>
