// Web Audio engine: synthesized wind (filtered noise, volume tracks wind/speed), a forest
// ambience bed, random bird chirps, coaster clack whose rate scales with speed, and footsteps.
// All synthesized so it works with zero asset files. Created/resumed on first user gesture.
export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.enabled = false;
    this._clackAcc = 0;
    this._birdTimer = 0;
    this._windTarget = 0.05;
  }

  unlock() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      this.ctx = new Ctx();
      this._build();
      this.enabled = true;
    } catch (e) {
      console.warn('[audio] unavailable', e);
    }
  }

  _build() {
    const ctx = this.ctx;
    this.master = ctx.createGain();
    this.master.gain.value = 0.85;
    this.master.connect(ctx.destination);

    this._noise = this._noiseBuffer(2);

    // Wind: looping noise -> lowpass -> modulated gain.
    const wind = ctx.createBufferSource();
    wind.buffer = this._noise; wind.loop = true;
    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'lowpass'; windFilter.frequency.value = 520; windFilter.Q.value = 0.6;
    this.windGain = ctx.createGain(); this.windGain.gain.value = 0.05;
    wind.connect(windFilter).connect(this.windGain).connect(this.master);
    wind.start();

    // Forest hush bed.
    const bed = ctx.createBufferSource();
    bed.buffer = this._noise; bed.loop = true;
    const bedFilter = ctx.createBiquadFilter();
    bedFilter.type = 'lowpass'; bedFilter.frequency.value = 280;
    const bedGain = ctx.createGain(); bedGain.gain.value = 0.05;
    bed.connect(bedFilter).connect(bedGain).connect(this.master);
    bed.start();

    // Coaster clack bus (silent until riding).
    this.clackGain = ctx.createGain(); this.clackGain.gain.value = 0;
    this.clackGain.connect(this.master);
  }

  weather(rain, thunder, indoors) {
    if (!this.enabled) return;
    const ctx = this.ctx;
    if (!this.rainGain) {
      this.rainGain = ctx.createGain();
      this.rainGain.gain.value = 0;
      const source = ctx.createBufferSource();
      source.buffer = this._noise;
      source.loop = true;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 1800;
      source.connect(filter).connect(this.rainGain).connect(this.master);
      source.start();
    }
    const now = ctx.currentTime;
    this.rainGain.gain.setTargetAtTime(rain*(indoors ? .035 : .105),now,.3);
    if (!thunder) return;
    const rumble = ctx.createBufferSource();
    rumble.buffer = this._noise;
    rumble.loop = true;
    const low = ctx.createBiquadFilter();
    low.frequency.setValueAtTime(190,now);
    low.frequency.exponentialRampToValueAtTime(54,now+3);
    const volume = ctx.createGain();
    volume.gain.setValueAtTime(0,now);
    volume.gain.linearRampToValueAtTime(indoors ? .6 : 1.2,now+.11);
    volume.gain.exponentialRampToValueAtTime(.001,now+3.5);
    rumble.connect(low).connect(volume).connect(this.master);
    rumble.start();
    rumble.stop(now+3.5);
  }

  _noiseBuffer(seconds) {
    const ctx = this.ctx;
    const len = ctx.sampleRate * seconds;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    return buf;
  }

  // Smoothly target wind volume from wind strength + player speed.
  setWind(amount) {
    if (!this.enabled) return;
    this._windTarget = 0.04 + Math.min(amount, 1.2) * 0.34;
    const g = this.windGain.gain;
    g.setTargetAtTime(this._windTarget, this.ctx.currentTime, 0.4);
  }

  // Short percussive click (footstep at low pitch, clack higher).
  _click(freq, dur, gain, target) {
    if (!this.enabled) return;
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this._noise;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass'; bp.frequency.value = freq; bp.Q.value = 1.4;
    const g = ctx.createGain();
    const t = ctx.currentTime;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(bp).connect(g).connect(target || this.master);
    src.start(t); src.stop(t + dur + 0.02);
  }

  footstep(sprint) {
    this._click(sprint ? 360 : 260, 0.09, 0.18);
  }

  // Drive clack cadence from coaster speed; only audible when riding.
  updateCoaster(dt, speed, riding) {
    if (!this.enabled) return;
    const target = riding ? 0.3 : 0;
    this.clackGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.1);
    if (!riding || speed < 1) return;
    const rate = 1.5 + Math.min(speed, 34) * 0.35; // clacks per second
    this._clackAcc += dt * rate;
    while (this._clackAcc >= 1) {
      this._clackAcc -= 1;
      this._click(900 + Math.random() * 400, 0.05, 0.16, this.clackGain);
    }
  }

  // Occasional bird chirp; call each frame.
  maybeBird(dt) {
    if (!this.enabled) return;
    this._birdTimer -= dt;
    if (this._birdTimer > 0) return;
    this._birdTimer = 2 + Math.random() * 5;
    this._chirp();
  }

  _chirp() {
    const ctx = this.ctx;
    const t0 = ctx.currentTime + Math.random() * 0.4;
    const notes = 2 + ((Math.random() * 3) | 0);
    for (let i = 0; i < notes; i++) {
      const o = ctx.createOscillator();
      o.type = 'sine';
      const f = 1800 + Math.random() * 1600;
      const t = t0 + i * 0.12;
      o.frequency.setValueAtTime(f, t);
      o.frequency.exponentialRampToValueAtTime(f * (1 + (Math.random() - 0.3) * 0.4), t + 0.08);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(0.06, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.1);
      o.connect(g).connect(this.master);
      o.start(t); o.stop(t + 0.12);
    }
  }
}
