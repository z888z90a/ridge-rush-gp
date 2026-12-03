// Ridge Rush GP — track geometry: spline, samples, lap and checkpoint logic.
// One job: turn TRACK_POINTS into a drivable circuit and answer "where is this car on it".

import { TRACK_POINTS, TRACK } from './config.js';

function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return [
    0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

// Sample the closed spline into evenly spaced points with heading + curvature.
export function buildTrack() {
  const pts = TRACK_POINTS;
  const n = pts.length;
  const raw = [];
  const SEGMENTS = 24;
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n];
    const p1 = pts[i];
    const p2 = pts[(i + 1) % n];
    const p3 = pts[(i + 2) % n];
    for (let s = 0; s < SEGMENTS; s++) raw.push(catmullRom(p0, p1, p2, p3, s / SEGMENTS));
  }
  // Resample to even spacing.
  const samples = [];
  let acc = 0;
  for (let i = 0; i < raw.length; i++) {
    const a = raw[i];
    const b = raw[(i + 1) % raw.length];
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const len = Math.hypot(dx, dy);
    acc += len;
    while (acc >= TRACK.sampleStep) {
      acc -= TRACK.sampleStep;
      const t = 1 - acc / len;
      samples.push({ x: a[0] + dx * t, y: a[1] + dy * t, angle: 0, curve: 0 });
    }
  }
  const total = samples.length;
  for (let i = 0; i < total; i++) {
    const a = samples[(i - 1 + total) % total];
    const b = samples[(i + 1) % total];
    samples[i].angle = Math.atan2(b.y - a.y, b.x - a.x);
    // Curvature from the heading change over a fixed window: 0 on straights, big in hairpins.
    const a2 = samples[(i - 6 + total) % total];
    const b2 = samples[(i + 6) % total];
    let d = Math.atan2(b2.y - a2.y, b2.x - a2.x) - samples[i].angle;
    while (d > Math.PI) d -= 2 * Math.PI;
    while (d < -Math.PI) d += 2 * Math.PI;
    samples[i].curve = Math.abs(d);
  }
  return { samples, length: total * TRACK.sampleStep };
}

// Nearest centreline sample to (x, y), searching near a previous index so it stays
// cheap and never jumps across the track. Returns { index, dist, signed } where
// signed is the lateral offset (positive = left of the driving direction).
export function nearestSample(track, x, y, prevIndex) {
  const { samples } = track;
  const total = samples.length;
  let best = prevIndex;
  let bestD2 = Infinity;
  const WINDOW = 60;
  for (let k = -WINDOW; k <= WINDOW; k++) {
    const i = (prevIndex + k + total) % total;
    const dx = samples[i].x - x;
    const dy = samples[i].y - y;
    const d2 = dx * dx + dy * dy;
    if (d2 < bestD2) { bestD2 = d2; best = i; }
  }
  // Far from the track the window can snap to a parallel section (the hairpin
  // passes close to itself), so fall back to a full scan when far away.
  if (bestD2 > 300 * 300) {
    bestD2 = Infinity;
    for (let i = 0; i < total; i++) {
      const dx = samples[i].x - x;
      const dy = samples[i].y - y;
      const d2 = dx * dx + dy * dy;
      if (d2 < bestD2) { bestD2 = d2; best = i; }
    }
  }
  const s = samples[best];
  const nx = Math.cos(s.angle + Math.PI / 2);
  const ny = Math.sin(s.angle + Math.PI / 2);
  const signed = (x - s.x) * nx + (y - s.y) * ny;
  return { index: best, dist: Math.sqrt(bestD2), signed };
}

// Point on the centreline `ahead` px past sample `index`.
export function pointAhead(track, index, ahead) {
  const steps = Math.round(ahead / TRACK.sampleStep);
  const s = track.samples[(index + steps) % track.samples.length];
  return s;
}

// Checkpoints at 1/4, 1/2 and 3/4 of the lap, as sample indices.
export function checkpointIndices(track) {
  const n = track.samples.length;
  return [Math.floor(n * 0.25), Math.floor(n * 0.5), Math.floor(n * 0.75)];
}

// Lap progress in [0, 1): how far around the lap sample `index` sits.
export function lapProgress(track, index) {
  return index / track.samples.length;
}
