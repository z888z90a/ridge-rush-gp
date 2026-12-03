// Ridge Rush GP — car physics: arcade handling with drift, grip and track limits.
// One job: move one car a step, given its inputs, and report what happened to it.

import { CAR_SIZE, OFFTRACK_MARGIN, TRACK } from './config.js';
import { nearestSample } from './track.js';

export function makeCar(tuning, x, y, angle) {
  return {
    tuning,
    x, y, angle,
    vx: 0, vy: 0, // world velocity
    speed: 0, // forward speed (signed)
    steer: 0, // -1..1, smoothed
    sampleIndex: 0,
    lateral: 0, // signed distance from centreline
    offTrack: false,
    scraping: false,
    drifting: false,
    distance: 0, // total distance driven, px
  };
}

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

// One physics step. `input` is { throttle: 0..1, brake: 0..1, steer: -1..1, handbrake: bool }.
// Returns events for sound/particles: { skid: 0..1, scrape: bool, offTrack: bool }.
export function stepCar(car, input, dt, track) {
  const t = car.tuning;
  const events = { skid: 0, scrape: false, offTrack: car.offTrack };

  // Steering: less bite at very low speed, full bite at speed; handbrake loosens the rear.
  const speedAbs = Math.abs(car.speed);
  const steerAuthority = clamp(speedAbs / 90, 0, 1) * (input.handbrake ? 1.35 : 1);
  const targetSteer = clamp(input.steer, -1, 1);
  car.steer += (targetSteer - car.steer) * Math.min(1, dt * 9);
  const steerRate = t.steer * steerAuthority * (car.speed >= 0 ? 1 : -1);
  car.angle += car.steer * steerRate * dt * clamp(speedAbs / 120, 0.25, 1);

  // Longitudinal: throttle, brake, reverse, drag, rolling resistance.
  const fx = Math.cos(car.angle);
  const fy = Math.sin(car.angle);
  if (input.throttle > 0) car.speed += t.accel * input.throttle * dt;
  if (input.brake > 0) {
    if (car.speed > 5) car.speed -= t.brake * input.brake * dt;
    else car.speed -= t.reverseAccel * input.brake * dt; // reverse
  }
  if (input.throttle <= 0 && input.brake <= 0) car.speed -= car.speed * 0.35 * dt;
  car.speed -= car.speed * 0.12 * dt; // aero drag
  car.speed = clamp(car.speed, -140, t.topSpeed);

  // Velocity follows the heading, but not instantly: the gap is drift.
  const grip = input.handbrake ? t.grip * 0.45 : t.grip;
  const targetVx = fx * car.speed;
  const targetVy = fy * car.speed;
  car.vx += (targetVx - car.vx) * Math.min(1, grip * dt);
  car.vy += (targetVy - car.vy) * Math.min(1, grip * dt);
  car.x += car.vx * dt;
  car.y += car.vy * dt;
  car.distance += Math.hypot(car.vx, car.vy) * dt;

  // Drift amount: sideways velocity vs forward velocity.
  const forwardV = car.vx * fx + car.vy * fy;
  const lateralV = -car.vx * fy + car.vy * fx;
  car.speed = forwardV;
  car.drifting = Math.abs(lateralV) > 95 && speedAbs > 140;
  if (car.drifting) events.skid = clamp((Math.abs(lateralV) - 95) / 220, 0, 1);

  // Track limits: soft wall at the asphalt edge, heavy drag on the grass.
  const near = nearestSample(track, car.x, car.y, car.sampleIndex);
  car.sampleIndex = near.index;
  car.lateral = near.signed;
  const edge = TRACK.halfWidth - CAR_SIZE.width * 0.45;
  car.offTrack = Math.abs(car.lateral) > TRACK.halfWidth + OFFTRACK_MARGIN;
  if (car.offTrack) {
    car.speed *= Math.max(0, 1 - 0.9 * dt);
    car.vx *= Math.max(0, 1 - 0.9 * dt);
    car.vy *= Math.max(0, 1 - 0.9 * dt);
    if (speedAbs > 60) events.skid = Math.max(events.skid, 0.4);
  }
  if (Math.abs(car.lateral) > edge) {
    // Slide along the wall: strip the outward part of the velocity so the car
    // glances off instead of grinding to a stop, and scrub a little speed
    // on the impact itself. Position is pushed back inside the asphalt.
    const over = Math.abs(car.lateral) - edge;
    const s = track.samples[near.index];
    const nx = Math.cos(s.angle + Math.PI / 2);
    const ny = Math.sin(s.angle + Math.PI / 2);
    const outward = car.lateral > 0 ? 1 : -1;
    car.x += nx * outward * -over;
    car.y += ny * outward * -over;
    const vn = car.vx * nx * outward + car.vy * ny * outward; // outward speed
    if (vn > 0) {
      const loss = Math.min(vn, vn * 0.85 + 25);
      car.vx -= nx * outward * loss;
      car.vy -= ny * outward * loss;
      car.speed = car.vx * fx + car.vy * fy;
    }
    const hard = vn > 140;
    car.scraping = hard;
    events.scrape = hard;
  } else {
    car.scraping = false;
  }
  return events;
}

// Simple bumper-to-bumper nudge between two cars (no damage, just a shove).
export function collideCars(a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const d = Math.hypot(dx, dy);
  const min = CAR_SIZE.length * 0.82;
  if (d === 0 || d >= min) return 0;
  const push = (min - d) / 2;
  const nx = dx / d;
  const ny = dy / d;
  a.x -= nx * push;
  a.y -= ny * push;
  b.x += nx * push;
  b.y += ny * push;
  const rel = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
  const impulse = rel * 0.35;
  a.vx += nx * impulse;
  a.vy += ny * impulse;
  b.vx -= nx * impulse;
  b.vy -= ny * impulse;
  return Math.abs(rel);
}
