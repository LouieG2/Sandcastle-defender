// ===================================================================
// Castle - construction slots, building/upgrading, damage & repair,
// defensive auras, water cannons, and the crab pathfinding flow field
// ===================================================================
(function () {
  const SD = window.SD;
  const U = SD.U;

  // structure definitions per level (index = level)
  const DEF = {
    wall: {
      hp: [0, 20, 35, 60], h: [0, 7, 11, 13], absorb: [0, 5, 9, 16], stage: [0, 1, 1, 2],
      cost: [null, { sand: 2 }, { sand: 2, water: 1 }, { sand: 1, pebbles: 2 }],
      names: ['', 'SAND WALL', 'TALL WALL', 'REINFORCED WALL'], pts: 10,
    },
    tower: {
      hp: [0, 30, 50, 65, 80], h: [0, 16, 24, 26, 28], absorb: [0, 6, 10, 12, 14], stage: [0, 1, 1, 2, 3],
      cost: [null, { sand: 3 }, { sand: 3, water: 2 }, { shells: 1, wood: 1 }, { water: 3, wood: 2, shells: 1 }],
      names: ['', 'TOWER', 'TALL TOWER', 'FLAG TOWER', 'WATER CANNON'], pts: 20,
    },
    turret: {
      hp: [0, 25, 35, 45], h: [0, 9, 9, 9], absorb: [0, 4, 5, 6], stage: [0, 3, 3, 3],
      cost: [null, { sand: 3, water: 1 }, { wood: 1, shells: 1 }, { water: 2, wood: 2, shells: 1 }],
      names: ['', 'TURRET', 'PINWHEEL TURRET', 'CANNON TURRET'], pts: 15,
    },
    keep: {
      hp: [0, 60, 90, 120, 160, 220], h: [0, 14, 20, 22, 24, 26], absorb: [0, 40, 50, 60, 70, 80], stage: [0, 1, 1, 2, 3, 4],
      cost: [null, {}, { sand: 5, water: 3 }, { sand: 6, water: 4, pebbles: 2 }, { sand: 6, water: 4, shells: 2, pebbles: 3 },
        { sand: 8, water: 5, shells: 3, pebbles: 4, wood: 2 }],
      names: ['', 'KEEP', 'GRAND KEEP', 'KEEP TOWER', 'ROYAL KEEP', 'ULTIMATE KEEP'], pts: 50,
    },
    moat: { hp: [0, 1], h: [0, 0], absorb: [0, 1], stage: [0, 2], cost: [null, {}], names: ['', 'MOAT'], pts: 5 },
    gate: { hp: [0, 30], h: [0, 0], absorb: [0, 3], stage: [0, 2], cost: [null, { wood: 2, sand: 1 }], names: ['', 'DRAWBRIDGE'], pts: 25 },
    deco: {
      hp: [0, 6, 8, 12], h: [0, 0, 0, 0], absorb: [0, 0, 0, 1], stage: [0, 2, 2, 2],
      cost: [null, { shells: 1 }, { shells: 2 }, { sand: 2, wood: 1 }],
      names: ['', 'SHELL DECOR', 'STARFISH DECOR', 'MINI TOWER'], pts: 15,
    },
  };
  const SOLID_TYPES = { wall: 1, tower: 1, turret: 1, keep: 1 };
  const MAT_ORDER = ['sand', 'water', 'shells', 'pebbles', 'wood'];

  class Slot {
    constructor(id, type, c, r, unlock, w = 1, h = 1, extra = {}) {
      Object.assign(this, { id, type, c, r, unlock, w, h });
      this.px = SD.tileX(c);
      this.py = SD.tileY(r);
      this.pw = w * 16;
      this.ph = h * 16;
      this.level = 0;
      this.hp = 0;
      this.anim = 0;
      this.hitT = 0;
      this.rubble = 0;
      this.waveId = -1;
      this.fill = 0;
      this.overflow = 0;
      this.raised = false;
      this.cd = U.rand(0, 1);
      this.aim = Math.PI / 2;
      this.splats = [];
      this.orient = 'h';
      this.ring = '';
      Object.assign(this, extra);
    }
    get def() { return DEF[this.type]; }
    get maxHp() { return this.def.hp[this.level] || 0; }
    get maxLevel() { return this.def.hp.length - 1; }
    get cx() { return this.px + this.pw / 2; }
    get cy() { return this.py + this.ph / 2; }
    get rect() { return { x: this.px, y: this.py, w: this.pw, h: this.ph }; }
    get name() { return this.def.names[this.level] || this.def.names[1]; }
    get hasCannon() { return (this.type === 'tower' && this.level >= 4) || (this.type === 'turret' && this.level >= 3); }
  }

  class Castle {
    constructor() {
      this.reset();
    }

    reset() {
      this.slots = [];
      this.grid = [];
      for (let c = 0; c < SD.COLS; c++) this.grid.push(new Array(SD.ROWS).fill(null));
      this.dist = new Float32Array(SD.COLS * SD.ROWS);
      this.dirty = true;
      this.flowT = 0;
      this.time = 0;
      this.layout();
      this.waveOrder = this.slots.slice().sort((a, b) => a.r - b.r);
      // the humble starting castle
      this.keep.level = 1;
      this.keep.hp = this.keep.maxHp;
      for (const s of this.slots) {
        if (s.type === 'wall' && s.ring === 'inner' && s.r === 8) {
          s.level = 1;
          s.hp = s.maxHp;
        }
      }
    }

    add(type, c, r, unlock, w = 1, h = 1, extra = {}) {
      const s = new Slot(this.slots.length, type, c, r, unlock, w, h, extra);
      this.slots.push(s);
      for (let i = c; i < c + w; i++) for (let j = r; j < r + h; j++) this.grid[i][j] = s;
      return s;
    }

    layout() {
      this.keep = this.add('keep', 14, 10, 1, 3, 3);
      // courtyard decorations
      for (const [c, r] of [[13, 9], [17, 9], [13, 13], [17, 13], [15, 9], [13, 11], [17, 11]]) this.add('deco', c, r, 2, 1, 1, { ring: 'court' });
      // rings: inner (stage 1+) and outer (stage 4)
      const ring = (x0, y0, x1, y1, unlock, ringName) => {
        const towerUnlock = unlock, turretUnlock = Math.max(3, unlock), gateUnlock = Math.max(2, unlock);
        const midX = (x0 + x1) / 2, midY = (y0 + y1) / 2;
        for (let c = x0; c <= x1; c++)
          for (let r = y0; r <= y1; r++) {
            const edge = c === x0 || c === x1 || r === y0 || r === y1;
            if (!edge) continue;
            const corner = (c === x0 || c === x1) && (r === y0 || r === y1);
            const extra = { ring: ringName, orient: r === y0 || r === y1 ? 'h' : 'v' };
            if (corner) this.add('tower', c, r, towerUnlock, 1, 1, extra);
            else if (r === y1 && c === midX) this.add('gate', c, r, gateUnlock, 1, 1, extra);
            else if ((r === y0 && c === midX) || (r === midY && (c === x0 || c === x1))) this.add('turret', c, r, turretUnlock, 1, 1, extra);
            else this.add('wall', c, r, unlock, 1, 1, extra);
          }
      };
      ring(12, 8, 18, 14, 1, 'inner');
      // moat ring
      for (let c = 11; c <= 19; c++)
        for (let r = 7; r <= 15; r++)
          if (c === 11 || c === 19 || r === 7 || r === 15) this.add('moat', c, r, 2, 1, 1, { ring: 'moat' });
      ring(10, 6, 20, 16, 4, 'outer');
      // outposts for the ultimate fortress
      for (const [c, r] of [[7, 9], [23, 9], [7, 14], [23, 14]]) this.add('tower', c, r, 5, 1, 1, { ring: 'outpost' });
    }

    slotAt(c, r) {
      if (c < 0 || r < 0 || c >= SD.COLS || r >= SD.ROWS) return null;
      return this.grid[c][r];
    }
    slotAtPx(x, y) { return this.slotAt(SD.colOf(x), SD.rowOf(y)); }

    isSolid(s, forCrab) {
      if (!s || s.level <= 0) return false;
      if (SOLID_TYPES[s.type]) return true;
      if (forCrab && s.type === 'gate' && s.raised) return true;
      return false;
    }
    // collision test for the player (feet rect)
    blocksRect(x, y, w, h) {
      const c0 = SD.colOf(x), c1 = SD.colOf(x + w - 0.01), r0 = SD.rowOf(y), r1 = SD.rowOf(y + h - 0.01);
      for (let c = c0; c <= c1; c++) for (let r = r0; r <= r1; r++) if (this.isSolid(this.slotAt(c, r), false)) return true;
      return false;
    }

    // ------------------------------------------------------------------ construction
    nextInfo(s, stage) {
      if (s.type === 'moat' && s.level > 0) return null;
      if (s.type === 'gate' && s.level > 0) return null;
      if (s.level >= s.maxLevel) return null;
      const lv = s.level + 1;
      const need = Math.max(s.unlock, s.def.stage[lv]);
      return { level: lv, cost: s.def.cost[lv], name: s.def.names[lv], locked: stage < need ? need : 0 };
    }
    missing(inv, cost) {
      const out = [];
      for (const k of MAT_ORDER) if (cost[k] && (inv[k] || 0) < cost[k]) out.push(k);
      return out;
    }

    interact(s, game) {
      const p = game.player;
      if (s.type === 'gate' && s.level > 0) {
        s.raised = !s.raised;
        this.dirty = true;
        SD.Audio.play('thud');
        game.fx.text(s.cx, s.py - 8, s.raised ? 'BRIDGE RAISED' : 'BRIDGE LOWERED', '#ffe080');
        game.fx.sand(s.cx, s.cy, 6);
        return;
      }
      if (s.type === 'moat' && s.level > 0) {
        if (s.fill > 0.7) { game.fx.text(s.cx, s.py - 4, 'ALREADY FULL', '#a0e0ff'); return; }
        if (!p.hasBucket) { game.fx.text(p.x, p.y - 26, 'NO BUCKET!', '#ff6060'); SD.Audio.play('error'); return; }
        if (p.inv.water < 2) { game.fx.text(p.x, p.y - 26, 'NEED 2 WATER', '#ff6060'); SD.Audio.play('error'); return; }
        p.inv.water -= 2;
        s.fill = 1;
        s.overflow = 0.6;
        game.fx.water(s.cx, s.cy, 12);
        SD.Audio.play('fill');
        game.fx.text(s.cx, s.py - 4, 'MOAT FILLED!', '#80d8ff');
        game.addScore(10, s.cx, s.py);
        this.dirty = true;
        return;
      }
      const info = this.nextInfo(s, game.stage);
      if (!info) { game.fx.text(s.cx, s.py - 10, 'MAX LEVEL!', '#ffe080'); SD.Audio.play('menu'); return; }
      if (info.locked) {
        game.fx.text(s.cx, s.py - 10, 'UNLOCKS AT STAGE ' + info.locked, '#ff9060');
        SD.Audio.play('error');
        return;
      }
      const miss = this.missing(p.inv, info.cost);
      if (miss.length) {
        game.fx.text(s.cx, s.py - 10, 'NEED MORE ' + miss.join(' + ').toUpperCase(), '#ff6060');
        SD.Audio.play('error');
        return;
      }
      if ((info.cost.water || 0) > 0 && !p.hasBucket) {
        game.fx.text(s.cx, s.py - 10, 'NO BUCKET!', '#ff6060');
        SD.Audio.play('error');
        return;
      }
      if (this.isSolidType(s.type) && U.rectsOverlap(p.feet(), s.rect)) {
        game.fx.text(s.cx, s.py - 10, 'STEP ASIDE!', '#ffb060');
        SD.Audio.play('error');
        return;
      }
      for (const k in info.cost) p.inv[k] -= info.cost[k];
      this.build(s, game);
    }
    isSolidType(t) { return !!SOLID_TYPES[t]; }

    build(s, game) {
      const wasEmpty = s.level === 0;
      s.level++;
      s.hp = s.maxHp;
      s.anim = 1;
      s.rubble = 0;
      s.splats.length = 0;
      if (s.type === 'moat') {
        s.fill = 0;
        if (game.player.inv.sand < game.player.cap('sand')) {
          game.player.inv.sand++;
          game.fx.text(s.cx, s.py - 14, '+1 SAND', '#f8d878');
        }
      }
      this.dirty = true;
      const top = s.py - (s.def.h[s.level] || 0);
      game.fx.sand(s.cx, s.cy, s.type === 'keep' ? 30 : 16, 90);
      game.fx.sparkle(s.cx, s.cy - 6, s.type === 'keep' ? 14 : 7);
      game.fx.shake(1, 0.12);
      if (s.type === 'tower' || s.type === 'keep') SD.Audio.play(wasEmpty ? 'tower' : 'upgrade');
      else SD.Audio.play(wasEmpty ? 'build' : 'upgrade');
      if (s.type === 'moat') SD.Audio.play('dig');
      const mult = s.type === 'keep' ? s.level : s.level;
      const pts = s.def.pts * mult;
      game.addScore(pts, s.cx, top - 4, true);
      game.fx.text(s.cx, top - 14, s.name + '!', '#ffffff', { life: 1.3 });
      game.stats.built++;
      game.onCastleChanged();
    }

    repair(s, amount, game) {
      if (s.level <= 0 || s.hp >= s.maxHp) return false;
      s.hp = Math.min(s.maxHp, s.hp + amount);
      s.splats.length = 0;
      game.fx.sand(s.cx, s.cy - 4, 5, 60);
      SD.Audio.play('repair');
      this.dirty = true;
      return true;
    }

    // ------------------------------------------------------------------ damage
    damageMult(s, game) {
      let m = 1;
      if (game.powerActive('reinforced')) m *= 0.5;
      if (game.cursed && game.cursed('brittle')) m *= 1.25;
      if (this.flagged(s)) m *= 0.75;
      return m;
    }
    flagged(s) {
      if (s.type === 'moat') return false;
      for (const o of this.slots) {
        if (o === s) continue;
        const flag = (o.type === 'tower' && o.level >= 3) || (o.type === 'keep' && o.level >= 3);
        if (!flag) continue;
        if (U.dist(o.cx, o.cy, s.cx, s.cy) < (o.type === 'keep' ? 44 : 52)) return true;
      }
      return false;
    }
    damage(s, amount, game, source, silent) {
      if (s.level <= 0 || s.type === 'moat' || game.state !== 'playing') return;
      if ((source === 'wave' || source === 'tide') && game.powerActive('tidal')) return;
      const dmg = amount * this.damageMult(s, game);
      s.hp -= dmg;
      s.hitT = 0.15;
      game.stats.damageTaken += dmg;
      game.cycleStats.damage += dmg;
      if (!silent && dmg >= 4) game.fx.text(s.cx + U.rand(-4, 4), s.py - 6, '-' + Math.round(dmg), '#ff8060', { life: 0.7 });
      if (s.hp <= 0) this.collapse(s, game);
      else if (dmg > 0.5) this.dirty = true;
    }
    waveHit(s, dmg, game) {
      if (s.type === 'moat') return;
      if (game.powerActive('tidal')) {
        game.fx.sparkle(s.cx, s.cy - 6, 3, '#80e0ff');
        return;
      }
      game.fx.water(s.cx, s.py + 4, 8);
      this.damage(s, dmg, game, 'wave');
    }
    absorbOf(s) {
      if (s.level <= 0) return 0;
      if (s.type === 'moat') return s.fill > 0.5 ? 3 : 1;
      if (s.type === 'gate') return s.raised ? 12 : 3;
      return s.def.absorb[s.level] || 0;
    }
    collapse(s, game) {
      if (s.type === 'keep') {
        s.hp = 0;
        game.onKeepDestroyed();
        return;
      }
      const name = s.name;
      s.level = 0;
      s.hp = 0;
      s.rubble = 12;
      s.raised = false;
      s.splats.length = 0;
      this.dirty = true;
      game.fx.debris(s.cx, s.cy - 6, s.type === 'tower' ? 26 : 16);
      if (game.physics) game.physics.crumble(s, s.type === 'tower' || s.type === 'turret' ? 9 : 6);
      game.fx.shake(2, 0.25);
      SD.Audio.play('collapse');
      game.fx.text(s.cx, s.py - 12, name + ' COLLAPSED!', '#ff7050', { life: 1.4 });
      game.onCastleChanged();
    }

    // ------------------------------------------------------------------ metrics
    builtSlots() { return this.slots.filter((s) => s.level > 0); }
    size() {
      let n = 0;
      for (const s of this.slots) if (s.level > 0) n += s.type === 'keep' ? s.level * 3 : s.level;
      return n;
    }
    condition() {
      let hp = 0, max = 0;
      for (const s of this.slots)
        if (s.level > 0 && s.type !== 'moat') {
          hp += Math.max(0, s.hp);
          max += s.maxHp;
        }
      return max ? hp / max : 0;
    }
    decorations() { return this.slots.filter((s) => s.type === 'deco' && s.level > 0).length; }
    repelsGull(x, y) {
      for (const s of this.slots) if (s.type === 'turret' && s.level >= 2 && U.dist(s.cx, s.cy, x, y) < 74) return s;
      return null;
    }

    // ------------------------------------------------------------------ pathfinding (Dijkstra flow field toward the keep)
    tileCost(c, r, world) {
      const s = this.grid[c][r];
      if (s) {
        if (this.isSolid(s, true)) return 8 + Math.max(0, s.hp) / 3;
        if (s.type === 'moat' && s.level > 0) return s.fill > 0.3 ? 4 : 2;
        return 1;
      }
      if (world && world.tileBlocked(c, r) && world.isBlocked(SD.tileX(c) + 2, SD.tileY(r) + 2, 12, 12)) return Infinity;
      return 1;
    }
    computeFlow(world) {
      const C = SD.COLS, R = SD.ROWS, dist = this.dist;
      dist.fill(Infinity);
      const heap = new SD.Heap();
      for (let c = this.keep.c; c < this.keep.c + 3; c++)
        for (let r = this.keep.r; r < this.keep.r + 3; r++) {
          dist[c * R + r] = 0;
          heap.push(c * R + r, 0);
        }
      const costs = new Float32Array(C * R);
      for (let c = 0; c < C; c++) for (let r = 0; r < R; r++) costs[c * R + r] = this.tileCost(c, r, world);
      while (heap.size) {
        const [d, n] = heap.pop();
        if (d > dist[n]) continue;
        const c = Math.floor(n / R), r = n % R;
        const nb = [[c + 1, r], [c - 1, r], [c, r + 1], [c, r - 1]];
        for (const [nc, nr] of nb) {
          if (nc < 0 || nr < 0 || nc >= C || nr >= R) continue;
          const m = nc * R + nr;
          const nd = d + costs[m];
          if (nd < dist[m]) {
            dist[m] = nd;
            heap.push(m, nd);
          }
        }
      }
      this.dirty = false;
    }
    distAt(c, r) {
      if (c < 0 || r < 0 || c >= SD.COLS || r >= SD.ROWS) return Infinity;
      return this.dist[c * SD.ROWS + r];
    }
    // best neighbour to step onto from (c,r)
    nextStep(c, r, bias = 0) {
      if (r < 0) return { c, r: 0 };
      let best = null, bd = Infinity;
      const nb = bias > 0.5 ? [[c, r + 1], [c + 1, r], [c - 1, r], [c, r - 1]] : [[c, r + 1], [c - 1, r], [c + 1, r], [c, r - 1]];
      for (const [nc, nr] of nb) {
        const d = this.distAt(nc, nr);
        if (d < bd) { bd = d; best = { c: nc, r: nr }; }
      }
      return best;
    }

    // ------------------------------------------------------------------ update
    update(dt, game) {
      this.time += dt;
      this.flowT -= dt;
      if (this.dirty && this.flowT <= 0) {
        this.computeFlow(game.world);
        this.flowT = 0.4;
      }
      for (const s of this.slots) {
        if (s.anim > 0) s.anim = Math.max(0, s.anim - dt * 2.2);
        if (s.hitT > 0) s.hitT -= dt;
        if (s.rubble > 0) s.rubble -= dt;
        if (s.type === 'moat' && s.level > 0) {
          s.fill = Math.max(0, s.fill - dt * 0.006);
          if (s.overflow > 0) {
            s.overflow -= dt;
            if (U.chance(dt * 30)) game.fx.spawn(s.cx + U.rand(-8, 8), s.cy + U.rand(-6, 6), { z: 2, vz: U.rand(20, 50), vx: U.rand(-20, 20), vy: U.rand(-10, 10), life: 0.5, color: U.choice(['#ffffff', '#a8e8ff']) });
          }
        }
        if (s.level > 0 && s.hasCannon) this.updateCannon(s, dt, game);
      }
    }

    updateCannon(s, dt, game) {
      s.cd -= dt;
      const range = 100;
      const ox = s.cx, oy = s.py - s.def.h[s.level] + 4;
      let target = null, bd = range;
      for (const c of game.crabs) {
        if (c.dead || c.dying || c.underground) continue;
        const d = U.dist(ox, s.cy, c.x, c.y);
        if (d < bd) { bd = d; target = c; }
      }
      if (!target) {
        for (const g of game.gulls) {
          if (g.dead || g.state === 'flee') continue;
          const d = U.dist(ox, s.cy, g.x, g.y);
          if (d < bd) { bd = d; target = g; }
        }
        for (const pe of game.pelicans) {
          if (pe.dead || pe.state === 'flee' && !pe.loot) continue;
          const d = U.dist(ox, s.cy, pe.x, pe.y);
          if (d < bd) { bd = d; target = pe; }
        }
      }
      if (target) {
        const want = Math.atan2(target.y - s.cy, target.x - ox);
        s.aim = want;
        if (s.cd <= 0) {
          s.cd = s.type === 'tower' ? 1.25 : 1.7;
          game.projectiles.push(new SD.WaterShot(ox + Math.cos(want) * 5, oy, target, game));
          SD.Audio.play('shoot');
        }
      }
    }

    // ------------------------------------------------------------------ drawing
    // ground-level layer: moats, lowered bridges, rubble, empty-slot hints
    drawGround(ctx, game) {
      const stage = game ? game.stage : 1;
      for (const s of this.slots) {
        if (s.type === 'moat' && s.level > 0) this.drawMoat(ctx, s);
      }
      for (const s of this.slots) {
        if (s.type === 'gate' && s.level > 0 && !s.raised) this.drawBridge(ctx, s);
        if (s.level === 0 && s.rubble > 0) this.drawRubble(ctx, s);
        if (s.level === 0 && s.unlock <= stage && game && game.state === 'playing') this.drawHint(ctx, s);
      }
    }

    drawHint(ctx, s) {
      const a = 0.22 + 0.08 * Math.sin(this.time * 3 + s.id);
      ctx.fillStyle = `rgba(120,80,30,${a})`;
      const x = s.px + 2, y = s.py + 2, w = s.pw - 4, h = s.ph - 4;
      if (s.type === 'moat') {
        for (let i = 0; i < w; i += 3) {
          ctx.fillRect(x + i, y, 1, 1);
          ctx.fillRect(x + i, y + h - 1, 1, 1);
        }
        return;
      }
      ctx.fillRect(x, y, 3, 1); ctx.fillRect(x, y, 1, 3);
      ctx.fillRect(x + w - 3, y, 3, 1); ctx.fillRect(x + w - 1, y, 1, 3);
      ctx.fillRect(x, y + h - 1, 3, 1); ctx.fillRect(x, y + h - 3, 1, 3);
      ctx.fillRect(x + w - 3, y + h - 1, 3, 1); ctx.fillRect(x + w - 1, y + h - 3, 1, 3);
    }

    drawMoat(ctx, s) {
      const x = s.px, y = s.py;
      const nb = (dc, dr) => {
        const o = this.slotAt(s.c + dc, s.r + dr);
        return o && (o.type === 'moat' || (o.type === 'gate' && o.ring === 'inner')) && o.level > 0;
      };
      const ix = nb(-1, 0) ? 0 : 2, iy = nb(0, -1) ? 0 : 2;
      const iw = 16 - ix - (nb(1, 0) ? 0 : 2), ih = 16 - iy - (nb(0, 1) ? 0 : 2);
      ctx.fillStyle = '#b08848';
      ctx.fillRect(x + ix, y + iy, iw, ih);
      ctx.fillStyle = '#8a6430';
      ctx.fillRect(x + ix + 1, y + iy + 1, iw - 2, ih - 2);
      ctx.fillStyle = '#6e4c20';
      ctx.fillRect(x + ix + 1, y + iy + 1, iw - 2, 2);
      if (s.fill > 0.05) {
        const lvl = Math.round(2 + (1 - s.fill) * 3);
        ctx.fillStyle = s.fill > 0.4 ? '#2c8ed0' : '#4a8ab0';
        ctx.fillRect(x + ix + 1, y + iy + lvl, iw - 2, ih - lvl - 1);
        ctx.fillStyle = '#58c0f0';
        ctx.fillRect(x + ix + 1, y + iy + lvl, iw - 2, 1);
        const sh = Math.floor(this.time * 2 + s.id) % 6;
        ctx.fillStyle = '#d8f8ff';
        ctx.fillRect(x + ix + 2 + sh * 2 % Math.max(1, iw - 4), y + iy + lvl + 3, 2, 1);
      }
    }

    drawBridge(ctx, s) {
      const x = s.px + 3, y = s.py - 1;
      const len = 30;
      ctx.fillStyle = 'rgba(60,30,10,0.4)';
      ctx.fillRect(x + 1, y + 2, 11, len);
      for (let i = 0; i < len; i += 3) {
        ctx.fillStyle = i % 6 === 0 ? '#a87038' : '#c08848';
        ctx.fillRect(x, y + i, 10, 3);
        ctx.fillStyle = '#6a4018';
        ctx.fillRect(x, y + i + 2, 10, 1);
      }
      ctx.fillStyle = '#404048';
      ctx.fillRect(x, y, 1, 2);
      ctx.fillRect(x + 9, y, 1, 2);
    }

    drawRubble(ctx, s) {
      ctx.globalAlpha = Math.min(1, s.rubble / 3);
      const x = s.px, y = s.py;
      ctx.fillStyle = '#c8a058';
      ctx.fillRect(x + 2, y + 8, 12, 5);
      ctx.fillStyle = '#e0bc70';
      ctx.fillRect(x + 3, y + 6, 4, 3);
      ctx.fillRect(x + 9, y + 7, 4, 3);
      ctx.fillStyle = '#f0d48c';
      ctx.fillRect(x + 4, y + 6, 2, 1);
      ctx.fillRect(x + 10, y + 7, 2, 1);
      ctx.globalAlpha = 1;
    }

    // tall structures, provided to the depth-sorted draw list
    drawables(list) {
      for (const s of this.slots) {
        if (s.level <= 0) continue;
        if (s.type === 'moat') continue;
        if (s.type === 'gate' && !s.raised) continue;
        list.push({ y: s.py + s.ph - 1, draw: (ctx) => this.drawSlot(ctx, s) });
      }
    }

    // draw a structure at an arbitrary level (also used for ghost previews)
    drawSlot(ctx, s, level = s.level, ghost = false) {
      const growth = ghost ? 1 : (s.anim > 0 ? U.easeOutBack(1 - s.anim) : 1);
      const dmg = ghost ? 1 : s.hp / Math.max(1, s.maxHp);
      switch (s.type) {
        case 'wall': this.drawWall(ctx, s, level, growth, dmg); break;
        case 'tower': this.drawTower(ctx, s, level, growth, dmg); break;
        case 'turret': this.drawTurret(ctx, s, level, growth, dmg); break;
        case 'keep': this.drawKeep(ctx, s, level, growth, dmg); break;
        case 'deco': this.drawDeco(ctx, s, level, growth); break;
        case 'gate': this.drawGate(ctx, s, growth); break;
        case 'moat': this.drawMoat(ctx, Object.assign(Object.create(Object.getPrototypeOf(s)), s, { level: 1, fill: 0 })); break;
      }
      if (!ghost) {
        if (s.hitT > 0) {
          ctx.globalAlpha = s.hitT * 4;
          ctx.fillStyle = '#ffffff';
          const h = s.def.h[level] || 0;
          ctx.fillRect(s.px + 1, s.py - h + 1, s.pw - 2, s.ph + h - 4);
          ctx.globalAlpha = 1;
        }
        for (const sp of s.splats) {
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(s.px + sp[0], s.py + sp[1] - (s.def.h[level] || 0), 2, 2);
          ctx.fillStyle = '#d0d0c0';
          ctx.fillRect(s.px + sp[0] + 1, s.py + sp[1] - (s.def.h[level] || 0) + 2, 1, 1);
        }
      }
    }

    // generic extruded sand block
    block(ctx, x, y, w, d, h, lv, dmg) {
      x = Math.round(x); y = Math.round(y); h = Math.round(h);
      const reinforced = lv >= 3;
      const top = reinforced ? '#f0d490' : '#f8dc98';
      const front = reinforced ? '#c89a58' : '#dcae64';
      const dark = reinforced ? '#8a6434' : '#b08040';
      // front face
      ctx.fillStyle = front;
      ctx.fillRect(x, y + d - h, w, h);
      ctx.fillStyle = dark;
      ctx.fillRect(x, y + d - 1, w, 1);
      // bucket-mould ridges
      ctx.fillStyle = 'rgba(140,100,50,0.35)';
      for (let i = 3; i < h - 1; i += 4) ctx.fillRect(x, y + d - h + i, w, 1);
      // top face
      ctx.fillStyle = top;
      ctx.fillRect(x, y - h, w, d);
      ctx.fillStyle = '#fff0c4';
      ctx.fillRect(x, y - h, w, 1);
      // texture
      ctx.fillStyle = 'rgba(176,128,64,0.5)';
      for (let i = 0; i < w; i += 3) ctx.fillRect(x + i + ((i * 7) % 2), y - h + 2 + ((i * 5) % Math.max(1, d - 3)), 1, 1);
      if (reinforced) {
        ctx.fillStyle = '#9a98a8';
        for (let i = 1; i < w - 1; i += 4) ctx.fillRect(x + i, y + d - h + 2 + ((i / 4) % 2) * 3, 2, 2);
        ctx.fillStyle = '#d0d0dc';
        for (let i = 1; i < w - 1; i += 4) ctx.fillRect(x + i, y + d - h + 2 + ((i / 4) % 2) * 3, 1, 1);
      }
      this.cracks(ctx, x, y + d - h, w, h, dmg);
    }
    cracks(ctx, x, y, w, h, dmg) {
      if (dmg >= 0.6) return;
      ctx.fillStyle = '#7a5428';
      const cx = x + Math.floor(w * 0.4);
      for (let i = 0; i < Math.min(h, 6); i++) ctx.fillRect(cx + (i % 2), y + 1 + i, 1, 1);
      if (dmg < 0.3) {
        const cx2 = x + Math.floor(w * 0.75);
        for (let i = 0; i < Math.min(h, 5); i++) ctx.fillRect(cx2 - (i % 2), y + i, 1, 1);
        ctx.fillStyle = 'rgba(120,80,40,0.6)';
        ctx.fillRect(x + 1, y + h - 2, 3, 2);
      }
    }
    crenels(ctx, x, y, w, color) {
      ctx.fillStyle = color || '#f8dc98';
      for (let i = 0; i < w; i += 4) {
        ctx.fillRect(x + i, y - 3, 2, 3);
        ctx.fillStyle = '#fff0c4';
        ctx.fillRect(x + i, y - 3, 2, 1);
        ctx.fillStyle = color || '#f8dc98';
      }
    }

    drawWall(ctx, s, lv, g, dmg) {
      const h = s.def.h[lv] * g;
      if (s.orient === 'h') {
        this.block(ctx, s.px, s.py + 3, 16, 10, h, lv, dmg);
        if (lv >= 2) this.crenels(ctx, s.px + 1, s.py + 3 - h, 15);
      } else {
        this.block(ctx, s.px + 3, s.py, 10, 16, h, lv, dmg);
        if (lv >= 2) {
          ctx.fillStyle = '#e8c880';
          for (let i = 1; i < 16; i += 5) ctx.fillRect(s.px + 3, s.py - h + i, 2, 2);
        }
      }
    }

    cylinder(ctx, cx, by, r, h, lv, dmg) {
      // by = ground y of the base centre
      const x = Math.round(cx - r), w = r * 2;
      h = Math.round(h);
      const reinforced = lv >= 3;
      ctx.fillStyle = reinforced ? '#c89a58' : '#dcae64';
      ctx.fillRect(x, by - h, w, h);
      ctx.fillStyle = '#b08040';
      ctx.fillRect(x, by - h, 1, h);
      ctx.fillRect(x + w - 2, by - h, 2, h);
      ctx.fillStyle = '#ecc47c';
      ctx.fillRect(x + 2, by - h, 2, h);
      ctx.fillStyle = 'rgba(140,100,50,0.35)';
      for (let i = 4; i < h; i += 5) ctx.fillRect(x, by - h + i, w, 1);
      ctx.fillStyle = '#9a7038';
      ctx.fillRect(x + 1, by - 1, w - 2, 1);
      // top ellipse
      SD.World.prototype.ellipse(ctx, cx, by - h, r, 3, '#f8dc98');
      SD.World.prototype.ellipse(ctx, cx, by - h, r - 2, 1.5, '#e8c480');
      // crenellations
      for (let i = -r; i < r; i += 4) {
        ctx.fillStyle = '#f8dc98';
        ctx.fillRect(Math.round(cx + i), by - h - 3, 2, 3);
        ctx.fillStyle = '#fff0c4';
        ctx.fillRect(Math.round(cx + i), by - h - 3, 2, 1);
      }
      if (reinforced) {
        ctx.fillStyle = '#9a98a8';
        for (let i = 0; i < h - 4; i += 6) ctx.fillRect(x + 3 + (i % 4), by - h + 4 + i, 2, 2);
      }
      this.cracks(ctx, x, by - h, w, h, dmg);
    }

    flag(ctx, x, y, color, len = 7) {
      ctx.fillStyle = '#e8e8e8';
      ctx.fillRect(x, y - 12, 1, 12);
      for (let i = 0; i < len; i++) {
        const wy = Math.round(Math.sin(this.time * 7 - i * 0.7 + x) * 1.2);
        ctx.fillStyle = i % 3 === 2 ? '#ffffff' : color;
        ctx.fillRect(x + 1 + i, y - 12 + wy, 1, 4);
      }
    }

    cannon(ctx, x, y, aim) {
      ctx.fillStyle = '#3050a0';
      ctx.fillRect(x - 3, y - 3, 6, 4);
      ctx.fillStyle = '#5888e0';
      ctx.fillRect(x - 2, y - 3, 4, 2);
      const dx = Math.cos(aim), dy = Math.sin(aim);
      for (let i = 0; i < 6; i++) {
        ctx.fillStyle = i > 4 ? '#a0e0ff' : '#283878';
        ctx.fillRect(Math.round(x + dx * i) - 1, Math.round(y - 2 + dy * i * 0.6) - 1, 2, 2);
      }
    }

    drawTower(ctx, s, lv, g, dmg) {
      const h = s.def.h[lv] * g;
      const cx = s.cx, by = s.py + 14;
      SD.World.prototype.ellipse(ctx, cx + 2, by, 8, 3, 'rgba(110,70,30,0.3)');
      this.cylinder(ctx, cx, by, 7, h, lv, dmg);
      // window
      if (lv >= 2) {
        ctx.fillStyle = '#6a4418';
        ctx.fillRect(cx - 1, by - h + 8, 2, 3);
      }
      if (lv >= 3) this.flag(ctx, Math.round(cx), Math.round(by - h - 2), lv >= 4 ? '#3080f0' : '#e83838');
      if (lv >= 4) this.cannon(ctx, cx - 3, by - h + 1, s.aim);
    }

    drawTurret(ctx, s, lv, g, dmg) {
      const h = s.def.h[lv] * g;
      this.block(ctx, s.px + 2, s.py + 3, 12, 10, h, 1, dmg);
      this.crenels(ctx, s.px + 2, s.py + 3 - h, 12);
      const tx = s.cx, ty = s.py + 6 - h;
      if (lv === 2) {
        ctx.fillStyle = '#7a4a20';
        ctx.fillRect(tx, ty - 8, 1, 8);
        const a = this.time * 8;
        const cols = ['#e83838', '#f8d020', '#30a0f0', '#40c040'];
        for (let i = 0; i < 4; i++) {
          const ang = a + (i * Math.PI) / 2;
          for (let k = 1; k <= 3; k++) {
            ctx.fillStyle = cols[i];
            ctx.fillRect(Math.round(tx + Math.cos(ang) * k), Math.round(ty - 9 + Math.sin(ang) * k), 2, 2);
          }
        }
      }
      if (lv >= 3) this.cannon(ctx, tx, ty + 1, s.aim);
    }

    drawGate(ctx, s, g) {
      const x = s.px + 2, y = s.py + 12;
      const h = Math.round(18 * g);
      ctx.fillStyle = '#6a4018';
      ctx.fillRect(x, y - h, 12, h);
      for (let i = 0; i < 12; i += 3) {
        ctx.fillStyle = i % 6 === 0 ? '#a87038' : '#c08848';
        ctx.fillRect(x + i, y - h + 1, 2, h - 1);
      }
      ctx.fillStyle = '#404048';
      ctx.fillRect(x, y - h + 3, 12, 1);
      ctx.fillRect(x, y - 4, 12, 1);
      ctx.fillStyle = '#909098';
      ctx.fillRect(x - 1, y - h, 1, 6);
      ctx.fillRect(x + 12, y - h, 1, 6);
    }

    drawDeco(ctx, s, lv, g) {
      const x = s.cx, y = s.cy + 2;
      const k = g;
      if (lv === 1) {
        const icon = SD.game ? SD.game.sprites.icon.shells : null;
        if (icon) ctx.drawImage(icon, Math.round(x - 4), Math.round(y - 6 * k));
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(x + 3, y - 2, 2, 1);
      } else if (lv === 2) {
        const icon = SD.game ? SD.game.sprites.icon.starfish : null;
        if (icon) ctx.drawImage(icon, Math.round(x - 4), Math.round(y - 6 * k));
        ctx.fillStyle = '#ffd0e0';
        ctx.fillRect(x - 6, y + 2, 2, 1);
        ctx.fillRect(x + 5, y + 1, 2, 1);
      } else {
        this.cylinder(ctx, x, y + 3, 4, 10 * k, 1, 1);
        this.flag(ctx, Math.round(x), Math.round(y - 10 * k), '#f040a0', 5);
        ctx.fillStyle = '#ffb0c0';
        ctx.fillRect(x - 3, y, 2, 2);
      }
    }

    drawKeep(ctx, s, lv, g, dmg) {
      const bx = s.px + 3, by = s.py + 8, bw = 42, bd = 34;
      const h = Math.round(s.def.h[lv] * g);
      SD.World.prototype.ellipse(ctx, s.cx + 3, by + bd, 24, 4, 'rgba(110,70,30,0.35)');
      if (lv === 1) {
        // a humble sand mound with a doorway
        this.block(ctx, bx + 4, by + 4, bw - 8, bd - 6, h, 1, dmg);
        this.crenels(ctx, bx + 5, by + 4 - h, bw - 10);
      } else {
        this.block(ctx, bx, by, bw, bd, h, lv >= 3 ? 3 : 1, dmg);
        this.crenels(ctx, bx + 1, by - h, bw - 1);
      }
      // doorway & windows
      const fy = by + bd;
      ctx.fillStyle = '#5a3810';
      ctx.fillRect(s.cx - 3, fy - 8, 6, 8);
      ctx.fillRect(s.cx - 2, fy - 9, 4, 1);
      ctx.fillStyle = '#3a2008';
      ctx.fillRect(s.cx - 2, fy - 7, 4, 7);
      if (lv >= 2) {
        ctx.fillStyle = '#5a3810';
        ctx.fillRect(bx + 8, fy - h + 4, 3, 4);
        ctx.fillRect(bx + bw - 11, fy - h + 4, 3, 4);
      }
      const topY = by - h; // top face y (back edge)
      if (lv >= 4) {
        // corner turrets on the roof
        for (const [ox, oy] of [[6, 6], [bw - 6, 6], [6, bd - 4], [bw - 6, bd - 4]])
          this.cylinder(ctx, bx + ox, topY + oy, 4, 9 * g, 3, dmg);
      }
      if (lv >= 3) {
        const th = (lv >= 5 ? 20 : 15) * g;
        this.cylinder(ctx, s.cx, topY + bd / 2 + 4, 9, th, 3, dmg);
        const tt = topY + bd / 2 + 4 - th;
        if (lv >= 5) {
          // golden spire
          for (let i = 0; i < 12; i++) {
            const w = Math.max(1, 9 - Math.floor(i * 0.75));
            ctx.fillStyle = i % 3 === 0 ? '#ffe880' : '#f0c030';
            ctx.fillRect(Math.round(s.cx - w / 2), Math.round(tt - 3 - i), w, 1);
          }
          this.flag(ctx, Math.round(s.cx), Math.round(tt - 15), '#ffd020', 10);
          // shell ornaments
          ctx.fillStyle = '#ffb0c8';
          for (let i = 0; i < 5; i++) ctx.fillRect(bx + 6 + i * 8, fy - 4, 3, 2);
        } else {
          this.flag(ctx, Math.round(s.cx), Math.round(tt - 2), '#e83838', 8);
        }
      }
    }
  }

  SD.Castle = Castle;
  SD.STRUCT = DEF;
  SD.MATERIALS = MAT_ORDER;
})();
