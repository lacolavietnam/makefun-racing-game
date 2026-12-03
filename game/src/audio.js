// Synthesised sound, no audio files: a two-oscillator engine whose pitch
// follows the speed, wind noise, and short beeps for the countdown, laps and
// the flag. Everything is created lazily on the first key press (browsers
// refuse audio before a gesture) and M mutes it.

export class RaceAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.engineGain = null;
    this.engineOsc = null;
    this.engineOsc2 = null;
    this.skidGain = null;
  }

  /** Create the context and the looping engine/skid voices. Safe to call twice. */
  unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = new AC();
    this.ctx = ctx;

    const master = ctx.createGain();
    master.gain.value = 0.5;
    master.connect(ctx.destination);
    this.master = master;

    // Engine: two detuned saws through a lowpass, gain tied to throttle.
    this.engineOsc = ctx.createOscillator();
    this.engineOsc.type = 'sawtooth';
    this.engineOsc2 = ctx.createOscillator();
    this.engineOsc2.type = 'square';
    const engineFilter = ctx.createBiquadFilter();
    engineFilter.type = 'lowpass';
    engineFilter.frequency.value = 700;
    this.engineFilter = engineFilter;
    this.engineGain = ctx.createGain();
    this.engineGain.gain.value = 0;
    this.engineOsc.connect(engineFilter);
    this.engineOsc2.connect(engineFilter);
    engineFilter.connect(this.engineGain);
    this.engineGain.connect(master);
    this.engineOsc.start();
    this.engineOsc2.start();

    // Skid/wind: looped noise through a bandpass, silent until it is earned.
    const noise = ctx.createBufferSource();
    const buffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
    noise.buffer = buffer;
    noise.loop = true;
    const skidFilter = ctx.createBiquadFilter();
    skidFilter.type = 'bandpass';
    skidFilter.frequency.value = 900;
    this.skidGain = ctx.createGain();
    this.skidGain.gain.value = 0;
    noise.connect(skidFilter);
    skidFilter.connect(this.skidGain);
    this.skidGain.connect(master);
    noise.start();
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.5;
    return this.muted;
  }

  /** Follow the car: engine pitch and load, skid when drifting or off-road. */
  update(world, throttle) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const sp = world.speedPercent();
    const freq = 55 + sp * 165 + (throttle ? 12 : 0);
    this.engineOsc.frequency.setTargetAtTime(freq, t, 0.06);
    this.engineOsc2.frequency.setTargetAtTime(freq * 0.5 + 3, t, 0.06);
    this.engineFilter.frequency.setTargetAtTime(500 + sp * 1600, t, 0.1);
    this.engineGain.gain.setTargetAtTime(0.05 + sp * 0.1, t, 0.09);
    const skidding = world.playerEvents.drift || world.playerEvents.offroad;
    this.skidGain.gain.setTargetAtTime(skidding && sp > 0.15 ? 0.12 : sp * 0.02, t, 0.08);
  }

  /** A short square beep; pitch and length say which kind. */
  beep(freq = 440, seconds = 0.12, gain = 0.16) {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    osc.type = 'square';
    osc.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + seconds);
    osc.connect(g);
    g.connect(this.master);
    osc.start();
    osc.stop(ctx.currentTime + seconds);
  }

  /** Map world events to sounds. */
  playEvents(events) {
    for (const event of events) {
      if (event === 'beep') this.beep(392, 0.14);
      else if (event === 'go') this.beep(784, 0.34);
      else if (event === 'lap') {
        this.beep(660, 0.1);
        setTimeout(() => this.beep(880, 0.16), 90);
      } else if (event === 'bump') this.beep(98, 0.18, 0.3);
      else if (event === 'finish') {
        this.beep(523, 0.12);
        setTimeout(() => this.beep(659, 0.12), 110);
        setTimeout(() => this.beep(784, 0.3), 220);
      }
    }
  }
}
