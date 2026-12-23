// Race simulation: kart physics, rival AI, items, collisions, laps and
// finishing order. Pure logic (no DOM) so tools/test-race.mjs can drive a
// whole Grand Prix headlessly and prove a finish is crossable.
import {
  RACERS, DIFFICULTIES, ITEMS, TOTAL_LAPS, TRACK_HALF_WIDTH, KART_RADIUS,
  dealItem, mulberry32, clamp, angleDiff,
} from './config.js';
import { pointAt, nearestIndex, sampleAt, curveSpeedFactor } from './track.js';

export const PLAYER_TOP_SPEED = 335; // world units / second

export function createRace(track, { difficulty = 'grand', seed = 7 } = {}) {
  const rand = mulberry32(seed * 31 + 5);
  // Grid: two staggered columns behind the line, player in 5th so there is
  // traffic to fight through from the first corner.
  const gridOrder = [1, 2, 3, 4, 0, 5, 6, 7];
  const karts = gridOrder.map((racerIdx, slot) => {
    const row = Math.floor(slot / 2), col = slot % 2;
    const back = 48 + row * 76;
    const index = track.startIndex - Math.round(back / (track.length / track.samples.length));
    const p = pointAt(track, index, col === 0 ? -23 : 23);
    return {
      racer: RACERS[racerIdx], isPlayer: racerIdx === 0,
      x: p.x, y: p.y, angle: p.angle, speed: 0, steerVis: 0,
      index, progress: -back, lap: 1, position: slot + 1,
      item: null, itemTimer: 0, boost: 0, shield: 0, comet: 0, magnet: 0,
      spin: 0, offTrack: false, drifting: false, driftCharge: 0,
      finished: false, finishTime: null, bestLap: null, lapStart: 0,
      lane: (rand() - 0.5) * 44, skill: 0.94 + rand() * 0.1,
      aiItemDelay: 0, wheelSpin: 0, bumpCooldown: 0,
    };
  });
  for (const box of track.itemBoxes) { box.active = true; box.respawnAt = 0; }
  return {
    track, karts, difficulty, rand,
    phase: 'countdown', countdown: 3.0, time: 0,
    slicks: [], events: [], message: '', messageUntil: 0,
    player: karts.find((k) => k.isPlayer),
  };
}

function say(race, text, seconds = 2.2) {
  race.message = text;
  race.messageUntil = race.time + seconds;
}

export function useItem(race, kart) {
  if (!kart.item || kart.finished) return false;
  const item = kart.item;
  kart.item = null;
  kart.itemTimer = 1.1; // brief cooldown before the next box can be taken
  if (item === 'turbo') kart.boost = Math.max(kart.boost, 1.5);
  else if (item === 'comet') { kart.comet = 3.4; kart.boost = Math.max(kart.boost, 3.4); }
  else if (item === 'shield') kart.shield = 9;
  else if (item === 'magnet') kart.magnet = 3.2;
  else if (item === 'slick') {
    race.slicks.push({
      x: kart.x - Math.cos(kart.angle) * 30,
      y: kart.y - Math.sin(kart.angle) * 30,
      owner: kart, born: race.time,
    });
  }
  race.events.push({ type: 'item-use', kart, item });
  return true;
}

function spinOut(race, kart, cause) {
  if (kart.comet > 0 || kart.spin > 0 || kart.finished) return;
  if (kart.shield > 0) {
    kart.shield = 0;
    race.events.push({ type: 'shield-block', kart });
    if (kart.isPlayer) say(race, 'Bubble Shield saved you!');
    return;
  }
  kart.spin = 1.15;
  kart.speed *= 0.25;
  race.events.push({ type: 'spin', kart, cause });
  if (kart.isPlayer) say(race, cause === 'slick' ? 'You slipped on a peel!' : 'Spun out!');
}

function aiDrive(race, kart, dt) {
  const diff = DIFFICULTIES[race.difficulty];
  const lookAhead = 26 + Math.abs(kart.speed) * 0.16;
  // Lane wanders gently and dodges slicks sitting on the racing line.
  kart.lane += Math.sin(race.time * 0.35 + kart.racer.number * 2.1) * dt * 7;
  kart.lane = clamp(kart.lane, -30, 30);
  let lane = kart.lane;
  for (const s of race.slicks) {
    const ahead = pointAt(race.track, kart.index + lookAhead, lane);
    if (Math.hypot(s.x - ahead.x, s.y - ahead.y) < 44) lane = lane > 0 ? -28 : 28;
  }
  const target = pointAt(race.track, kart.index + lookAhead, lane);
  const want = Math.atan2(target.y - kart.y, target.x - kart.x);
  const diffAngle = angleDiff(want, kart.angle);
  const steer = clamp(diffAngle * 2.4, -1, 1);
  // Brake for curvature ahead; rubber-banding keeps the pack honest but
  // never lets a rival teleport past a well-driven player.
  const aheadSample = sampleAt(race.track, kart.index + 34);
  let top = PLAYER_TOP_SPEED * diff.aiSpeed * kart.skill * curveSpeedFactor(aheadSample.curve);
  const gap = race.player.progress - kart.progress;
  top *= 1 + clamp(gap / 2600, -1, 1) * diff.rubber;
  if (kart.offTrack) top *= 0.55;
  if (kart.boost > 0) top *= 1.42;
  return { steer, throttle: kart.speed < top ? 1 : 0, brake: kart.speed > top + 26 ? 1 : 0, top };
}

function stepKart(race, kart, control, dt) {
  const boosting = kart.boost > 0;
  let top = control.top ?? PLAYER_TOP_SPEED;
  if (boosting) top *= 1.45;
  if (kart.offTrack && !boosting) top = Math.min(top, PLAYER_TOP_SPEED * 0.52);
  if (kart.spin > 0) {
    kart.spin -= dt;
    kart.angle += dt * 9;
    kart.speed = Math.max(0, kart.speed - 260 * dt);
  } else {
    const steerAuthority = clamp(Math.abs(kart.speed) / 130, 0, 1) * (kart.drifting ? 1.35 : 1);
    kart.angle += control.steer * 2.55 * steerAuthority * dt * (kart.speed < 0 ? -1 : 1);
    if (control.throttle) kart.speed += (boosting ? 330 : 215) * dt;
    if (control.brake) kart.speed -= (kart.speed > 8 ? 330 : 130) * dt;
    kart.speed -= kart.speed * (kart.offTrack ? 0.85 : 0.22) * dt; // drag
    if (!control.throttle && !boosting) kart.speed -= 34 * dt;
    kart.speed = clamp(kart.speed, -85, top);
  }
  kart.steerVis += (control.steer - kart.steerVis) * Math.min(1, dt * 10);
  kart.x += Math.cos(kart.angle) * kart.speed * dt;
  kart.y += Math.sin(kart.angle) * kart.speed * dt;
  kart.wheelSpin += kart.speed * dt * 0.09;
  for (const key of ['boost', 'shield', 'comet', 'magnet']) {
    if (kart[key] > 0) kart[key] = Math.max(0, kart[key] - dt);
  }
  if (kart.bumpCooldown > 0) kart.bumpCooldown -= dt;
  if (kart.itemTimer > 0) kart.itemTimer -= dt;

  // Progress: unwrap centreline index movement into metres of race distance.
  const near = nearestIndex(race.track, kart.x, kart.y, kart.index);
  const m = race.track.samples.length;
  let delta = near.index - kart.index;
  if (delta > m / 2) delta -= m;
  if (delta < -m / 2) delta += m;
  kart.index = near.index;
  kart.progress += delta * (race.track.length / m);
  kart.offTrack = near.distance > TRACK_HALF_WIDTH - 4;

  const lapNow = clamp(Math.floor(kart.progress / race.track.length) + 1, 1, TOTAL_LAPS + 1);
  if (lapNow > kart.lap && !kart.finished) {
    const lapTime = race.time - kart.lapStart;
    if (kart.lapStart > 0 && (kart.bestLap === null || lapTime < kart.bestLap)) kart.bestLap = lapTime;
    kart.lapStart = race.time;
    kart.lap = lapNow;
    if (kart.isPlayer) {
      if (lapNow === TOTAL_LAPS) { say(race, '🏁 Final lap!'); race.events.push({ type: 'final-lap', kart }); }
      else if (lapNow <= TOTAL_LAPS) { say(race, `Lap ${lapNow} of ${TOTAL_LAPS}`); race.events.push({ type: 'lap', kart }); }
    }
  }
  if (!kart.finished && kart.progress >= race.track.length * TOTAL_LAPS) {
    kart.finished = true;
    kart.finishTime = race.time;
    race.events.push({ type: 'finish', kart });
    if (kart.isPlayer) say(race, '🏁 Finished!', 4);
  }
}

export function standings(race) {
  return [...race.karts].sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.progress - a.progress;
  });
}

export function stepRace(race, playerControl, dt) {
  race.events.length = 0;
  if (race.phase === 'countdown') {
    const before = Math.ceil(race.countdown);
    race.countdown -= dt;
    const after = Math.ceil(race.countdown);
    if (after !== before && after >= 0) race.events.push({ type: 'count', value: after });
    if (race.countdown <= 0) {
      race.phase = 'racing';
      for (const k of race.karts) k.lapStart = 0;
      say(race, 'GO! GO! GO!', 1.4);
      race.events.push({ type: 'go' });
    }
    return race;
  }
  if (race.phase !== 'racing') return race;
  race.time += dt;

  for (const kart of race.karts) {
    let control;
    if (kart.finished) {
      control = aiDrive(race, kart, dt); // victory lap at reduced pace
      control.top = PLAYER_TOP_SPEED * 0.55;
    } else if (kart.isPlayer) {
      control = playerControl;
      kart.drifting = !!playerControl.drift && Math.abs(playerControl.steer) > 0 && kart.speed > 150;
      if (kart.drifting) kart.driftCharge = Math.min(1.6, kart.driftCharge + dt);
      else if (kart.driftCharge > 0.55) {
        kart.boost = Math.max(kart.boost, 0.45 + kart.driftCharge * 0.35);
        race.events.push({ type: 'drift-boost', kart });
        kart.driftCharge = 0;
      } else kart.driftCharge = 0;
      if (kart.magnet > 0) {
        const order = standings(race);
        const ahead = order[order.indexOf(kart) - 1];
        if (ahead && !ahead.finished) {
          const d = Math.hypot(ahead.x - kart.x, ahead.y - kart.y);
          if (d > 60 && d < 620) kart.speed += 150 * dt;
        }
      }
    } else {
      control = aiDrive(race, kart, dt);
      kart.drifting = Math.abs(control.steer) > 0.75 && kart.speed > 190;
      if (kart.item) {
        kart.aiItemDelay -= dt;
        if (kart.aiItemDelay <= 0) useItem(race, kart);
      }
    }
    stepKart(race, kart, control, dt);
  }

  // Kart-vs-kart bumps: soft separation, comet karts shove rivals aside.
  for (let i = 0; i < race.karts.length; i++) {
    for (let j = i + 1; j < race.karts.length; j++) {
      const a = race.karts[i], b = race.karts[j];
      const dx = b.x - a.x, dy = b.y - a.y;
      const d = Math.hypot(dx, dy);
      const min = KART_RADIUS * 2;
      if (d === 0 || d >= min) continue;
      const push = (min - d) / 2, ux = dx / d, uy = dy / d;
      a.x -= ux * push; a.y -= uy * push;
      b.x += ux * push; b.y += uy * push;
      if (a.comet > 0 && b.comet <= 0) spinOut(race, b, 'comet');
      else if (b.comet > 0 && a.comet <= 0) spinOut(race, a, 'comet');
      else if (a.bumpCooldown <= 0 && b.bumpCooldown <= 0) {
        // One soft speed exchange per contact, not per frame — otherwise a
        // crowded start grid grinds every kart to a halt.
        const rel = Math.abs(a.speed - b.speed);
        const avg = (a.speed + b.speed) / 2;
        a.speed += (avg - a.speed) * 0.35;
        b.speed += (avg - b.speed) * 0.35;
        a.bumpCooldown = 0.3; b.bumpCooldown = 0.3;
        if (rel > 60 && (a.isPlayer || b.isPlayer)) {
          race.events.push({ type: 'bump', kart: race.player });
        }
      }
    }
  }

  // Item boxes.
  const order = standings(race);
  const prevPlayerPos = race.player.position;
  order.forEach((k, i) => { k.position = i + 1; });
  if (race.time > 2 && race.player.position < prevPlayerPos && !race.player.finished) {
    race.events.push({ type: 'overtake', kart: race.player });
  }
  for (const box of race.track.itemBoxes) {
    if (!box.active && race.time >= box.respawnAt) box.active = true;
    if (!box.active) continue;
    for (const kart of race.karts) {
      if (kart.finished || kart.item || kart.itemTimer > 0) continue;
      if (Math.hypot(kart.x - box.x, kart.y - box.y) < 22) {
        box.active = false;
        box.respawnAt = race.time + 6;
        kart.item = dealItem(kart.position, race.karts.length, race.rand);
        kart.aiItemDelay = 1 + race.rand() * 3.5;
        race.events.push({ type: 'pickup', kart, item: kart.item });
        if (kart.isPlayer) say(race, `${ITEMS[kart.item].icon} ${ITEMS[kart.item].name} — Space to use!`, 1.8);
        break;
      }
    }
  }

  // Peel slicks (owner is immune for the first second).
  race.slicks = race.slicks.filter((s) => race.time - s.born < 25);
  for (const slick of race.slicks) {
    for (const kart of race.karts) {
      if (kart.finished || kart.spin > 0) continue;
      if (kart === slick.owner && race.time - slick.born < 1) continue;
      if (Math.hypot(kart.x - slick.x, kart.y - slick.y) < 24) {
        spinOut(race, kart, 'slick');
        slick.born = -999; // consumed
        break;
      }
    }
  }
  race.slicks = race.slicks.filter((s) => s.born > -100);

  if (race.player.finished) race.phase = 'finished';
  return race;
}
