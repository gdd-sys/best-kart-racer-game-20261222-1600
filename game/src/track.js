// Citrus Bowl Circuit geometry: a Catmull-Rom centreline sampled densely,
// with tangents, curvature, item-box placement and seeded scenery that is
// guaranteed to sit clear of the asphalt.
import { CONTROL_POINTS, ITEM_ROWS, TRACK_HALF_WIDTH, mulberry32, clamp } from './config.js';

const SAMPLES_PER_SEGMENT = 44;

function catmull(p0, p1, p2, p3, t) {
  const t2 = t * t, t3 = t2 * t;
  return [
    0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

export function buildTrack(seed = 7) {
  const pts = CONTROL_POINTS;
  const n = pts.length;
  const samples = [];
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n], p1 = pts[i], p2 = pts[(i + 1) % n], p3 = pts[(i + 2) % n];
    for (let j = 0; j < SAMPLES_PER_SEGMENT; j++) {
      const [x, y] = catmull(p0, p1, p2, p3, j / SAMPLES_PER_SEGMENT);
      samples.push({ x, y, angle: 0, curve: 0, dist: 0 });
    }
  }
  const m = samples.length;
  let length = 0;
  for (let i = 0; i < m; i++) {
    const a = samples[i], b = samples[(i + 1) % m];
    a.dist = length;
    length += Math.hypot(b.x - a.x, b.y - a.y);
    const prev = samples[(i - 1 + m) % m];
    a.angle = Math.atan2(b.y - prev.y, b.x - prev.x);
  }
  // Curvature: heading change over a short window, smoothed. AI braking and
  // the "sharp corner" chevrons both read this.
  for (let i = 0; i < m; i++) {
    const a = samples[(i - 6 + m) % m].angle, b = samples[(i + 6) % m].angle;
    let d = b - a;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    samples[i].curve = d;
  }

  const at = (fraction) => samples[Math.floor(((fraction % 1) + 1) % 1 * m) % m];
  const itemBoxes = [];
  for (const row of ITEM_ROWS) {
    const c = at(row.at);
    const nx = -Math.sin(c.angle), ny = Math.cos(c.angle);
    for (const lane of row.lanes) {
      itemBoxes.push({
        x: c.x + nx * lane, y: c.y + ny * lane,
        active: true, respawnAt: 0, spin: (row.at * 17 + lane) % (Math.PI * 2),
      });
    }
  }

  return {
    samples, length, itemBoxes,
    decor: buildDecor(samples, seed),
    bounds: boundsOf(samples),
    startIndex: Math.floor(0.015 * m),
  };
}

function boundsOf(samples) {
  let minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9;
  for (const s of samples) {
    minX = Math.min(minX, s.x); maxX = Math.max(maxX, s.x);
    minY = Math.min(minY, s.y); maxY = Math.max(maxY, s.y);
  }
  return { minX, maxX, minY, maxY };
}

export function sampleAt(track, index) {
  const m = track.samples.length;
  return track.samples[((index % m) + m) % m];
}

// Point at a centreline index plus a lateral offset (positive = right side).
export function pointAt(track, index, lateral = 0) {
  const s = sampleAt(track, Math.round(index));
  return {
    x: s.x - Math.sin(s.angle) * lateral,
    y: s.y + Math.cos(s.angle) * lateral,
    angle: s.angle,
  };
}

// Nearest centreline sample, searching a window around the kart's last index
// so progress can be unwrapped lap after lap without jumps.
export function nearestIndex(track, x, y, hint = 0, window = 90) {
  const m = track.samples.length;
  let best = hint, bestD = Infinity;
  for (let k = -window; k <= window; k++) {
    const i = (((hint + k) % m) + m) % m;
    const s = track.samples[i];
    const d = (s.x - x) * (s.x - x) + (s.y - y) * (s.y - y);
    if (d < bestD) { bestD = d; best = i; }
  }
  return { index: best, distance: Math.sqrt(bestD) };
}

export function nearestAnywhere(track, x, y) {
  let best = 0, bestD = Infinity;
  for (let i = 0; i < track.samples.length; i += 2) {
    const s = track.samples[i];
    const d = (s.x - x) * (s.x - x) + (s.y - y) * (s.y - y);
    if (d < bestD) { bestD = d; best = i; }
  }
  return { index: best, distance: Math.sqrt(bestD) };
}

function buildDecor(samples, seed) {
  const rand = mulberry32(seed * 7919 + 13);
  const clearOfTrack = (x, y, margin) => {
    for (let i = 0; i < samples.length; i += 3) {
      const s = samples[i];
      if (Math.hypot(s.x - x, s.y - y) < TRACK_HALF_WIDTH + margin) return false;
    }
    return true;
  };
  const trees = [], flowers = [], tents = [], tires = [], signs = [];
  let guard = 0;
  while (trees.length < 190 && guard++ < 6000) {
    const x = -1450 + rand() * 2900, y = -1100 + rand() * 2200;
    if (!clearOfTrack(x, y, 34)) continue;
    trees.push({ x, y, r: 17 + rand() * 20, hue: rand(), citrus: rand() < 0.4 });
  }
  guard = 0;
  while (flowers.length < 340 && guard++ < 6000) {
    const x = -1450 + rand() * 2900, y = -1100 + rand() * 2200;
    if (!clearOfTrack(x, y, 8)) continue;
    flowers.push({ x, y, r: 2 + rand() * 3, hue: rand() });
  }
  // Tire stacks hug the outside of the sharpest corners.
  for (let i = 0; i < samples.length; i += 8) {
    const s = samples[i];
    if (Math.abs(s.curve) < 0.55) continue;
    const side = s.curve > 0 ? -1 : 1; // outside of the turn
    const x = s.x - Math.sin(s.angle) * side * (TRACK_HALF_WIDTH + 20);
    const y = s.y + Math.cos(s.angle) * side * (TRACK_HALF_WIDTH + 20);
    if (tires.every((t) => Math.hypot(t.x - x, t.y - y) > 70)) {
      tires.push({ x, y, angle: s.angle });
    }
  }
  const signWords = ['CITRUS GP', 'TURBO!', 'GO GO GO', 'PEEL ZONE', 'LAP IT UP', 'SUNSET GP'];
  for (let i = 0; i < signWords.length; i++) {
    const s = samples[Math.floor((i + 0.5) / signWords.length * samples.length)];
    const side = i % 2 === 0 ? 1 : -1;
    const x = s.x - Math.sin(s.angle) * side * (TRACK_HALF_WIDTH + 74);
    const y = s.y + Math.cos(s.angle) * side * (TRACK_HALF_WIDTH + 74);
    if (clearOfTrack(x, y, 40)) signs.push({ x, y, angle: s.angle + (side > 0 ? Math.PI : 0), text: signWords[i] });
  }
  for (let i = 0; i < 7; i++) {
    const s = samples[Math.floor((0.02 + i * 0.012) * samples.length)];
    const x = s.x - Math.sin(s.angle) * (TRACK_HALF_WIDTH + 105);
    const y = s.y + Math.cos(s.angle) * (TRACK_HALF_WIDTH + 105);
    tents.push({ x, y, angle: s.angle, hue: rand() });
  }
  // Corner chevrons on the outside of the sharpest bends, pointing the way
  // the road turns — readable at speed, and they sell the racing line.
  const chevrons = [];
  for (let i = 0; i < samples.length; i += 6) {
    const s = samples[i];
    if (Math.abs(s.curve) < 0.45) continue;
    const side = s.curve > 0 ? -1 : 1;
    const x = s.x - Math.sin(s.angle) * side * (TRACK_HALF_WIDTH + 34);
    const y = s.y + Math.cos(s.angle) * side * (TRACK_HALF_WIDTH + 34);
    if (chevrons.every((c) => Math.hypot(c.x - x, c.y - y) > 120)) {
      chevrons.push({ x, y, angle: s.angle, turn: Math.sign(s.curve) });
    }
  }
  return {
    trees, flowers, tents, tires, signs, chevrons,
    pond: { x: -80, y: -80, rx: 380, ry: 240 },
    hill: { x: 240, y: 200, rx: 430, ry: 270 },
  };
}

export const curveSpeedFactor = (curve) => clamp(1 - Math.abs(curve) * 0.52, 0.42, 1);
