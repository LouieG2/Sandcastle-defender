// ===================================================================
// Effects - particles, floating text, banners and screen shake
// ===================================================================
(function () {
  const SD = window.SD;
  const U = SD.U;

  class FX {
    constructor() {
      this.parts = [];
      this.texts = [];
      this.banners = [];
      this.shakeT = 0;
      this.shakeMag = 0;
      this.flashT = 0;
      this.flashColor = '#fff';
      this.listeners = [];
    }
    // The 3D edition listens for sand, water and debris bursts and draws them
    // with three-nebula / three.quarks. A listener returns true when it drew
    // the burst; those particles are tagged `lib` so the 3D view doesn't draw
    // them twice as plain points. The 2D edition draws them all.
    on(fn) { this.listeners.push(fn); }
    tagged(kind, x, y, n, opts, make) {
      const i0 = this.parts.length;
      make();
      let drawn = false;
      for (const fn of this.listeners) drawn = fn(kind, x, y, n, opts) || drawn;
      if (drawn) for (let i = i0; i < this.parts.length; i++) this.parts[i].lib = kind;
    }
    reset() {
      this.parts.length = 0;
      this.texts.length = 0;
      this.banners.length = 0;
      this.shakeT = 0;
    }

    // particle: x,y ground position, z height
    spawn(x, y, o = {}) {
      if (this.parts.length > 700) return;
      this.parts.push({
        x, y, z: o.z || 0,
        vx: o.vx || 0, vy: o.vy || 0, vz: o.vz || 0,
        g: o.g === undefined ? 220 : o.g,
        life: o.life || 0.8, max: o.life || 0.8,
        color: o.color || '#f0d080', size: o.size || 1,
        kind: o.kind || 'dot', drag: o.drag || 0,
      });
    }
    burst(x, y, n, o = {}) {
      const cols = o.colors || ['#f8d878', '#e8c060', '#c8a048', '#fff0c0'];
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2;
        const sp = U.rand(o.speed ? o.speed * 0.3 : 15, o.speed || 50);
        this.spawn(x + U.rand(-(o.spread || 3), o.spread || 3), y + U.rand(-2, 2), {
          z: o.z === undefined ? U.rand(2, 8) : o.z,
          vx: Math.cos(a) * sp, vy: Math.sin(a) * sp * 0.6,
          vz: U.rand(o.up ? o.up * 0.5 : 30, o.up || 90),
          life: U.rand(0.4, o.life || 0.9), color: U.choice(cols),
          size: U.chance(0.3) ? 2 : 1, g: o.g, kind: o.kind,
        });
      }
    }
    sand(x, y, n = 10, up = 80) { this.tagged('sand', x, y, n, { up }, () => this.burst(x, y, n, { up })); }
    water(x, y, n = 10) { this.tagged('water', x, y, n, null, () => this.burst(x, y, n, { colors: ['#ffffff', '#a8e8ff', '#58c0f0'], up: 90 })); }
    sparkle(x, y, n = 6, color) {
      for (let i = 0; i < n; i++)
        this.spawn(x + U.rand(-10, 10), y + U.rand(-6, 6), {
          z: U.rand(4, 24), vz: U.rand(5, 25), g: 0, life: U.rand(0.4, 0.9),
          color: color || U.choice(['#ffffff', '#fff080', '#80f0ff']), kind: 'star',
        });
    }
    debris(x, y, n = 18, colors) {
      this.tagged('debris', x, y, n, { colors }, () => this.debrisParts(x, y, n, colors));
    }
    debrisParts(x, y, n, colors) {
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2, sp = U.rand(20, 80);
        this.spawn(x + U.rand(-6, 6), y + U.rand(-4, 4), {
          z: U.rand(4, 20), vx: Math.cos(a) * sp, vy: Math.sin(a) * sp * 0.6, vz: U.rand(40, 130),
          life: U.rand(0.6, 1.3), color: U.choice(colors || ['#e8c068', '#d0a850', '#b89040', '#f8e0a0']),
          size: U.chance(0.4) ? 3 : 2,
        });
      }
    }

    text(x, y, str, color = '#fff', o = {}) {
      if (this.texts.length > 40) this.texts.shift();
      this.texts.push({ x, y, str, color, life: o.life || 1.1, max: o.life || 1.1, scale: o.scale || 1, vy: o.vy || -22 });
    }

    banner(title, sub = '', color = '#ffe040', dur = 2.6) {
      this.banners.push({ title, sub, color, t: 0, dur });
    }

    shake(mag, dur) {
      this.shakeMag = Math.max(this.shakeMag, mag);
      this.shakeT = Math.max(this.shakeT, dur);
    }
    flash(color = '#fff', t = 0.15) {
      this.flashColor = color;
      this.flashT = t;
    }

    update(dt) {
      for (const p of this.parts) {
        p.life -= dt;
        if (p.life <= 0) { p.dead = true; continue; }
        if (p.drag) { p.vx *= 1 - p.drag * dt; p.vy *= 1 - p.drag * dt; }
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vz -= p.g * dt;
        p.z += p.vz * dt;
        if (p.z < 0) {
          p.z = 0;
          if (p.kind === 'rain') p.dead = true;
          p.vz *= -0.3;
          p.vx *= 0.6;
          p.vy *= 0.6;
        }
      }
      U.sweep(this.parts);
      for (const t of this.texts) {
        t.life -= dt;
        t.y += t.vy * dt;
        t.vy *= 1 - 2 * dt;
        if (t.life <= 0) t.dead = true;
      }
      U.sweep(this.texts);
      if (this.banners.length) {
        const b = this.banners[0];
        b.t += dt;
        if (b.t >= b.dur) this.banners.shift();
      }
      if (this.shakeT > 0) {
        this.shakeT -= dt;
        if (this.shakeT <= 0) this.shakeMag = 0;
      }
      if (this.flashT > 0) this.flashT -= dt;
    }

    shakeOffset() {
      if (this.shakeT <= 0) return [0, 0];
      const m = this.shakeMag;
      return [Math.round(U.rand(-m, m)), Math.round(U.rand(-m, m))];
    }

    drawParticles(ctx) {
      for (const p of this.parts) {
        const a = Math.min(1, p.life / p.max * 2);
        ctx.globalAlpha = a;
        ctx.fillStyle = p.color;
        const x = Math.round(p.x), y = Math.round(p.y - p.z);
        if (p.kind === 'star') {
          const s = p.life / p.max > 0.5 ? 1 : 0;
          ctx.fillRect(x, y - 1 - s, 1, 3 + s * 2);
          ctx.fillRect(x - 1 - s, y, 3 + s * 2, 1);
        } else if (p.kind === 'rain') {
          ctx.fillRect(x, y, 1, 4);
        } else if (p.kind === 'streak') {
          ctx.fillRect(x, y, 6, 1);
        } else if (p.kind === 'feather') {
          ctx.fillRect(x, y, 2, 1);
          ctx.fillRect(x + 1, y + 1, 2, 1);
        } else {
          ctx.fillRect(x, y, p.size, p.size);
        }
      }
      ctx.globalAlpha = 1;
    }

    drawTexts(ctx) {
      for (const t of this.texts) {
        ctx.globalAlpha = Math.min(1, (t.life / t.max) * 3);
        SD.Font.draw(ctx, t.str, t.x, t.y, t.color, { align: 'center', outline: '#201028', scale: t.scale });
      }
      ctx.globalAlpha = 1;
    }

    drawBanner(ctx, time) {
      if (!this.banners.length) return;
      const b = this.banners[0];
      const inT = Math.min(1, b.t / 0.35);
      const outT = Math.min(1, (b.dur - b.t) / 0.3);
      const k = Math.min(inT, outT);
      const y = 66;
      ctx.globalAlpha = Math.max(0, k);
      // ribbon
      const w = Math.max(SD.Font.measure(b.title, 3), SD.Font.measure(b.sub, 1)) + 30;
      const x0 = 240 - (w / 2) * U.easeOutBack(Math.max(0, inT));
      const ww = w * U.easeOutBack(Math.max(0, inT));
      ctx.fillStyle = 'rgba(32,16,48,0.82)';
      ctx.fillRect(x0, y - 6, ww, b.sub ? 34 : 26);
      ctx.fillStyle = b.color;
      ctx.fillRect(x0, y - 6, ww, 2);
      ctx.fillRect(x0, y + (b.sub ? 26 : 18), ww, 2);
      if (inT >= 1) {
        // wobbly rainbow-ish letters
        const s = b.title;
        const total = SD.Font.measure(s, 3);
        let x = 240 - total / 2;
        for (let i = 0; i < s.length; i++) {
          const wob = Math.sin(time * 10 + i * 0.6) * 1.5;
          const c = Math.floor(time * 8 + i) % 6 < 3 ? b.color : '#ffffff';
          SD.Font.draw(ctx, s[i], x, y + wob, c, { scale: 3, shadow: '#000' });
          x += 12;
        }
        if (b.sub) SD.Font.draw(ctx, b.sub, 240, y + 19, '#ffffff', { align: 'center', shadow: '#000' });
      }
      ctx.globalAlpha = 1;
    }

    drawFlash(ctx) {
      if (this.flashT > 0) {
        ctx.globalAlpha = Math.min(0.6, this.flashT * 4);
        ctx.fillStyle = this.flashColor;
        ctx.fillRect(0, 0, SD.W, SD.H);
        ctx.globalAlpha = 1;
      }
    }
  }

  SD.FX = FX;
})();
