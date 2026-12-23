// All sound is synthesised live with WebAudio — no assets, no network.
// Engine hum follows speed; effects are short oscillator/noise envelopes.
export class KartAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.engineOsc = null;
    this.engineGain = null;
    this.skidGain = null;
  }

  ensure() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.9;
    this.master.connect(this.ctx.destination);
    // Engine: two detuned saws through a low-pass, pitch set per frame.
    this.engineOsc = this.ctx.createOscillator();
    this.engineOsc.type = 'sawtooth';
    const sub = this.ctx.createOscillator();
    sub.type = 'square';
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass'; filter.frequency.value = 720; filter.Q.value = 2;
    this.engineGain = this.ctx.createGain(); this.engineGain.gain.value = 0;
    this.engineOsc.connect(filter); sub.connect(filter);
    filter.connect(this.engineGain); this.engineGain.connect(this.master);
    this.engineOsc.start(); sub.start();
    this.engineSub = sub; this.engineFilter = filter;
    // Skid: looped filtered noise, gain raised while drifting.
    const len = this.ctx.sampleRate;
    const buffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    const noise = this.ctx.createBufferSource();
    noise.buffer = buffer; noise.loop = true;
    const band = this.ctx.createBiquadFilter();
    band.type = 'bandpass'; band.frequency.value = 1400; band.Q.value = 1.2;
    this.skidGain = this.ctx.createGain(); this.skidGain.gain.value = 0;
    noise.connect(band); band.connect(this.skidGain); this.skidGain.connect(this.master);
    noise.start();
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.9;
    return this.muted;
  }

  engine(speedRatio, racing, drifting) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const rpm = 55 + Math.abs(speedRatio) * 165;
    this.engineOsc.frequency.setTargetAtTime(rpm, t, 0.05);
    this.engineSub.frequency.setTargetAtTime(rpm * 0.5 + 2, t, 0.05);
    this.engineFilter.frequency.setTargetAtTime(500 + Math.abs(speedRatio) * 1400, t, 0.08);
    this.engineGain.gain.setTargetAtTime(racing ? 0.045 + Math.abs(speedRatio) * 0.05 : 0, t, 0.09);
    this.skidGain.gain.setTargetAtTime(drifting && racing ? 0.05 : 0, t, 0.05);
  }

  tone(freq, dur, { type = 'sine', gain = 0.16, slideTo = null, delay = 0 } = {}) {
    if (!this.ctx) return;
    const t0 = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type; osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(30, slideTo), t0 + dur);
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(gain, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g); g.connect(this.master);
    osc.start(t0); osc.stop(t0 + dur + 0.05);
  }

  click() { this.tone(880, 0.07, { type: 'triangle', gain: 0.1 }); }
  countBeep(final) {
    if (final) { this.tone(1046, 0.42, { type: 'square', gain: 0.12 }); this.tone(1568, 0.42, { gain: 0.1 }); }
    else this.tone(523, 0.18, { type: 'square', gain: 0.1 });
  }
  pickup() { [784, 988, 1319].forEach((f, i) => this.tone(f, 0.14, { type: 'triangle', gain: 0.13, delay: i * 0.055 })); }
  boost() { this.tone(320, 0.5, { type: 'sawtooth', gain: 0.09, slideTo: 1250 }); }
  shieldUp() { this.tone(660, 0.3, { gain: 0.1, slideTo: 990 }); }
  drop() { this.tone(420, 0.16, { type: 'triangle', gain: 0.1, slideTo: 210 }); }
  spin() { this.tone(900, 0.55, { type: 'square', gain: 0.08, slideTo: 140 }); }
  bump() { this.tone(120, 0.14, { type: 'sine', gain: 0.2, slideTo: 60 }); }
  lap(final) {
    const notes = final ? [659, 784, 988, 1319] : [784, 1046];
    notes.forEach((f, i) => this.tone(f, 0.22, { type: 'triangle', gain: 0.14, delay: i * 0.09 }));
  }
  overtake() { this.tone(1046, 0.16, { type: 'triangle', gain: 0.11, slideTo: 1568 }); }
  fanfare() {
    [523, 659, 784, 1046, 784, 1046, 1319].forEach((f, i) =>
      this.tone(f, 0.34, { type: 'triangle', gain: 0.15, delay: i * 0.13 }));
  }
}
