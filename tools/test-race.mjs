// Headless proof that the Grand Prix is complete and winnable: drives the
// pure simulation (no DOM) through countdown, item pickups, laps and a
// finish, with the player on autopilot along the racing line.
// Run: node tools/test-race.mjs
import assert from 'node:assert';
import { buildTrack, pointAt } from '../game/src/track.js';
import { createRace, stepRace, useItem, standings } from '../game/src/race.js';
import { TOTAL_LAPS, dealItem, mulberry32, angleDiff, clamp } from '../game/src/config.js';

const track = buildTrack(7);
assert.ok(track.length > 3000, `circuit length ${track.length}`);
assert.equal(track.itemBoxes.length, 18, 'six rows of three item boxes');
assert.ok(track.decor.trees.length > 80, 'citrus groves planted');
assert.ok(track.decor.chevrons.length >= 3, 'corner chevrons placed');

// Item dealing: leaders get defence, trailers get catch-up speed.
const rand = mulberry32(42);
const leaderItems = new Set(Array.from({ length: 200 }, () => dealItem(1, 8, rand)));
const lastItems = new Set(Array.from({ length: 200 }, () => dealItem(8, 8, rand)));
assert.ok(!leaderItems.has('comet'), 'leader never deals a Comet Star');
assert.ok(lastItems.has('comet'), 'last place can deal a Comet Star');

function autopilot(race) {
  const p = race.player;
  const target = pointAt(race.track, p.index + 30, 0);
  const want = Math.atan2(target.y - p.y, target.x - p.x);
  return {
    steer: clamp(angleDiff(want, p.angle) * 2.6, -1, 1),
    throttle: 1, brake: 0, drift: false,
  };
}

for (const difficulty of ['cruise', 'grand', 'blaze']) {
  const race = createRace(track, { difficulty, seed: 11 });
  assert.equal(race.karts.length, 8);
  assert.equal(race.player.position, 5, 'player starts 5th on the grid');
  let pickups = 0, lapsSeen = new Set(), itemUses = 0;
  const dt = 1 / 60;
  let steps = 0;
  while (!race.player.finished && steps < 60 * 600) {
    if (race.player.item && race.phase === 'racing') {
      if (useItem(race, race.player)) itemUses++;
    }
    stepRace(race, autopilot(race), dt);
    for (const e of race.events) {
      if (e.type === 'pickup' && e.kart.isPlayer) pickups++;
      if (e.type === 'lap' || e.type === 'final-lap') lapsSeen.add(e.kart.lap);
    }
    steps++;
  }
  assert.ok(race.player.finished, `${difficulty}: player crosses the finish`);
  assert.ok(race.time > 55 && race.time < 420, `${difficulty}: race time ${race.time.toFixed(1)}s sane`);
  assert.ok(pickups >= 2, `${difficulty}: player picked up ${pickups} items`);
  assert.ok(itemUses >= 2, `${difficulty}: player used ${itemUses} items`);
  assert.ok(lapsSeen.has(2) && lapsSeen.has(3), `${difficulty}: lap counter advanced ${[...lapsSeen]}`);
  const order = standings(race);
  assert.equal(order[0].position >= 1, true);
  console.log(
    `${difficulty}: finished P${race.player.position}/8 in ${race.time.toFixed(1)}s, ` +
    `best lap ${race.player.bestLap?.toFixed(1)}s, ${pickups} pickups, ${itemUses} item uses, ` +
    `laps ${TOTAL_LAPS}/${TOTAL_LAPS}`,
  );
}
console.log('test-race: all assertions passed');
