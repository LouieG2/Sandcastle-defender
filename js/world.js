// ===================================================================
// World - the beach: background art, dunes, pools, props, clouds,
// beachgoers, footprints and weather
// ===================================================================
(function () {
  const SD = window.SD;
  const U = SD.U;

  class World {
    constructor() {
      this.time = 0;
      this.bg = this.buildBackground();
      this.reset();
    }

    reset() {
      // dig zones (designated sandy areas for scooping sand)
      this.dunes = [
        { x: 40, y: 150, rx: 22, ry: 12, amount: 25, max: 25 },
        { x: 440, y: 142, rx: 22, ry: 12, amount: 25, max: 25 },
        { x: 46, y: 238, rx: 20, ry: 11, amount: 22, max: 22 },
        { x: 434, y: 240, rx: 20, ry: 11, amount: 22, max: 22 },
      ];
      this.holes = []; // dog-dug holes (temporary dig zones)
      this.pools = [
        { x: 84, y: 196, rx: 17, ry: 8 },
        { x: 398, y: 192, rx: 16, ry: 8 },
      ];
      // solid obstacles (collision rects at the feet)
      this.rocks = [
        { x: 120, y: 78, w: 18, h: 10 },
        { x: 352, y: 74, w: 22, h: 11 },
        { x: 18, y: 96, w: 14, h: 8 },
      ];
      this.umbrellas = [
        { x: 104, y: 258, c1: '#e84848', c2: '#ffffff', phase: 0 },
        { x: 380, y: 256, c1: '#3878e8', c2: '#ffe040', phase: 2 },
      ];
      this.lifeguard = { x: 462, y: 214 };
      this.obstacles = [
        ...this.rocks,
        ...this.umbrellas.map((u) => ({ x: u.x - 2, y: u.y - 3, w: 4, h: 4 })),
        { x: 452, y: 208, w: 20, h: 8 },
      ];
      this.footprints = [];
      this.clouds = [];
      for (let i = 0; i < 4; i++)
        this.clouds.push({ x: U.rand(0, 480), y: U.rand(16, 36), w: U.rand(30, 60), speed: U.rand(3, 7) });
      this.walkers = [];
      this.walkerT = 3;
      this.wind = 0;
      this.windTarget = 0;
      this.storm = 0;      // 0..1 darkness
      this.stormOn = false;
      this.lightning = 0;
      this.flagT = 0;
    }

    // ------------------------------------------------------------------ queries
    isBlocked(x, y, w = 1, h = 1) {
      const r = { x, y, w, h };
      for (const o of this.obstacles) if (U.rectsOverlap(r, o)) return true;
      return false;
    }
    duneAt(x, y) {
      for (const d of this.dunes.concat(this.holes)) {
        if (d.amount <= 0) continue;
        const dx = (x - d.x) / (d.rx + 4), dy = (y - d.y) / (d.ry + 4);
        if (dx * dx + dy * dy <= 1) return d;
      }
      return null;
    }
    poolAt(x, y) {
      for (const p of this.pools) {
        const dx = (x - p.x) / (p.rx + 4), dy = (y - p.y) / (p.ry + 4);
        if (dx * dx + dy * dy <= 1) return p;
      }
      return null;
    }
    // is this tile unusable for building traps / spawning pickups?
    tileBlocked(c, r) {
      const x = SD.tileX(c), y = SD.tileY(r);
      if (this.isBlocked(x + 1, y + 1, 14, 14)) return true;
      for (const p of this.pools) if (U.distToRect(p.x, p.y, { x, y, w: 16, h: 16 }) < p.rx) return true;
      return false;
    }
    addFootprint(x, y, dir) {
      if (this.footprints.length > 120) this.footprints.shift();
      this.footprints.push({ x: Math.round(x), y: Math.round(y), t: 9, dir });
    }
    addHole(x, y) {
      this.holes.push({ x, y, rx: 8, ry: 5, amount: 4, max: 4, hole: true, t: 40 });
    }

    // ------------------------------------------------------------------ update
    update(dt, game) {
      this.time += dt;
      this.flagT += dt * (1 + Math.abs(this.wind) * 0.05);
      for (const f of this.footprints) f.t -= dt;
      this.footprints = this.footprints.filter((f) => f.t > 0);
      for (const d of this.dunes) d.amount = Math.min(d.max, d.amount + dt / 3);
      for (const h of this.holes) h.t -= dt;
      this.holes = this.holes.filter((h) => h.t > 0 && h.amount > 0);
      for (const c of this.clouds) {
        c.x += (c.speed + this.wind * 0.2) * dt;
        if (c.x > 520) { c.x = -70; c.y = U.rand(16, 36); }
        if (c.x < -80) c.x = 510;
      }
      // wind
      this.wind = U.approach(this.wind, this.windTarget, dt * 40);
      // storm darkness
      this.storm = U.approach(this.storm, this.stormOn ? 1 : 0, dt * 0.4);
      if (this.storm > 0.3 && game && game.fx) {
        const n = Math.floor(this.storm * 6);
        for (let i = 0; i < n; i++)
          game.fx.spawn(U.rand(-20, 500), U.rand(20, 300), { z: U.rand(40, 80), vz: -260, vx: this.wind * 1.5 + 30, g: 0, life: 0.5, color: '#b0c8f0', kind: 'rain' });
        if (U.chance(dt * 0.12 * this.storm)) {
          this.lightning = 0.25;
          SD.Audio.play('thunder');
        }
      }
      if (Math.abs(this.wind) > 40 && game && game.fx && U.chance(dt * 20)) {
        game.fx.spawn(this.wind > 0 ? -5 : 485, U.rand(30, 280), { z: U.rand(0, 20), vx: this.wind * 3, g: 0, life: 1.2, color: 'rgba(255,240,200,0.8)', kind: 'streak' });
      }
      if (this.lightning > 0) this.lightning -= dt;
      // boardwalk strollers (background beachgoers)
      this.walkerT -= dt;
      if (this.walkerT <= 0) {
        this.walkerT = U.rand(4, 10);
        const dir = U.chance(0.5) ? 1 : -1;
        this.walkers.push({
          x: dir > 0 ? -10 : 490, y: U.rand(277, 284), dir, speed: U.rand(14, 24),
          shirt: U.choice(['#e84878', '#48a8e8', '#f8f8f8', '#58c058', '#f8a838', '#a868e8']),
          hair: U.choice(['#402010', '#f0d040', '#101010', '#a04020', '#d0d0d0']),
          t: 0, ice: U.chance(0.3),
        });
      }
      for (const w of this.walkers) {
        w.x += w.dir * w.speed * dt;
        w.t += dt;
        if (w.x < -20 || w.x > 500) w.dead = true;
      }
      U.sweep(this.walkers);
    }

    // ------------------------------------------------------------------ static background
    buildBackground() {
      const c = document.createElement('canvas');
      c.width = SD.W;
      c.height = SD.H;
      const g = c.getContext('2d');
      // sand base with gentle vertical gradient
      for (let y = 0; y < SD.H; y++) {
        const t = y / SD.H;
        const r = Math.round(236 + t * 10), gg = Math.round(204 + t * 12), b = Math.round(140 + t * 14);
        g.fillStyle = `rgb(${r},${gg},${b})`;
        g.fillRect(0, y, SD.W, 1);
      }
      // sand grain dither
      const grains = ['#e0bc78', '#f8e4b0', '#d8b070', '#fff0c8', '#e8c888'];
      for (let i = 0; i < 6000; i++) {
        g.fillStyle = grains[i % grains.length];
        g.fillRect(Math.floor(Math.random() * SD.W), Math.floor(Math.random() * SD.H), 1, 1);
      }
      // little ripple marks in the sand
      g.fillStyle = 'rgba(180,140,80,0.25)';
      for (let i = 0; i < 70; i++) {
        const x = Math.random() * SD.W, y = 80 + Math.random() * 180;
        g.fillRect(Math.floor(x), Math.floor(y), U.randi(3, 7), 1);
      }
      // decorative tiny shells & starfish (non collectable)
      const decoCols = ['#ffffff', '#ffc0d0', '#f8a060', '#d8d0f0'];
      for (let i = 0; i < 30; i++) {
        const x = Math.floor(Math.random() * SD.W), y = Math.floor(90 + Math.random() * 170);
        if (x > 140 && x < 340 && y > 90 && y < 270) continue;
        g.fillStyle = U.choice(decoCols);
        g.fillRect(x, y, 2, 1);
        g.fillRect(x, y + 1, 1, 1);
      }
      // driftwood pieces (decor)
      const log = (x, y, l) => {
        g.fillStyle = '#7a5030'; g.fillRect(x, y + 2, l, 2);
        g.fillStyle = '#b48858'; g.fillRect(x, y, l, 2);
        g.fillStyle = '#d0a878'; g.fillRect(x + 2, y, l - 6, 1);
        g.fillStyle = '#7a5030'; g.fillRect(x + l - 3, y - 2, 2, 2);
      };
      log(20, 186, 18);
      log(452, 108, 16);
      // towels + sunbathers
      const towel = (x, y, w, h, c1, c2) => {
        g.fillStyle = 'rgba(120,80,40,0.25)';
        g.fillRect(x + 2, y + 2, w, h);
        for (let i = 0; i < w; i++) {
          g.fillStyle = Math.floor(i / 4) % 2 ? c1 : c2;
          g.fillRect(x + i, y, 1, h);
        }
        g.fillStyle = 'rgba(255,255,255,0.35)';
        g.fillRect(x, y, w, 1);
      };
      const sunbather = (x, y, skin, suit, hair) => {
        g.fillStyle = hair; g.fillRect(x, y + 1, 4, 4);
        g.fillStyle = skin; g.fillRect(x + 4, y + 1, 3, 4); // face
        g.fillRect(x + 7, y, 14, 6);
        g.fillStyle = suit; g.fillRect(x + 10, y, 6, 6);
        g.fillStyle = skin; g.fillRect(x + 21, y + 1, 7, 2); g.fillRect(x + 21, y + 3, 7, 2);
        g.fillStyle = '#202020'; g.fillRect(x + 4, y + 2, 2, 1); // sunglasses
      };
      towel(78, 248, 34, 12, '#e84848', '#ffffff');
      sunbather(80, 251, '#f0b080', '#3050c0', '#402010');
      towel(392, 246, 34, 12, '#3878e8', '#ffe040');
      sunbather(394, 249, '#c88050', '#e83878', '#101010');
      towel(14, 270 - 40, 10, 22, '#58c058', '#f8f8f8');
      // boardwalk
      const by = SD.BOARD_Y;
      g.fillStyle = 'rgba(90,60,30,0.35)';
      g.fillRect(0, by - 3, SD.W, 3);
      g.fillStyle = '#b07840';
      g.fillRect(0, by, SD.W, SD.H - by);
      for (let x = 0; x < SD.W; x += 7) {
        g.fillStyle = '#6a4020';
        g.fillRect(x, by, 1, SD.H - by);
        g.fillStyle = '#c89058';
        g.fillRect(x + 1, by, 1, SD.H - by);
        g.fillStyle = (x / 7) % 3 === 0 ? '#a06830' : '#b87e48';
        g.fillRect(x + 2, by + 1, 4, SD.H - by - 1);
        g.fillStyle = '#4a2810';
        g.fillRect(x + 3, by + 3, 1, 1);
        g.fillRect(x + 3, by + 13, 1, 1);
      }
      g.fillStyle = '#d8a870';
      g.fillRect(0, by, SD.W, 1);
      // railing posts with rope along the top edge
      for (let x = 6; x < SD.W; x += 40) {
        g.fillStyle = '#5a3418'; g.fillRect(x, by - 8, 4, 10);
        g.fillStyle = '#8a5828'; g.fillRect(x, by - 8, 3, 9);
        g.fillStyle = '#c89058'; g.fillRect(x, by - 8, 4, 1);
      }
      g.strokeStyle = '#e8d8b0';
      g.lineWidth = 1;
      g.beginPath();
      for (let x = 6; x < SD.W - 40; x += 40) {
        for (let i = 0; i <= 40; i += 2) {
          const yy = by - 6 + Math.sin((i / 40) * Math.PI) * 3;
          if (i === 0) g.moveTo(x + 2 + i, yy); else g.lineTo(x + 2 + i, yy);
        }
      }
      g.stroke();
      // lifeguard tower stilts + shadow
      const lx = 462, ly = 214;
      g.fillStyle = 'rgba(100,70,30,0.3)';
      g.fillRect(lx - 10, ly - 2, 26, 6);
      return c;
    }

    // ------------------------------------------------------------------ drawing
    drawGround(ctx) {
      ctx.drawImage(this.bg, 0, 0);
      // tide pools
      for (const p of this.pools) {
        this.ellipse(ctx, p.x, p.y + 1, p.rx + 2, p.ry + 2, '#c8a060');
        this.ellipse(ctx, p.x, p.y, p.rx, p.ry, '#2890c8');
        this.ellipse(ctx, p.x, p.y + 1, p.rx - 3, p.ry - 2, '#48b8e0');
        const s = Math.floor(this.time * 3) % 4;
        ctx.fillStyle = '#d0f4ff';
        ctx.fillRect(p.x - 6 + s * 3, p.y - 2, 3, 1);
        ctx.fillRect(p.x + 4 - s, p.y + 2, 2, 1);
      }
      // dunes (shrink when dug)
      for (const d of this.dunes) {
        const k = 0.45 + 0.55 * (d.amount / d.max);
        const rx = d.rx * k, ry = d.ry * k;
        this.ellipse(ctx, d.x + 2, d.y + 3, rx, ry, 'rgba(160,110,50,0.35)');
        this.ellipse(ctx, d.x, d.y, rx, ry, '#e8c070');
        this.ellipse(ctx, d.x - 2, d.y - 2, rx * 0.7, ry * 0.6, '#f8dc98');
        this.ellipse(ctx, d.x - 4, d.y - 4, rx * 0.3, ry * 0.25, '#fff0c0');
        // sparkle marker so players know where to dig
        if (d.amount >= 1 && Math.floor(this.time * 2 + d.x) % 5 === 0) {
          ctx.fillStyle = '#fff';
          ctx.fillRect(d.x + 3, d.y - 6, 1, 3);
          ctx.fillRect(d.x + 2, d.y - 5, 3, 1);
        }
      }
      for (const h of this.holes) {
        this.ellipse(ctx, h.x, h.y, h.rx + 3, h.ry + 2, '#f0d088');
        this.ellipse(ctx, h.x, h.y, h.rx, h.ry, '#a07838');
        this.ellipse(ctx, h.x, h.y + 1, h.rx - 2, h.ry - 2, '#805828');
      }
      // footprints
      for (const f of this.footprints) {
        ctx.globalAlpha = Math.min(0.5, f.t / 6);
        ctx.fillStyle = '#b08848';
        ctx.fillRect(f.x, f.y, 2, 2);
      }
      ctx.globalAlpha = 1;
    }

    // tall props sorted along with characters
    props() {
      const list = [];
      for (const r of this.rocks) list.push({ y: r.y + r.h, draw: (ctx) => this.drawRock(ctx, r) });
      for (const u of this.umbrellas) list.push({ y: u.y, draw: (ctx) => this.drawUmbrella(ctx, u) });
      list.push({ y: this.lifeguard.y, draw: (ctx) => this.drawLifeguard(ctx) });
      for (const w of this.walkers) list.push({ y: w.y, draw: (ctx) => this.drawWalker(ctx, w) });
      return list;
    }

    drawRock(ctx, r) {
      const cx = r.x + r.w / 2, cy = r.y + r.h / 2;
      this.ellipse(ctx, cx + 1, cy + 2, r.w / 2 + 1, r.h / 2, 'rgba(60,40,30,0.35)');
      this.ellipse(ctx, cx, cy - 2, r.w / 2, r.h / 2 + 2, '#6a6878');
      this.ellipse(ctx, cx - 1, cy - 4, r.w / 2 - 2, r.h / 2, '#8e8c9c');
      this.ellipse(ctx, cx - 3, cy - 6, r.w / 4, r.h / 4, '#b8b6c4');
      ctx.fillStyle = '#4a8848';
      ctx.fillRect(cx + 2, cy, 3, 2);
    }

    drawUmbrella(ctx, u) {
      const sway = Math.sin(this.time * 1.7 + u.phase) * 1.2 + this.wind * 0.04;
      // shadow
      this.ellipse(ctx, u.x + 6, u.y + 2, 18, 6, 'rgba(110,70,30,0.22)');
      // pole
      ctx.fillStyle = '#e8e8e8';
      ctx.fillRect(u.x - 1, u.y - 26, 2, 26);
      ctx.fillStyle = '#a0a0a0';
      ctx.fillRect(u.x, u.y - 26, 1, 26);
      // canopy (striped dome)
      const cx = Math.round(u.x + sway), cy = u.y - 28;
      for (let yy = -8; yy <= 2; yy++) {
        const t = (yy + 8) / 10;
        const half = Math.round(4 + t * 14);
        for (let xx = -half; xx < half; xx += 1) {
          const seg = Math.floor(((xx / half) + 1) * 3);
          ctx.fillStyle = seg % 2 ? u.c1 : u.c2;
          if (yy === 2) ctx.fillStyle = seg % 2 ? '#a02828' : '#c8c8c8';
          ctx.fillRect(cx + xx, cy + yy, 1, 1);
        }
      }
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(cx - 1, cy - 10, 2, 2);
      // scalloped edge
      for (let xx = -18; xx < 18; xx += 4) {
        ctx.fillStyle = Math.floor((xx + 18) / 6) % 2 ? u.c1 : u.c2;
        ctx.fillRect(cx + xx + 1, cy + 3, 2, 1);
      }
    }

    drawLifeguard(ctx) {
      const { x, y } = this.lifeguard;
      ctx.fillStyle = '#7a4a20';
      ctx.fillRect(x - 9, y - 24, 2, 24);
      ctx.fillRect(x + 7, y - 24, 2, 24);
      ctx.fillRect(x - 8, y - 12, 16, 2);
      ctx.fillStyle = '#a06830';
      ctx.fillRect(x - 6, y - 8, 2, 8);
      ctx.fillRect(x + 4, y - 8, 2, 8);
      // cabin
      ctx.fillStyle = '#e04040';
      ctx.fillRect(x - 11, y - 38, 22, 14);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(x - 11, y - 33, 22, 3);
      ctx.fillStyle = '#802020';
      ctx.fillRect(x - 11, y - 25, 22, 2);
      ctx.fillStyle = '#f8e0a0';
      ctx.fillRect(x - 13, y - 41, 26, 4);
      ctx.fillStyle = '#c8a060';
      ctx.fillRect(x - 13, y - 38, 26, 1);
      // flag fluttering
      ctx.fillStyle = '#d0d0d0';
      ctx.fillRect(x + 9, y - 56, 1, 16);
      const flagColor = this.stormOn ? '#e02020' : '#f8d020';
      for (let i = 0; i < 8; i++) {
        const wy = Math.round(Math.sin(this.flagT * 8 - i * 0.8) * 1.2);
        ctx.fillStyle = flagColor;
        ctx.fillRect(x + 10 + i, y - 56 + wy, 1, 5);
      }
    }

    drawWalker(ctx, w) {
      const x = Math.round(w.x), y = Math.round(w.y);
      const step = Math.floor(w.t * 6) % 2;
      this.ellipse(ctx, x, y, 4, 1.5, 'rgba(60,30,10,0.3)');
      ctx.fillStyle = '#e8b080';
      ctx.fillRect(x - 2 + step, y - 4, 1, 4);
      ctx.fillRect(x + 1 - step, y - 4, 1, 4);
      ctx.fillStyle = '#2858a8';
      ctx.fillRect(x - 2, y - 7, 4, 3);
      ctx.fillStyle = w.shirt;
      ctx.fillRect(x - 3, y - 12, 6, 5);
      ctx.fillStyle = '#e8b080';
      ctx.fillRect(x - 2, y - 16, 4, 4);
      ctx.fillStyle = w.hair;
      ctx.fillRect(x - 2, y - 17, 4, 2);
      if (w.ice) {
        ctx.fillStyle = '#d8a050';
        ctx.fillRect(x + 3 * w.dir, y - 11, 2, 3);
        ctx.fillStyle = '#ff90c0';
        ctx.fillRect(x + 3 * w.dir, y - 13, 2, 2);
      }
    }

    drawClouds(ctx) {
      for (const c of this.clouds) {
        // shadow on the sand
        ctx.fillStyle = `rgba(40,30,60,${0.05 + this.storm * 0.05})`;
        this.ellipse(ctx, c.x + 30, c.y + 150, c.w * 0.6, 10, null);
      }
      for (const c of this.clouds) {
        const col = this.storm > 0.4 ? '#8890a0' : '#ffffff';
        ctx.globalAlpha = 0.85;
        this.ellipse(ctx, c.x, c.y + 2, c.w * 0.5, 6, this.storm > 0.4 ? '#606878' : '#d8e8f8');
        this.ellipse(ctx, c.x - c.w * 0.18, c.y, c.w * 0.25, 6, col);
        this.ellipse(ctx, c.x + c.w * 0.1, c.y - 3, c.w * 0.28, 8, col);
        this.ellipse(ctx, c.x + c.w * 0.3, c.y + 1, c.w * 0.2, 5, col);
        ctx.globalAlpha = 1;
      }
    }

    drawWeather(ctx) {
      if (this.storm > 0.01) {
        ctx.fillStyle = `rgba(20,20,60,${this.storm * 0.35})`;
        ctx.fillRect(0, 0, SD.W, SD.H);
      }
      if (this.lightning > 0) {
        ctx.fillStyle = `rgba(255,255,255,${this.lightning * 2})`;
        ctx.fillRect(0, 0, SD.W, SD.H);
      }
    }

    // pixel ellipse via scanlines (crisp, no anti-aliasing)
    ellipse(ctx, cx, cy, rx, ry, color) {
      if (color) ctx.fillStyle = color;
      rx = Math.max(0.5, rx);
      ry = Math.max(0.5, ry);
      const r0 = Math.ceil(ry);
      for (let yy = -r0; yy <= r0; yy++) {
        const t = yy / ry;
        if (t * t > 1) continue;
        const half = Math.round(rx * Math.sqrt(1 - t * t));
        ctx.fillRect(Math.round(cx - half), Math.round(cy + yy), half * 2, 1);
      }
    }
  }

  SD.World = World;
})();
