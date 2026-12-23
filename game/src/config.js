// Sunset Citrus Grand Prix — shared tuning, racers, items and the circuit outline.
// Everything here is original: names, colours and the track shape were invented
// for this entry. Distances are world units (roughly metres).

export const CIRCUIT_NAME = 'Citrus Bowl Circuit';
export const TOTAL_LAPS = 3;
export const TRACK_HALF_WIDTH = 46;      // asphalt half-width
export const KART_RADIUS = 13;

// Closed-loop control points for "Citrus Bowl Circuit". The start/finish
// straight sits on the southern edge, running east, so the grid faces the
// first sweeping right-hander. Catmull-Rom smoothing happens in track.js.
export const CONTROL_POINTS = [
  [-567, 756], [-81, 810], [446, 783], [864, 635], [1107, 338],
  [1080, -41], [756, -203], [702, -567], [351, -797], [-81, -729],
  [-284, -405], [-702, -446], [-1053, -243], [-1148, 122], [-945, 446],
  [-756, 635],
];

// Item-box rows: centreline fraction + lateral offsets across the asphalt.
export const ITEM_ROWS = [
  { at: 0.10, lanes: [-28, 0, 28] },
  { at: 0.27, lanes: [-28, 0, 28] },
  { at: 0.44, lanes: [-28, 0, 28] },
  { at: 0.61, lanes: [-28, 0, 28] },
  { at: 0.78, lanes: [-28, 0, 28] },
  { at: 0.93, lanes: [-28, 0, 28] },
];

// The eight drivers. Index 0 is the player; grid order shuffles the rest.
export const RACERS = [
  { name: 'You',     short: 'YOU', body: '#ff7847', trim: '#ffe3b3', helmet: '#fff4e0', number: 7 },
  { name: 'Mango',   short: 'MGO', body: '#ffb703', trim: '#7a4a00', helmet: '#ff8c00', number: 3 },
  { name: 'Pesto',   short: 'PST', body: '#2ec46b', trim: '#0d5c2e', helmet: '#d8ffd8', number: 5 },
  { name: 'Berry',   short: 'BRY', body: '#7b5cff', trim: '#2c1a7a', helmet: '#e6deff', number: 9 },
  { name: 'Sorbet',  short: 'SBT', body: '#ff5d8f', trim: '#8a1440', helmet: '#ffe0ec', number: 2 },
  { name: 'Lagoon',  short: 'LAG', body: '#17b6c9', trim: '#075a66', helmet: '#d9fbff', number: 4 },
  { name: 'Cocoa',   short: 'COC', body: '#9c6644', trim: '#4a2c14', helmet: '#f3e0cf', number: 6 },
  { name: 'Pepper',  short: 'PEP', body: '#e63946', trim: '#6e0f1a', helmet: '#ffe1e1', number: 8 },
];

// Difficulty scales rival pace and aggression, never the player's kart.
export const DIFFICULTIES = {
  cruise: { label: 'Cruise', aiSpeed: 0.90, aiSkill: 0.82, rubber: 0.05 },
  grand:  { label: 'Grand',  aiSpeed: 0.985, aiSkill: 0.93, rubber: 0.035 },
  blaze:  { label: 'Blaze',  aiSpeed: 1.045, aiSkill: 1.0, rubber: 0.02 },
};

// Items are dealt by race position: leaders get defensive tools, trailers
// get catch-up speed — the classic kart-racer balance, with original kit.
export const ITEMS = {
  turbo:  { name: 'Citrus Turbo',  icon: '🍊', blurb: 'A juicy burst of speed' },
  shield: { name: 'Bubble Shield', icon: '🫧', blurb: 'Blocks one spin-out' },
  slick:  { name: 'Peel Slick',    icon: '🍌', blurb: 'Drop a slippery peel behind' },
  comet:  { name: 'Comet Star',    icon: '☄️', blurb: 'Fast, glowing, untouchable' },
  magnet: { name: 'Magnet Charm',  icon: '🧲', blurb: 'Pulls you toward the kart ahead' },
};

export function dealItem(position, total, rand) {
  const r = rand();
  const back = total <= 1 ? 0 : (position - 1) / (total - 1); // 0 leader, 1 last
  if (back < 0.25) return r < 0.55 ? 'slick' : r < 0.9 ? 'shield' : 'turbo';
  if (back < 0.6) return r < 0.4 ? 'turbo' : r < 0.65 ? 'shield' : r < 0.85 ? 'slick' : 'magnet';
  return r < 0.38 ? 'turbo' : r < 0.62 ? 'comet' : r < 0.85 ? 'magnet' : 'shield';
}

// Deterministic PRNG so screenshot staging and decor are reproducible.
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export function angleLerp(a, b, t) {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}
export function angleDiff(a, b) {
  let d = (a - b) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}
export function formatTime(seconds) {
  if (!Number.isFinite(seconds)) return '--:--.-';
  const m = Math.floor(seconds / 60);
  const s = seconds - m * 60;
  return `${m}:${s.toFixed(1).padStart(4, '0')}`;
}
export function ordinal(n) {
  return ['1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th'][n - 1] || `${n}th`;
}
