// Sunset Citrus Grand Prix — entry point: state machine (menu / countdown /
// racing / paused / results), fixed-step loop, particles, sound triggers,
// button handling and deterministic screenshot staging (?shot=grid|race|lap|finish).
import { buildTrack, pointAt } from './track.js';
import { createRace, stepRace, useItem, standings } from './race.js';
import { draw, getButtons, VIEW_W, VIEW_H } from './render.js';
import { Input } from './input.js';
import { KartAudio } from './audio.js';
import { TOTAL_LAPS, mulberry32 } from './config.js';

const canvas = document.getElementById('game');
canvas.width = VIEW_W; canvas.height = VIEW_H;
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');
const params = new URLSearchParams(location.search);
const seed = Number(params.get('seed') || 7);
const track = buildTrack(seed);
const audio = new KartAudio();
const fxRand = mulberry32(seed * 101 + 3);

const state = {
  race: createRace(track, { difficulty: 'grand', seed }),
  mode: 'menu',
  difficulty: 'grand',
  muted: false,
  particles: [],
  hoverId: null,
  now: 0,
  raceCount: 0,
};

function resetRace() {
  state.raceCount += 1;
  state.race = createRace(track, { difficulty: state.difficulty, seed: seed + state.raceCount });
  state.particles.length = 0;
}
function startRace() {
  audio.ensure();
  resetRace();
  state.mode = 'racing';
  audio.countBeep(false);
  announce('Race started. Three laps, eight karts. Good luck!');
}
function announce(msg) { if (statusEl) statusEl.textContent = msg; }

function burst(x, y, colors, count = 22, speed = 190, life = 0.9, size = 7) {
  for (let i = 0; i < count; i++) {
    const a = fxRand() * Math.PI * 2, v = speed * (0.35 + fxRand() * 0.85);
    state.particles.push({
      x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 40,
      rot: fxRand() * Math.PI, vr: (fxRand() - 0.5) * 12,
      life: life * (0.6 + fxRand() * 0.7), maxLife: life,
      size: size * (0.6 + fxRand() * 0.8),
      color: colors[Math.floor(fxRand() * colors.length)],
      gravity: 260,
    });
  }
}
const CONFETTI = ['#ffd166', '#ff5d8f', '#2ec46b', '#17b6c9', '#7b5cff', '#ff7847'];

function handleEvents() {
  for (const e of state.race.events) {
    if (e.type === 'count') audio.countBeep(e.value === 0);
    else if (e.type === 'go') announce('Go! The race is on.');
    else if (e.type === 'pickup' && e.kart.isPlayer) {
      audio.pickup();
      burst(e.kart.x, e.kart.y, ['#ffe66d', '#ff9f1c', '#ffffff'], 18, 150, 0.7, 6);
      announce(`Picked up an item. Press Space to use it.`);
    } else if (e.type === 'item-use' && e.kart.isPlayer) {
      if (e.item === 'turbo' || e.item === 'comet') audio.boost();
      else if (e.item === 'shield') audio.shieldUp();
      else audio.drop();
    } else if (e.type === 'drift-boost') audio.boost();
    else if (e.type === 'spin' && e.kart.isPlayer) audio.spin();
    else if (e.type === 'shield-block' && e.kart.isPlayer) audio.shieldUp();
    else if (e.type === 'bump') audio.bump();
    else if (e.type === 'overtake') audio.overtake();
    else if (e.type === 'lap') { audio.lap(false); announce(`Lap ${e.kart.lap} of ${TOTAL_LAPS}.`); }
    else if (e.type === 'final-lap') { audio.lap(true); announce('Final lap!'); }
    else if (e.type === 'finish' && e.kart.isPlayer) {
      audio.fanfare();
      burst(e.kart.x, e.kart.y, CONFETTI, 90, 320, 1.8, 9);
      state.mode = 'finished';
      announce(`Finished in position ${e.kart.position} of 8.`);
    }
  }
}

function buttonAt(x, y) {
  return getButtons(state.mode).find((b) => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h);
}
function activate(id) {
  audio.ensure(); audio.click();
  if (id.startsWith('diff:')) state.difficulty = id.slice(5);
  else if (id === 'start' || id === 'restart') startRace();
  else if (id === 'resume') state.mode = 'racing';
  else if (id === 'menu') { resetRace(); state.mode = 'menu'; }
  else if (id === 'pause' && state.mode === 'racing') state.mode = 'paused';
  else if (id === 'mute') state.muted = audio.toggleMute();
  else if (id === 'item' && state.mode === 'racing') useItem(state.race, state.race.player);
}

const input = new Input(canvas, (action, data) => {
  if (action === 'pointer-down') {
    audio.ensure();
    const b = buttonAt(data.x, data.y);
    if (b) activate(b.id);
    else if (state.mode === 'racing') input.pointer.steer = data.x < VIEW_W / 2 ? -1 : 1;
  } else if (action === 'item-or-confirm') {
    if (state.mode === 'menu') startRace();
    else if (state.mode === 'racing') { audio.ensure(); useItem(state.race, state.race.player); }
    else if (state.mode === 'paused') state.mode = 'racing';
    else if (state.mode === 'finished') startRace();
  } else if (action === 'pause') {
    if (state.mode === 'racing') state.mode = 'paused';
    else if (state.mode === 'paused') state.mode = 'racing';
  } else if (action === 'restart') {
    if (state.mode !== 'menu') startRace();
  } else if (action === 'mute') {
    audio.ensure(); state.muted = audio.toggleMute();
  } else if (action === 'fullscreen') {
    if (document.fullscreenElement) document.exitFullscreen();
    else canvas.requestFullscreen?.();
  } else if (action.startsWith('difficulty:') && state.mode === 'menu') {
    state.difficulty = action.slice('difficulty:'.length);
  }
});

function stepParticles(dt) {
  for (const p of state.particles) {
    p.life -= dt;
    p.x += p.vx * dt; p.y += p.vy * dt;
    p.vy += (p.gravity || 0) * dt;
    p.vx *= (1 - dt * 0.7);
    p.rot += p.vr * dt;
  }
  state.particles = state.particles.filter((p) => p.life > 0);
}

let last = performance.now();
let confettiTimer = 0;
function frame(nowMs) {
  const dt = Math.min(0.033, (nowMs - last) / 1000);
  last = nowMs;
  state.now += dt;
  const hover = buttonAt(input.pointer.x, input.pointer.y);
  state.hoverId = hover ? hover.id : null;
  canvas.style.cursor = hover ? 'pointer' : 'default';
  if (input.pointer.down && state.mode === 'racing' && !hover) {
    input.pointer.steer = input.pointer.x < VIEW_W / 2 ? -1 : 1;
  }

  // Screenshot staging freezes the simulation so the composed moment —
  // grid, item row, final lap, finish — is exactly what the camera sees.
  const frozen = params.has('shot');
  if (!frozen && (state.mode === 'racing' || state.mode === 'finished')) {
    if (state.mode === 'finished') state.race.phase = 'racing'; // rivals cruise home behind results
    const control = {
      steer: input.steer, throttle: input.throttle,
      brake: input.brake, drift: input.drift,
    };
    stepRace(state.race, control, dt / 2);
    handleEvents();
    stepRace(state.race, control, dt / 2);
    handleEvents();
    const player = state.race.player;
    if (player.drifting && fxRand() < 0.75) {
      state.particles.push({
        x: player.x - Math.cos(player.angle) * 18, y: player.y - Math.sin(player.angle) * 18,
        vx: -Math.cos(player.angle) * 40 + (fxRand() - 0.5) * 50,
        vy: -Math.sin(player.angle) * 40 + (fxRand() - 0.5) * 50,
        rot: fxRand() * 3, vr: 2, life: 0.55, maxLife: 0.55,
        size: 9 + fxRand() * 8, color: 'rgba(240,240,245,.85)', gravity: -30,
      });
    }
    if (state.mode === 'finished' && player.position === 1) {
      confettiTimer -= dt;
      if (confettiTimer <= 0) {
        confettiTimer = 0.5;
        burst(player.x + (fxRand() - 0.5) * 260, player.y - 120, CONFETTI, 26, 200, 1.6, 8);
      }
    }
    audio.engine(player.speed / 480, state.race.phase === 'racing', player.drifting);
  } else {
    audio.engine(0, false, false);
  }
  stepParticles(dt);
  draw(ctx, state);
  window.__ready = true;
  requestAnimationFrame(frame);
}

// ---- Deterministic screenshot staging -------------------------------------
function place(kart, index, lateral, speed, lap) {
  const p = pointAt(track, index, lateral);
  kart.x = p.x; kart.y = p.y; kart.angle = p.angle; kart.speed = speed;
  kart.index = ((index % track.samples.length) + track.samples.length) % track.samples.length;
  const m = track.samples.length;
  const frac = (((kart.index - track.startIndex) % m) + m) % m / m;
  kart.progress = track.length * ((lap - 1) + frac);
  kart.lap = lap;
}
function refreshPositions() {
  standings(state.race).forEach((k, i) => { k.position = i + 1; });
}
function stageShot(name) {
  const race = state.race;
  const m = track.samples.length;
  const at = (f) => Math.floor(f * m);
  if (name === 'grid') {
    state.mode = 'racing';
    race.phase = 'countdown'; race.countdown = 3.0;
  } else if (name === 'race') {
    state.mode = 'racing'; race.phase = 'racing'; race.time = 42.4;
    const base = at(0.248);
    // Offsets are centreline samples (~9 world units each).
    const spots = [
      [22, -14, 318], [17, 16, 312], [12, -20, 306], [7, 12, 300],
      [0, -6, 342], [-7, 18, 298], [-14, -16, 292], [-21, 10, 288],
    ];
    race.karts.forEach((kart, i) => {
      const [off, lane, speed] = spots[i];
      place(kart, base + off, lane, speed, 2);
    });
    race.player.item = 'turbo';
    race.player.boost = 1.1;
    race.message = '🍊 Citrus Turbo!';
    race.messageUntil = race.time + 3;
    const slickAt = pointAt(track, base + 10, 14);
    race.slicks.push({ x: slickAt.x, y: slickAt.y, owner: race.karts[1], born: race.time - 2 });
    refreshPositions();
  } else if (name === 'lap') {
    state.mode = 'racing'; race.phase = 'racing'; race.time = 79.8;
    const base = track.startIndex + 2;
    const spots = [
      [18, -12, 322], [11, 15, 316], [4, -4, 330], [-4, 18, 305],
      [-12, -18, 300], [-20, 12, 296], [-28, -10, 290], [-36, 16, 286],
    ];
    // Player runs third, just crossed into the final lap under the gantry.
    const order = [race.karts[0], race.karts[1], race.player, ...race.karts.slice(2).filter((k) => k !== race.player)];
    order.forEach((kart, i) => {
      const [off, lane, speed] = spots[i];
      place(kart, base + off, lane, speed, i < 3 ? 3 : 2);
    });
    race.player.item = 'shield';
    race.player.shield = 6;
    race.message = '🏁 Final lap!';
    race.messageUntil = race.time + 3;
    refreshPositions();
  } else if (name === 'finish') {
    state.mode = 'finished'; race.phase = 'finished'; race.time = 116.4;
    // Player just past the line; rivals still approaching it on lap 3, so
    // their progress (just under three laps) orders them correctly.
    const base = track.startIndex - 2;
    const spots = [
      [12, -4, 300], [0, 16, 308], [-9, -15, 302], [-18, 12, 296],
      [-27, -18, 292], [-36, 14, 288], [-45, -10, 284], [-54, 16, 280],
    ];
    const order = [race.player, ...race.karts.filter((k) => k !== race.player)];
    order.forEach((kart, i) => {
      const [off, lane, speed] = spots[i];
      place(kart, base + off, lane, speed, 3);
      if (i === 0) {
        kart.finished = true; kart.finishTime = 116.4; kart.bestLap = 36.1;
        kart.progress = track.length * TOTAL_LAPS + 30;
      }
    });
    race.player.item = null;
    refreshPositions();
    burst(race.player.x, race.player.y - 60, CONFETTI, 170, 390, 2.8, 10);
  }
}

const shot = params.get('shot');
if (shot) stageShot(shot);
window.__game = state;
announce('Sunset Citrus Grand Prix. Choose a difficulty and press Start Race.');
requestAnimationFrame(frame);
