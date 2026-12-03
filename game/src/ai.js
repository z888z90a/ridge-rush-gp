// Ridge Rush GP — AI drivers: follow the racing line, brake for corners, stay close.
// One job: turn a rival car + the track into throttle/brake/steer inputs each step.

import { pointAhead } from './track.js';

function angleDiff(a, b) {
  let d = a - b;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  return d;
}

// `rubber` is -1..1: negative when this car is far ahead of the player (ease off),
// positive when far behind (push harder), so the field stays close all race.
export function aiInput(car, track, rubber) {
  const aheadFar = pointAhead(track, car.sampleIndex, 420);
  const aheadNear = pointAhead(track, car.sampleIndex, 170);
  // Aim at a point ahead, cutting the corner slightly toward the inside.
  const tx = aheadFar.x;
  const ty = aheadFar.y;
  const want = Math.atan2(ty - car.y, tx - car.x);
  const steer = Math.max(-1, Math.min(1, angleDiff(want, car.angle) * 2.4));

  // Target speed from the curvature ahead: slow for the hairpin, flat out on straights.
  const curve = Math.max(aheadNear.curve, aheadFar.curve);
  let target = car.tuning.topSpeed;
  if (curve > 0.55) target = 150;
  else if (curve > 0.38) target = 215;
  else if (curve > 0.22) target = 300;
  else if (curve > 0.12) target = 375;
  target *= 1 + rubber * 0.09;

  const speed = Math.abs(car.speed);
  const throttle = speed < target ? 1 : 0;
  const brake = speed > target + 18 ? 1 : 0;
  return { throttle, brake, steer, handbrake: false };
}

// Rubber-band factor from the gap to the player, in laps of progress (-1..1).
export function rubberBand(myProgress, playerProgress) {
  const gap = playerProgress - myProgress; // positive: player ahead
  if (gap > 0.06) return 1;
  if (gap > 0.02) return 0.5;
  if (gap < -0.06) return -1;
  if (gap < -0.02) return -0.5;
  return 0;
}
