// ===================================================================
// Autopilot bot - plays the game through the same virtual keys a
// human uses (arrows, SPACE, E, SHIFT). No cheats: it walks, digs,
// fills its bucket, builds, repairs and bonks like a player would.
// ===================================================================
(function () {
  const SD = window.SD;
  const U = SD.U;
  const BOT_KEYS = ['up', 'down', 'left', 'right', 'action', 'build', 'sprint', 'trap'];
  const DIRV = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };

  class Bot {
    constructor(game) {
      this.g = game;
      this.on = false;
      this.reset();
    }

    reset() {
      this.task = null;
      this.thinkT = 0;
      this.keys = {};
      this.press = {};
      this.ban = new Map(); // target key -> time until which it is ignored
      this.stuckT = 0;
      this.lastX = 0;
      this.lastY = 0;
      this.waitT = 0;
      this.dist = null;
    }

    toggle(force) {
      this.on = force === undefined ? !this.on : force;
      this.reset();
      this.release();
      const g = this.g;
      g.fx.banner(this.on ? 'AUTOPILOT ON' : 'YOU HAVE CONTROL', this.on ? 'PRESS B OR ANY KEY TO TAKE OVER' : '', this.on ? '#80f0ff' : '#ffe040', 1.6);
      SD.Audio.play('menu');
    }

    release() {
      for (const k of BOT_KEYS) this.g.input.down[k] = false;
    }

    // ------------------------------------------------------------------ per-frame entry point
    update(dt) {
      const g = this.g, inp = g.input;
      // a real key press hands control back to the human
      for (const k of ['up', 'down', 'left', 'right', 'action', 'build']) {
        if (inp.pressed[k]) { this.toggle(false); return; }
      }
      this.keys = {};
      this.press = {};
      this.now = g.time;
      this.computeDist();
      if (this.waitT > 0) this.waitT -= dt;
      this.thinkT -= dt;
      if (!this.task || this.thinkT <= 0 || this.task.done) {
        this.thinkT = 0.3;
        const prev = this.task;
        const next = this.think();
        // keep working on the same job instead of dithering between equal choices
        const keepPrev = prev && !prev.done && ((next && prev.key === next.key) || (prev.commit && !(next && next.urgent)));
        this.task = keepPrev ? prev : next;
        if (this.task !== prev) this.task.t = 0;
      }
      if (this.task) {
        this.task.t += dt;
        if (this.task.t > (this.task.timeout || 8)) this.abandon();
        else this.run(this.task, dt);
      }
      // stuck detection while walking
      const p = g.player;
      if (this.walking && Math.hypot(p.x - this.lastX, p.y - this.lastY) < 0.3) {
        this.stuckT += dt;
        if (this.stuckT > 1.2) { this.abandon(); this.stuckT = 0; }
      } else this.stuckT = 0;
      this.lastX = p.x;
      this.lastY = p.y;
      for (const k of BOT_KEYS) {
        inp.down[k] = !!this.keys[k];
        if (this.press[k]) inp.pressed[k] = true;
      }
    }

    abandon() {
      if (this.task) {
        this.ban.set(this.task.key, this.now + 4);
        this.task.done = true;
      }
      this.task = null;
    }
    banned(key) {
      const t = this.ban.get(key);
      return t !== undefined && t > this.now;
    }

    // ------------------------------------------------------------------ navigation (BFS over tiles from the player)
    passable(c, r) {
      const g = this.g;
      if (c < 0 || r < 0 || c >= SD.COLS || r >= SD.ROWS) return false;
      const x = SD.tileX(c) + 8, y = SD.tileY(r) + 8;
      if (x < 8 || x > SD.W - 8 || y > 286) return false;
      if (y < g.tide.L + 7) return false;
      if (g.castle.isSolid(g.castle.slotAt(c, r), false)) return false;
      if (g.world.isBlocked(x - 5, y - 4, 10, 6)) return false;
      return true;
    }
    computeDist() {
      const p = this.g.player, R = SD.ROWS;
      const dist = new Int16Array(SD.COLS * R).fill(-1);
      const par = new Int16Array(SD.COLS * R).fill(-1);
      const sc = U.clamp(SD.colOf(p.x), 0, SD.COLS - 1), sr = U.clamp(SD.rowOf(p.y), 0, R - 1);
      const start = sc * R + sr;
      dist[start] = 0;
      const q = [start];
      for (let i = 0; i < q.length; i++) {
        const n = q[i], c = Math.floor(n / R), r = n % R;
        for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nc = c + dc, nr = r + dr;
          if (!this.passable(nc, nr)) continue;
          const m = nc * R + nr;
          if (dist[m] >= 0) continue;
          dist[m] = dist[n] + 1;
          par[m] = n;
          q.push(m);
        }
      }
      this.dist = dist;
      this.par = par;
      this.start = start;
    }
    reach(c, r) {
      if (c < 0 || r < 0 || c >= SD.COLS || r >= SD.ROWS) return -1;
      return this.dist[c * SD.ROWS + r];
    }
    // path distance (in px) to a point, or Infinity
    pathLen(x, y) {
      const t = this.nearestTile(x, y);
      return t ? t.d * 16 + U.dist(SD.tileX(t.c) + 8, SD.tileY(t.r) + 8, x, y) : Infinity;
    }
    nearestTile(x, y) {
      const c0 = SD.colOf(x), r0 = SD.rowOf(y);
      const d0 = this.reach(c0, r0);
      if (d0 >= 0) return { c: c0, r: r0, d: d0 };
      let best = null, bd = 1e9;
      for (let c = c0 - 2; c <= c0 + 2; c++)
        for (let r = r0 - 2; r <= r0 + 2; r++) {
          const d = this.reach(c, r);
          if (d < 0) continue;
          const e = U.dist(SD.tileX(c) + 8, SD.tileY(r) + 8, x, y);
          if (e < bd) { bd = e; best = { c, r, d }; }
        }
      return best;
    }

    steer(tx, ty, sprint) {
      const p = this.g.player;
      const dx = tx - p.x, dy = ty - p.y;
      if (dx > 1.2) this.keys.right = true;
      else if (dx < -1.2) this.keys.left = true;
      if (dy > 1.2) this.keys.down = true;
      else if (dy < -1.2) this.keys.up = true;
      if (sprint) this.keys.sprint = true;
      this.walking = Math.abs(dx) > 1.2 || Math.abs(dy) > 1.2;
    }

    // walk toward (x,y); returns true once within tol
    goTo(x, y, tol = 2) {
      const p = this.g.player;
      this.walking = false;
      const d = U.dist(p.x, p.y, x, y);
      if (d <= tol) return true;
      const goal = this.nearestTile(x, y);
      if (!goal) { this.abandon(); return false; }
      const R = SD.ROWS;
      let n = goal.c * R + goal.r;
      if (n === this.start || goal.d <= 0) {
        // on the right tile: head straight for the exact point
        this.steer(x, y, d > 40);
        return false;
      }
      while (this.par[n] !== this.start && this.par[n] >= 0) n = this.par[n];
      const nc = Math.floor(n / R), nr = n % R;
      const cx = SD.tileX(nc) + 8, cy = SD.tileY(nr) + 8;
      // stay centred in the corridor before turning, to avoid catching corners
      const curC = SD.colOf(p.x), curR = SD.rowOf(p.y);
      if (nc !== curC && Math.abs(p.y - (SD.tileY(curR) + 8)) > 2.5) this.steer(p.x, SD.tileY(curR) + 8, false);
      else if (nr !== curR && Math.abs(p.x - (SD.tileX(curC) + 8)) > 2.5) this.steer(SD.tileX(curC) + 8, p.y, false);
      else this.steer(cx, cy, d > 40);
      return false;
    }

    // where to stand (and which way to face) to work on a castle slot
    standFor(s) {
      let best = null, bd = 1e9;
      for (let c = s.c; c < s.c + s.w; c++)
        for (let r = s.r; r < s.r + s.h; r++) {
          for (const [dir, [dc, dr]] of Object.entries(DIRV)) {
            const sc = c - dc, sr = r - dr; // stand on the opposite side, facing dir
            if (sc >= s.c && sc < s.c + s.w && sr >= s.r && sr < s.r + s.h) continue;
            const d = this.reach(sc, sr);
            if (d < 0) continue;
            if (d < bd) { bd = d; best = { x: SD.tileX(sc) + 8, y: SD.tileY(sr) + 8, dir, d }; }
          }
        }
      return best;
    }

    face(dir) {
      const p = this.g.player;
      if (p.dir === dir) return true;
      this.keys[dir] = true; // a one-frame tap turns the player
      return false;
    }

    // ------------------------------------------------------------------ decision making
    think() {
      const g = this.g, p = g.player, castle = g.castle, keep = castle.keep;
      const dry = (y) => y > g.tide.L + 6;

      // 1. get the bucket back
      if (!p.hasBucket) {
        const dog = g.dogs.find((d) => d.carrying);
        if (dog) return { kind: 'attack', ent: dog, key: 'dog' + g.dogs.indexOf(dog), timeout: 10, urgent: true };
        const b = g.pickups.find((k) => k.kind === 'bucket' && !k.dead);
        if (b) return { kind: 'collect', ent: b, key: 'bucket', timeout: 10, urgent: true };
      }

      // 2. urgent threats
      const threat = this.pickThreat();
      if (threat) return threat;

      // 3. emergency repairs
      const sand = p.inv.sand;
      const kr = keep.hp / keep.maxHp;
      if (kr < 0.8 && sand > 0 && !this.banned('rep' + keep.id)) return { kind: 'repair', slot: keep, key: 'rep' + keep.id, timeout: 6, urgent: kr < 0.6 };
      const critical = this.worstDamaged(g.tide.phase === 'low' ? 0.45 : 0.7);
      if (critical && sand > 0) return { kind: 'repair', slot: critical, key: 'rep' + critical.id, timeout: 5, urgent: true };
      if ((kr < 0.8 || critical) && sand === 0) {
        const t = this.digTask(8);
        if (t) return t;
      }

      // 3b. brace the most battered structure in the waves' path
      const br = this.braceTask();
      if (br) return br;

      // 4. free goodies close by
      for (const pw of g.powerups) if (!pw.dead && dry(pw.y) && this.pathLen(pw.x, pw.y) < 160 && !this.banned('pw' + pw.kind)) return { kind: 'collect', ent: pw, key: 'pw' + pw.kind };
      for (const tr of g.treasures) if (!tr.opened && !this.banned('tr')) return { kind: 'treasure', tr, key: 'tr', timeout: 12, commit: true };
      for (const pk of g.pickups) {
        if (pk.dead || pk.kind === 'bucket' || !dry(pk.y)) continue;
        const k = pk.kind === 'starfish' ? 'shells' : pk.kind;
        if (p.inv[k] < p.cap(k) && U.dist(p.x, p.y, pk.x, pk.y) < 40 && !this.banned('pk' + pk.x)) return { kind: 'collect', ent: pk, key: 'pk' + pk.x };
      }

      // 5. routine repairs
      const dmg = this.worstDamaged(0.75);
      if (dmg && sand > 0) return { kind: 'repair', slot: dmg, key: 'rep' + dmg.id, timeout: 5 };

      // 6. build / upgrade, gathering whatever it needs
      const plan = this.choosePlan();
      if (plan) {
        if (!plan.missing.length) return { kind: 'build', slot: plan.slot, key: 'b' + plan.slot.id, timeout: 7, commit: true };
        const t = this.gatherTask(plan.missing[0], plan);
        if (t) return t;
      }

      // 7. traps on the approaches
      const trap = this.trapTask();
      if (trap) return trap;

      // 8. hunt crabs on the beach, else stock up on sand
      const crab = this.nearestCrab(220);
      if (crab) return { kind: 'attack', ent: crab, key: 'c' + g.crabs.indexOf(crab) };
      if (sand < p.cap('sand')) { const t = this.digTask(p.cap('sand')); if (t) return t; }
      return { kind: 'idle', key: 'idle', x: keep.cx, y: keep.py + keep.ph + 40, timeout: 2 };
    }

    pickThreat() {
      const g = this.g, p = g.player, keep = g.castle.keep;
      let best = null, bs = 0;
      const consider = (ent, score, key) => {
        if (score > bs && !this.banned(key) && this.pathLen(ent.x, ent.y) < 400) { bs = score; best = { kind: 'attack', ent, key, timeout: 7, urgent: score >= 60 }; }
      };
      g.crabs.forEach((c, i) => {
        if (c.dying || c.y < g.tide.L + 6) return;
        const dk = U.dist(c.x, c.y, keep.cx, keep.cy);
        let s = 0;
        if (c.attacking) s = c.attacking.type === 'keep' ? 100 : 70;
        else if (dk < 110) s = 60 - dk * 0.2;
        if (c.type === 'giant') s += 30;
        if (c.trapped > 0) s += 10;
        consider(c, s, 'c' + i);
      });
      g.kids.forEach((k, i) => {
        if (k.state === 'flee' || k.state === 'leave') return;
        const near = U.dist(k.x, k.y, keep.cx, keep.cy) < 130;
        consider(k, k.personality === 'curious' ? (near ? 40 : 0) : 75, 'k' + i);
      });
      g.dogs.forEach((d, i) => {
        if (d.state === 'flee' || d.type === 'helper') return;
        if (d.type === 'digger') consider(d, 65, 'd' + i);
        if (d.type === 'thief' && !d.carrying && U.dist(d.x, d.y, p.x, p.y) < 60) consider(d, 80, 'd' + i);
      });
      g.gulls.forEach((gl, i) => {
        if (gl.state === 'dive' && U.dist(gl.x, gl.y, p.x, p.y) < 50) consider(gl, 90, 'g' + i);
        // intercept a bombing formation's leader if it's flying our way
        if (gl.bomber && gl.leader && gl.state === 'bomb' && Math.sign(p.x - gl.x) === Math.sign(gl.vx) && Math.abs(gl.y - p.y) < 70) consider(gl, 88, 'g' + i);
      });
      g.balls.forEach((b, i) => {
        if (Math.hypot(b.vx, b.vy) > 20 && U.dist(b.x, b.y, keep.cx, keep.cy) < 110) consider(b, 45, 'ball' + i);
      });
      return best;
    }

    braceTask() {
      const g = this.g, tide = g.tide;
      if (tide.phase !== 'high' && !(tide.phase === 'incoming' && tide.t > tide.duration('incoming') * 0.5) && tide.bigWaveT < 0) return null;
      const reach = tide.L + tide.ampHigh + (tide.bigWaveT >= 0 ? 90 : 4);
      let best = null, bs = -1;
      for (const s of g.castle.slots) {
        if (s.level <= 0 || s.type === 'moat' || s.type === 'deco' || s.py > reach || this.banned('br' + s.id)) continue;
        // front-line structures with the least health left matter most
        const sc = (1 - s.hp / s.maxHp) * 2 + (s.type === 'keep' ? 3 : 0) + (reach - s.py) / 60;
        if (sc > bs && this.standFor(s)) { bs = sc; best = s; }
      }
      return best ? { kind: 'brace', slot: best, key: 'br' + best.id, timeout: 6, commit: true } : null;
    }

    nearestCrab(maxD) {
      const g = this.g;
      let best = null, bd = maxD;
      for (const c of g.crabs) {
        if (c.dying || c.y < g.tide.L + 6) continue;
        const d = this.pathLen(c.x, c.y);
        if (d < bd) { bd = d; best = c; }
      }
      return best;
    }

    worstDamaged(th) {
      let best = null, br = th;
      for (const s of this.g.castle.slots) {
        if (s.level <= 0 || s.type === 'moat' || this.banned('rep' + s.id)) continue;
        const r = s.hp / s.maxHp;
        if (r < br && this.standFor(s)) { br = r; best = s; }
      }
      return best;
    }

    // ---- what to build next
    choosePlan() {
      const g = this.g, p = g.player, castle = g.castle;
      const base = { keep: 70, wall: 50, tower: 55, turret: 46, gate: 62, moat: 24, deco: 10 };
      const plans = [];
      for (const s of castle.slots) {
        if (this.banned('b' + s.id)) continue;
        let cost, score;
        if (s.type === 'gate' && s.level > 0) {
          if (s.raised) continue;
          cost = {}; score = 85; // keep the drawbridge up
        } else if (s.type === 'moat' && s.level > 0) {
          if (s.fill > 0.4 || g.tide.phase === 'high' || !p.hasBucket) continue;
          cost = { water: 2 }; score = 22;
        } else {
          const info = castle.nextInfo(s, g.stage);
          if (!info || info.locked) continue;
          cost = info.cost;
          score = base[s.type] - info.level * 4 + (16 - s.r) * 1.5;
          if (s.type === 'keep') score += 10;
          if (s.ring === 'outer') score -= 14;
          if (s.ring === 'outpost') score -= 24;
          if (s.type === 'tower' && info.level === 4) score += 18;
          if (s.type === 'turret' && info.level === 3) score += 14;
          if (s.type === 'wall' && info.level === 3) score += 6;
        }
        let total = 0;
        for (const k in cost) total += cost[k];
        score -= total * 2;
        const missing = SD.MATERIALS.filter((k) => (cost[k] || 0) > p.inv[k]);
        if (missing.some((k) => !this.obtainable(k) || cost[k] > p.cap(k))) continue;
        const st = this.standFor(s);
        if (!st) continue;
        score -= st.d * 1.2; // prefer plots close by
        if (!missing.length) score += 15; // affordable right now
        plans.push({ slot: s, cost, missing, score });
      }
      plans.sort((a, b) => b.score - a.score);
      return plans[0] || null;
    }

    obtainable(k) {
      const g = this.g;
      if (k === 'sand') return g.world.dunes.concat(g.world.holes).some((d) => d.amount >= 1);
      if (k === 'water') return g.player.hasBucket;
      return g.pickups.some((pk) => !pk.dead && (pk.kind === k || (k === 'shells' && pk.kind === 'starfish')) && pk.y > g.tide.L + 8 && this.pathLen(pk.x, pk.y) < 600);
    }

    gatherTask(k, plan) {
      const g = this.g, p = g.player;
      const want = Math.min(p.cap(k), k === 'sand' ? Math.max((plan.cost[k] || 0) + 8, 12) : (plan.cost[k] || 0) + (k === 'water' ? 3 : 0));
      if (k === 'sand') return this.digTask(want);
      if (k === 'water') return this.waterTask(want);
      let best = null, bd = 1e9;
      for (const pk of g.pickups) {
        if (pk.dead || !(pk.kind === k || (k === 'shells' && pk.kind === 'starfish')) || pk.y < g.tide.L + 8) continue;
        const d = this.pathLen(pk.x, pk.y);
        if (d < bd && !this.banned('pk' + pk.x)) { bd = d; best = pk; }
      }
      return best ? { kind: 'collect', ent: best, key: 'pk' + best.x, timeout: 12, commit: true } : null;
    }

    digTask(want) {
      const g = this.g;
      let best = null, bd = 1e9;
      for (const d of g.world.dunes.concat(g.world.holes)) {
        if (d.amount < 1 || this.banned('dune' + d.x)) continue;
        const dd = this.pathLen(d.x, d.y);
        if (dd < bd) { bd = dd; best = d; }
      }
      return best ? { kind: 'dig', dune: best, want, key: 'dune' + best.x, timeout: 16, commit: true } : null;
    }

    waterTask(want) {
      const g = this.g, p = g.player;
      let best = null, bd = 1e9;
      for (const pool of g.world.pools) {
        const d = this.pathLen(pool.x, pool.y);
        if (d < bd) { bd = d; best = { x: pool.x, y: pool.y }; }
      }
      // the shoreline straight up the beach
      const sx = U.clamp(p.x, 20, SD.W - 20), sy = g.tide.L + 6;
      const ds = this.pathLen(sx, sy + 2);
      if (ds < bd) best = { x: sx, y: sy };
      return best ? { kind: 'water', x: best.x, y: best.y, want, key: 'water', timeout: 12, commit: true } : null;
    }

    trapTask() {
      const g = this.g, p = g.player;
      if (g.stage < 3 || g.traps.length >= 4 || g.tide.phase === 'high') return null;
      const tp = SD.TRAPS[p.trapType];
      if (g.castle.missing(p.inv, tp.cost).length || p.inv.sand < 6) return null;
      // tiles just outside the castle facing the sea and the flanks
      const cands = [[13, 4], [17, 4], [8, 11], [22, 11], [15, 4], [8, 7], [22, 7]];
      for (const [c, r] of cands) {
        const x = SD.tileX(c) + 8, y = SD.tileY(r) + 8;
        if (this.banned('t' + c + r) || g.castle.slotAt(c, r) || y < g.tide.L + 10) continue;
        if (g.traps.some((t) => U.dist(t.x, t.y, x, y) < 10)) continue;
        if (this.reach(c, r + 1) < 0) continue;
        return { kind: 'trap', c, r, key: 't' + c + r, timeout: 10 };
      }
      return null;
    }

    // ------------------------------------------------------------------ carrying out a task
    run(t) {
      const g = this.g, p = g.player;
      switch (t.kind) {
        case 'attack': {
          const e = t.ent;
          if (e.dead || e.dying || e.state === 'flee' || e.state === 'leave') { t.done = true; return; }
          const d = U.dist(p.x, p.y - 4, e.x, e.y - 4);
          if (d > 26) { this.goTo(e.x, e.y + 2, 4); return; }
          // close in and face it
          const dx = e.x - p.x, dy = e.y - p.y;
          const dir = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up');
          if (d > 13) this.steer(e.x - DIRV[dir][0] * 10, e.y - DIRV[dir][1] * 8, false);
          else if (this.face(dir) && p.swingCd <= 0) this.press.action = true;
          return;
        }
        case 'repair': {
          const s = t.slot;
          if (s.level <= 0 || s.hp >= s.maxHp * 0.98 || p.inv.sand <= 0) { t.done = true; return; }
          if (this.workAt(s)) this.keys.action = true;
          return;
        }
        case 'brace': {
          // holding SPACE braces during a wave and repairs in between
          if (t.slot.level <= 0) { t.done = true; return; }
          if (this.workAt(t.slot)) this.keys.action = true;
          return;
        }
        case 'build': {
          const s = t.slot;
          if (this.waitT > 0) return;
          const info = g.castle.nextInfo(s, g.stage);
          const isToggle = (s.type === 'gate' || s.type === 'moat') && s.level > 0;
          if (!isToggle && (!info || info.locked || g.castle.missing(p.inv, info.cost).length)) { t.done = true; return; }
          if (this.workAt(s)) {
            this.press.build = true;
            this.waitT = 0.35;
            t.done = true;
          }
          return;
        }
        case 'dig': {
          const d = t.dune;
          if (d.amount < 1 || p.inv.sand >= t.want || p.inv.sand >= p.cap('sand')) { t.done = true; return; }
          if (this.goTo(d.x, d.y, 3)) this.keys.action = true;
          t.timeout = 14;
          return;
        }
        case 'water': {
          if (!p.hasBucket || p.inv.water >= t.want || p.inv.water >= p.cap('water')) { t.done = true; return; }
          const y = g.world.poolAt(t.x, t.y) ? t.y : g.tide.L + 6;
          if (this.goTo(t.x, y, 3)) this.keys.action = true;
          return;
        }
        case 'collect': {
          const e = t.ent;
          if (e.dead) { t.done = true; return; }
          this.goTo(e.x, e.y, 2);
          return;
        }
        case 'treasure': {
          const tr = t.tr;
          if (tr.opened || tr.dead) { t.done = true; return; }
          if (this.goTo(tr.x, tr.y + 1, 3)) this.keys.action = true;
          return;
        }
        case 'trap': {
          const x = SD.tileX(t.c) + 8, y = SD.tileY(t.r + 1) + 8;
          if (this.waitT > 0) return;
          if (this.goTo(x, y, 2) && this.face('up')) {
            if (p.target || !g.trapSpot()) { this.abandon(); return; }
            this.press.build = true;
            this.waitT = 0.35;
            t.done = true;
          }
          return;
        }
        case 'idle':
          if (this.goTo(t.x, Math.min(t.y, 280), 4)) t.done = true;
          return;
      }
    }

    // walk to the stand point of a slot, face it, and confirm it is targeted
    workAt(s) {
      const st = this.standFor(s);
      if (!st) { this.abandon(); return false; }
      // generous tolerance: turning on the spot nudges the player about a pixel
      const t = this.task, dd = U.dist(this.g.player.x, this.g.player.y, st.x, st.y);
      if (t.arrived && dd > 8) t.arrived = false;
      if (!t.arrived) {
        if (!this.goTo(st.x, st.y, 2)) return false;
        t.arrived = true;
      }
      if (!this.face(st.dir)) return false;
      if (this.g.player.target !== s) {
        // nudge toward the slot once; if it still isn't selected, give up on it
        t.miss = (t.miss || 0) + 1;
        if (t.miss > 20) this.abandon();
        return false;
      }
      return true;
    }
  }

  SD.Bot = Bot;
})();
