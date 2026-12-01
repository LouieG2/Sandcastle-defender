// ===================================================================
// Game engine - main loop, state machine, spawning director,
// collisions, scoring & progression, rendering order
// ===================================================================
(function () {
  const SD = window.SD;
  const U = SD.U;

  const STAGE_UNLOCKS = {
    2: 'NEW: MOATS, REINFORCED WALLS, DECOR, DRAWBRIDGE, FLAGS',
    3: 'NEW: TURRETS, WATER CANNONS, SAND TRAPS & SHELL MINES (Q)',
    4: 'NEW: OUTER WALLS, OUTER TOWERS, ROYAL KEEP',
    5: 'NEW: OUTPOST TOWERS & THE ULTIMATE KEEP!',
  };

  class Game {
    constructor() {
      SD.game = this;
      this.canvas = document.getElementById('game');
      this.ctx = this.canvas.getContext('2d');
      this.ctx.imageSmoothingEnabled = false;
      this.sprites = SD.Sprites.build();
      this.input = new SD.Input();
      this.fx = new SD.FX();
      this.world = new SD.World();
      this.tide = new SD.Tide();
      this.castle = new SD.Castle();
      this.player = new SD.Player();
      this.events = new SD.EventManager();
      this.bot = new SD.Bot(this);
      this.hiScore = parseInt(SD.storage.get('sd_hiscore', '0'), 10) || 0;
      this.state = 'title';
      this.time = 0;
      this.score = 0;
      this.stage = 1;
      this.powers = {};
      this.clearEntities();
      this.stats = this.freshStats();
      this.cycleStats = { enemies: 0, damage: 0 };
      this.buildTitleCastle();
      this.titleT = 0;

      window.addEventListener('resize', () => this.resize());
      this.resize();
      this.canvas.addEventListener('pointerdown', (e) => this.onPointer(e));
      document.addEventListener('visibilitychange', () => {
        if (document.hidden && this.state === 'playing') this.state = 'paused';
      });
      this.last = performance.now();
      requestAnimationFrame((t) => this.loop(t));
    }

    freshStats() {
      return { built: 0, enemies: 0, damageTaken: 0, highestStage: 1, biggestCastle: 0, tides: 0, bestCombo: 0 };
    }
    clearEntities() {
      this.crabs = [];
      this.gulls = [];
      this.kids = [];
      this.dogs = [];
      this.balls = [];
      this.pickups = [];
      this.powerups = [];
      this.treasures = [];
      this.traps = [];
      this.projectiles = [];
      this.bombRuns = [];
      this.combo = { n: 0, t: 0 };
    }

    resize() {
      const s = Math.min(window.innerWidth / SD.W, window.innerHeight / SD.H);
      const si = Math.floor(s);
      const scale = si >= 1 && si / s > 0.8 ? si : s;
      this.canvas.style.width = Math.floor(SD.W * scale) + 'px';
      this.canvas.style.height = Math.floor(SD.H * scale) + 'px';
    }

    onPointer(e) {
      SD.Audio.init();
      const r = this.canvas.getBoundingClientRect();
      const x = ((e.clientX - r.left) / r.width) * SD.W;
      const y = ((e.clientY - r.top) / r.height) * SD.H;
      if (this.state !== 'title' && x > 462 && y < 14) { SD.Audio.toggleMute(); return; }
      if (this.state === 'title') this.newGame();
      else if (this.state === 'tally') this.advanceTally();
      else if (this.state === 'gameover' && this.overT > 1.5) this.newGame();
    }

    // ------------------------------------------------------------------ title
    buildTitleCastle() {
      const c = (this.titleCastle = new SD.Castle());
      for (const s of c.slots) {
        if (s.ring === 'inner') {
          s.level = s.type === 'wall' ? (s.r === 8 ? 3 : 2) : s.type === 'tower' ? (s.r === 8 ? 4 : 3) : s.type === 'turret' ? 2 : 1;
        }
        if (s.type === 'moat') { s.level = 1; s.fill = 1; }
        if (s.type === 'deco' && s.id % 2) s.level = (s.id % 3) + 1;
        s.hp = s.maxHp;
      }
      c.keep.level = 4;
      c.keep.hp = c.keep.maxHp;
    }

    // ------------------------------------------------------------------ new game
    newGame() {
      SD.Audio.init();
      this.world.reset();
      this.tide.reset();
      this.castle.reset();
      this.player.reset();
      this.events.reset();
      this.bot.reset();
      this.fx.reset();
      this.clearEntities();
      this.score = 0;
      this.stage = 1;
      this.powers = {};
      this.stats = this.freshStats();
      this.stats.biggestCastle = this.castle.size();
      this.cycleStats = { enemies: 0, damage: 0 };
      this.newHigh = false;
      this.tally = null;
      this.spawn = { crab: 14, gull: 16, kid: 28, dog: 45, ball: 50, pickup: 1, power: 20, deposit: 0, giantDone: false, depositPower: false, bomb: 45 };
      for (let i = 0; i < 10; i++) this.spawnMaterial();
      this.events.planCycle(this);
      this.state = 'playing';
      this.time = 0;
      SD.Audio.play('event');
      SD.Audio.startMusic();
      this.fx.banner('TIDE 1', 'BUILD YOUR CASTLE BEFORE THE TIDE COMES IN!', '#ffe040', 3);
    }

    // ------------------------------------------------------------------ main loop
    loop(ts) {
      const dt = U.clamp((ts - this.last) / 1000, 0, 0.05);
      this.last = ts;
      this.update(dt);
      this.render();
      this.input.endFrame();
      requestAnimationFrame((t) => this.loop(t));
    }

    update(dt) {
      const inp = this.input;
      SD.Audio.update();
      if (inp.wasPressed('mute')) SD.Audio.toggleMute();
      if (inp.wasPressed('bot')) {
        if (this.state === 'title' || this.state === 'gameover') { this.newGame(); this.bot.toggle(true); return; }
        if (this.state === 'playing' || this.state === 'tally') this.bot.toggle();
      }
      switch (this.state) {
        case 'title':
          this.time += dt;
          this.titleT += dt;
          this.world.update(dt, this);
          this.tide.update(dt, this);
          this.titleCastle.time += dt;
          this.fx.update(dt);
          if (inp.wasPressed('action') || inp.wasPressed('start') || inp.wasPressed('build')) this.newGame();
          break;
        case 'playing':
          if (inp.wasPressed('pause')) { this.state = 'paused'; SD.Audio.play('menu'); break; }
          this.time += dt;
          this.updatePlaying(dt);
          break;
        case 'paused':
          if (inp.wasPressed('pause') || inp.wasPressed('start')) { this.state = 'playing'; SD.Audio.play('menu'); }
          break;
        case 'tally':
          this.time += dt;
          this.tally.t += dt;
          if (Math.floor(this.tally.t / 0.35) !== Math.floor((this.tally.t - dt) / 0.35) && this.tally.t / 0.35 <= this.tally.lines.length + 1) SD.Audio.play('pickup');
          this.fx.update(dt);
          if (inp.wasPressed('action') || inp.wasPressed('start') || (this.bot.on && this.tally.t > 3.5)) this.advanceTally();
          break;
        case 'collapse':
          this.time += dt;
          this.updateCollapse(dt);
          break;
        case 'gameover':
          this.time += dt;
          this.overT += dt;
          this.world.update(dt, this);
          this.tide.update(dt, this);
          this.fx.update(dt);
          if (this.overT > 1.5 && (inp.wasPressed('action') || inp.wasPressed('start'))) { this.bot.on = false; this.newGame(); }
          else if (this.bot.on && this.overT > 6) this.newGame();
          else if (this.overT > 1.5 && inp.wasPressed('pause')) { this.state = 'title'; SD.Audio.startMusic(); this.tide.reset(); }
          break;
      }
    }

    powerActive(k) { return (this.powers[k] || 0) > 0; }

    updatePlaying(dt) {
      for (const k in this.powers) {
        if (this.powers[k] > 0) {
          this.powers[k] -= dt;
          if (this.powers[k] <= 0) this.fx.text(this.player.x, this.player.y - 30, SD.POWERS[k].name + ' WORE OFF', '#c0b0d0');
        }
      }
      this.world.update(dt, this);
      this.tide.update(dt, this);
      if (this.state !== 'playing') return; // a tide cycle just completed
      this.castle.update(dt, this);
      if (this.combo.t > 0) {
        this.combo.t -= dt;
        if (this.combo.t <= 0) this.combo.n = 0;
      }
      if (this.combo.pop > 0) this.combo.pop -= dt;
      // crabs ride in on the foam of each wave
      const w = this.tide.wave;
      if (w && !w.dropped && w.t / w.dur >= 0.42) {
        w.dropped = true;
        this.waveCrabs(w);
      }
      this.updateBombRuns(dt);
      if (this.bot.on) this.bot.update(dt);
      this.player.update(dt, this);
      this.events.update(dt, this);
      this.spawner(dt);

      for (const list of [this.crabs, this.gulls, this.kids, this.dogs, this.balls, this.pickups, this.powerups, this.treasures, this.traps, this.projectiles]) {
        for (const e of list) if (!e.dead) e.update(dt, this);
        U.sweep(list);
      }
      this.collectItems();
      this.fx.update(dt);
      this.stats.biggestCastle = Math.max(this.stats.biggestCastle, this.castle.size());
      // music urgency follows the tide
      const ph = this.tide.phase;
      SD.Audio.tempo = ph === 'high' ? 1.12 : ph === 'incoming' ? 1.06 : 1;
      SD.Audio.intensity = ph === 'high' || this.tide.bigWaveT >= 0 ? 1 : 0;
    }

    // ------------------------------------------------------------------ spawning director
    spawner(dt) {
      const sp = this.spawn, cyc = this.tide.cycle, ph = this.tide.phase;
      // crabs come with the tide
      sp.crab -= dt;
      if (sp.crab <= 0) {
        const mult = ph === 'low' ? 2.4 : ph === 'outgoing' ? 1.6 : ph === 'high' ? 1.5 : 1;
        sp.crab = Math.max(1.1, 6 - 0.45 * cyc) * mult * (cyc === 1 ? 1.5 : 1) * U.rand(0.7, 1.3);
        const cap = cyc === 1 && ph === 'low' ? 3 : 4 + cyc * 2;
        if (this.crabs.length < cap && !this.powerActive('repellent')) {
          this.spawnCrab(this.crabType(cyc));
        }
      }
      if (!sp.giantDone && ph === 'high' && this.tide.t > 4 && cyc >= 4 && (cyc % 2 === 0 || this.stage >= 5)) {
        sp.giantDone = true;
        this.spawnCrab('giant');
      }
      // seagulls
      sp.gull -= dt;
      if (sp.gull <= 0) {
        sp.gull = Math.max(5, 13 - cyc) * U.rand(0.7, 1.3);
        if (this.gulls.length < 2 + Math.floor(cyc / 2)) this.gulls.push(new SD.Gull(this));
      }
      // children
      sp.kid -= dt;
      if (sp.kid <= 0) {
        sp.kid = Math.max(14, 32 - cyc * 2) * U.rand(0.7, 1.3);
        if (this.kids.length < 1 + Math.floor(cyc / 3)) {
          const p = U.weighted([['curious', 3], ['kicker', 3], ['stomper', cyc >= 3 ? 2 : 0]].filter((w) => w[1] > 0));
          this.kids.push(new SD.Kid(this, p));
          if (U.chance(0.3) && !this.balls.length) this.balls.push(new SD.Ball(this, this.kids[this.kids.length - 1].x, 270, U.rand(-40, 40), -70));
        }
      }
      // dogs
      sp.dog -= dt;
      if (sp.dog <= 0) {
        sp.dog = Math.max(16, 38 - cyc * 2) * U.rand(0.7, 1.3);
        if (this.dogs.length < 2) {
          const t = U.weighted([['runner', 3], ['digger', cyc >= 2 ? 2 : 0], ['helper', 2], ['thief', cyc >= 2 && this.player.hasBucket ? 2 : 0]].filter((w) => w[1] > 0));
          this.dogs.push(new SD.Dog(this, t));
          SD.Audio.play('bark');
        }
      }
      // seagull bombing runs
      sp.bomb -= dt;
      if (sp.bomb <= 0) {
        sp.bomb = Math.max(18, 42 - cyc * 3) * U.rand(0.8, 1.2);
        if (cyc >= 4 && ph !== 'low' && !this.bombRuns.length) {
          this.startBombingRun();
          this.fx.banner('BOMBING RUN!', 'SWAT THE LEAD GULL TO SCATTER THE FLOCK!', '#ff6060', 2.2);
        }
      }
      // beach ball
      sp.ball -= dt;
      if (sp.ball <= 0) {
        sp.ball = U.rand(25, 45);
        if (!this.balls.length && cyc >= 2) this.balls.push(new SD.Ball(this));
      }
      // materials
      sp.pickup -= dt;
      if (sp.pickup <= 0) {
        sp.pickup = 2.6;
        if (this.pickups.filter((p) => p.kind !== 'bucket').length < 12) this.spawnMaterial();
      }
      // power-ups
      sp.power -= dt;
      if (sp.power <= 0) {
        sp.power = U.rand(22, 32);
        const spot = this.freeSpot(this.tide.L + 20, 266);
        if (spot && this.powerups.length < 2) this.dropPowerUp(spot.x, spot.y);
      }
      // the outgoing tide deposits treasures of the sea
      if (ph === 'outgoing') {
        sp.deposit -= dt;
        if (sp.deposit <= 0) {
          sp.deposit = 0.7;
          const x = U.rand(14, 466);
          const y = U.rand(this.tide.L + 6, this.tide.L + 34);
          if (!this.castle.slotAtPx(x, y) && !this.world.isBlocked(x - 4, y - 4, 8, 8) && y < 266) {
            const pk = new SD.Pickup(x, y, U.weighted([['shells', 4], ['pebbles', 3], ['wood', 3], ['starfish', 2]]));
            pk.safeT = 6;
            this.pickups.push(pk);
            this.fx.sparkle(x, y, 3);
          }
          if (!sp.depositPower && this.tide.t > 4) {
            sp.depositPower = true;
            if (U.chance(0.6)) this.dropPowerUp(U.rand(40, 440), this.tide.L + 20);
          }
        }
      }
    }

    crabType(cyc) {
      return U.weighted([['red', 6], ['blue', cyc >= 2 ? 2 + cyc * 0.5 : 0], ['armor', cyc >= 3 ? 1 + cyc * 0.3 : 0], ['burrow', cyc >= 4 ? 1 + cyc * 0.2 : 0]].filter((w) => w[1] > 0));
    }

    waveCrabs(w) {
      const ph = this.tide.phase, cyc = this.tide.cycle;
      if (ph === 'low' || this.powerActive('repellent')) return;
      let n;
      if (w.big) n = 4 + Math.floor(cyc / 2);
      else if (cyc === 1) n = ph === 'high' && U.chance(0.5) ? 1 : 0;
      else if (ph === 'incoming') n = U.chance(cyc >= 4 ? 0.6 : 0.35) ? 1 : 0;
      else if (ph === 'outgoing') n = U.chance(0.3) ? 1 : 0;
      else n = U.chance(0.75) ? Math.min(3, 1 + Math.floor((cyc - 1) / 3)) : 0;
      const cap = 8 + cyc * 3;
      for (let i = 0; i < n && this.crabs.length < cap; i++) {
        const x = U.rand(20, SD.W - 20);
        let y = this.tide.frontAt(x) - 3;
        // never drop crabs inside the walls: land them in front of the castle instead
        if (x > 140 && x < 340) y = Math.min(y, 88);
        for (const o of this.castle.slots) if (o.ring === 'outpost' && Math.abs(o.cx - x) < 14 && y > o.py - 6) y = Math.min(y, o.py - 6);
        const c = this.spawnCrab(w.big && i === 0 && cyc >= 4 ? 'giant' : this.crabType(cyc), x, y);
        c.kx = 0;
        c.ky = 40; // tumbling out of the surf
        this.fx.water(c.x, c.y, 8);
      }
      if (n > 0) SD.Audio.play('splash');
    }

    // ---- seagull bombing runs: a warning strip, then a V formation sweeps across
    startBombingRun() {
      const dir = U.chance(0.5) ? 1 : -1;
      this.bombRuns.push({ y: Math.round(U.rand(132, 244)), dir, t: 2.2 });
      SD.Audio.play('squawk');
    }
    updateBombRuns(dt) {
      for (const r of this.bombRuns) {
        r.t -= dt;
        if (r.t > 0) continue;
        r.dead = true;
        const flock = [];
        const x0 = r.dir > 0 ? -14 : SD.W + 14;
        const offs = [[0, 0], [1, -9], [1, 9], [2, -18], [2, 18]];
        for (const [k, oy] of offs) {
          const g = new SD.Gull(this, { bomber: true, x: x0 - r.dir * 13 * k, y: r.y + oy, vx: r.dir * 92, leader: k === 0, flock });
          flock.push(g);
          this.gulls.push(g);
        }
        SD.Audio.play('squawk');
      }
      U.sweep(this.bombRuns);
    }
    drawBombRuns(ctx) {
      for (const r of this.bombRuns) {
        const blink = Math.floor(this.time * 8) % 2;
        ctx.fillStyle = 'rgba(255,40,40,' + (blink ? 0.16 : 0.1) + ')';
        ctx.fillRect(0, r.y - 20, SD.W, 40);
        ctx.fillStyle = blink ? '#ff4040' : '#ffe040';
        const off = Math.floor(this.time * 40) % 12;
        for (let x = -12 + (r.dir > 0 ? off : 12 - off); x < SD.W; x += 12) {
          ctx.fillRect(x, r.y - 20, 6, 2);
          ctx.fillRect(x, r.y + 18, 6, 2);
        }
        // chevrons pointing the way the flock will fly
        for (let i = 0; i < 3; i++) {
          const cx = r.dir > 0 ? 14 + i * 8 + off / 2 : SD.W - 14 - i * 8 - off / 2;
          for (let k = 0; k < 4; k++) {
            ctx.fillRect(Math.round(cx - r.dir * k), r.y - k, 2, 1);
            ctx.fillRect(Math.round(cx - r.dir * k), r.y + k, 2, 1);
          }
        }
        if (blink) SD.Font.draw(ctx, 'INCOMING GULLS!', r.dir > 0 ? 50 : SD.W - 50, r.y - 4, '#ffffff', { align: r.dir > 0 ? 'left' : 'right', outline: '#801010' });
      }
    }

    spawnCrab(type, px, py) {
      const x = px !== undefined ? px : U.rand(16, SD.W - 16);
      const y = py !== undefined ? py : Math.max(6, this.tide.L - U.rand(4, 14));
      const c = new SD.Crab(x, y, type);
      this.crabs.push(c);
      if (type === 'giant') {
        this.fx.banner('GIANT CRAB!', 'IT CAN SMASH WALLS WITH ITS PINCERS!', '#ff4040', 2.5);
        SD.Audio.play('alarm');
      }
      return c;
    }

    freeSpot(yMin, yMax) {
      for (let i = 0; i < 25; i++) {
        const x = U.rand(14, SD.W - 14), y = U.rand(yMin, yMax);
        if (this.castle.slotAtPx(x, y)) continue;
        if (this.world.isBlocked(x - 5, y - 5, 10, 10) || this.world.poolAt(x, y) || this.world.duneAt(x, y)) continue;
        if (this.tide.isWater(x, y - 6)) continue;
        return { x, y };
      }
      return null;
    }
    spawnMaterial() {
      const spot = this.freeSpot(Math.max(this.tide.L + 14, 70), 266);
      if (!spot) return;
      const kind = U.weighted([['shells', 4], ['pebbles', 3], ['wood', 2], ['starfish', 1]]);
      this.pickups.push(new SD.Pickup(spot.x, spot.y, kind));
    }
    dropPowerUp(x, y) {
      const avail = Object.keys(SD.POWERS).filter((k) => {
        if (k === 'magicBucket') return !this.player.magicBucket;
        if (k === 'boots') return !this.player.boots;
        if (this.powerActive(k)) return false;
        if ((k === 'reinforced' || k === 'tidal') && this.stage < 2) return false;
        return true;
      });
      if (!avail.length) return;
      this.powerups.push(new SD.PowerUp(U.clamp(x, 12, SD.W - 12), U.clamp(y, 40, 268), U.choice(avail)));
    }

    // ------------------------------------------------------------------ collisions & interactions
    collectItems() {
      const p = this.player;
      for (const pk of this.pickups) {
        if (pk.dead || pk.z > 4 || U.dist(p.x, p.y, pk.x, pk.y) > 10) continue;
        if (pk.kind === 'bucket') {
          if (p.hasBucket) continue;
          p.hasBucket = true;
          pk.dead = true;
          this.fx.text(pk.x, pk.y - 16, 'GOT MY BUCKET!', '#80ff90');
          SD.Audio.play('pickup');
          continue;
        }
        const key = pk.kind === 'starfish' ? 'shells' : pk.kind;
        const amt = pk.kind === 'starfish' ? 2 * pk.amount : pk.amount;
        if (key === 'water' && !p.hasBucket) continue;
        const room = p.cap(key) - p.inv[key];
        if (room <= 0) {
          p.full(key, this);
          continue;
        }
        const got = Math.min(room, amt);
        p.inv[key] += got;
        pk.dead = true;
        const name = { shells: 'SHELL', pebbles: 'PEBBLE', wood: 'DRIFTWOOD', sand: 'SAND', water: 'WATER' }[key];
        this.fx.text(pk.x, pk.y - 14, '+' + got + ' ' + name + (got > 1 && key !== 'sand' && key !== 'water' && key !== 'wood' ? 'S' : '') + (pk.kind === 'starfish' ? ' (STARFISH)' : ''), '#ffffff', { life: 0.9 });
        this.fx.sparkle(pk.x, pk.y - 4, 4);
        SD.Audio.play('pickup');
        this.addScore(5);
      }
      for (const pw of this.powerups) {
        if (pw.dead || U.dist(p.x, p.y, pw.x, pw.y) > 11) continue;
        pw.dead = true;
        this.activatePower(pw.kind);
      }
    }

    activatePower(k) {
      const def = SD.POWERS[k];
      if (k === 'magicBucket') this.player.magicBucket = true;
      else if (k === 'boots') this.player.boots = true;
      else this.powers[k] = def.dur;
      SD.Audio.play('powerup');
      this.fx.banner(def.name + '!', def.desc, def.color, 2);
      this.fx.sparkle(this.player.x, this.player.y - 8, 14);
      this.addScore(100, this.player.x, this.player.y - 24);
    }

    threatNear(x, y, r) {
      for (const c of this.crabs) if (!c.dying && U.dist(c.x, c.y, x, y) < r + c.radius) return true;
      for (const k of this.kids) if (k.state !== 'flee' && k.state !== 'leave' && U.dist(k.x, k.y - 4, x, y) < r + 4) return true;
      for (const d of this.dogs) if (d.type !== 'helper' && d.state !== 'flee' && U.dist(d.x, d.y - 3, x, y) < r + 6) return true;
      for (const g of this.gulls) if (g.state !== 'flee' && g.z < 26 && U.dist(g.x, g.y, x, y) < r + 6) return true;
      for (const b of this.balls) if (U.dist(b.x, b.y, x, y) < r + 4) return true;
      return false;
    }

    playerSwing(hx, hy, r) {
      let hit = false;
      for (const c of this.crabs) {
        if (c.dying || c.dead) continue;
        if (U.dist(c.x, c.y - 3, hx, hy) < r + c.radius) {
          c.hit(1, this, this.player.x, this.player.y, 'spade');
          hit = true;
        }
      }
      for (const k of this.kids) if (U.dist(k.x, k.y - 6, hx, hy) < r + 4) { k.scare(this); hit = true; }
      for (const d of this.dogs) if (U.dist(d.x, d.y - 4, hx, hy) < r + 6) { d.shoo(this); hit = true; }
      for (const g of this.gulls) if (g.z < 30 && U.dist(g.x, g.y, hx, hy) < r + 8) { g.scare(this, true); hit = true; }
      for (const b of this.balls) if (U.dist(b.x, b.y, hx, hy) < r + 4) { b.kick(this, this.player); hit = true; }
      if (hit) this.fx.shake(1, 0.08);
    }

    trapSpot() {
      const p = this.player;
      const [fx, fy] = p.facing();
      const c = SD.colOf(p.x + fx * 14), r = SD.rowOf(p.y - 3 + fy * 14);
      if (r < 2 || r > 16 || c < 0 || c >= SD.COLS) return null;
      if (this.castle.slotAt(c, r)) return null;
      if (this.world.tileBlocked(c, r)) return null;
      const x = SD.tileX(c) + 8, y = SD.tileY(r) + 8;
      if (x < 8 || x > SD.W - 8) return null;
      if (this.tide.isWater(x, y) || y < this.tide.L + 6) return null;
      for (const t of this.traps) if (U.dist(t.x, t.y, x, y) < 10) return null;
      return { x, y };
    }

    placeTrap() {
      if (this.stage < 3) {
        this.fx.text(this.player.x, this.player.y - 26, 'NOTHING TO BUILD HERE', '#c0b0d0');
        return;
      }
      const spot = this.trapSpot();
      const p = this.player;
      if (!spot) {
        this.fx.text(p.x, p.y - 26, "CAN'T PLACE A TRAP HERE", '#ff9060');
        SD.Audio.play('error');
        return;
      }
      const tp = SD.TRAPS[p.trapType];
      const miss = this.castle.missing(p.inv, tp.cost);
      if (miss.length) {
        this.fx.text(p.x, p.y - 26, 'NEED MORE ' + miss.join(' + ').toUpperCase(), '#ff6060');
        SD.Audio.play('error');
        return;
      }
      for (const k in tp.cost) p.inv[k] -= tp.cost[k];
      this.traps.push(p.trapType === 'sandTrap' ? new SD.SandTrap(spot.x, spot.y) : new SD.ShellMine(spot.x, spot.y));
      SD.Audio.play('build');
      this.fx.sand(spot.x, spot.y, 10);
      this.fx.text(spot.x, spot.y - 12, tp.name + ' SET!', '#ffe080');
      this.addScore(10);
      this.stats.built++;
    }

    treasureNear(x, y) {
      for (const t of this.treasures) if (!t.opened && U.dist(t.x, t.y, x, y) < 13) return t;
      return null;
    }
    openTreasure(tr) {
      tr.opened = true;
      SD.Audio.play('treasure');
      this.fx.banner('TREASURE!', '+1000 POINTS AND RARE MATERIALS!', '#ffd020', 2.2);
      this.fx.sparkle(tr.x, tr.y - 6, 20, '#ffe060');
      this.addScore(1000, tr.x, tr.y - 20);
      const kinds = ['shells', 'pebbles', 'wood', 'starfish', 'pebbles', 'wood', 'shells', 'starfish'];
      kinds.forEach((k, i) => {
        const a = (i / kinds.length) * Math.PI * 2;
        const pk = new SD.Pickup(tr.x + Math.cos(a) * 16, tr.y + Math.sin(a) * 10, k, 2);
        pk.z = 10;
        pk.vz = 80;
        pk.safeT = 5;
        this.pickups.push(pk);
      });
      this.dropPowerUp(tr.x, tr.y + 18);
    }

    // ------------------------------------------------------------------ scoring & progression
    addScore(pts, x, y, build) {
      if (build && this.powerActive('golden')) pts *= 2;
      this.score += Math.round(pts);
      if (x !== undefined) this.fx.text(x, y, '+' + Math.round(pts), build && this.powerActive('golden') ? '#ffe040' : '#ffffff', { life: 0.9 });
    }
    onEnemyDefeated(e, pts, x, y) {
      this.stats.enemies++;
      this.cycleStats.enemies++;
      // chain defeats inside the combo window for a growing multiplier
      const c = this.combo;
      c.n = c.t > 0 ? c.n + 1 : 1;
      c.t = 2.2;
      c.pop = 0.25;
      const mult = Math.min(8, c.n);
      this.stats.bestCombo = Math.max(this.stats.bestCombo, c.n);
      if (mult >= 2) SD.Audio.play('combo', mult);
      this.addScore(pts * mult, x, y);
    }
    onCastleChanged() {
      this.stats.biggestCastle = Math.max(this.stats.biggestCastle, this.castle.size());
    }
    stageForTides(n) {
      return n >= 6 ? 5 : n >= 4 ? 4 : n >= 2 ? 3 : n >= 1 ? 2 : 1;
    }

    onTidePhase(phase) {
      if (phase === 'incoming') {
        this.fx.banner('TIDE COMING IN!', 'HOLD SPACE BY A WALL AS A WAVE HITS TO BRACE IT!', '#40c0ff', 2.8);
        SD.Audio.play('alarm');
      } else if (phase === 'high') {
        this.fx.banner('HIGH TIDE!', 'HOLD THE LINE!', '#4080ff', 2.2);
        SD.Audio.play('event');
      } else if (phase === 'outgoing') {
        this.fx.banner('TIDE GOING OUT', 'FRESH MATERIALS WASHED ASHORE!', '#80f0c0', 2.4);
        this.spawn.deposit = 0.5;
        if (this.events.active.storm) this.events.endStorm(this);
      }
    }

    onTideCycleComplete() {
      const cyc = this.tide.cycle;
      this.stats.tides++;
      const c = this.castle;
      const built = c.builtSlots().filter((s) => s.type !== 'moat').length;
      const size = c.size();
      const deco = c.decorations();
      const res = SD.MATERIALS.reduce((n, k) => n + this.player.inv[k], 0);
      const dmg = Math.round(this.cycleStats.damage);
      const lines = [
        ['CASTLE SIZE', String(size), size * 15],
        ['STRUCTURES STANDING', String(built), built * 25],
        ['DECORATIONS', String(deco), deco * 50],
        ['RESOURCES LEFT', String(res), res * 5],
        ['ENEMIES DEFEATED', String(this.cycleStats.enemies), this.cycleStats.enemies * 30],
        ['DAMAGE SUSTAINED', String(dmg), -dmg],
      ];
      let total = lines.reduce((n, l) => n + l[2], 0);
      total = Math.max(0, Math.round(total * (1 + (cyc - 1) * 0.1)));
      this.score += total;
      const ns = this.stageForTides(this.stats.tides);
      this.tally = { cycle: cyc, lines, total, t: 0, stageUp: ns > this.stage ? ns : 0 };
      this.state = 'tally';
      this.saveHi();
      SD.Audio.play('tideDone');
      SD.Audio.tempo = 1;
      SD.Audio.intensity = 0;
    }

    advanceTally() {
      const tl = this.tally;
      if (tl.t < tl.lines.length * 0.35 + 0.2) { tl.t = tl.lines.length * 0.35 + 0.3; return; }
      if (tl.stageUp) {
        this.stage = tl.stageUp;
        this.stats.highestStage = Math.max(this.stats.highestStage, this.stage);
        SD.Audio.play('stageup');
        this.fx.banner('STAGE ' + this.stage + ': ' + SD.UI.STAGE_NAMES[this.stage], STAGE_UNLOCKS[this.stage], '#80f0ff', 3.5);
        this.castle.dirty = true;
      }
      this.tide.nextCycle();
      this.events.planCycle(this);
      this.cycleStats = { enemies: 0, damage: 0 };
      this.spawn.giantDone = false;
      this.spawn.depositPower = false;
      this.fx.banner('TIDE ' + this.tide.cycle, this.tide.cycle >= 5 ? 'THE SEA IS ANGRY TODAY...' : 'EXPAND THE CASTLE WHILE THE TIDE IS LOW!', '#ffe040', 2.6);
      this.tally = null;
      this.state = 'playing';
    }

    saveHi() {
      if (this.score > this.hiScore) {
        this.hiScore = this.score;
        this.newHigh = true;
        SD.storage.set('sd_hiscore', String(this.hiScore));
      }
    }

    // ------------------------------------------------------------------ game over: the big wash-out
    onKeepDestroyed() {
      if (this.state !== 'playing') return;
      this.state = 'collapse';
      this.collapseT = 0;
      this.stats.highestStage = Math.max(this.stats.highestStage, this.stage);
      this.saveHi();
      SD.Audio.stopMusic();
      SD.Audio.play('collapse');
      this.fx.shake(5, 1.2);
      this.fx.banner('THE KEEP HAS FALLEN!', 'HERE COMES THE BIG ONE...', '#ff4040', 2.4);
      const k = this.castle.keep;
      this.fx.debris(k.cx, k.cy - 10, 60);
      this.fx.sand(k.cx, k.cy, 40, 140);
      k.level = 0;
      k.rubble = 99;
    }

    updateCollapse(dt) {
      const t0 = this.collapseT;
      this.collapseT += dt;
      const t = this.collapseT;
      this.world.update(dt, this);
      this.tide.update(dt, this);
      this.castle.time += dt;
      for (const list of [this.gulls, this.projectiles]) {
        for (const e of list) if (!e.dead) e.update(dt, this);
        U.sweep(list);
      }
      if (t0 < 1.2 && t >= 1.2) {
        SD.Audio.play('bigwave');
        this.fx.shake(4, 3);
      }
      let front = null;
      if (t > 1.2 && t < 4.6) front = U.lerp(-10, 360, U.smooth((t - 1.2) / 3.4));
      else if (t >= 4.6 && t < 6.2) front = U.lerp(360, this.tide.lowL, U.smooth((t - 4.6) / 1.6));
      this.tide.giant = t > 1.2 && t < 4.6;
      if (front !== null) {
        for (let i = 0; i < this.tide.fronts.length; i++) {
          this.tide.fronts[i] = front + Math.sin(i * 0.15 + t * 4) * 5;
          this.tide.wet[i] = Math.max(this.tide.wet[i], this.tide.fronts[i]);
        }
        if (t < 4.6) {
          // everything the wave reaches is swept away
          for (const s of this.castle.slots) {
            if (s.level > 0 && s.py + 4 < front) {
              s.level = 0;
              s.rubble = 0;
              this.fx.debris(s.cx, s.cy - 6, s.type === 'tower' ? 16 : 9);
              this.fx.water(s.cx, s.cy, 6);
              SD.Audio.play('collapse');
            }
          }
          for (const list of [this.crabs, this.kids, this.dogs, this.balls, this.pickups, this.powerups, this.traps, this.treasures]) {
            for (const e of list) if (!e.dead && e.y < front) { e.dead = true; this.fx.water(e.x, e.y, 6); }
            U.sweep(list);
          }
          this.castle.keep.rubble = this.castle.keep.py < front ? 0 : 99;
          for (let i = 0; i < 6; i++) this.fx.spawn(U.rand(0, SD.W), front - U.rand(0, 8), { z: U.rand(0, 10), vz: U.rand(40, 120), vx: U.rand(-30, 30), vy: 40, life: 0.6, color: U.choice(['#ffffff', '#c0f0ff']) });
          if (this.player.y < front) this.player.washed = true;
        }
      }
      this.fx.update(dt);
      if (t > 6.4) {
        this.state = 'gameover';
        this.overT = 0;
        this.player.washed = false;
        SD.Audio.play('gameover');
      }
    }

    // ------------------------------------------------------------------ rendering
    render() {
      const ctx = this.ctx;
      ctx.imageSmoothingEnabled = false;
      ctx.save();
      const [sx, sy] = this.fx.shakeOffset();
      ctx.translate(sx, sy);
      if (this.state === 'title') this.renderTitleScene(ctx);
      else this.renderScene(ctx);
      ctx.restore();

      const UI = SD.UI;
      if (this.state === 'title') {
        UI.drawTitle(ctx, this);
        this.fx.drawFlash(ctx);
        return;
      }
      if (this.state === 'playing' || this.state === 'paused') {
        UI.drawTargetPrompt(ctx, this);
        this.player.drawUI(ctx, this);
      }
      UI.drawHUD(ctx, this);
      if (this.state === 'playing') {
        UI.drawTutorial(ctx, this);
        UI.drawWarnings(ctx, this);
        UI.drawCombo(ctx, this);
      }
      this.fx.drawBanner(ctx, this.time);
      this.fx.drawFlash(ctx);
      if (this.state === 'paused') UI.drawPause(ctx, this);
      if (this.state === 'tally') UI.drawTally(ctx, this);
      if (this.state === 'gameover') UI.drawGameOver(ctx, this);
    }

    renderScene(ctx) {
      const S = this.sprites;
      this.world.drawGround(ctx);
      this.castle.drawGround(ctx, this);
      for (const t of this.traps) t.drawGround(ctx, S);
      for (const t of this.treasures) if (!t.opened) t.draw(ctx);
      this.tide.draw(ctx);
      for (const p of this.pickups) p.draw(ctx, S);
      for (const p of this.powerups) p.draw(ctx, S);
      // depth-sorted objects
      const list = [];
      this.castle.drawables(list);
      for (const p of this.world.props()) list.push(p);
      for (const t of this.treasures) if (t.opened) list.push({ y: t.y, draw: (c) => t.draw(c) });
      if (!this.player.washed && this.state !== 'gameover') list.push({ y: this.player.y, draw: (c) => this.player.draw(c, S, this.time) });
      for (const e of this.crabs) list.push({ y: e.y, draw: (c) => e.draw(c, S) });
      for (const e of this.kids) list.push({ y: e.y, draw: (c) => e.draw(c, S) });
      for (const e of this.dogs) list.push({ y: e.y, draw: (c) => e.draw(c, S) });
      for (const e of this.balls) list.push({ y: e.y, draw: (c) => e.draw(c, S) });
      list.sort((a, b) => a.y - b.y);
      for (const d of list) d.draw(ctx);
      for (const p of this.projectiles) p.draw(ctx);
      for (const g of this.gulls) g.draw(ctx, S);
      if (this.powerActive('tidal')) this.drawTidalShield(ctx);
      this.drawBombRuns(ctx);
      this.fx.drawParticles(ctx);
      this.world.drawClouds(ctx);
      this.world.drawWeather(ctx);
      this.fx.drawTexts(ctx);
    }

    drawTidalShield(ctx) {
      // shimmering barrier along the castle's seaward side
      const t = this.time;
      ctx.fillStyle = 'rgba(120,220,255,0.55)';
      for (let x = 144; x < 336; x += 2) {
        const y = 92 + Math.round(Math.sin(x * 0.1 + t * 5) * 2);
        if (Math.sin(x * 0.3 + t * 8) > -0.3) ctx.fillRect(x, y, 2, 1);
      }
    }

    renderTitleScene(ctx) {
      const S = this.sprites, t = this.titleT;
      this.world.drawGround(ctx);
      this.titleCastle.drawGround(ctx, null);
      this.tide.draw(ctx);
      const list = [];
      this.titleCastle.drawables(list);
      for (const p of this.world.props()) list.push(p);
      // little builder patting the castle, and a sneaky crab
      const cyc = t % 9;
      const crabX = cyc < 5 ? 480 - cyc * 44 : 260;
      const swing = cyc >= 5 && cyc < 5.3;
      const bx = 238, by = 262;
      list.push({
        y: by,
        draw: (c) => {
          SD.World.prototype.ellipse(c, bx, by, 5, 2, 'rgba(80,50,20,0.35)');
          const facingRight = cyc > 4.3 && cyc < 6.5;
          const img = facingRight ? S.player.right[swing ? 1 : 0] : S.player.up[Math.floor(t * 4) % 2 ? 1 : 0];
          c.drawImage(img, bx - 6, by - 16 - (Math.floor(t * 6) % 2 && !facingRight ? 1 : 0));
          if (swing) {
            c.fillStyle = '#fff';
            for (let i = 0; i < 5; i++) c.fillRect(bx + 8 + i, by - 12 + i * 2, 2, 2);
          }
        },
      });
      if (cyc < 5) {
        list.push({ y: by + 2, draw: (c) => c.drawImage(S.crab.red[Math.floor(t * 8) % 2], Math.round(crabX) - 6, by - 6) });
      } else if (cyc < 6.4) {
        const k = (cyc - 5) / 1.4;
        list.push({
          y: by + 2,
          draw: (c) => {
            c.save();
            c.translate(Math.round(crabX + k * 160), Math.round(by - 6 - Math.sin(k * Math.PI) * 60));
            c.rotate(k * 12);
            c.drawImage(S.crab.red[0], -6, -4);
            c.restore();
          },
        });
      }
      if (cyc > 0.5 && cyc < 4.3 && Math.floor(t * 6) % 3 === 0) this.fx.sand(bx, by - 18, 1, 40);
      list.sort((a, b) => a.y - b.y);
      for (const d of list) d.draw(ctx);
      this.fx.drawParticles(ctx);
      this.world.drawClouds(ctx);
    }
  }

  SD.Game = Game;
  // the 3D edition (3d/index.html) sets SD.NO_AUTOSTART and starts its own subclass
  if (!SD.NO_AUTOSTART) window.addEventListener('load', () => new Game());
})();
