// Keyboard and mouse input. The world reads a plain snapshot each step —
// steer (-1..1), throttle, brake, handbrake — plus edge-triggered presses for
// starting, restarting and muting, which the loop consumes once.

const STEER_KEYS_LEFT = ['ArrowLeft', 'KeyA'];
const STEER_KEYS_RIGHT = ['ArrowRight', 'KeyD'];

export class Input {
  constructor(canvas) {
    this.keys = new Set();
    this.presses = [];
    this.mouseSteer = 0;
    this.mouseDown = false;
    this.canvas = canvas;

    window.addEventListener('keydown', (event) => {
      if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space'].includes(event.code)) event.preventDefault();
      if (!event.repeat) {
        this.keys.add(event.code);
        if (event.code === 'Enter') this.presses.push('start');
        if (event.code === 'KeyR') this.presses.push('restart');
        if (event.code === 'KeyM') this.presses.push('mute');
      }
    });
    window.addEventListener('keyup', (event) => this.keys.delete(event.code));
    window.addEventListener('blur', () => this.keys.clear());

    canvas.addEventListener('pointermove', (event) => {
      const rect = canvas.getBoundingClientRect();
      const centre = rect.left + rect.width / 2;
      this.mouseSteer = Math.max(-1, Math.min(1, (event.clientX - centre) / (rect.width * 0.28)));
    });
    canvas.addEventListener('pointerdown', (event) => {
      this.mouseDown = true;
      this.presses.push('start');
      canvas.setPointerCapture(event.pointerId);
    });
    window.addEventListener('pointerup', () => {
      this.mouseDown = false;
    });
  }

  /** The driving snapshot for one step. Mouse steers only while it is moving the car. */
  snapshot() {
    let steer = 0;
    if (STEER_KEYS_LEFT.some((k) => this.keys.has(k))) steer -= 1;
    if (STEER_KEYS_RIGHT.some((k) => this.keys.has(k))) steer += 1;
    if (steer === 0 && Math.abs(this.mouseSteer) > 0.08) steer = this.mouseSteer;
    return {
      steer,
      throttle: this.keys.has('ArrowUp') || this.keys.has('KeyW') || this.mouseDown,
      brake: this.keys.has('ArrowDown') || this.keys.has('KeyS'),
      handbrake: this.keys.has('Space'),
    };
  }

  /** Edge-triggered presses since the last call ('start' | 'restart' | 'mute'). */
  takePresses() {
    const out = this.presses;
    this.presses = [];
    return out;
  }
}
