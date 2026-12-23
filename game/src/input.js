// Keyboard + mouse input. Steering keys, throttle/brake, item, drift,
// pause, restart and mute; the mouse clicks menu/HUD buttons and can hold
// either half of the screen to steer (handy on a trackpad).
export class Input {
  constructor(canvas, onAction) {
    this.keys = new Set();
    this.pointer = { x: 0, y: 0, down: false, steer: 0 };
    this.onAction = onAction;
    this.canvas = canvas;

    window.addEventListener('keydown', (e) => {
      const k = e.key.toLowerCase();
      if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
      if (!e.repeat) {
        if (k === ' ' || k === 'enter') this.onAction('item-or-confirm');
        if (k === 'p' || k === 'escape') this.onAction('pause');
        if (k === 'r') this.onAction('restart');
        if (k === 'm') this.onAction('mute');
        if (k === 'f') this.onAction('fullscreen');
        if (k === '1') this.onAction('difficulty:cruise');
        if (k === '2') this.onAction('difficulty:grand');
        if (k === '3') this.onAction('difficulty:blaze');
      }
      this.keys.add(k);
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.key.toLowerCase()));
    window.addEventListener('blur', () => { this.keys.clear(); this.pointer.down = false; });

    const toLocal = (e) => {
      const r = canvas.getBoundingClientRect();
      return {
        x: (e.clientX - r.left) / r.width * canvas.width,
        y: (e.clientY - r.top) / r.height * canvas.height,
      };
    };
    canvas.addEventListener('pointermove', (e) => { Object.assign(this.pointer, toLocal(e)); });
    canvas.addEventListener('pointerdown', (e) => {
      Object.assign(this.pointer, toLocal(e));
      this.pointer.down = true;
      this.onAction('pointer-down', { ...this.pointer });
    });
    window.addEventListener('pointerup', () => { this.pointer.down = false; this.pointer.steer = 0; });
  }

  get steer() {
    let s = 0;
    if (this.keys.has('arrowleft') || this.keys.has('a')) s -= 1;
    if (this.keys.has('arrowright') || this.keys.has('d')) s += 1;
    if (s === 0 && this.pointer.down) s = this.pointer.steer;
    return s;
  }
  get throttle() { return this.keys.has('arrowup') || this.keys.has('w') ? 1 : 0; }
  get brake() { return this.keys.has('arrowdown') || this.keys.has('s') ? 1 : 0; }
  get drift() { return this.keys.has('shift') || this.keys.has('x'); }
}
