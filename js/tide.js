// ===================================================================
// Tide & wave system - rising/falling waterline, surges, big waves,
// wave damage with per-column energy absorption by the castle
// ===================================================================
(function () {
  const SD = window.SD;
  const U = SD.U;
  const COLS2 = SD.W / 2; // water is simulated in 2px columns

  const PHASES = ['low', 'incoming', 'high', 'outgoing'];
  const PHASE_NAMES = { low: 'LOW TIDE', incoming: 'TIDE IN!', high: 'HIGH TIDE', outgoing: 'TIDE OUT' };

  class Tide {
    constructor() {
      this.ocean = this.buildOcean();
      this.fronts = new Float32Array(COLS2);
      this.wet = new Float32Array(COLS2);
      this.reset();
    }

    reset() {
      this.cycle = 1;
      this.phase = 'low';
      this.t = 0;
      this.lowL = 56;
      this.L = this.lowL;
      this.wave = null;
      this.waitT = 1;
      this.surge = 0;
      this.surgeId = 0;
      this.colEnergy = new Float32Array(SD.COLS);
      this.bigWaveT = -1;
      this.time = 0;
      this.storm = false;
      this.giant = false;
      this.waveSet = 0;   // rogue wave set: surges still to come back to back
      this.rip = null;    // rip current: { x, w, t, warn, dur, on }
      this.fast = false;  // the 'fast tide' curse
      this.fronts.fill(this.L);
      this.wet.fill(this.L);
    }

    nextCycle() {
      this.cycle++;
      this.phase = 'low';
      this.t = 0;
    }

    // --- difficulty curves
    get highL() { return Math.min(134, 82 + 8 * this.cycle); }
    get ampHigh() { return Math.min(60, 18 + 4 * this.cycle) + (this.storm ? 10 : 0); }
    get strength() { return (8 + 3 * this.cycle) * (this.storm ? 1.5 : 1); }
    duration(phase) {
      switch (phase) {
        case 'low': return this.cycle === 1 ? 55 : Math.max(30, 46 - 2 * this.cycle);
        case 'incoming': return this.fast ? 11 : 18;
        case 'high': return Math.min(26, 15 + this.cycle);
        default: return 11;
      }
    }
    get timeLeft() { return Math.max(0, this.duration(this.phase) - this.t); }
    get phaseName() { return PHASE_NAMES[this.phase]; }
    // 0..1 position of the waterline for the HUD gauge
    get level01() { return U.clamp((this.L - this.lowL) / (134 - this.lowL), 0, 1); }

    queueBigWave(delay) { this.bigWaveT = delay; }

    phaseAmp() {
      const lowA = 10, u = this.t / this.duration(this.phase);
      switch (this.phase) {
        case 'low': return lowA;
        case 'incoming': return U.lerp(lowA, this.ampHigh, U.smooth(u));
        case 'high': return this.ampHigh;
        default: return U.lerp(this.ampHigh, lowA, U.smooth(Math.min(1, u * 1.3)));
      }
    }

    frontAt(x) {
      const i = U.clamp(Math.floor(x / 2), 0, COLS2 - 1);
      return this.fronts[i];
    }
    isWater(x, y) { return y < this.frontAt(x) + 1; }
    isDeep(x, y) { return y < this.L - 6; }
    // 0..1: how strongly an active rip current focuses the surf at x
    ripAt(x) {
      const r = this.rip;
      if (!r || !r.on) return 0;
      const k = (x - r.x) / r.w;
      return Math.exp(-k * k);
    }
    startRip(x, cycle) {
      this.rip = { x, w: 36, t: 0, warn: 5, dur: 22 + cycle * 1.5, on: false };
    }
    advancing() { return this.wave && this.wave.t / this.wave.dur < 0.42; }

    spawnWave(big) {
      const set = this.waveSet > 0;
      const amp = big ? this.ampHigh + 95 : this.phaseAmp() * U.rand(0.65, 1.0) * (set ? 1.15 : 1);
      this.wave = { t: 0, dur: big ? 5 : U.rand(2.4, 3.2), amp, big, seed: Math.random() * 10 };
      this.surgeId++;
      const str = this.strength * (big ? 3 : 1) * (amp / Math.max(1, this.ampHigh));
      this.colEnergy.fill(Math.max(0, str));
      // a rip current funnels the surge into one stretch of the castle
      for (let c = 0; c < SD.COLS; c++) this.colEnergy[c] *= 1 + this.ripAt(SD.tileX(c) + 8);
      if (big) SD.Audio.play('bigwave');
      else if (this.phase !== 'low') SD.Audio.play('wave');
    }

    update(dt, game) {
      this.time += dt;
      const live = game.state === 'playing';
      if (live) this.t += dt;
      // phase progression
      if (live && this.t >= this.duration(this.phase)) {
        const idx = PHASES.indexOf(this.phase);
        if (idx === 3) {
          game.onTideCycleComplete();
          return;
        }
        this.phase = PHASES[idx + 1];
        this.t = 0;
        game.onTidePhase(this.phase);
      }
      const u = this.t / this.duration(this.phase);
      switch (this.phase) {
        case 'low': this.L = this.lowL; break;
        case 'incoming': this.L = U.lerp(this.lowL, this.highL, U.smooth(u)); break;
        case 'high': this.L = this.highL; break;
        case 'outgoing': this.L = U.lerp(this.highL, this.lowL, U.smooth(u)); break;
      }
      // big wave countdown
      if (live && this.bigWaveT >= 0) {
        this.bigWaveT -= dt;
        if (this.bigWaveT < 0) {
          this.spawnWave(true);
          game.fx.shake(3, 3.5);
          game.fx.banner('BIG WAVE!!', 'HOLD ON TO YOUR BUCKET!', '#40c0ff', 2);
        }
      }
      // surges
      if (this.wave) {
        this.wave.t += dt;
        const w = this.wave, k = w.t / w.dur;
        const env = k < 0.42 ? 1 - Math.pow(1 - k / 0.42, 2) : 1 - U.smooth((k - 0.42) / 0.58);
        this.surge = w.amp * env;
        if (w.t >= w.dur) {
          this.wave = null;
          this.surge = 0;
          if (this.waveSet > 0) { this.waveSet--; this.waitT = 0.15; } // rogue set: no breather
          else this.waitT = U.rand(0.5, this.phase === 'high' ? 1.2 : 1.8);
        }
      } else {
        this.waitT -= dt;
        if (this.waitT <= 0) this.spawnWave(false);
      }
      if (this.rip) {
        const r = this.rip;
        r.t += dt;
        r.on = r.t >= r.warn;
        if (r.t >= r.warn + r.dur) this.rip = null;
      }
      // per-column fronts
      const seed = this.wave ? this.wave.seed : 0;
      const tt = this.time;
      for (let i = 0; i < COLS2; i++) {
        const x = i * 2;
        const shape = 0.82 + 0.18 * Math.sin(x * 0.023 + seed);
        const f = this.L + this.surge * shape * (1 + 0.9 * this.ripAt(x)) + 1.5 * Math.sin(x * 0.06 + tt * 2.4) + Math.sin(x * 0.13 - tt * 1.7);
        this.fronts[i] = f;
        this.wet[i] = Math.max(f, this.wet[i] - 5 * dt);
      }
      SD.Audio.setOcean(U.clamp(this.surge / 60, 0, 1));
      if (live) this.applyDamage(dt, game);
    }

    applyDamage(dt, game) {
      const castle = game.castle;
      const adv = this.advancing();
      for (const s of castle.waveOrder) {
        if (s.level <= 0) continue;
        const cx = s.px + s.pw / 2;
        const top = s.py + 4;
        // permanently submerged by the rising tide
        if (s.py + s.ph < this.L - 2 && s.type !== 'moat') castle.damage(s, 3 * dt, game, 'tide', true);
        if (!adv || s.waveId === this.surgeId) continue;
        const fy = this.frontAt(cx);
        if (fy <= top) continue;
        s.waveId = this.surgeId;
        let e = 0;
        for (let c = s.c; c < s.c + s.w; c++) e += this.colEnergy[c] || 0;
        e /= s.w;
        if (s.type === 'moat') {
          if (s.fill < 1) s.overflow = 1;
          s.fill = 1;
        }
        if (e > 0.5) {
          const depth = U.clamp((fy - top) / 16, 0.35, 1);
          castle.waveHit(s, e * depth * 0.8, game);
        }
        const ab = castle.absorbOf(s);
        for (let c = s.c; c < s.c + s.w; c++) this.colEnergy[c] = Math.max(0, (this.colEnergy[c] || 0) - ab);
      }
    }

    // ------------------------------------------------------------------ rendering
    buildOcean() {
      const c = document.createElement('canvas');
      c.width = SD.W;
      c.height = 360;
      const g = c.getContext('2d');
      const stops = [[0, [12, 64, 130]], [0.55, [22, 112, 178]], [0.85, [36, 166, 200]], [0.95, [64, 204, 208]], [1, [120, 228, 220]]];
      for (let y = 0; y < c.height; y++) {
        const t = y / (c.height - 1);
        let a = stops[0], b = stops[stops.length - 1];
        for (let i = 0; i < stops.length - 1; i++)
          if (t >= stops[i][0] && t <= stops[i + 1][0]) { a = stops[i]; b = stops[i + 1]; break; }
        const k = (t - a[0]) / Math.max(0.0001, b[0] - a[0]);
        const col = a[1].map((v, j) => Math.round(U.lerp(v, b[1][j], k)));
        g.fillStyle = `rgb(${col[0]},${col[1]},${col[2]})`;
        g.fillRect(0, y, SD.W, 1);
      }
      // dither texture
      for (let i = 0; i < 2500; i++) {
        const y = Math.floor(Math.random() * c.height);
        g.fillStyle = y > c.height - 40 ? 'rgba(255,255,255,0.12)' : 'rgba(0,30,80,0.15)';
        g.fillRect(Math.floor(Math.random() * SD.W), y, 2, 1);
      }
      return c;
    }

    draw(ctx, opt = {}) {
      const t = this.time;
      const H = this.ocean.height;
      const big = (this.wave && this.wave.big) || this.giant;
      // wet sand
      ctx.fillStyle = 'rgba(140,100,50,0.32)';
      for (let i = 0; i < COLS2; i++) {
        const f = Math.round(this.fronts[i]), w = Math.round(this.wet[i]);
        if (w > f) ctx.fillRect(i * 2, f, 2, w - f);
      }
      // water body
      for (let i = 0; i < COLS2; i++) {
        const f = Math.round(this.fronts[i]);
        if (f <= 0) continue;
        const src = Math.max(0, H - f);
        ctx.drawImage(this.ocean, i * 2, src, 2, Math.min(f, H), i * 2, 0, 2, Math.min(f, H));
      }
      // big wave darker wall
      if (big) {
        ctx.fillStyle = 'rgba(10,40,100,0.35)';
        for (let i = 0; i < COLS2; i++) {
          const f = Math.round(this.fronts[i]);
          ctx.fillRect(i * 2, Math.max(0, f - 40), 2, 32);
        }
      }
      // incoming swell lines (move towards the shore)
      for (let k = 0; k < 4; k++) {
        const ph = ((t * 0.45 + k / 4) % 1);
        const d = 70 * (1 - ph) + 6;
        ctx.fillStyle = `rgba(220,250,255,${0.12 + ph * 0.35})`;
        for (let i = 0; i < COLS2; i++) {
          if (Math.sin(i * 0.21 + k * 3 + t * 0.7) < 0.1) continue;
          const y = Math.round(this.fronts[i] - d);
          if (y > 14) ctx.fillRect(i * 2, y, 2, 1);
        }
      }
      // shimmer highlights
      ctx.fillStyle = 'rgba(255,255,255,0.5)';
      for (let y = 18; y < this.L - 10; y += 9) {
        for (let i = 0; i < COLS2; i += 2) {
          if (Math.sin(i * 0.37 + y * 0.9 + t * 1.3) > 0.93) ctx.fillRect(i * 2, y + Math.round(Math.sin(t + i) * 1), 3, 1);
        }
      }
      // foam edge
      const adv = this.advancing();
      for (let i = 0; i < COLS2; i++) {
        const f = Math.round(this.fronts[i]);
        const n = (i * 7 + Math.floor(t * 5)) % 9;
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(i * 2, f - 2, 2, adv ? 3 : 2);
        ctx.fillStyle = 'rgba(255,255,255,0.65)';
        if (n < 5) ctx.fillRect(i * 2, f - 5 - (n % 3), 2, 2);
        if (big) {
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(i * 2, f - 8 - (n % 4), 2, 5);
        }
        if (n === 2) {
          ctx.fillStyle = 'rgba(255,255,255,0.5)';
          ctx.fillRect(i * 2, f + 1, 1, 1);
        }
      }
      // horizon swell before a big wave
      if (this.bigWaveT >= 0 && this.bigWaveT < 6) {
        const k = 1 - this.bigWaveT / 6;
        const hgt = Math.round(4 + k * 16);
        ctx.fillStyle = 'rgba(8,30,80,0.55)';
        ctx.fillRect(0, SD.HUD_TOP, SD.W, hgt);
        ctx.fillStyle = '#ffffff';
        for (let x = 0; x < SD.W; x += 2)
          if (Math.sin(x * 0.2 + t * 6) > -0.2) ctx.fillRect(x, SD.HUD_TOP + hgt - 1 - Math.round(Math.abs(Math.sin(x * 0.1 + t * 3)) * 2), 2, 2);
      }
      // rip current: red flags on the sand either side of it, and the surf churning between
      if (this.rip) {
        const r = this.rip, blink = !r.on && Math.floor(t * 4) % 2;
        for (const fx of [r.x - r.w, r.x + r.w]) {
          const px = Math.round(U.clamp(fx, 4, SD.W - 8)), py = Math.round(this.L + 18);
          ctx.fillStyle = '#d0d0d0';
          ctx.fillRect(px, py - 12, 1, 12);
          ctx.fillStyle = blink ? '#ffffff' : '#e02020';
          ctx.fillRect(px + 1, py - 12, 6, 4);
        }
        if (r.on) {
          ctx.fillStyle = 'rgba(255,255,255,0.7)';
          for (let i = 0; i < 6; i++) {
            const x = Math.round(r.x - r.w * 0.6 + ((i * 13 + t * 30) % (r.w * 1.2)));
            const y = Math.round(this.frontAt(x) - 8 - (i % 3) * 5);
            if (y > 14) ctx.fillRect(x, y, 3, 1);
          }
        }
      }
      // a happy swimmer bobbing far out
      if (!opt.noSwimmer && this.L > 40) {
        const sx = 300 + Math.sin(t * 0.2) * 40, sy = Math.round(this.L - 30 + Math.sin(t * 2) * 1.5);
        if (sy > 18) {
          ctx.fillStyle = '#f84868';
          ctx.fillRect(sx - 4, sy, 9, 3);
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(sx - 2, sy, 2, 3);
          ctx.fillRect(sx + 2, sy, 1, 3);
          ctx.fillStyle = '#f0b080';
          ctx.fillRect(sx - 1, sy - 3, 3, 3);
          ctx.fillStyle = '#402010';
          ctx.fillRect(sx - 1, sy - 4, 3, 1);
          if (Math.floor(t) % 4 === 0) {
            ctx.fillStyle = '#f0b080';
            ctx.fillRect(sx + 3, sy - 6, 1, 4);
          }
        }
      }
    }
  }

  SD.Tide = Tide;
})();
