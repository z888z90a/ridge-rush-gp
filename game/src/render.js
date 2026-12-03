// Ridge Rush GP — rendering: the world, the cars, the particles and the minimap.
// One job: draw one frame of the race on the canvas. HUD text lives in the DOM.

import { CAR_SIZE, TRACK, WORLD } from './config.js';

// Deterministic decoration placement, so the track looks the same every run.
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pathOf(samples) {
  const p = new Path2D();
  p.moveTo(samples[0].x, samples[0].y);
  for (let i = 1; i < samples.length; i++) p.lineTo(samples[i].x, samples[i].y);
  p.closePath();
  return p;
}

export function makeRenderer(canvas, track) {
  const ctx = canvas.getContext('2d');
  const { samples } = track;
  const centre = pathOf(samples);

  // --- static background, painted once into an offscreen canvas ---
  const bg = document.createElement('canvas');
  bg.width = WORLD.width;
  bg.height = WORLD.height;
  const b = bg.getContext('2d');
  b.fillStyle = '#3f7a34';
  b.fillRect(0, 0, WORLD.width, WORLD.height);
  // Mown-grass stripes.
  b.save();
  b.globalAlpha = 0.08;
  for (let y = 0; y < WORLD.height; y += 120) {
    if ((y / 120) % 2 === 0) { b.fillStyle = '#ffffff'; b.fillRect(0, y, WORLD.width, 60); }
  }
  b.restore();
  // Grass speckle.
  const rnd = mulberry32(20261202);
  for (let i = 0; i < 900; i++) {
    b.fillStyle = rnd() > 0.5 ? 'rgba(0,0,0,0.06)' : 'rgba(255,255,255,0.05)';
    b.fillRect(rnd() * WORLD.width, rnd() * WORLD.height, 3 + rnd() * 5, 3 + rnd() * 5);
  }
  // Asphalt: wide dark stroke, then a lighter inner stroke for the racing surface.
  b.lineJoin = 'round';
  b.lineCap = 'round';
  b.strokeStyle = '#33363b';
  b.lineWidth = TRACK.halfWidth * 2 + TRACK.curbWidth * 2;
  b.stroke(centre);
  b.strokeStyle = '#4a4d52';
  b.lineWidth = TRACK.halfWidth * 2;
  b.stroke(centre);
  // Centre dashes.
  b.strokeStyle = 'rgba(255,255,255,0.35)';
  b.lineWidth = 4;
  b.setLineDash([26, 34]);
  b.stroke(centre);
  b.setLineDash([]);
  // Red/white curbs on both edges.
  for (const side of [-1, 1]) {
    b.save();
    b.strokeStyle = '#d8d8d8';
    b.lineWidth = TRACK.curbWidth;
    b.stroke(centre);
    b.restore();
    void side;
  }
  // Curb blocks: short red segments along the edge, alternating with the white base.
  b.save();
  b.strokeStyle = '#c0392b';
  b.lineWidth = TRACK.curbWidth;
  b.setLineDash([30, 30]);
  b.stroke(centre);
  b.restore();
  // Trees and rocks, kept clear of the asphalt.
  const deco = [];
  for (let i = 0; i < 130; i++) {
    const x = rnd() * WORLD.width;
    const y = rnd() * WORLD.height;
    let clear = true;
    for (let s = 0; s < samples.length; s += 6) {
      const dx = samples[s].x - x;
      const dy = samples[s].y - y;
      if (dx * dx + dy * dy < (TRACK.halfWidth + 46) * (TRACK.halfWidth + 46)) { clear = false; break; }
    }
    if (clear) deco.push({ x, y, r: 12 + rnd() * 14, tree: rnd() > 0.25 });
  }
  for (const d of deco) {
    if (d.tree) {
      b.fillStyle = '#2c5d24';
      b.beginPath(); b.arc(d.x, d.y, d.r, 0, Math.PI * 2); b.fill();
      b.fillStyle = '#3f7a34';
      b.beginPath(); b.arc(d.x - d.r * 0.2, d.y - d.r * 0.2, d.r * 0.7, 0, Math.PI * 2); b.fill();
    } else {
      b.fillStyle = '#8a8f94';
      b.beginPath(); b.arc(d.x, d.y, d.r * 0.6, 0, Math.PI * 2); b.fill();
    }
  }
  // Grandstand blocks beside the start straight.
  const s0 = samples[0];
  b.save();
  b.translate(s0.x, s0.y);
  b.rotate(s0.angle);
  b.fillStyle = '#5b6b7a';
  b.fillRect(-160, -TRACK.halfWidth - 90, 320, 54);
  b.fillStyle = '#e8e8e8';
  for (let i = 0; i < 8; i++) b.fillRect(-150 + i * 40, -TRACK.halfWidth - 82, 26, 12);
  b.fillStyle = '#f2b705';
  b.font = 'bold 26px system-ui, sans-serif';
  b.textAlign = 'center';
  b.fillText('RIDGE RUSH', 0, -TRACK.halfWidth - 100);
  b.restore();
  // Start/finish line: checkered band across the asphalt at sample 0.
  b.save();
  b.translate(s0.x, s0.y);
  b.rotate(s0.angle);
  const w = TRACK.halfWidth;
  const cell = 11;
  for (let row = -1; row <= 1; row++) {
    for (let i = 0; i < Math.ceil((w * 2) / cell); i++) {
      b.fillStyle = (row + i) % 2 === 0 ? '#111111' : '#f5f5f5';
      b.fillRect(row * 14 - 14, -w + i * cell, 14, cell);
    }
  }
  b.restore();

  // --- dynamic layers ---
  const skidMarks = []; // {x1,y1,x2,y2,life}
  const particles = []; // {x,y,vx,vy,life,maxLife,color,size}

  function drawCar(c, isPlayer, time) {
    ctx.save();
    ctx.translate(c.x, c.y);
    ctx.rotate(c.angle);
    const L = CAR_SIZE.length;
    const W = CAR_SIZE.width;
    // Shadow.
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath();
    ctx.roundRect(-L / 2 + 2, -W / 2 + 3, L, W, 7);
    ctx.fill();
    // Body: silhouette differs by car — Comet has a spoiler, Falcon a long nose.
    const t = c.tuning;
    ctx.fillStyle = t.dark;
    ctx.beginPath();
    ctx.roundRect(-L / 2, -W / 2, L, W, 7);
    ctx.fill();
    ctx.fillStyle = t.color;
    ctx.beginPath();
    ctx.roundRect(-L / 2 + 2, -W / 2 + 2, L - 4, W - 4, 6);
    ctx.fill();
    // Nose stripe.
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.fillRect(L / 2 - 10, -W / 2 + 4, 6, W - 8);
    // Cabin + windshield.
    ctx.fillStyle = '#18202c';
    ctx.beginPath();
    ctx.roundRect(-6, -W / 2 + 5, 15, W - 10, 4);
    ctx.fill();
    ctx.fillStyle = 'rgba(160,210,255,0.85)';
    ctx.beginPath();
    ctx.roundRect(4, -W / 2 + 6, 5, W - 12, 2);
    ctx.fill();
    // Spoiler on the player car, fin on the Falcon.
    if (t.name === 'Comet' || t.name === 'Vortex') {
      ctx.fillStyle = t.dark;
      ctx.fillRect(-L / 2 - 2, -W / 2 - 2, 5, W + 4);
    }
    if (t.name === 'Falcon') {
      ctx.fillStyle = t.dark;
      ctx.beginPath();
      ctx.moveTo(L / 2, 0); ctx.lineTo(L / 2 + 7, -5); ctx.lineTo(L / 2 + 7, 5); ctx.closePath();
      ctx.fill();
    }
    // Wheels.
    ctx.fillStyle = '#101010';
    for (const [wx, wy] of [[-L / 2 + 8, -W / 2 - 2], [L / 2 - 12, -W / 2 - 2], [-L / 2 + 8, W / 2 - 2], [L / 2 - 12, W / 2 - 2]]) {
      ctx.fillRect(wx, wy, 10, 5);
    }
    // Number + player marker.
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 11px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(t.number), -12, 0);
    ctx.restore();
    if (isPlayer) {
      ctx.save();
      ctx.translate(c.x, c.y);
      ctx.fillStyle = '#ffd23e';
      ctx.beginPath();
      ctx.moveTo(0, -W / 2 - 16 - Math.sin(time * 5) * 2);
      ctx.lineTo(-7, -W / 2 - 26 - Math.sin(time * 5) * 2);
      ctx.lineTo(7, -W / 2 - 26 - Math.sin(time * 5) * 2);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }

  return {
    draw(state, time) {
      const vw = canvas.width;
      const vh = canvas.height;
      const player = state.cars[state.playerIndex ?? 0];
      const zoom = state.zoom || 1;
      ctx.clearRect(0, 0, vw, vh);
      ctx.save();
      ctx.translate(vw / 2, vh / 2);
      ctx.scale(zoom, zoom);
      ctx.translate(-player.x, -player.y);
      ctx.drawImage(bg, 0, 0);
      // Skid marks fade slowly.
      ctx.strokeStyle = 'rgba(15,15,15,0.5)';
      ctx.lineWidth = 4;
      ctx.lineCap = 'round';
      for (let i = skidMarks.length - 1; i >= 0; i--) {
        const m = skidMarks[i];
        ctx.globalAlpha = Math.max(0, m.life);
        ctx.beginPath(); ctx.moveTo(m.x1, m.y1); ctx.lineTo(m.x2, m.y2); ctx.stroke();
        m.life -= 0.0012;
        if (m.life <= 0) skidMarks.splice(i, 1);
      }
      ctx.globalAlpha = 1;
      // Particles: dust, sparks, speed lines.
      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.x += p.vx * 0.016;
        p.y += p.vy * 0.016;
        p.life -= 0.016;
        if (p.life <= 0) { particles.splice(i, 1); continue; }
        ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
        ctx.fillStyle = p.color;
        ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
      }
      ctx.globalAlpha = 1;
      // Cars: rivals first, player on top.
      for (let i = state.cars.length - 1; i >= 0; i--) {
        if (i !== (state.playerIndex ?? 0)) drawCar(state.cars[i], false, time);
      }
      drawCar(player, true, time);
      ctx.restore();
    },
    addSkid(car) {
      const fx = Math.cos(car.angle);
      const fy = Math.sin(car.angle);
      const px = -fy;
      const py = fx;
      for (const side of [-1, 1]) {
        const bx = car.x - fx * 14 + px * side * 10;
        const by = car.y - fy * 14 + py * side * 10;
        skidMarks.push({ x1: bx, y1: by, x2: bx - car.vx * 0.03, y2: by - car.vy * 0.03, life: 1 });
      }
      if (skidMarks.length > 420) skidMarks.splice(0, skidMarks.length - 420);
    },
    burst(x, y, color, n, speed) {
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2;
        const v = (0.3 + Math.random() * 0.7) * speed;
        particles.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0.5, maxLife: 0.5, color, size: 3 + Math.random() * 3 });
      }
    },
    dust(x, y) {
      particles.push({ x, y, vx: (Math.random() - 0.5) * 40, vy: (Math.random() - 0.5) * 40, life: 0.7, maxLife: 0.7, color: '#b8a888', size: 5 });
    },
    drawMinimap(mini, state) {
      const m = mini.getContext('2d');
      const mw = mini.width;
      const mh = mini.height;
      const sx = mw / WORLD.width;
      const sy = mh / WORLD.height;
      m.clearRect(0, 0, mw, mh);
      m.fillStyle = 'rgba(10,14,10,0.55)';
      m.beginPath();
      m.roundRect(0, 0, mw, mh, 8);
      m.fill();
      m.strokeStyle = '#e8e8e8';
      m.lineWidth = 4;
      m.lineJoin = 'round';
      m.beginPath();
      samples.forEach((s, i) => { if (i === 0) m.moveTo(s.x * sx, s.y * sy); else m.lineTo(s.x * sx, s.y * sy); });
      m.closePath();
      m.stroke();
      for (const c of state.cars) {
        m.fillStyle = c.tuning.color;
        m.beginPath();
        m.arc(c.x * sx, c.y * sy, c === state.cars[state.playerIndex ?? 0] ? 5 : 3.5, 0, Math.PI * 2);
        m.fill();
      }
    },
  };
}
