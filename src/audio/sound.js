// Synthesised sound (Web Audio, no sound files). The audio context is created on the first
// click or key press, because browsers block autoplay (the classic pages hit this: KI-09).
export class Sound {
  constructor(volume = 0.7) {
    this.ctx = null;
    this.master = null;
    this.volume = volume;
    this.engines = new Map();
  }

  unlock() {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.volume;
      this.master.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
  }

  setVolume(v) {
    this.volume = v;
    if (this.master) this.master.gain.value = v;
  }

  get ready() {
    return !!this.ctx && this.ctx.state === 'running';
  }

  /** Continuous engine tone for one local car; call update every frame. */
  engine(id) {
    if (!this.ready) return null;
    let e = this.engines.get(id);
    if (e) return e;
    const c = this.ctx;
    const o1 = c.createOscillator();
    const o2 = c.createOscillator();
    o1.type = 'sawtooth';
    o2.type = 'square';
    const f = c.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 700;
    const g = c.createGain();
    g.gain.value = 0;
    o1.connect(f);
    o2.connect(f);
    f.connect(g);
    g.connect(this.master);
    o1.start();
    o2.start();
    e = { o1, o2, f, g };
    this.engines.set(id, e);
    return e;
  }

  updateEngine(id, speed, throttle, maxSpeed, share = 1) {
    const e = this.engine(id);
    if (!e) return;
    const t = this.ctx.currentTime;
    const r = Math.min(1.4, Math.abs(speed) / maxSpeed);
    // three "gears" give a rising-and-dropping pitch
    const gear = r < 0.35 ? r / 0.35 : r < 0.7 ? (r - 0.35) / 0.35 : (r - 0.7) / 0.7;
    const base = 45 + gear * 70 + r * 40;
    e.o1.frequency.setTargetAtTime(base, t, 0.05);
    e.o2.frequency.setTargetAtTime(base / 2, t, 0.05);
    e.f.frequency.setTargetAtTime(400 + throttle * 900 + r * 600, t, 0.08);
    e.g.gain.setTargetAtTime((0.05 + throttle * 0.05 + r * 0.05) * share, t, 0.08);
  }

  stopEngines() {
    for (const e of this.engines.values()) {
      try {
        e.o1.stop();
        e.o2.stop();
        e.g.disconnect();
      } catch {
        /* already stopped */
      }
    }
    this.engines.clear();
  }

  tone(freq, dur = 0.15, type = 'sine', vol = 0.25, slide = 0) {
    if (!this.ready) return;
    const c = this.ctx;
    const t = c.currentTime;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, freq + slide), t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g);
    g.connect(this.master);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  noise(dur = 0.2, vol = 0.3, cutoff = 1200) {
    if (!this.ready) return;
    const c = this.ctx;
    const t = c.currentTime;
    const len = Math.floor(c.sampleRate * dur);
    const buf = c.createBuffer(1, len, c.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = c.createBufferSource();
    src.buffer = buf;
    const f = c.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = cutoff;
    const g = c.createGain();
    g.gain.value = vol;
    src.connect(f);
    f.connect(g);
    g.connect(this.master);
    src.start(t);
  }

  /** Plays the sound for a race event (see race.js events). `local` = event involves a local car. */
  event(e, local) {
    switch (e.type) {
      case 'count':
        return this.tone(440, 0.18, 'square', 0.18);
      case 'go':
        return this.tone(880, 0.45, 'square', 0.2);
      case 'pickup':
        if (local) this.tone(660, 0.12, 'triangle', 0.2, 400);
        return;
      case 'boost':
        if (local) this.noise(0.6, 0.25, 2500);
        return;
      case 'shield':
        if (local) this.tone(330, 0.4, 'sine', 0.2, 300);
        return;
      case 'flash':
        return this.tone(1800, 0.3, 'sawtooth', local ? 0.12 : 0.05, -1500);
      case 'blocked':
        if (local) this.tone(520, 0.2, 'triangle', 0.2);
        return;
      case 'hit':
        if (local) this.noise(0.18, 0.15 + e.strength * 0.4, 500);
        return;
      case 'bump':
        if (local) this.noise(0.12, 0.08 + e.strength * 0.3, 700);
        return;
      case 'lap':
        if (local) this.tone(990, 0.25, 'triangle', 0.18);
        return;
      case 'finish':
        if (local) {
          this.tone(784, 0.2, 'square', 0.15);
          setTimeout(() => this.tone(1047, 0.4, 'square', 0.15), 180);
        }
        return;
      case 'respawn':
        if (local) this.tone(300, 0.25, 'sine', 0.15, 300);
        return;
      default:
    }
  }
}
