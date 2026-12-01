// ===================================================================
// Audio manager - Web Audio synthesis for all SFX and the soundtrack
// ===================================================================
(function () {
  const SD = window.SD;
  const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);

  // --- original tropical calypso tune (C major, 8 bars, 16 steps per bar)
  const CHORDS = [
    [60, 64, 67], [57, 60, 64], [57, 60, 65], [55, 59, 62],
    [60, 64, 67], [57, 60, 65], [55, 59, 62], [55, 59, 65],
  ];
  const BASS = [48, 45, 41, 43, 48, 41, 43, 43];
  const MELODY = [
    [[0, 67, 2], [2, 76, 2], [4, 74, 1], [5, 72, 2], [8, 76, 2], [10, 79, 3], [14, 76, 2]],
    [[0, 72, 2], [2, 69, 2], [4, 72, 1], [6, 76, 2], [8, 74, 2], [10, 72, 2], [12, 69, 4]],
    [[0, 69, 2], [2, 72, 2], [4, 77, 2], [6, 81, 3], [10, 79, 2], [12, 77, 2], [14, 76, 2]],
    [[0, 74, 3], [3, 71, 1], [4, 67, 4], [8, 71, 2], [10, 74, 2], [12, 77, 2], [14, 74, 2]],
    [[0, 76, 2], [2, 79, 1], [3, 79, 1], [4, 81, 2], [6, 79, 2], [8, 76, 2], [10, 72, 2], [12, 74, 2], [14, 76, 2]],
    [[0, 77, 3], [3, 76, 1], [4, 74, 2], [6, 72, 2], [8, 69, 2], [10, 72, 2], [12, 77, 4]],
    [[0, 79, 2], [2, 77, 2], [4, 76, 2], [6, 74, 2], [8, 71, 2], [10, 74, 2], [12, 79, 2], [14, 81, 2]],
    [[0, 79, 6], [8, 74, 2], [10, 71, 2], [12, 67, 4]],
  ];
  const BASS_PAT = { 0: 0, 3: 0, 6: 7, 8: 0, 11: 12, 12: 7, 14: 0 };
  const STAB = [2, 5, 10, 13];

  class AudioManager {
    constructor() {
      this.ctx = null;
      this.muted = SD.storage.get('sd_muted', '0') === '1';
      this.music = false;
      this.step = 0;
      this.nextTime = 0;
      this.tempo = 1;
      this.intensity = 0; // 0 calm .. 1 frantic (adds extra percussion)
      this.last = {};
    }

    init() {
      if (this.ctx) {
        if (this.ctx.state === 'suspended') this.ctx.resume();
        return;
      }
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      const ctx = (this.ctx = new AC());
      this.master = ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.55;
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -14;
      comp.ratio.value = 4;
      this.master.connect(comp);
      comp.connect(ctx.destination);
      this.musicGain = ctx.createGain();
      this.musicGain.gain.value = 0.32;
      this.musicGain.connect(this.master);
      this.sfxGain = ctx.createGain();
      this.sfxGain.gain.value = 0.8;
      this.sfxGain.connect(this.master);
      // noise buffer
      const len = ctx.sampleRate;
      this.noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      // ocean ambience
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuf;
      src.loop = true;
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = 500;
      this.oceanGain = ctx.createGain();
      this.oceanGain.gain.value = 0.02;
      src.connect(f);
      f.connect(this.oceanGain);
      this.oceanGain.connect(this.master);
      this.oceanFilter = f;
      src.start();
    }

    toggleMute() {
      this.muted = !this.muted;
      SD.storage.set('sd_muted', this.muted ? '1' : '0');
      if (this.master) this.master.gain.setTargetAtTime(this.muted ? 0 : 0.55, this.ctx.currentTime, 0.02);
    }

    setOcean(level) {
      if (!this.ctx) return;
      const t = this.ctx.currentTime;
      this.oceanGain.gain.setTargetAtTime(0.015 + level * 0.07, t, 0.15);
      this.oceanFilter.frequency.setTargetAtTime(350 + level * 900, t, 0.15);
    }

    // ---- primitives
    tone(freq, dur, o = {}) {
      if (!this.ctx) return;
      const ctx = this.ctx;
      const t = (o.at || ctx.currentTime) + (o.delay || 0);
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = o.type || 'square';
      osc.frequency.setValueAtTime(freq, t);
      if (o.slide) osc.frequency.exponentialRampToValueAtTime(Math.max(20, o.slide), t + dur);
      if (o.vib) {
        const lfo = ctx.createOscillator();
        const lg = ctx.createGain();
        lfo.frequency.value = o.vib;
        lg.gain.value = freq * 0.02;
        lfo.connect(lg);
        lg.connect(osc.frequency);
        lfo.start(t);
        lfo.stop(t + dur + 0.05);
      }
      const v = o.vol === undefined ? 0.2 : o.vol;
      const a = o.attack || 0.005;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(v, t + a);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      let node = osc;
      if (o.lp) {
        const f = ctx.createBiquadFilter();
        f.type = 'lowpass';
        f.frequency.value = o.lp;
        osc.connect(f);
        node = f;
      }
      node.connect(g);
      g.connect(o.bus || this.sfxGain);
      osc.start(t);
      osc.stop(t + dur + 0.02);
    }

    noise(dur, o = {}) {
      if (!this.ctx) return;
      const ctx = this.ctx;
      const t = (o.at || ctx.currentTime) + (o.delay || 0);
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuf;
      const f = ctx.createBiquadFilter();
      f.type = o.ftype || 'lowpass';
      f.frequency.setValueAtTime(o.freq || 2000, t);
      if (o.freqTo) f.frequency.exponentialRampToValueAtTime(o.freqTo, t + dur);
      f.Q.value = o.q || 1;
      const g = ctx.createGain();
      const v = o.vol === undefined ? 0.2 : o.vol;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(v, t + (o.attack || 0.005));
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      src.connect(f);
      f.connect(g);
      g.connect(o.bus || this.sfxGain);
      src.start(t, Math.random() * 0.5);
      src.stop(t + dur + 0.05);
    }

    seq(notes, o = {}) {
      // notes: [[midi, startBeat, lenBeat]]
      const spb = o.spb || 0.11;
      for (const [m, s, l] of notes)
        this.tone(mtof(m), l * spb + 0.05, { type: o.type || 'square', vol: o.vol || 0.14, delay: s * spb, lp: o.lp || 3500 });
    }

    // ---- sound effects
    play(name, arg) {
      if (!this.ctx || this.muted) return;
      const now = this.ctx.currentTime;
      // throttle identical sounds so swarms don't clip
      const minGap = { crabHit: 0.06, nibble: 0.12, dig: 0.05, splash: 0.05, step: 0.08, squawk: 0.25, bark: 0.3, collapse: 0.08 }[name] || 0.03;
      if (this.last[name] && now - this.last[name] < minGap) return;
      this.last[name] = now;
      const R = (a, b) => a + Math.random() * (b - a);
      switch (name) {
        case 'dig':
          this.noise(0.12, { freq: 1800, freqTo: 400, vol: 0.25 });
          this.tone(R(140, 180), 0.08, { type: 'triangle', slide: 80, vol: 0.12 });
          break;
        case 'fill':
          this.tone(R(300, 360), 0.12, { type: 'sine', slide: R(700, 900), vol: 0.18 });
          this.tone(R(500, 600), 0.08, { type: 'sine', slide: 1200, vol: 0.1, delay: 0.06 });
          break;
        case 'pickup':
          this.tone(1320, 0.07, { type: 'square', vol: 0.1 });
          this.tone(1760, 0.12, { type: 'square', vol: 0.1, delay: 0.06 });
          break;
        case 'build':
          this.noise(0.15, { freq: 900, freqTo: 200, vol: 0.3 });
          this.tone(110, 0.15, { type: 'sine', slide: 60, vol: 0.35 });
          this.seq([[72, 0, 1], [76, 1, 1], [79, 2, 2]], { spb: 0.05, vol: 0.12 });
          break;
        case 'tower':
          this.noise(0.22, { freq: 700, freqTo: 150, vol: 0.35 });
          this.tone(90, 0.25, { type: 'sine', slide: 45, vol: 0.4 });
          this.seq([[67, 0, 1], [72, 1, 1], [76, 2, 1], [79, 3, 3]], { spb: 0.055, vol: 0.12 });
          break;
        case 'upgrade':
          this.seq([[72, 0, 1], [76, 1, 1], [79, 2, 1], [84, 3, 1], [88, 4, 3]], { spb: 0.045, vol: 0.12, type: 'square' });
          this.noise(0.1, { freq: 1200, vol: 0.15 });
          break;
        case 'repair':
          this.noise(0.06, { freq: 2200, freqTo: 900, vol: 0.18 });
          this.tone(R(500, 560), 0.05, { type: 'triangle', vol: 0.1 });
          break;
        case 'wave':
          this.noise(2.2, { freq: 300, freqTo: 1400, vol: 0.32, attack: 0.7, q: 0.7 });
          break;
        case 'bigwave':
          this.noise(3.5, { freq: 150, freqTo: 1600, vol: 0.55, attack: 1.4 });
          this.tone(55, 3, { type: 'sawtooth', slide: 40, vol: 0.15, attack: 1, lp: 300 });
          break;
        case 'collapse':
          this.noise(0.6, { freq: 1500, freqTo: 100, vol: 0.4 });
          this.tone(140, 0.5, { type: 'triangle', slide: 40, vol: 0.3 });
          break;
        case 'nibble':
          this.tone(R(1800, 2200), 0.03, { type: 'square', vol: 0.06 });
          this.tone(R(1500, 1900), 0.03, { type: 'square', vol: 0.06, delay: 0.05 });
          break;
        case 'crabHit':
          this.tone(R(400, 500), 0.12, { type: 'square', slide: 150, vol: 0.15 });
          break;
        case 'crabDie':
          this.tone(300, 0.25, { type: 'square', slide: 1200, vol: 0.12 });
          this.tone(600, 0.2, { type: 'triangle', slide: 2000, vol: 0.1, delay: 0.08 });
          break;
        case 'swing':
          this.noise(0.1, { ftype: 'bandpass', freq: 800, freqTo: 3000, vol: 0.18, q: 2 });
          break;
        case 'squawk':
          this.tone(R(900, 1100), 0.18, { type: 'sawtooth', slide: 500, vol: 0.12, vib: 30, lp: 2500 });
          this.tone(R(800, 950), 0.15, { type: 'sawtooth', slide: 450, vol: 0.1, vib: 30, delay: 0.2, lp: 2500 });
          break;
        case 'bark':
          this.tone(R(380, 450), 0.09, { type: 'sawtooth', slide: 180, vol: 0.2, lp: 1400 });
          this.noise(0.06, { freq: 1200, vol: 0.12 });
          this.tone(R(380, 450), 0.09, { type: 'sawtooth', slide: 180, vol: 0.2, lp: 1400, delay: 0.16 });
          break;
        case 'laugh':
          for (let i = 0; i < 4; i++) this.tone(R(700, 800) - i * 40, 0.07, { type: 'square', vol: 0.08, delay: i * 0.1, slide: 600 });
          break;
        case 'kick':
          this.tone(160, 0.12, { type: 'sine', slide: 60, vol: 0.4 });
          this.noise(0.08, { freq: 1500, vol: 0.2 });
          break;
        case 'boing':
          this.tone(200, 0.3, { type: 'sine', slide: 600, vol: 0.25, vib: 12 });
          break;
        case 'splash':
          this.noise(0.25, { ftype: 'highpass', freq: 1500, vol: 0.2 });
          break;
        case 'shoot':
          this.tone(800, 0.1, { type: 'square', slide: 300, vol: 0.08 });
          this.noise(0.1, { ftype: 'highpass', freq: 2500, vol: 0.1 });
          break;
        case 'boom':
          this.noise(0.6, { freq: 900, freqTo: 60, vol: 0.5 });
          this.tone(80, 0.4, { type: 'sine', slide: 30, vol: 0.5 });
          break;
        case 'trap':
          this.tone(300, 0.15, { type: 'triangle', slide: 100, vol: 0.2 });
          this.noise(0.15, { freq: 800, vol: 0.2 });
          break;
        case 'powerup':
          this.seq([[72, 0, 1], [79, 1, 1], [84, 2, 1], [91, 3, 3]], { spb: 0.06, vol: 0.13 });
          this.tone(400, 0.4, { type: 'sine', slide: 1600, vol: 0.12 });
          break;
        case 'error':
          this.tone(140, 0.15, { type: 'square', vol: 0.12 });
          this.tone(110, 0.2, { type: 'square', vol: 0.12, delay: 0.1 });
          break;
        case 'alarm':
          for (let i = 0; i < 3; i++) {
            this.tone(880, 0.14, { type: 'square', vol: 0.12, delay: i * 0.32 });
            this.tone(660, 0.14, { type: 'square', vol: 0.12, delay: i * 0.32 + 0.16 });
          }
          break;
        case 'event':
          this.seq([[60, 0, 1], [64, 1, 1], [67, 2, 1], [72, 3, 2], [67, 5, 1], [72, 6, 4]], { spb: 0.08, vol: 0.13, type: 'sawtooth', lp: 2200 });
          break;
        case 'stageup':
          this.seq([[60, 0, 1], [64, 1, 1], [67, 2, 1], [72, 3, 1], [76, 4, 1], [79, 5, 1], [84, 6, 6]], { spb: 0.075, vol: 0.14 });
          this.seq([[48, 0, 3], [55, 3, 3], [60, 6, 6]], { spb: 0.075, vol: 0.14, type: 'triangle' });
          break;
        case 'tideDone':
          this.seq([[67, 0, 1], [72, 1, 1], [76, 2, 1], [79, 3, 2], [76, 5, 1], [79, 6, 4]], { spb: 0.1, vol: 0.14 });
          this.seq([[48, 0, 2], [52, 2, 2], [55, 4, 2], [60, 6, 4]], { spb: 0.1, vol: 0.16, type: 'triangle' });
          break;
        case 'gameover':
          this.seq([[72, 0, 2], [71, 2, 2], [69, 4, 2], [67, 6, 2], [65, 8, 2], [64, 10, 2], [62, 12, 2], [60, 14, 8]], { spb: 0.13, vol: 0.14, type: 'triangle' });
          this.seq([[48, 0, 8], [43, 8, 8], [36, 16, 8]], { spb: 0.13, vol: 0.16, type: 'triangle' });
          break;
        case 'treasure':
          this.seq([[72, 0, 1], [76, 1, 1], [79, 2, 1], [84, 3, 1], [79, 4, 1], [84, 5, 1], [88, 6, 4]], { spb: 0.07, vol: 0.13 });
          break;
        case 'thud':
          this.tone(70, 0.3, { type: 'sine', slide: 35, vol: 0.5 });
          this.noise(0.3, { freq: 400, vol: 0.3 });
          break;
        case 'menu':
          this.tone(880, 0.06, { type: 'square', vol: 0.1 });
          break;
        case 'wind':
          this.noise(1.6, { ftype: 'bandpass', freq: 400, freqTo: 1200, vol: 0.18, attack: 0.5, q: 3 });
          break;
        case 'thunder':
          this.noise(2.2, { freq: 300, freqTo: 40, vol: 0.6, attack: 0.05 });
          break;
        case 'cry':
          this.tone(900, 0.4, { type: 'square', slide: 500, vol: 0.07, vib: 8 });
          break;
        case 'steal':
          this.tone(1000, 0.15, { type: 'square', slide: 300, vol: 0.12 });
          break;
        case 'combo': {
          const f = 523 * Math.pow(2, ((arg || 2) - 2) * 2 / 12);
          this.tone(f, 0.08, { type: 'square', vol: 0.11 });
          this.tone(f * 1.5, 0.12, { type: 'square', vol: 0.1, delay: 0.06 });
          break;
        }
        case 'splat':
          this.noise(0.12, { freq: 600, vol: 0.25 });
          break;
      }
    }

    // ---- music sequencer (look-ahead scheduling)
    startMusic() {
      if (!this.ctx) return;
      this.music = true;
      this.step = 0;
      this.nextTime = this.ctx.currentTime + 0.1;
    }
    stopMusic() {
      this.music = false;
    }
    update() {
      if (!this.ctx || !this.music) return;
      const ctx = this.ctx;
      if (this.nextTime < ctx.currentTime - 0.3) this.nextTime = ctx.currentTime + 0.05;
      while (this.nextTime < ctx.currentTime + 0.15) {
        this.scheduleStep(this.step, this.nextTime);
        this.nextTime += (60 / 122 / 4) / this.tempo;
        this.step = (this.step + 1) % 128;
      }
    }
    scheduleStep(step, t) {
      const bar = Math.floor(step / 16), s = step % 16;
      const bus = this.musicGain;
      const sp = (60 / 122 / 4) / this.tempo;
      // drums
      if (s === 0 || s === 8 || (s === 11 && bar % 2 === 1)) {
        this.tone(120, 0.18, { at: t, type: 'sine', slide: 40, vol: 0.5, bus });
      }
      if (s === 4 || s === 12) this.noise(0.08, { at: t, ftype: 'bandpass', freq: 2200, vol: 0.18, q: 1.5, bus });
      if (s % 2 === 0) this.noise(0.03, { at: t, ftype: 'highpass', freq: 7000, vol: s % 4 === 2 ? 0.1 : 0.05, bus });
      if (this.intensity > 0.5 && s % 2 === 1) this.noise(0.025, { at: t, ftype: 'highpass', freq: 8000, vol: 0.06, bus });
      if (this.intensity > 0.5 && (s === 6 || s === 14)) this.tone(200, 0.1, { at: t, type: 'sine', slide: 120, vol: 0.25, bus });
      // bass
      if (BASS_PAT[s] !== undefined) {
        this.tone(mtof(BASS[bar] + BASS_PAT[s] - 12), sp * 1.8, { at: t, type: 'triangle', vol: 0.32, bus });
      }
      // steel-drum chord stabs
      if (STAB.includes(s)) {
        CHORDS[bar].forEach((m, i) => {
          this.tone(mtof(m), 0.22, { at: t + i * 0.012, type: 'sine', vol: 0.07, bus });
          this.tone(mtof(m) * 2.76, 0.08, { at: t + i * 0.012, type: 'sine', vol: 0.02, bus });
        });
      }
      // lead melody
      for (const [st, m, l] of MELODY[bar]) {
        if (st === s) {
          this.tone(mtof(m), sp * l * 0.95, { at: t, type: 'square', vol: 0.075, lp: 2600, bus, vib: 5.5 });
          this.tone(mtof(m + 12), sp * l * 0.5, { at: t, type: 'sine', vol: 0.025, bus });
        }
      }
    }
  }

  SD.Audio = new AudioManager();
})();
