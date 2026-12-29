/* Legends Diamond - Web Audio API Procedural Sound Engine */
window.LD = window.LD || {};

(function (LD) {
  class SoundEngine {
    constructor() {
      this.ctx = null;
      this.enabled = true;
      this.noiseBuffer = null;
    }

    ensure() {
      if (!this.enabled) return null;
      if (!this.ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        this.ctx = new AC();
      }
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      if (!this.noiseBuffer && this.ctx) {
        const len = this.ctx.sampleRate * 2.5;
        const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
        const data = buf.getChannelData(0);
        let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
        for (let i = 0; i < len; i++) {
          const white = Math.random() * 2 - 1;
          // Pink-ish crowd noise
          b0 = 0.99886 * b0 + white * 0.0555179;
          b1 = 0.99332 * b1 + white * 0.0750759;
          b2 = 0.96900 * b2 + white * 0.1538520;
          b3 = 0.86650 * b3 + white * 0.3104856;
          b4 = 0.55000 * b4 + white * 0.5329522;
          b5 = -0.7616 * b5 - white * 0.0168980;
          data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.08;
          b6 = white * 0.115926;
        }
        this.noiseBuffer = buf;
      }
      return this.ctx;
    }

    toggle() {
      this.enabled = !this.enabled;
      if (this.enabled) {
        this.ensure();
        this.playClick();
      }
      return this.enabled;
    }

    playClick() {
      const ctx = this.ensure();
      if (!ctx) return;
      const t = ctx.currentTime;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(680, t);
      osc.frequency.exponentialRampToValueAtTime(320, t + 0.045);
      g.gain.setValueAtTime(0.06, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.045);
      osc.connect(g).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.05);
    }

    playGlovePop(intensity = 0.8) {
      const ctx = this.ensure();
      if (!ctx || !this.noiseBuffer) return;
      const t = ctx.currentTime;
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;

      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(320 + intensity * 180, t);
      filter.Q.setValueAtTime(1.6, t);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.32 * intensity, t + 0.008);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.11);

      const osc = ctx.createOscillator();
      const og = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(165, t);
      osc.frequency.exponentialRampToValueAtTime(58, t + 0.07);
      og.gain.setValueAtTime(0.24 * intensity, t);
      og.gain.exponentialRampToValueAtTime(0.001, t + 0.08);

      src.connect(filter).connect(g).connect(ctx.destination);
      osc.connect(og).connect(ctx.destination);
      src.start(t, Math.random() * 0.5, 0.14);
      osc.start(t);
      osc.stop(t + 0.09);
    }

    playBatCrack(exitVelo = 92) {
      const ctx = this.ensure();
      if (!ctx || !this.noiseBuffer) return;
      const t = ctx.currentTime;
      const power = Math.max(0.3, Math.min(1.25, (exitVelo - 55) / 55));

      // Crisp woody snap transient
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const hp = ctx.createBiquadFilter();
      hp.type = 'bandpass';
      hp.frequency.setValueAtTime(1850 + power * 600, t);
      hp.Q.setValueAtTime(2.8, t);
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.001, t);
      ng.gain.linearRampToValueAtTime(0.55 * power, t + 0.004);
      ng.gain.exponentialRampToValueAtTime(0.001, t + 0.085);
      src.connect(hp).connect(ng).connect(ctx.destination);
      src.start(t, Math.random() * 0.4, 0.12);

      // Ash wood harmonic resonance
      const osc1 = ctx.createOscillator();
      const osc2 = ctx.createOscillator();
      const og = ctx.createGain();
      osc1.type = 'triangle';
      osc2.type = 'sine';
      osc1.frequency.setValueAtTime(420 + power * 180, t);
      osc1.frequency.exponentialRampToValueAtTime(210, t + 0.11);
      osc2.frequency.setValueAtTime(1180 + power * 280, t);
      osc2.frequency.exponentialRampToValueAtTime(640, t + 0.07);
      og.gain.setValueAtTime(0.28 * power, t);
      og.gain.exponentialRampToValueAtTime(0.001, t + 0.13);
      osc1.connect(og);
      osc2.connect(og);
      og.connect(ctx.destination);
      osc1.start(t);
      osc2.start(t);
      osc1.stop(t + 0.14);
      osc2.stop(t + 0.14);
    }

    playFoulTick() {
      const ctx = this.ensure();
      if (!ctx) return;
      const t = ctx.currentTime;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(1320, t);
      osc.frequency.exponentialRampToValueAtTime(520, t + 0.04);
      g.gain.setValueAtTime(0.11, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.045);
      osc.connect(g).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.05);
    }

    playUmpireStrike(isStrikeout = false) {
      const ctx = this.ensure();
      if (!ctx) return;
      const t = ctx.currentTime;
      const notes = isStrikeout ? [280, 390, 520] : [260, 330];
      notes.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sawtooth';
        const filt = ctx.createBiquadFilter();
        filt.type = 'lowpass';
        filt.frequency.setValueAtTime(1100, t);
        const start = t + idx * (isStrikeout ? 0.08 : 0.04);
        const dur = isStrikeout ? 0.14 : 0.09;
        osc.frequency.setValueAtTime(freq, start);
        g.gain.setValueAtTime(0.001, start);
        g.gain.linearRampToValueAtTime(isStrikeout ? 0.1 : 0.055, start + 0.015);
        g.gain.exponentialRampToValueAtTime(0.001, start + dur);
        osc.connect(filt).connect(g).connect(ctx.destination);
        osc.start(start);
        osc.stop(start + dur + 0.02);
      });
    }

    playCrowdRoar(level = 0.5, duration = 1.4) {
      const ctx = this.ensure();
      if (!ctx || !this.noiseBuffer) return;
      const t = ctx.currentTime;
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      src.loop = true;

      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(650, t);
      bp.frequency.linearRampToValueAtTime(980 + level * 350, t + duration * 0.35);
      bp.frequency.linearRampToValueAtTime(520, t + duration);
      bp.Q.setValueAtTime(0.65, t);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.28 * level, t + 0.18);
      g.gain.setValueAtTime(0.26 * level, t + duration * 0.45);
      g.gain.exponentialRampToValueAtTime(0.001, t + duration);

      src.connect(bp).connect(g).connect(ctx.destination);
      src.start(t, Math.random());
      src.stop(t + duration + 0.05);
    }

    playOrganCharge() {
      const ctx = this.ensure();
      if (!ctx) return;
      const t = ctx.currentTime;
      // Classic stadium "Charge!" fanfare notes
      const seq = [
        { f: 392.0, s: 0.00, d: 0.10 }, // G4
        { f: 523.25, s: 0.11, d: 0.10 }, // C5
        { f: 659.25, s: 0.22, d: 0.10 }, // E5
        { f: 783.99, s: 0.33, d: 0.20 }, // G5
        { f: 659.25, s: 0.56, d: 0.09 }, // E5
        { f: 783.99, s: 0.67, d: 0.40 }, // G5
      ];
      seq.forEach((n) => {
        const osc1 = ctx.createOscillator();
        const osc2 = ctx.createOscillator();
        const filt = ctx.createBiquadFilter();
        const g = ctx.createGain();
        osc1.type = 'sawtooth';
        osc2.type = 'triangle';
        osc1.frequency.setValueAtTime(n.f, t + n.s);
        osc2.frequency.setValueAtTime(n.f * 2, t + n.s);
        filt.type = 'lowpass';
        filt.frequency.setValueAtTime(1600, t + n.s);
        g.gain.setValueAtTime(0.001, t + n.s);
        g.gain.linearRampToValueAtTime(0.065, t + n.s + 0.02);
        g.gain.exponentialRampToValueAtTime(0.001, t + n.s + n.d);
        osc1.connect(filt);
        osc2.connect(filt);
        filt.connect(g).connect(ctx.destination);
        osc1.start(t + n.s);
        osc2.start(t + n.s);
        osc1.stop(t + n.s + n.d + 0.02);
        osc2.stop(t + n.s + n.d + 0.02);
      });
    }

    playWalkChime() {
      const ctx = this.ensure();
      if (!ctx) return;
      const t = ctx.currentTime;
      [440, 554.37].forEach((f, i) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(f, t + i * 0.09);
        g.gain.setValueAtTime(0.001, t + i * 0.09);
        g.gain.linearRampToValueAtTime(0.075, t + i * 0.09 + 0.015);
        g.gain.exponentialRampToValueAtTime(0.001, t + i * 0.09 + 0.22);
        osc.connect(g).connect(ctx.destination);
        osc.start(t + i * 0.09);
        osc.stop(t + i * 0.09 + 0.24);
      });
    }
  }

  LD.sound = new SoundEngine();
})(window.LD);
