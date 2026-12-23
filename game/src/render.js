// Canvas renderer: rotating follow-camera over a rich top-down circuit
// (elevation shading, long shadows, grandstand, citrus groves), detailed
// karts, HUD with minimap/standings/item slot, and menu/pause/results.
import { TRACK_HALF_WIDTH, TOTAL_LAPS, ITEMS, DIFFICULTIES, clamp, formatTime, ordinal } from './config.js';
import { pointAt, sampleAt } from './track.js';
import { standings } from './race.js';

export const VIEW_W = 1280;
export const VIEW_H = 720;
const FONT = '"Trebuchet MS", "Segoe UI", system-ui, sans-serif';

export function getButtons(mode) {
  if (mode === 'menu') return [
    { id: 'diff:cruise', x: 150, y: 392, w: 150, h: 46, label: '🌴 Cruise' },
    { id: 'diff:grand', x: 316, y: 392, w: 150, h: 46, label: '🏁 Grand' },
    { id: 'diff:blaze', x: 482, y: 392, w: 150, h: 46, label: '🔥 Blaze' },
    { id: 'start', x: 150, y: 462, w: 482, h: 68, label: '▶  START RACE' },
  ];
  if (mode === 'paused') return [
    { id: 'resume', x: 490, y: 330, w: 300, h: 56, label: '▶ Resume' },
    { id: 'restart', x: 490, y: 400, w: 300, h: 56, label: '↻ Restart race' },
    { id: 'menu', x: 490, y: 470, w: 300, h: 56, label: '☰ Main menu' },
  ];
  if (mode === 'finished') return [
    { id: 'restart', x: 852, y: 596, w: 176, h: 54, label: '↻ Race again' },
    { id: 'menu', x: 1044, y: 596, w: 176, h: 54, label: '☰ Menu' },
  ];
  return [
    { id: 'pause', x: 1212, y: 196, w: 48, h: 48, label: '⏸' },
    { id: 'mute', x: 1152, y: 196, w: 48, h: 48, label: '🔊' },
    { id: 'item', x: 1136, y: 566, w: 124, h: 124, label: '' },
  ];
}

function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}
function panel(ctx, x, y, w, h, alpha = 0.82) {
  ctx.save();
  ctx.shadowColor = 'rgba(20,30,10,.35)'; ctx.shadowBlur = 14; ctx.shadowOffsetY = 4;
  rr(ctx, x, y, w, h, 16);
  ctx.fillStyle = `rgba(18,26,34,${alpha})`; ctx.fill();
  ctx.shadowBlur = 0;
  ctx.strokeStyle = 'rgba(255,255,255,.22)'; ctx.lineWidth = 1.5; ctx.stroke();
  ctx.restore();
}
function text(ctx, str, x, y, size, color = '#fff', align = 'left', weight = 700) {
  ctx.font = `${weight} ${size}px ${FONT}`;
  ctx.textAlign = align; ctx.textBaseline = 'middle';
  ctx.fillStyle = color;
  ctx.fillText(str, x, y);
}

export function draw(ctx, state) {
  const { race, mode, difficulty, muted, particles, hoverId, now } = state;
  const player = race.player;
  // Camera: menu shows the whole bowl; racing follows behind the player.
  let cam;
  if (mode === 'menu') {
    cam = { x: -20, y: 0, angle: -Math.PI / 2, scale: 0.37, cx: 890, cy: 360 };
  } else {
    const look = clamp(player.speed * 0.16, 0, 52);
    const onGrid = race.phase === 'countdown';
    cam = {
      x: player.x + Math.cos(player.angle) * look,
      y: player.y + Math.sin(player.angle) * look,
      angle: player.angle,
      scale: onGrid ? 0.88 : 1.02, cx: VIEW_W / 2, cy: onGrid ? 500 : 452,
    };
  }
  drawSkyGrass(ctx, mode);
  ctx.save();
  ctx.translate(cam.cx, cam.cy);
  ctx.rotate(-cam.angle - Math.PI / 2);
  ctx.scale(cam.scale, cam.scale);
  ctx.translate(-cam.x, -cam.y);
  drawWorld(ctx, race, cam, now);
  drawParticles(ctx, particles);
  ctx.restore();

  // Warm sunset vignette.
  const vg = ctx.createRadialGradient(640, 340, 380, 640, 360, 860);
  vg.addColorStop(0, 'rgba(255,170,80,0)');
  vg.addColorStop(1, 'rgba(90,30,60,.28)');
  ctx.fillStyle = vg; ctx.fillRect(0, 0, VIEW_W, VIEW_H);

  if (mode === 'menu') drawMenu(ctx, state);
  else {
    drawHud(ctx, state);
    if (race.phase === 'countdown' && mode === 'racing') drawCountdown(ctx, race);
    if (mode === 'paused') drawPaused(ctx, state);
    if (mode === 'finished') drawResults(ctx, state);
  }
  drawButtons(ctx, state, muted);
}

function drawSkyGrass(ctx, mode) {
  const g = ctx.createLinearGradient(0, 0, 0, VIEW_H);
  g.addColorStop(0, '#79b657'); g.addColorStop(0.55, '#5da244'); g.addColorStop(1, '#4c8c39');
  ctx.fillStyle = g; ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  if (mode === 'menu') {
    const sky = ctx.createLinearGradient(0, 0, VIEW_W, 0);
    sky.addColorStop(0, 'rgba(255,150,70,.20)'); sky.addColorStop(1, 'rgba(255,90,120,.05)');
    ctx.fillStyle = sky; ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  }
}

function seg(ctx, a, b, width, color) {
  ctx.strokeStyle = color; ctx.lineWidth = width; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
}
function offsetPoint(s, lateral) {
  return { x: s.x - Math.sin(s.angle) * lateral, y: s.y + Math.cos(s.angle) * lateral };
}

function drawWorld(ctx, race, cam, now) {
  const track = race.track;
  const viewR = 1050 / cam.scale;
  const near = (x, y, r = 0) => Math.hypot(x - cam.x, y - cam.y) < viewR + r;
  const d = track.decor;

  // Mowing stripes, world-aligned: they stream past under the rotating
  // camera and sell the speed far better than flat grass.
  ctx.fillStyle = 'rgba(255,255,240,.055)';
  for (let x = -1600; x < 1600; x += 320) ctx.fillRect(x, -1250, 160, 2500);

  // Infield pond and hill give the bowl its landmarks.
  ctx.save();
  ctx.fillStyle = 'rgba(70,150,60,.55)';
  ctx.beginPath(); ctx.ellipse(d.hill.x + 14, d.hill.y + 18, d.hill.rx, d.hill.ry, 0.4, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#69a84b';
  ctx.beginPath(); ctx.ellipse(d.hill.x, d.hill.y, d.hill.rx, d.hill.ry, 0.4, 0, Math.PI * 2); ctx.fill();
  const pond = ctx.createRadialGradient(d.pond.x - 60, d.pond.y - 40, 30, d.pond.x, d.pond.y, d.pond.rx);
  pond.addColorStop(0, '#8fe3f2'); pond.addColorStop(1, '#2b9ec4');
  ctx.fillStyle = pond;
  ctx.beginPath(); ctx.ellipse(d.pond.x, d.pond.y, d.pond.rx, d.pond.ry, -0.3, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,.5)'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.ellipse(d.pond.x, d.pond.y, d.pond.rx - 16, d.pond.ry - 12, -0.3, 0.4, 2.4); ctx.stroke();
  ctx.restore();

  for (const f of d.flowers) {
    if (!near(f.x, f.y)) continue;
    ctx.fillStyle = ['#ffd166', '#ff8fab', '#ffffff', '#c77dff'][Math.floor(f.hue * 4) % 4];
    ctx.beginPath(); ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2); ctx.fill();
  }

  // Asphalt stack: curbs, surface, tyre lines, edges, centre dashes.
  const samples = track.samples, m = samples.length;
  for (let i = 0; i < m; i++) {
    const a = samples[i], b = samples[(i + 1) % m];
    if (!near(a.x, a.y, 90)) continue;
    seg(ctx, a, b, TRACK_HALF_WIDTH * 2 + 20, Math.floor(i / 7) % 2 ? '#e63946' : '#f5f0e6');
  }
  for (let i = 0; i < m; i++) {
    const a = samples[i], b = samples[(i + 1) % m];
    if (!near(a.x, a.y, 90)) continue;
    seg(ctx, a, b, TRACK_HALF_WIDTH * 2, i % 2 ? '#3d434f' : '#404652');
  }
  for (const lane of [-19, 19]) {
    for (let i = 0; i < m; i += 2) {
      const a = samples[i], b = samples[(i + 2) % m];
      if (!near(a.x, a.y, 90)) continue;
      seg(ctx, offsetPoint(a, lane), offsetPoint(b, lane), 13, 'rgba(20,22,28,.20)');
    }
  }
  for (const lane of [-TRACK_HALF_WIDTH + 4, TRACK_HALF_WIDTH - 4]) {
    for (let i = 0; i < m; i += 2) {
      const a = samples[i], b = samples[(i + 2) % m];
      if (!near(a.x, a.y, 90)) continue;
      seg(ctx, offsetPoint(a, lane), offsetPoint(b, lane), 3.5, 'rgba(255,255,255,.85)');
    }
  }
  for (let i = 0; i < m; i += 10) {
    const a = samples[i], b = samples[(i + 5) % m];
    if (!near(a.x, a.y, 90)) continue;
    seg(ctx, a, b, 4, 'rgba(255,214,120,.75)');
  }

  drawStartLine(ctx, race);
  drawGrandstand(ctx, race);

  for (const c of d.chevrons) if (near(c.x, c.y)) drawChevron(ctx, c);
  for (const t of d.tires) if (near(t.x, t.y)) drawTires(ctx, t);
  for (const s of d.signs) if (near(s.x, s.y)) drawSign(ctx, s);
  for (const t of d.tents) if (near(t.x, t.y)) drawTent(ctx, t);
  for (const t of d.trees) if (near(t.x, t.y, 60)) drawTree(ctx, t);

  for (const slick of race.slicks) drawSlick(ctx, slick, now);
  for (const box of track.itemBoxes) if (box.active && near(box.x, box.y)) drawItemBox(ctx, box, now, cam.angle);
  for (const kart of race.karts) drawKart(ctx, kart, now, cam.angle);
}

function drawStartLine(ctx, race) {
  const s = sampleAt(race.track, race.track.startIndex);
  ctx.save();
  ctx.translate(s.x, s.y); ctx.rotate(s.angle);
  const cols = 8, w = (TRACK_HALF_WIDTH * 2) / cols;
  for (let r = 0; r < 2; r++) for (let c = 0; c < cols; c++) {
    ctx.fillStyle = (r + c) % 2 ? '#14161c' : '#ffffff';
    ctx.fillRect(-11 + r * 11, -TRACK_HALF_WIDTH + c * w, 11, w);
  }
  ctx.restore();
  // Grid slots behind the line, following the centreline curve exactly as
  // the karts are placed in race.js.
  ctx.strokeStyle = 'rgba(255,255,255,.75)'; ctx.lineWidth = 3;
  const spacing = race.track.length / race.track.samples.length;
  for (let slot = 0; slot < 8; slot++) {
    const row = Math.floor(slot / 2), col = slot % 2;
    const back = 48 + row * 76;
    const p = pointAt(race.track, race.track.startIndex - Math.round(back / spacing), col === 0 ? -23 : 23);
    ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.angle);
    ctx.strokeRect(-20, -17, 40, 34);
    ctx.restore();
  }
  ctx.save();
  ctx.translate(s.x, s.y); ctx.rotate(s.angle);
  // Start gantry: two posts and a banner across the track.
  ctx.fillStyle = '#24303e';
  ctx.fillRect(-8, -TRACK_HALF_WIDTH - 26, 16, 20);
  ctx.fillRect(-8, TRACK_HALF_WIDTH + 6, 16, 20);
  const banner = ctx.createLinearGradient(0, -TRACK_HALF_WIDTH, 0, TRACK_HALF_WIDTH);
  banner.addColorStop(0, '#ff7847'); banner.addColorStop(0.5, '#ffb703'); banner.addColorStop(1, '#ff5d8f');
  ctx.fillStyle = banner;
  rr(ctx, -17, -TRACK_HALF_WIDTH - 8, 34, TRACK_HALF_WIDTH * 2 + 16, 8); ctx.fill();
  ctx.save();
  ctx.rotate(Math.PI / 2);
  text(ctx, '🍊 GP 🏁', 0, 1, 20, '#2b1608', 'center', 900);
  ctx.restore();
  // Painted on the asphalt along the straight, readable on approach.
  ctx.save();
  ctx.translate(150, 0);
  ctx.fillStyle = 'rgba(255,243,214,.5)';
  ctx.font = `900 30px ${FONT}`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('SUNSET CITRUS', 0, 0);
  ctx.restore();
  ctx.restore();
}

function drawGrandstand(ctx, race) {
  const p = pointAt(race.track, race.track.startIndex + 26, TRACK_HALF_WIDTH + 118);
  ctx.save();
  ctx.translate(p.x, p.y); ctx.rotate(p.angle);
  ctx.fillStyle = 'rgba(30,40,20,.30)';
  rr(ctx, -118, -34, 250, 92, 10); ctx.fill();
  ctx.fillStyle = '#f2e7d5'; rr(ctx, -126, -46, 250, 92, 10); ctx.fill();
  const roof = ctx.createLinearGradient(0, -46, 0, 46);
  roof.addColorStop(0, '#ff8c42'); roof.addColorStop(1, '#e63946');
  ctx.fillStyle = roof; rr(ctx, -136, -56, 270, 30, 10); ctx.fill();
  const crowd = ['#ffd166', '#7b5cff', '#17b6c9', '#ff5d8f', '#2ec46b', '#ffffff'];
  for (let row = 0; row < 4; row++) for (let i = 0; i < 34; i++) {
    ctx.fillStyle = crowd[(i * 7 + row * 3) % crowd.length];
    ctx.beginPath();
    ctx.arc(-112 + i * 7 + (row % 2) * 3, -12 + row * 15, 3.1, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawTree(ctx, t) {
  ctx.fillStyle = 'rgba(25,45,18,.32)';
  ctx.beginPath(); ctx.ellipse(t.x + t.r * 0.55, t.y + t.r * 0.5, t.r * 1.05, t.r * 0.72, 0.6, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#6d4c2f';
  ctx.beginPath(); ctx.arc(t.x, t.y, t.r * 0.22, 0, Math.PI * 2); ctx.fill();
  const greens = ['#2f7d32', '#388e3c', '#43a047'];
  for (let i = 0; i < 3; i++) {
    ctx.fillStyle = greens[i];
    const off = (i - 1) * t.r * 0.34;
    ctx.beginPath(); ctx.arc(t.x + off, t.y - Math.abs(off) * 0.4, t.r * (0.78 - i * 0.1), 0, Math.PI * 2); ctx.fill();
  }
  ctx.fillStyle = 'rgba(255,255,255,.16)';
  ctx.beginPath(); ctx.arc(t.x - t.r * 0.3, t.y - t.r * 0.36, t.r * 0.42, 0, Math.PI * 2); ctx.fill();
  if (t.citrus) {
    ctx.fillStyle = '#ff9f1c';
    for (let i = 0; i < 7; i++) {
      const a = i * 2.4 + t.hue * 6;
      ctx.beginPath();
      ctx.arc(t.x + Math.cos(a) * t.r * 0.62, t.y + Math.sin(a) * t.r * 0.55, 3.4, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}
function drawTent(ctx, t) {
  ctx.save(); ctx.translate(t.x, t.y); ctx.rotate(t.angle);
  ctx.fillStyle = 'rgba(25,45,18,.3)'; rr(ctx, -24, -14, 56, 44, 6); ctx.fill();
  const cols = ['#ff5d8f', '#17b6c9', '#ffb703', '#7b5cff'];
  for (let i = 0; i < 5; i++) {
    ctx.fillStyle = i % 2 ? '#fff7ea' : cols[Math.floor(t.hue * 4) % 4];
    ctx.fillRect(-28 + i * 11.2, -22, 11.2, 44);
  }
  ctx.strokeStyle = 'rgba(0,0,0,.18)'; ctx.strokeRect(-28, -22, 56, 44);
  ctx.restore();
}
function drawTires(ctx, t) {
  for (let i = 0; i < 3; i++) {
    const x = t.x + Math.cos(t.angle) * (i - 1) * 17;
    const y = t.y + Math.sin(t.angle) * (i - 1) * 17;
    ctx.fillStyle = 'rgba(20,30,15,.3)';
    ctx.beginPath(); ctx.ellipse(x + 5, y + 6, 13, 9, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = i % 2 ? '#f5f0e6' : '#e63946';
    ctx.beginPath(); ctx.arc(x, y, 12, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#22262e';
    ctx.beginPath(); ctx.arc(x, y, 6.5, 0, Math.PI * 2); ctx.fill();
  }
}
function drawSign(ctx, s) {
  ctx.save(); ctx.translate(s.x, s.y); ctx.rotate(s.angle);
  ctx.fillStyle = 'rgba(25,45,18,.3)'; rr(ctx, -58, -16, 124, 42, 7); ctx.fill();
  const g = ctx.createLinearGradient(-62, 0, 62, 0);
  g.addColorStop(0, '#24303e'); g.addColorStop(1, '#3d5a73');
  ctx.fillStyle = g; rr(ctx, -62, -21, 124, 42, 7); ctx.fill();
  ctx.strokeStyle = '#ffd166'; ctx.lineWidth = 2.5; ctx.stroke();
  text(ctx, s.text, 0, 1, 19, '#ffe9b8', 'center', 900);
  ctx.restore();
}
function drawSlick(ctx, slick, now) {
  ctx.save(); ctx.translate(slick.x, slick.y);
  ctx.fillStyle = 'rgba(40,30,10,.35)';
  ctx.beginPath(); ctx.ellipse(3, 5, 17, 11, 0.4, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#ffe14d';
  for (let i = 0; i < 4; i++) {
    ctx.save(); ctx.rotate(i * Math.PI / 2 + Math.sin(now * 2 + i) * 0.15);
    ctx.beginPath(); ctx.ellipse(10, 0, 11, 4.6, 0.5, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
  ctx.fillStyle = '#f4b400';
  ctx.beginPath(); ctx.arc(0, 0, 5.5, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}
function drawChevron(ctx, c) {
  ctx.save(); ctx.translate(c.x, c.y); ctx.rotate(c.angle);
  ctx.fillStyle = 'rgba(25,45,18,.3)'; rr(ctx, -26, -17, 56, 40, 6); ctx.fill();
  ctx.fillStyle = '#24303e'; rr(ctx, -28, -20, 56, 40, 6); ctx.fill();
  ctx.strokeStyle = '#ffd166'; ctx.lineWidth = 6; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  for (const off of [-13, 3]) {
    ctx.beginPath();
    ctx.moveTo(off - c.turn * 8, -11);
    ctx.lineTo(off + c.turn * 8, 0);
    ctx.lineTo(off - c.turn * 8, 11);
    ctx.stroke();
  }
  ctx.restore();
}
function drawItemBox(ctx, box, now, camAngle) {
  const bob = Math.sin(now * 3 + box.spin) * 3;
  ctx.save(); ctx.translate(box.x, box.y + bob * 0.3);
  ctx.fillStyle = 'rgba(20,30,15,.30)';
  ctx.beginPath(); ctx.ellipse(4, 14 - bob * 0.3, 17, 7, 0, 0, Math.PI * 2); ctx.fill();
  const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, 34);
  glow.addColorStop(0, 'rgba(255,220,120,.75)'); glow.addColorStop(1, 'rgba(255,220,120,0)');
  ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(0, 0, 34, 0, Math.PI * 2); ctx.fill();
  // Counter-rotate against the camera so the ? always reads upright.
  ctx.rotate(camAngle + Math.PI / 2 + Math.sin(now * 2.2 + box.spin) * 0.22);
  const g = ctx.createLinearGradient(-16, -16, 16, 16);
  g.addColorStop(0, '#ffe66d'); g.addColorStop(0.55, '#ff9f1c'); g.addColorStop(1, '#ff5d8f');
  ctx.fillStyle = g; rr(ctx, -16, -16, 32, 32, 8); ctx.fill();
  ctx.strokeStyle = '#fff7ea'; ctx.lineWidth = 2.5; ctx.stroke();
  text(ctx, '?', 0, 1, 24, '#ffffff', 'center', 900);
  ctx.restore();
}

function drawKart(ctx, kart, now, camAngle) {
  const r = kart.racer;
  ctx.save();
  ctx.translate(kart.x, kart.y);
  // Long sunset shadow, then the kart rotated to its heading.
  ctx.fillStyle = 'rgba(25,35,18,.34)';
  ctx.beginPath(); ctx.ellipse(9, 11, 27, 17, kart.angle, 0, Math.PI * 2); ctx.fill();
  ctx.rotate(kart.angle);
  if (kart.boost > 0) {
    const flame = 16 + Math.sin(now * 34 + r.number) * 6;
    const fg = ctx.createLinearGradient(-22, 0, -22 - flame - 16, 0);
    fg.addColorStop(0, '#fff3b0'); fg.addColorStop(0.45, '#ff9f1c'); fg.addColorStop(1, 'rgba(230,57,70,0)');
    ctx.fillStyle = fg;
    ctx.beginPath();
    ctx.moveTo(-21, -7); ctx.lineTo(-24 - flame - 14, 0); ctx.lineTo(-21, 7);
    ctx.closePath(); ctx.fill();
  }
  // Wheels (front pair steers).
  ctx.fillStyle = '#171a20';
  const wheel = (x, y, steer) => {
    ctx.save(); ctx.translate(x, y); ctx.rotate(steer);
    rr(ctx, -8, -4.5, 16, 9, 4); ctx.fill();
    ctx.fillStyle = '#9aa5b1'; ctx.beginPath(); ctx.arc(0, 0, 2.6, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#171a20';
    ctx.restore();
  };
  wheel(15, -17, kart.steerVis * 0.45); wheel(15, 17, kart.steerVis * 0.45);
  wheel(-15, -18, 0); wheel(-15, 18, 0);
  // Body: nose cone, side pods, seat and spoiler.
  const body = ctx.createLinearGradient(-24, -16, 26, 16);
  body.addColorStop(0, r.trim); body.addColorStop(0.35, r.body); body.addColorStop(1, r.body);
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.moveTo(27, 0); ctx.quadraticCurveTo(24, -11, 10, -13);
  ctx.lineTo(-12, -15); ctx.quadraticCurveTo(-24, -13, -24, 0);
  ctx.quadraticCurveTo(-24, 13, -12, 15); ctx.lineTo(10, 13);
  ctx.quadraticCurveTo(24, 11, 27, 0);
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,.28)'; ctx.lineWidth = 1.6; ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,.30)';
  ctx.beginPath(); ctx.ellipse(13, -5, 11, 4.5, -0.25, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = r.trim;
  rr(ctx, -27, -19, 7, 38, 3); ctx.fill();           // spoiler
  rr(ctx, -4, -16.5, 15, 6, 3); ctx.fill();          // side pods
  rr(ctx, -4, 10.5, 15, 6, 3); ctx.fill();
  ctx.fillStyle = '#23272f';
  rr(ctx, -13, -9, 17, 18, 6); ctx.fill();           // seat
  // Driver: suit shoulders + helmet with stripe and visor.
  ctx.fillStyle = r.trim;
  ctx.beginPath(); ctx.arc(-3, 0, 8.5, 0, Math.PI * 2); ctx.fill();
  const helm = ctx.createRadialGradient(1, -3, 2, -2, 0, 10);
  helm.addColorStop(0, '#ffffff'); helm.addColorStop(0.35, r.helmet); helm.addColorStop(1, r.body);
  ctx.fillStyle = helm;
  ctx.beginPath(); ctx.arc(-2, 0, 8, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = r.body;
  ctx.fillRect(-9.5, -2.2, 15, 4.4);
  ctx.fillStyle = '#1c2733';
  ctx.beginPath(); ctx.ellipse(3.5, 0, 3.6, 5.2, 0, 0, Math.PI * 2); ctx.fill();
  // Nose number roundel.
  ctx.fillStyle = '#fff7ea';
  ctx.beginPath(); ctx.arc(17, 0, 6.4, 0, Math.PI * 2); ctx.fill();
  text(ctx, String(r.number), 17, 0.5, 10, '#24303e', 'center', 900);
  ctx.restore();

  if (kart.shield > 0 || kart.comet > 0) {
    ctx.save(); ctx.translate(kart.x, kart.y);
    ctx.strokeStyle = kart.comet > 0 ? 'rgba(255,214,90,.95)' : 'rgba(140,225,255,.9)';
    ctx.fillStyle = kart.comet > 0 ? 'rgba(255,190,60,.20)' : 'rgba(140,225,255,.18)';
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(0, 0, 34 + Math.sin(now * 6) * 2, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.restore();
  }
  // Marker and name counter-rotate against the camera: always screen-upright.
  ctx.save();
  ctx.translate(kart.x, kart.y);
  ctx.rotate(camAngle + Math.PI / 2);
  if (kart.isPlayer) {
    const bob = Math.sin(now * 5) * 3;
    ctx.fillStyle = '#ffd166';
    ctx.strokeStyle = 'rgba(90,50,0,.6)'; ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, -46 + bob); ctx.lineTo(11, -62 + bob); ctx.lineTo(-11, -62 + bob);
    ctx.closePath(); ctx.fill(); ctx.stroke();
  } else {
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,.55)'; ctx.shadowBlur = 4;
    text(ctx, r.name, 0, -36, 13, 'rgba(255,255,255,.95)', 'center', 800);
    ctx.restore();
  }
  ctx.restore();
}

function drawParticles(ctx, particles) {
  for (const p of particles) {
    ctx.save();
    ctx.globalAlpha = clamp(p.life / p.maxLife, 0, 1);
    ctx.translate(p.x, p.y); ctx.rotate(p.rot);
    ctx.fillStyle = p.color;
    ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.62);
    ctx.restore();
  }
}

function drawMinimap(ctx, race, x, y, w, h) {
  panel(ctx, x, y, w, h, 0.72);
  const b = race.track.bounds;
  const sx = (w - 26) / (b.maxX - b.minX), sy = (h - 26) / (b.maxY - b.minY);
  const s = Math.min(sx, sy);
  const ox = x + w / 2 - (b.minX + b.maxX) / 2 * s;
  const oy = y + h / 2 - (b.minY + b.maxY) / 2 * s;
  ctx.save();
  ctx.beginPath();
  race.track.samples.forEach((p, i) => {
    const px = ox + p.x * s, py = oy + p.y * s;
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  });
  ctx.closePath();
  ctx.strokeStyle = 'rgba(255,255,255,.9)'; ctx.lineWidth = 7; ctx.lineJoin = 'round'; ctx.stroke();
  ctx.strokeStyle = '#46505e'; ctx.lineWidth = 4; ctx.stroke();
  for (const kart of race.karts) {
    ctx.fillStyle = kart.racer.body;
    ctx.strokeStyle = kart.isPlayer ? '#ffffff' : 'rgba(0,0,0,.4)';
    ctx.lineWidth = kart.isPlayer ? 2.4 : 1;
    ctx.beginPath();
    ctx.arc(ox + kart.x * s, oy + kart.y * s, kart.isPlayer ? 6 : 4.4, 0, Math.PI * 2);
    ctx.fill(); ctx.stroke();
  }
  ctx.restore();
}

function drawHud(ctx, state) {
  const { race, muted, mode } = state;
  const finished = mode === 'finished';
  const player = race.player;
  const order = finished ? [] : standings(race);

  panel(ctx, 18, 16, 252, 104);
  text(ctx, ordinal(player.position), 38, 56, 52, '#ffd166', 'left', 900);
  text(ctx, `/ ${race.karts.length}`, 128, 64, 24, 'rgba(255,255,255,.75)', 'left', 800);
  text(ctx, `LAP ${Math.min(player.lap, TOTAL_LAPS)}/${TOTAL_LAPS}`, 38, 98, 24, '#ffffff', 'left', 900);
  text(ctx, formatTime(race.time), 252, 98, 22, '#bfe8ff', 'right', 800);

  if (!finished) panel(ctx, 18, 132, 196, 8 * 27 + 16, 0.66);
  order.forEach((kart, i) => {
    const y = 132 + 22 + i * 27;
    if (kart.isPlayer) {
      ctx.fillStyle = 'rgba(255,209,102,.24)';
      rr(ctx, 26, y - 12, 180, 24, 7); ctx.fill();
    }
    ctx.fillStyle = kart.racer.body;
    ctx.beginPath(); ctx.arc(44, y, 8, 0, Math.PI * 2); ctx.fill();
    text(ctx, `${i + 1}. ${kart.racer.name}`, 60, y, 17, kart.isPlayer ? '#ffe9b8' : '#eef4f8', 'left', kart.isPlayer ? 900 : 700);
    if (kart.finished) text(ctx, '🏁', 198, y, 15, '#fff', 'right');
  });

  if (!finished) drawMinimap(ctx, race, 1036, 16, 226, 168);

  // Speed gauge.
  panel(ctx, 18, 566, 196, 136, 0.72);
  const kmh = Math.round(Math.abs(player.speed) * 0.42);
  const ratio = clamp(Math.abs(player.speed) / (335 * 1.45), 0, 1);
  ctx.save();
  ctx.translate(116, 646);
  ctx.lineWidth = 13; ctx.lineCap = 'round';
  ctx.strokeStyle = 'rgba(255,255,255,.18)';
  ctx.beginPath(); ctx.arc(0, 0, 62, Math.PI * 0.85, Math.PI * 2.15); ctx.stroke();
  ctx.strokeStyle = player.boost > 0 ? '#ff9f1c' : '#ffd166';
  ctx.beginPath(); ctx.arc(0, 0, 62, Math.PI * 0.85, Math.PI * (0.85 + 1.3 * ratio)); ctx.stroke();
  ctx.restore();
  text(ctx, String(kmh), 116, 634, 44, '#ffffff', 'center', 900);
  text(ctx, 'km/h', 116, 668, 16, 'rgba(255,255,255,.7)', 'center', 700);
  if (player.driftCharge > 0.12) {
    ctx.fillStyle = 'rgba(255,255,255,.2)'; rr(ctx, 44, 686, 144, 8, 4); ctx.fill();
    ctx.fillStyle = player.driftCharge > 0.55 ? '#ff9f1c' : '#8fe3f2';
    rr(ctx, 44, 686, 144 * clamp(player.driftCharge / 1.2, 0, 1), 8, 4); ctx.fill();
  }

  // Item slot (also a click target); hidden behind the results board.
  if (!finished) {
  panel(ctx, 1136, 566, 124, 124, 0.78);
  if (player.item) {
    const item = ITEMS[player.item];
    text(ctx, item.icon, 1198, 618, 54, '#fff', 'center');
    text(ctx, item.name, 1198, 660, 15, '#ffe9b8', 'center', 900);
  } else {
    text(ctx, '—', 1198, 614, 40, 'rgba(255,255,255,.4)', 'center', 900);
    text(ctx, 'no item', 1198, 656, 15, 'rgba(255,255,255,.55)', 'center', 700);
  }
  text(ctx, 'SPACE / click', 1198, 682, 12, 'rgba(255,255,255,.55)', 'center', 700);
  }

  if (race.message && race.time < race.messageUntil) {
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,.55)'; ctx.shadowBlur = 10;
    text(ctx, race.message, 640, 92, 40, '#fff3d6', 'center', 900);
    ctx.restore();
  }
  if (player.offTrack && race.phase === 'racing' && !player.finished) {
    text(ctx, '🌿 Off track — grass is slow!', 640, 138, 20, '#ffe9b8', 'center', 800);
  }
  text(ctx, 'W/↑ drive · A D steer · S/↓ brake · Shift drift · Space item · P pause · M ' + (muted ? 'unmute' : 'mute'),
    640, 700, 15, 'rgba(255,255,255,.82)', 'center', 700);
}

function drawCountdown(ctx, race) {
  const n = Math.min(3, Math.ceil(race.countdown));
  const frac = race.countdown - Math.floor(race.countdown);
  const scale = 1 + (1 - frac) * 0.35;
  ctx.save();
  ctx.translate(640, 196); ctx.scale(scale, scale);
  ctx.shadowColor = 'rgba(0,0,0,.5)'; ctx.shadowBlur = 18;
  const label = n >= 1 ? String(n) : 'GO!';
  text(ctx, label, 0, 0, 128, n >= 1 ? '#ffffff' : '#7bf1a8', 'center', 900);
  ctx.restore();
  text(ctx, 'Hold W to launch — grab a ? box, drift the corners, cross first!', 640, 292, 22, '#fff3d6', 'center', 800);
}

function drawMenu(ctx, state) {
  const { difficulty, race } = state;
  panel(ctx, 96, 64, 640, 592, 0.88);
  text(ctx, '🍊 SUNSET CITRUS', 150, 128, 54, '#ffd166', 'left', 900);
  text(ctx, 'GRAND PRIX', 150, 182, 54, '#ffffff', 'left', 900);
  text(ctx, 'Eight karts. Three laps of the Citrus Bowl. One very slippery peel.', 150, 226, 20, '#d9ecff', 'left', 700);
  const lines = [
    '🏁  Race 7 rivals over 3 laps — the lap counter and minimap keep score.',
    '❓  Smash ? boxes for Citrus Turbo, Bubble Shield, Peel Slicks & more.',
    '💨  Hold Shift through corners to drift, release for a boost.',
    '🎮  W A S D / arrows drive · Space uses items · mouse clicks buttons,',
    '      or hold either side of the screen to steer.',
  ];
  lines.forEach((line, i) => text(ctx, line, 150, 256 + i * 23, 18.5, '#eef4f8', 'left', 600));
  text(ctx, `Rival pace — ${DIFFICULTIES[difficulty].label} selected (keys 1–3)`, 150, 376, 15, '#bfe8ff', 'left', 800);
  text(ctx, '🏆 3 laps · 8 karts · 5 items · 1 trophy', 391, 578, 20, '#ffe9b8', 'center', 900);
  text(ctx, 'F fullscreen · M mute · P pause — best lap shown on the results board', 391, 612, 15, 'rgba(255,255,255,.65)', 'center', 700);
  void race;
}

function drawPaused(ctx) {
  ctx.fillStyle = 'rgba(10,16,22,.55)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  panel(ctx, 440, 196, 400, 368, 0.92);
  text(ctx, '⏸ Paused', 640, 258, 44, '#ffffff', 'center', 900);
  text(ctx, 'The citrus can wait.', 640, 300, 19, '#bfe8ff', 'center', 700);
}

function drawResults(ctx, state) {
  const { race } = state;
  const order = standings(race);
  const player = race.player;
  panel(ctx, 812, 54, 424, 612, 0.9);
  const won = player.position === 1;
  text(ctx, won ? '🏆 YOU WIN!' : `🏁 ${ordinal(player.position)} place`, 1024, 104, 42, won ? '#ffd166' : '#ffffff', 'center', 900);
  text(ctx, won ? 'Champion of the Citrus Bowl!' : 'The bowl keeps its secrets… race again?', 1024, 142, 18, '#d9ecff', 'center', 700);
  order.forEach((kart, i) => {
    const y = 196 + i * 46;
    if (kart.isPlayer) {
      ctx.fillStyle = 'rgba(255,209,102,.22)';
      rr(ctx, 836, y - 20, 376, 40, 10); ctx.fill();
    }
    text(ctx, ['🥇', '🥈', '🥉'][i] || `${i + 1}.`, 866, y, 24, '#fff', 'center');
    ctx.fillStyle = kart.racer.body;
    ctx.beginPath(); ctx.arc(904, y, 12, 0, Math.PI * 2); ctx.fill();
    text(ctx, kart.racer.name, 926, y, 21, kart.isPlayer ? '#ffe9b8' : '#eef4f8', 'left', kart.isPlayer ? 900 : 700);
    const detail = kart.finished ? formatTime(kart.finishTime) : `Lap ${Math.min(kart.lap, TOTAL_LAPS)}/${TOTAL_LAPS}`;
    text(ctx, detail, 1192, y, 19, '#bfe8ff', 'right', 800);
  });
  text(ctx, `Your time ${formatTime(player.finishTime)} · best lap ${formatTime(player.bestLap)}`,
    1024, 580, 18, '#ffe9b8', 'center', 800);
}

function drawButtons(ctx, state, muted) {
  const { mode, difficulty, hoverId } = state;
  for (const b of getButtons(mode)) {
    if (b.id === 'item') continue; // the HUD item slot is its own visual
    const selected = b.id === `diff:${difficulty}`;
    const hover = hoverId === b.id;
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,.35)'; ctx.shadowBlur = hover ? 16 : 8; ctx.shadowOffsetY = 3;
    rr(ctx, b.x, b.y, b.w, b.h, 14);
    const g = ctx.createLinearGradient(b.x, b.y, b.x, b.y + b.h);
    if (b.id === 'start' || b.id === 'restart') { g.addColorStop(0, '#ffb703'); g.addColorStop(1, '#ff7847'); }
    else if (selected) { g.addColorStop(0, '#2ec46b'); g.addColorStop(1, '#1d9e52'); }
    else { g.addColorStop(0, 'rgba(52,68,86,.95)'); g.addColorStop(1, 'rgba(34,46,60,.95)'); }
    ctx.fillStyle = g; ctx.fill();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = hover || selected ? '#ffffff' : 'rgba(255,255,255,.35)';
    ctx.lineWidth = hover || selected ? 2.6 : 1.4; ctx.stroke();
    const label = b.id === 'mute' ? (muted ? '🔇' : '🔊') : b.label;
    text(ctx, label, b.x + b.w / 2, b.y + b.h / 2 + 1, b.id === 'start' ? 30 : b.h <= 48 ? 21 : 22,
      b.id === 'start' || b.id === 'restart' ? '#3a1c00' : '#ffffff', 'center', 900);
    ctx.restore();
  }
}
