// Synthesized audio: crowd bed with swells, shutter, whistle, hits. No music during the drive.
export class Sound {
  constructor() { this.ctx = null; this.on = true; }
  start() {
    if (this.ctx) { this.ctx.resume(); return; }
    try { this.ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return; }
    const c = this.ctx, len = c.sampleRate * 3, buf = c.createBuffer(1, len, c.sampleRate), d = buf.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; b0 = 0.99765 * b0 + w * 0.099; b1 = 0.963 * b1 + w * 0.2965; b2 = 0.57 * b2 + w * 1.0526; d[i] = (b0 + b1 + b2 + w * 0.1848) * 0.12; }
    this.noise = buf;
    const src = c.createBufferSource(); src.buffer = buf; src.loop = true;
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 700; this.lp = lp;
    const bp = c.createBiquadFilter(); bp.type = 'peaking'; bp.frequency.value = 1400; bp.gain.value = 6;
    this.crowd = c.createGain(); this.crowd.gain.value = 0.0;
    this.master = c.createGain(); this.master.gain.value = 0.9; this.master.connect(c.destination);
    src.connect(lp).connect(bp).connect(this.crowd).connect(this.master); src.start();
    this.crowdLevel(0.25, 1.5);
  }
  // bullet time: k 0..1 muffles the crowd and drops it an octave-ish
  slow(k) { if (!this.lp) return; this.lp.frequency.setTargetAtTime(700 - 520 * k, this.ctx.currentTime, 0.05); }
  whoosh() { this.burst(0.35, 260, 'bandpass', 0.9, 0.7); }
  crowdLevel(v, secs = 0.6) {
    if (!this.ctx) return; const g = this.crowd.gain, t = this.ctx.currentTime;
    g.cancelScheduledValues(t); g.setValueAtTime(g.value, t); g.linearRampToValueAtTime(v, t + secs);
  }
  roar(peak = 0.9, hold = 1.2) { if (!this.ctx) return; this.crowdLevel(peak, 0.25); setTimeout(() => this.crowdLevel(0.3, 1.6), hold * 1000); }
  burst(dur, freq, type, gain, q = 1) {
    const c = this.ctx; if (!c) return;
    const s = c.createBufferSource(); s.buffer = this.noise;
    const f = c.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = c.createGain(); const t = c.currentTime; g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f).connect(g).connect(this.master); s.start(t, Math.random() * 2); s.stop(t + dur + 0.02);
  }
  shutter() { this.burst(0.03, 3500, 'highpass', 1.4); setTimeout(() => this.burst(0.05, 1800, 'bandpass', 1.0, 2), 45); }
  hit() {
    const c = this.ctx; if (!c) return; const o = c.createOscillator(), g = c.createGain(), t = c.currentTime;
    o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(45, t + 0.18);
    g.gain.setValueAtTime(0.9, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.22); o.connect(g).connect(this.master); o.start(t); o.stop(t + 0.25);
    this.burst(0.12, 500, 'lowpass', 0.7);
  }
  whistle() {
    const c = this.ctx; if (!c) return; const t = c.currentTime;
    for (const f of [2900, 3150]) {
      const o = c.createOscillator(), g = c.createGain(), lfo = c.createOscillator(), lg = c.createGain();
      o.type = 'sine'; o.frequency.value = f; lfo.frequency.value = 38; lg.gain.value = 90; lfo.connect(lg).connect(o.frequency);
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.09, t + 0.02); g.gain.setValueAtTime(0.09, t + 0.32); g.gain.linearRampToValueAtTime(0, t + 0.38);
      o.connect(g).connect(this.master); o.start(t); lfo.start(t); o.stop(t + 0.4); lfo.stop(t + 0.4);
    }
  }
  hut() { this.burst(0.09, 380, 'bandpass', 1.2, 3); }
}
