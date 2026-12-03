// Ridge Rush GP — game: race flow, laps, positions, scoring and the HUD.
// One job: own the state machine (menu → countdown → racing → paused → results)
// and keep every screen and the localStorage records in step with it.

import { buildTrack, checkpointIndices, lapProgress, pointAhead } from './track.js';
import { CAR_TUNING, POINTS, RACE, STORAGE_KEYS, TRACK } from './config.js';
import { makeCar, stepCar, collideCars } from './physics.js';
import { aiInput, rubberBand } from './ai.js';
import { makeAudio } from './audio.js';
import { makeRenderer } from './render.js';
import { makeInput } from './input.js';

const $ = (id) => document.getElementById(id);
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

export function fmtTime(ms) {
  if (ms == null || !isFinite(ms)) return '--:--.---';
  const m = Math.floor(ms / 60000);
  const s = Math.floor((ms % 60000) / 1000);
  const rem = Math.floor(ms % 1000);
  return `${m}:${String(s).padStart(2, '0')}.${String(rem).padStart(3, '0')}`;
}

function readNum(key) {
  const v = Number(localStorage.getItem(key));
  return isFinite(v) && v > 0 ? v : null;
}

export function startGame(canvas) {
  const params = new URLSearchParams(location.search);
  const demo = params.get('demo') === '1';
  const track = buildTrack();
  const total = track.samples.length;
  const checkpoints = checkpointIndices(track);
  const audio = makeAudio();
  const input = makeInput();
  const renderer = makeRenderer(canvas, track);

  const state = {
    mode: 'menu', // menu | countdown | racing | paused | finished
    cars: [],
    playerIndex: 3, // Comet #7 (red) is the player's car; grid order is falcon, wasp, vortex, comet
    laps: Number(localStorage.getItem(STORAGE_KEYS.laps)) || RACE.defaultLaps,
    raceTimeMs: 0,
    countdownLeft: 0,
    countdownShown: 4,
    message: '',
    messageUntil: 0,
    results: null,
    finishAtMs: null,
    zoom: 1,
    time: 0,
  };

  // --- grid: staggered behind the start line, player last for the comeback ---
  function placeCars() {
    const keys = ['comet', 'falcon', 'wasp', 'vortex'];
    const grid = [0, 1, 2, 3]; // grid order: falcon pole, then wasp, vortex, comet last
    const order = ['falcon', 'wasp', 'vortex', 'comet'];
    state.cars = order.map((key, i) => {
      const back = 60 + i * 55;
      const idx = (total - Math.round(back / TRACK.sampleStep) + total) % total;
      const s = track.samples[idx];
      const side = i % 2 === 0 ? -1 : 1;
      const nx = Math.cos(s.angle + Math.PI / 2);
      const ny = Math.sin(s.angle + Math.PI / 2);
      const car = makeCar(CAR_TUNING[key], s.x + nx * side * 26, s.y + ny * side * 26, s.angle);
      car.sampleIndex = idx;
      car.grid = i;
      car.lap = 0;
      car.nextCheckpoint = 0;
      car.lastSample = idx;
      car.lapStartMs = 0;
      car.bestLapMs = null;
      car.lastLapMs = null;
      car.finishMs = null;
      car.wrongWaySince = 0;
      return car;
    });
    void keys; void grid;
  }

  function totalProgress(car) {
    return car.lap * total + car.sampleIndex;
  }

  function positions() {
    return [...state.cars].sort((a, b) => totalProgress(b) - totalProgress(a));
  }

  function playerCar() {
    return state.cars[state.playerIndex];
  }

  // Final order: finishers by their finish time, then the rest by progress.
  // (Ranking by raw progress at results time would let a faster car that
  // finished later drive past the winner while the field catches up.)
  function raceOrder() {
    const finished = state.cars.filter((c) => c.finishMs != null).sort((a, b) => a.finishMs - b.finishMs);
    const running = state.cars.filter((c) => c.finishMs == null).sort((a, b) => totalProgress(b) - totalProgress(a));
    return [...finished, ...running];
  }

  // --- HUD ---
  function show(el, on) {
    el.classList.toggle('hidden', !on);
  }

  function setMessage(text, ms) {
    state.message = text;
    state.messageUntil = performance.now() + ms;
    const m = $('msg');
    m.textContent = text;
    show(m, true);
  }

  function updateHud() {
    const p = playerCar();
    const pos = positions().indexOf(p) + 1;
    $('lapLabel').textContent = `LAP ${Math.min(p.lap + 1, state.laps)}/${state.laps}`;
    $('timeLabel').textContent = fmtTime(state.raceTimeMs);
    const kmh = Math.round(Math.abs(p.speed) * 0.62);
    $('speedLabel').textContent = String(kmh);
    $('posLabel').textContent = `${pos}${pos === 1 ? 'st' : pos === 2 ? 'nd' : pos === 3 ? 'rd' : 'th'}`;
    $('bestLapLabel').textContent = `BEST LAP ${fmtTime(p.bestLapMs)}`;
    $('speedUnit').textContent = 'km/h';
    if (state.message && performance.now() > state.messageUntil) {
      state.message = '';
      show($('msg'), false);
    }
    renderer.drawMinimap($('minimap'), state);
  }

  function updateMenuBest() {
    const best = readNum(STORAGE_KEYS.bestTime);
    const bestLap = readNum(STORAGE_KEYS.bestLap);
    const wins = Number(localStorage.getItem(STORAGE_KEYS.wins)) || 0;
    $('bestLine').textContent = best
      ? `Best race ${fmtTime(best)}  ·  Best lap ${fmtTime(bestLap)}  ·  Wins ${wins}`
      : 'No race on record yet — set the first time.';
    document.querySelectorAll('.lapBtn').forEach((b) => {
      b.classList.toggle('active', Number(b.dataset.laps) === state.laps);
    });
  }

  // --- race flow ---
  function startCountdown() {
    placeCars();
    state.raceTimeMs = 0;
    state.countdownLeft = RACE.countdownMs;
    state.countdownShown = 4;
    state.results = null;
    state.finishAtMs = null;
    state.mode = 'countdown';
    show($('menu'), false);
    show($('results'), false);
    show($('pauseOverlay'), false);
    show($('hud'), true);
    show($('countdown'), true);
    $('countLights').innerHTML = '<span class="light"></span>'.repeat(3);
    audio.unlock();
    updateHud();
  }

  function goRacing() {
    state.mode = 'racing';
    show($('countdown'), false);
    for (const c of state.cars) c.lapStartMs = 0;
    setMessage('GO!', 900);
    audio.countBeep(true);
  }

  function finishRace() {
    state.mode = 'finished';
    audio.engineOff();
    audio.skid(0);
    audio.fanfare();
    const p = playerCar();
    const order = raceOrder();
    const pPos = order.indexOf(p) + 1;
    if (pPos === 1) {
      localStorage.setItem(STORAGE_KEYS.wins, String((Number(localStorage.getItem(STORAGE_KEYS.wins)) || 0) + 1));
    }
    const best = readNum(STORAGE_KEYS.bestTime);
    if (!best || p.finishMs < best) localStorage.setItem(STORAGE_KEYS.bestTime, String(Math.round(p.finishMs)));
    const bestLap = readNum(STORAGE_KEYS.bestLap);
    if (p.bestLapMs && (!bestLap || p.bestLapMs < bestLap)) {
      localStorage.setItem(STORAGE_KEYS.bestLap, String(Math.round(p.bestLapMs)));
    }
    // Rivals that had not finished get an estimated time from their pace.
    const rows = order.map((c, i) => {
      let t = c.finishMs;
      if (t == null) {
        const prog = totalProgress(c);
        const full = state.laps * total;
        const pace = state.raceTimeMs / Math.max(1, prog);
        t = pace * full;
      }
      return { car: c, pos: i + 1, time: t, points: POINTS[i], isPlayer: c === p };
    });
    state.results = { rows, playerPos: pPos, playerTime: p.finishMs };
    const tbody = $('resultsBody');
    tbody.innerHTML = '';
    for (const r of rows) {
      const tr = document.createElement('tr');
      if (r.isPlayer) tr.className = 'me';
      tr.innerHTML = `<td>${r.pos}</td><td><span class="dot" style="background:${r.car.tuning.color}"></span>${r.car.tuning.name} #${r.car.tuning.number}</td><td>${fmtTime(r.time)}</td><td>${r.points}</td>`;
      tbody.appendChild(tr);
    }
    $('resultsTitle').textContent = pPos === 1 ? 'YOU WIN!' : `P${pPos} — Race Complete`;
    $('resultsSub').textContent = `Your time ${fmtTime(p.finishMs)}  ·  Best lap ${fmtTime(p.bestLapMs)}  ·  +${POINTS[pPos - 1]} pts`;
    show($('results'), true);
    show($('hud'), false);
  }

  function togglePause() {
    if (state.mode === 'racing') {
      state.mode = 'paused';
      show($('pauseOverlay'), true);
      audio.engineOff();
      audio.skid(0);
    } else if (state.mode === 'paused') {
      state.mode = 'racing';
      show($('pauseOverlay'), false);
      audio.unlock();
    }
  }

  // --- per-car lap / checkpoint bookkeeping ---
  function updateLap(car, nowMs) {
    const prev = car.lastSample;
    const cur = car.sampleIndex;
    // Crossed the start line forward: sample wrapped from the end to the start.
    if (prev > total * 0.9 && cur < total * 0.1) {
      if (car.nextCheckpoint === checkpoints.length) {
        const lapMs = nowMs - car.lapStartMs;
        car.lastLapMs = lapMs;
        if (!car.bestLapMs || lapMs < car.bestLapMs) car.bestLapMs = lapMs;
        car.lap += 1;
        car.lapStartMs = nowMs;
        car.nextCheckpoint = 0;
        if (car === playerCar()) {
          if (car.lap >= state.laps) {
            car.finishMs = state.raceTimeMs;
            state.finishAtMs = state.raceTimeMs + RACE.afterFinishMs;
            setMessage('FINISH!', 2500);
          } else if (car.lap === state.laps - 1) {
            setMessage('FINAL LAP', 2200);
            audio.checkpoint();
          } else {
            setMessage(`LAP ${car.lap + 1}`, 1400);
            audio.checkpoint();
          }
        } else if (car.lap >= state.laps && car.finishMs == null) {
          car.finishMs = state.raceTimeMs;
        }
      } else {
        // Crossed the line without the checkpoints: no lap, keep going.
        car.nextCheckpoint = 0;
      }
    }
    // Checkpoint in order.
    if (car.nextCheckpoint < checkpoints.length) {
      const cp = checkpoints[car.nextCheckpoint];
      const d = (cur - cp + total) % total;
      const pd = (prev - cp + total) % total;
      if (pd > total / 2 && d < total / 2 && d < 400) car.nextCheckpoint += 1;
    }
    car.lastSample = cur;
    // Wrong way: progress shrinking while moving.
    if (car === playerCar()) {
      const moved = (cur - prev + total) % total;
      const wentBack = moved > total / 2;
      if (wentBack && Math.abs(car.speed) > 60) {
        if (!car.wrongWaySince) car.wrongWaySince = nowMs;
        if (nowMs - car.wrongWaySince > 1200 && state.message !== 'WRONG WAY') setMessage('WRONG WAY', 1200);
      } else {
        car.wrongWaySince = 0;
      }
    }
  }

  // --- main step ---
  let last = performance.now();
  function frame(now) {
    requestAnimationFrame(frame);
    let dt = (now - last) / 1000;
    last = now;
    if (dt > 0.05) dt = 0.05; // clamp hitches so physics stays stable
    state.time = now / 1000;

    if (state.mode === 'countdown') {
      state.countdownLeft -= dt * 1000;
      const n = Math.ceil(state.countdownLeft / 1000);
      if (n !== state.countdownShown && n >= 0) {
        state.countdownShown = n;
        const lights = $('countLights').children;
        for (let i = 0; i < 3; i++) lights[i].classList.toggle('on', i < 3 - n);
        if (n > 0) audio.countBeep(false);
      }
      if (state.countdownLeft <= 0) goRacing();
    }

    if (state.mode === 'racing') {
      state.raceTimeMs += dt * 1000;
      const p = playerCar();
      const pProg = totalProgress(p);
      const drive = input.drive();
      for (let i = 0; i < state.cars.length; i++) {
        const car = state.cars[i];
        const isPlayer = i === state.playerIndex;
        let inp;
        if (isPlayer && !demo) {
          inp = drive;
        } else {
          const rubber = rubberBand(totalProgress(car), pProg);
          inp = aiInput(car, track, rubber);
        }
        // A finished player car coasts on autopilot so the race can end cleanly.
        if (isPlayer && car.finishMs != null) inp = aiInput(car, track, 0);
        const ev = stepCar(car, inp, dt, track);
        if (ev.skid > 0.25) renderer.addSkid(car);
        if (ev.scrape && car === p) {
          renderer.burst(car.x, car.y, '#ffb347', 4, 160);
          audio.scrape();
        }
        if (car.offTrack && Math.abs(car.speed) > 120) renderer.dust(car.x, car.y);
        updateLap(car, state.raceTimeMs);
      }
      // Bumper nudges.
      for (let i = 0; i < state.cars.length; i++) {
        for (let j = i + 1; j < state.cars.length; j++) {
          const hit = collideCars(state.cars[i], state.cars[j]);
          if (hit > 120 && (state.cars[i] === p || state.cars[j] === p)) {
            renderer.burst(p.x, p.y, '#ffffff', 5, 200);
          }
        }
      }
      // Sound follows the player car.
      const ratio = clamp(Math.abs(p.speed) / p.tuning.topSpeed, 0, 1);
      audio.engine(ratio, drive.throttle);
      const skidAmt = state.cars.reduce((m, c) => Math.max(m, c.drifting ? 0.7 : 0), 0);
      audio.skid(p.drifting ? 0.8 : skidAmt * 0.4);
      updateHud();
      if (state.finishAtMs != null && state.raceTimeMs >= state.finishAtMs) finishRace();
      if (state.raceTimeMs > RACE.maxRaceMs) finishRace();
    }

    if (state.mode === 'racing' || state.mode === 'countdown' || state.mode === 'paused') {
      renderer.draw(state, state.time);
    }
  }

  // --- wiring: buttons, keys, pedals ---
  function bindButton(id, fn) {
    const el = $(id);
    el.addEventListener('click', () => { audio.unlock(); audio.click(); fn(); });
  }
  bindButton('startBtn', startCountdown);
  bindButton('resumeBtn', togglePause);
  bindButton('restartBtn', startCountdown);
  bindButton('restartBtn2', startCountdown);
  bindButton('menuBtn2', () => {
    state.mode = 'menu';
    show($('results'), false);
    show($('hud'), false);
    show($('menu'), true);
    updateMenuBest();
    renderer.draw({ cars: state.cars.length ? state.cars : [makeCar(CAR_TUNING.comet, track.samples[0].x, track.samples[0].y, 0)], zoom: 0.32 }, 0);
  });
  bindButton('pauseBtn', togglePause);
  bindButton('muteBtn', () => {
    audio.setMuted(!audio.isMuted());
    localStorage.setItem(STORAGE_KEYS.muted, audio.isMuted() ? '1' : '0');
    $('muteBtn').textContent = audio.isMuted() ? '🔇 Sound off' : '🔊 Sound on';
  });
  document.querySelectorAll('.lapBtn').forEach((b) => {
    b.addEventListener('click', () => {
      state.laps = Number(b.dataset.laps);
      localStorage.setItem(STORAGE_KEYS.laps, String(state.laps));
      audio.unlock(); audio.click();
      updateMenuBest();
    });
  });
  // Mouse pedals: hold to drive.
  const gas = $('pedalGas');
  const brake = $('pedalBrake');
  gas.addEventListener('pointerdown', (e) => { e.preventDefault(); input.state.pedalThrottle = true; audio.unlock(); });
  brake.addEventListener('pointerdown', (e) => { e.preventDefault(); input.state.pedalBrake = true; audio.unlock(); });
  window.addEventListener('pointerup', () => { input.state.pedalThrottle = false; input.state.pedalBrake = false; });

  window.addEventListener('keydown', (e) => {
    if (e.code === 'Enter' && state.mode === 'menu') startCountdown();
    if ((e.code === 'KeyP' || e.code === 'Escape') && (state.mode === 'racing' || state.mode === 'paused')) togglePause();
    if (e.code === 'KeyR' && (state.mode === 'racing' || state.mode === 'paused' || state.mode === 'finished')) startCountdown();
    if (e.code === 'KeyM') $('muteBtn').click();
  });

  function resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    canvas.width = w;
    canvas.height = h;
    state.zoom = clamp(Math.min(w / 900, h / 620), 0.55, 1.25);
  }
  window.addEventListener('resize', resize);
  resize();

  // --- menu backdrop: park the cars on the grid behind the title ---
  audio.setMuted(localStorage.getItem(STORAGE_KEYS.muted) === '1');
  $('muteBtn').textContent = audio.isMuted() ? '🔇 Sound off' : '🔊 Sound on';
  placeCars();
  updateMenuBest();
  renderer.draw(state, 0);
  requestAnimationFrame(frame);

  if (demo) startCountdown();

  // Debug handle for automated play-testing (read-only state, no cheats).
  window.__ridge = {
    get mode() { return state.mode; },
    get laps() { return state.laps; },
    get raceTimeMs() { return state.raceTimeMs; },
    get lap() { return playerCar().lap; },
    get speedKmh() { return Math.round(Math.abs(playerCar().speed) * 0.62); },
    get position() { return positions().indexOf(playerCar()) + 1; },
    get finished() { return state.mode === 'finished'; },
    get results() { return state.results; },
    get debug() {
      const p = playerCar();
      const s = track.samples[p.sampleIndex];
      const aim = pointAhead(track, p.sampleIndex, 220);
      return { x: p.x, y: p.y, angle: p.angle, lateral: p.lateral, trackAngle: s.angle, offTrack: p.offTrack, aimX: aim.x, aimY: aim.y };
    },
    get cars() {
      return state.cars.map((c) => ({
        name: c.tuning.name, lap: c.lap, finishMs: c.finishMs,
        progress: Math.round(totalProgress(c)), sample: c.sampleIndex,
      }));
    },
    start: startCountdown,
  };
  return state;
}
