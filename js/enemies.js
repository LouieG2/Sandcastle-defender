// ===================================================================
// Enemies & beach hazards - crabs, seagulls, children, dogs, beach ball
// ===================================================================
(function () {
  const SD = window.SD;
  const U = SD.U;
  const E = (...a) => SD.World.prototype.ellipse(...a);
  const AI = SD.AI;

  // ================================================================ CRAB
  const CRAB_TYPES = {
    red: { hp: 1, speed: 23, dps: 1.6, radius: 5, pts: 50 },
    blue: { hp: 1, speed: 40, dps: 2.6, radius: 5, pts: 75 },
    armor: { hp: 3, speed: 16, dps: 2.2, radius: 5, pts: 150 },
    giant: { hp: 14, speed: 13, dps: 0, radius: 11, pts: 1000 },
    // tunnels under walls and moats and surfaces in the courtyard beside the keep
    burrow: { hp: 2, speed: 22, dps: 2.0, radius: 5, pts: 200 },
  };

  class Crab {
    constructor(x, y, type) {
      const d = CRAB_TYPES[type];
      this.type = type;
      this.x = x;
      this.y = y;
      this.hp = d.hp;
      this.maxHp = d.hp;
      this.speed = d.speed * U.rand(0.9, 1.1);
      this.dps = d.dps;
      this.radius = d.radius;
      this.pts = d.pts;
      this.t = Math.random() * 5;
      this.next = null;
      this.ox = U.rand(-3, 3);
      this.oy = U.rand(-3, 3);
      this.bias = Math.random();
      this.attacking = null;
      this.trapped = 0;
      this.kx = 0;
      this.ky = 0;
      this.flash = 0;
      this.smashT = 1.3;
      this.dying = false;
      this.vx = 0;
      this.vy = 0;
      this.underground = type === 'burrow';
      this.surfaceT = 0;
      this.dig = null;
      // Yuka steering: walk toward the flow field's next tile while keeping
      // personal space, so a crowd fans out along a wall instead of stacking
      if (AI.ok) {
        const giant = type === 'giant';
        this.agent = AI.vehicle(this, {
          maxSpeed: this.speed,
          mass: giant ? 0.5 : 0.2,
          behaviors: [
            ['sep', AI.Separation(), giant ? 40 : 110],
            ['seek', AI.Seek()],
            ['arrive', AI.Arrive(0.35)],
          ],
        });
      }
    }

    update(dt, game) {
      this.t += dt;
      if (this.flash > 0) this.flash -= dt;
      if (this.deepT > 0) this.deepT -= dt;
      if (this.dying) {
        // with Matter.js the crab is a spinning body (game.physics moves it); otherwise it slides
        const dur = this.body ? 1.0 : 0.8;
        this.dieT += dt;
        if (!this.body) this.x += this.kx * dt;
        this.z = Math.max(0, 30 * Math.sin(Math.min(1, this.dieT / dur) * Math.PI));
        if (this.dieT > dur) this.dead = true;
        return;
      }
      // knockback
      if (Math.abs(this.kx) + Math.abs(this.ky) > 1) {
        this.x += this.kx * dt;
        this.y += this.ky * dt;
        this.kx *= 1 - 6 * dt;
        this.ky *= 1 - 6 * dt;
        this.x = U.clamp(this.x, 4, SD.W - 4);
        this.y = U.clamp(this.y, 4, 286);
        return;
      }
      if (this.trapped > 0) {
        this.trapped -= dt;
        this.attacking = null;
        return;
      }
      const castle = game.castle;
      const rush = game.cursed('crabRush') ? 1.3 : 1;
      // crab repellent: scuttle back to the sea
      if (game.powerActive('repellent') && this.type !== 'giant') {
        this.attacking = null;
        this.y -= this.speed * 1.4 * dt;
        this.vx = 0;
        this.vy = -this.speed;
        if (this.y < game.tide.L - 10 || this.y < 8) this.dead = true;
        return;
      }
      if (this.underground || this.surfaceT > 0) {
        this.updateBurrow(dt, game, rush);
        return;
      }
      const c = SD.colOf(this.x), r = SD.rowOf(this.y);
      if (!this.next) this.next = castle.nextStep(c, r, this.bias);
      if (!this.next) return;
      const slot = castle.slotAt(this.next.c, this.next.r);
      if (castle.isSolid(slot, true)) {
        // blocked: attack the structure in the way
        this.attacking = slot;
        const tx = SD.tileX(c) + 8 + (this.next.c - c) * 5 + this.ox * 0.6;
        const ty = SD.tileY(r) + 8 + (this.next.r - r) * 5 + this.oy * 0.6;
        this.steerTo(tx, ty, this.speed * 0.6 * rush, dt, game, true);
        if (this.type === 'giant') {
          this.smashT -= dt;
          if (this.smashT <= 0) {
            this.smashT = 1.3;
            castle.damage(slot, 28, game, 'crab');
            game.fx.shake(3, 0.25);
            game.fx.debris(slot.cx, slot.cy, 10);
            SD.Audio.play('thud');
          }
        } else {
          castle.damage(slot, this.dps * dt, game, 'crab', true);
          if (U.chance(dt * 4)) SD.Audio.play('nibble');
          if (U.chance(dt * 6)) game.fx.sand((this.x + slot.cx) / 2, (this.y + slot.cy) / 2, 2, 40);
        }
        if (slot.level <= 0) this.next = null;
        return;
      }
      this.attacking = null;
      // movement speed modifiers
      let sp = this.speed * rush;
      const here = castle.slotAt(c, r);
      if (here && here.type === 'moat' && here.level > 0 && this.type !== 'giant') sp *= here.fill > 0.3 ? 0.35 : 0.65;
      const tx = SD.tileX(this.next.c) + 8 + this.ox, ty = SD.tileY(this.next.r) + 8 + this.oy;
      const d = this.steerTo(tx, ty, sp, dt, game, false);
      // with neighbours jostling, "close enough and inside the tile" counts as arrived
      if (d < 2 || (this.agent && d < 6 && SD.colOf(this.x) === this.next.c && SD.rowOf(this.y) === this.next.r)) this.next = null;
    }

    // ---- burrowing crab: tunnels straight for the courtyard, then surfaces
    updateBurrow(dt, game, rush) {
      if (this.surfaceT > 0) {
        // climbing out: can't move, and can be bonked
        this.surfaceT -= dt;
        this.vx = this.vy = 0;
        if (this.surfaceT <= 0) { this.surfaceT = 0; this.next = null; }
        return;
      }
      if (!this.dig) this.dig = this.pickSurface(game);
      const d = this.moveTo(this.dig.x, this.dig.y, this.speed * 1.3 * rush, dt);
      if (U.chance(dt * 10)) game.fx.spawn(this.x + U.rand(-3, 3), this.y, { z: 1, vz: U.rand(15, 35), vx: U.rand(-15, 15), life: 0.4, color: U.choice(['#e0b868', '#c89848']) });
      if (d < 2) this.surface(game);
    }
    // a free spot in the courtyard, right beside the keep
    pickSurface(game) {
      const spots = game.castle.slots.filter((s) => s.ring === 'court');
      const s = U.choice(spots);
      return { x: s.cx + U.rand(-3, 3), y: s.cy + U.rand(-3, 3) };
    }
    surface(game, quiet) {
      this.underground = false;
      this.surfaceT = 0.8;
      this.next = null;
      if (this.agent) this.agent.position.set(this.x, 0, this.y);
      game.fx.sand(this.x, this.y, 12, 70);
      SD.Audio.play('dig');
      if (!quiet) game.fx.text(this.x, this.y - 14, 'BURROWER!', '#ffb060', { life: 0.9 });
    }

    // Steer toward (tx, ty) with Yuka, or walk straight there without it.
    // `settle` arrives and stops (attacking a wall); otherwise it seeks at full speed.
    steerTo(tx, ty, sp, dt, game, settle) {
      const a = this.agent;
      if (!a) return this.moveTo(tx, ty, sp, dt);
      a.maxSpeed = sp;
      a.b.seek.active = !settle;
      a.b.arrive.active = settle;
      AI.target(settle ? a.b.arrive : a.b.seek, tx, ty);
      // small crabs give the giant a wide berth; the giant shoves through them
      const giant = this.type === 'giant';
      AI.neighbors(this, game.crabs, giant ? 22 : 13, (o) => !o.underground && (giant ? o.type === 'giant' : true));
      const ox = this.x, oy = this.y;
      AI.step(this, dt);
      this.blockMove(ox, oy, game);
      return Math.hypot(tx - this.x, ty - this.y);
    }

    // Separation must never push a crab through a wall or onto a rock: undo
    // the blocked axis of a move that enters a solid tile.
    blockMove(ox, oy, game) {
      const c0 = SD.colOf(ox), r0 = SD.rowOf(oy);
      const bad = (x, y) => {
        const c = SD.colOf(x), r = SD.rowOf(y);
        if (c === c0 && r === r0) return false;
        if (c < 0 || r < 0 || c >= SD.COLS || r >= SD.ROWS) return false;
        return game.castle.tileCost(c, r, game.world) >= 8;
      };
      if (!bad(this.x, this.y)) return;
      const a = this.agent;
      if (!bad(this.x, oy)) { this.y = oy; a.velocity.z = 0; }
      else if (!bad(ox, this.y)) { this.x = ox; a.velocity.x = 0; }
      else { this.x = ox; this.y = oy; a.velocity.set(0, 0, 0); }
      a.position.set(this.x, 0, this.y);
      this.vx = a.velocity.x;
      this.vy = a.velocity.z;
    }

    moveTo(tx, ty, sp, dt) {
      const dx = tx - this.x, dy = ty - this.y;
      const d = Math.hypot(dx, dy);
      if (d > 0.5) {
        const k = Math.min(d, sp * dt) / d;
        this.x += dx * k;
        this.y += dy * k;
        this.vx = (dx / d) * sp;
        this.vy = (dy / d) * sp;
      } else {
        this.vx = this.vy = 0;
      }
      return d;
    }

    hit(dmg, game, fx, fy, source) {
      if (this.dying || this.dead) return;
      if (this.underground) {
        // too deep to bonk; a shell mine's blast digs it out
        if (source !== 'mine') {
          if (source === 'spade' && !this.deepT) { game.fx.text(this.x, this.y - 10, 'TOO DEEP!', '#ffb060', { life: 0.6 }); this.deepT = 1; }
          return;
        }
        this.surface(game, true);
      }
      this.hp -= dmg;
      this.flash = 0.12;
      const a = Math.atan2(this.y - fy, this.x - fx);
      let kb = this.type === 'giant' ? 30 : this.type === 'armor' ? 50 : 110;
      if (source === 'cannon' && this.type === 'giant') kb = 0; // too heavy to push around
      this.kx = Math.cos(a) * kb;
      this.ky = Math.sin(a) * kb;
      this.trapped = 0;
      this.next = null;
      if (this.agent) this.agent.velocity.set(0, 0, 0);
      if (this.hp <= 0) {
        this.dying = true;
        this.dieT = 0;
        this.kx = Math.cos(a) * 60;
        if (game.physics) game.physics.tumble(this, fx, fy);
        game.onEnemyDefeated(this, this.pts, this.x, this.y - 10);
        SD.Audio.play('crabDie');
        game.fx.sand(this.x, this.y, 8);
        if (this.type === 'giant') {
          game.fx.shake(4, 0.5);
          game.fx.debris(this.x, this.y, 30, ['#e04030', '#ff9070', '#902018']);
          game.fx.banner('GIANT CRAB DEFEATED!', '+1000 POINTS', '#ff6040', 2.2);
          game.dropPowerUp(this.x, this.y + 10);
        }
      } else {
        SD.Audio.play('crabHit');
        if (this.type === 'armor' || this.type === 'giant') game.fx.text(this.x, this.y - 14, 'CLANK!', '#d0d0f0', { life: 0.6 });
      }
    }

    draw(ctx, sprites) {
      const giant = this.type === 'giant';
      const frames = sprites.crab[this.type];
      const moving = Math.abs(this.vx) + Math.abs(this.vy) > 1 || this.attacking;
      const f = moving ? Math.floor(this.t * (this.attacking ? 14 : 8)) % 2 : 0;
      let img = frames[f];
      if (this.flash > 0) img = giant ? sprites.crabFlashGiant[f] : sprites.crabFlash[f];
      const w = img.width, h = img.height;
      const x = Math.round(this.x - w / 2), y = Math.round(this.y - h + 1);
      if (this.underground) {
        // a moving hump of sand
        const mx = Math.round(this.x), my = Math.round(this.y);
        E(ctx, mx, my, 6, 3, '#c89850');
        E(ctx, mx - 1, my - 1, 4, 2, '#e8c478');
        ctx.fillStyle = '#f8dc98';
        ctx.fillRect(mx - 2 + (Math.floor(this.t * 10) % 2) * 3, my - 3, 2, 1);
        return;
      }
      E(ctx, this.x, this.y + 1, w / 2, giant ? 4 : 2, 'rgba(80,40,20,0.35)');
      if (this.surfaceT > 0 && !this.dying) {
        // climbing out of its hole
        const k = 1 - this.surfaceT / 0.8, hh = Math.max(1, Math.ceil(h * k));
        E(ctx, Math.round(this.x), Math.round(this.y), 6, 2, '#a07838');
        ctx.drawImage(img, 0, 0, w, hh, x, y + h - hh, w, hh);
        return;
      }
      if (this.dying) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, 1 - this.dieT / (this.body ? 1.0 : 0.8));
        ctx.translate(Math.round(this.x), Math.round(this.y - (this.z || 0) - h / 2 + 1));
        ctx.rotate(this.angle || 0);
        ctx.scale(1, -1);
        ctx.drawImage(img, -Math.round(w / 2), -Math.round(h / 2));
        ctx.restore();
        return;
      }
      if (this.trapped > 0) {
        // stuck in the pit: only the top half pokes out
        ctx.drawImage(img, 0, 0, w, Math.ceil(h / 2), x + (Math.floor(this.t * 20) % 2), y + Math.floor(h / 2), w, Math.ceil(h / 2));
        if (Math.floor(this.t * 4) % 2) SD.Font.draw(ctx, '!', this.x, y - 2, '#ffe040', { align: 'center', outline: '#000' });
        return;
      }
      ctx.drawImage(img, x, y);
      if (this.type === 'armor') {
        // little helmet shell
        ctx.fillStyle = '#c0c0d8';
        ctx.fillRect(x + 3, y + 2, 6, 2);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(x + 4, y + 2, 2, 1);
      }
      if (giant) {
        const bw = 20;
        ctx.fillStyle = '#200810';
        ctx.fillRect(Math.round(this.x - bw / 2) - 1, y - 5, bw + 2, 3);
        ctx.fillStyle = '#ff4040';
        ctx.fillRect(Math.round(this.x - bw / 2), y - 4, Math.round(bw * (this.hp / this.maxHp)), 1);
      }
    }
  }

  // ================================================================ SEAGULL
  class Gull {
    constructor(game) {
      const fromLeft = U.chance(0.5);
      this.x = fromLeft ? -14 : SD.W + 14;
      this.y = U.rand(Math.max(40, game.tide.L + 10), 230);
      this.z = U.rand(26, 38);
      this.vx = (fromLeft ? 1 : -1) * U.rand(40, 60);
      this.vy = 0;
      this.state = 'cruise';
      this.t = Math.random() * 4;
      this.loot = null;
      this.poopCd = U.rand(1, 3);
      this.target = null;
      this.squawkT = U.rand(1, 4);
      this.dir = this.vx > 0 ? 1 : -1;
      this.cruiseSpeed = Math.abs(this.vx);
      // Yuka steering: cruising gulls flock with others flying the same way;
      // a diving gull pursues the player, leading a moving target
      if (AI.ok) {
        this.agent = AI.vehicle(this, {
          maxSpeed: Math.abs(this.vx),
          maxForce: 160,
          mass: 0.45,
          behaviors: [
            ['sep', AI.Separation(), 160],
            ['pursuit', AI.Pursuit(0.8)],
            ['seek', AI.Seek()],
            ['align', AI.Alignment(), 25],
            ['cohesion', AI.Cohesion(), 14],
            ['wander', AI.Wander(6, 14, 30), 0.6],
          ],
        });
        this.agent.velocity.set(this.vx, 0, 0);
      }
    }
    // switch the gull's steering to cruise or dive; returns the agent (or null)
    steerMode(mode) {
      const a = this.agent;
      if (!a) return null;
      const cruise = mode === 'cruise';
      a.b.pursuit.active = !cruise;
      a.b.align.active = a.b.cohesion.active = a.b.wander.active = cruise;
      a.b.seek.active = true;
      return a;
    }
    update(dt, game) {
      this.t += dt;
      const p = game.player;
      const dP = U.dist(this.x, this.y, p.x, p.y);
      const scare = game.powerActive('scarecrow');
      if (this.state !== 'flee') {
        if (scare && dP < 90) { this.scare(game, false, true); return; }
        if (game.castle.repelsGull(this.x, this.y) && this.state === 'cruise') { this.scare(game, false, true); return; }
        // running at a gull scares it off
        if (dP < 34 && p.moving && this.z < 30) {
          const dot = (this.x - p.x) * p.vx + (this.y - p.y) * p.vy;
          if (dot > 0) { this.scare(game, false); return; }
        }
      }
      this.squawkT -= dt;
      if (this.squawkT <= 0) { this.squawkT = U.rand(3, 7); if (this.state !== 'flee') SD.Audio.play('squawk'); }
      switch (this.state) {
        case 'cruise': {
          const a = this.steerMode('cruise');
          if (a) {
            a.maxSpeed = this.cruiseSpeed;
            // keep heading across the beach, in a loose flock, below the tideline
            const yMin = Math.max(30, game.tide.L + 10);
            const ty = this.y < yMin ? yMin + 20 : this.y > 240 ? 220 : this.y + Math.sin(this.t * 1.8) * 10;
            AI.target(a.b.seek, this.x + this.dir * 80, ty);
            AI.neighbors(this, game.gulls, 70, (o) => o.state === 'cruise' && o.dir === this.dir);
            AI.step(this, dt);
          } else {
            this.x += this.vx * dt;
            this.y += Math.sin(this.t * 1.8) * 12 * dt;
          }
          const carrying = SD.MATERIALS.reduce((n, k) => n + p.inv[k], 0);
          const greed = game.cursed('greedyGulls') ? 2 : 1;
          if (!scare && carrying > 0 && dP < 150 && U.chance(dt * 0.45 * greed)) { this.state = 'dive'; this.target = p; }
          else if (U.chance(dt * 0.5 * greed)) {
            const pk = game.pickups.find((q) => !q.dead && q.kind !== 'bucket' && U.dist(q.x, q.y, this.x, this.y) < 110);
            if (pk) { this.state = 'dive'; this.target = pk; }
          }
          // drop a surprise on the castle
          this.poopCd -= dt;
          if (this.poopCd <= 0) {
            const s = game.castle.slotAtPx(this.x, this.y);
            if (s && s.level > 0 && s.type !== 'moat') {
              game.projectiles.push(new SD.Dropping(this.x, this.y, this.z, s));
              this.poopCd = U.rand(4, 8);
            } else this.poopCd = 0.3;
          }
          if (this.x < -30 || this.x > SD.W + 30) this.dead = true;
          break;
        }
        case 'dive': {
          const tg = this.target;
          if (!tg || tg.dead || (tg === p && scare)) { this.state = 'cruise'; break; }
          const dx = tg.x - this.x, dy = tg.y - 4 - this.y;
          const d = Math.hypot(dx, dy);
          const sp = 78;
          const a = this.steerMode('dive');
          if (a) {
            a.maxSpeed = sp;
            // pursue the player (predicting their run); a pickup sits still, so just seek it
            a.b.pursuit.active = tg === p && d > 14;
            a.b.seek.active = !a.b.pursuit.active;
            if (a.b.pursuit.active) a.b.pursuit.evader = AI.proxy(p);
            else AI.target(a.b.seek, tg.x, tg.y - 4);
            AI.neighbors(this, game.gulls, 16, (o) => o.state !== 'flee');
            AI.step(this, dt);
          } else {
            this.vx = (dx / Math.max(1, d)) * sp;
            this.x += this.vx * dt;
            this.y += (dy / Math.max(1, d)) * sp * dt;
          }
          this.z = U.approach(this.z, 8, 30 * dt);
          if (d < 8 && this.z < 14) {
            if (tg === p) this.stealFromPlayer(game);
            else this.stealPickup(game, tg);
          }
          break;
        }
        case 'flee': {
          this.x += this.vx * dt;
          this.y -= 25 * dt;
          this.z = Math.min(60, this.z + 40 * dt);
          if (this.x < -30 || this.x > SD.W + 30 || this.y < -10) this.dead = true;
          break;
        }
      }
    }
    stealFromPlayer(game) {
      const p = game.player;
      const opts = SD.MATERIALS.filter((k) => p.inv[k] > 0);
      if (!opts.length) { this.state = 'cruise'; return; }
      const k = U.choice(opts);
      const amt = Math.min(p.inv[k], U.randi(1, 3));
      p.inv[k] -= amt;
      this.loot = { kind: k, amount: amt };
      game.fx.text(p.x, p.y - 28, '-' + amt + ' ' + k.toUpperCase() + '!', '#ff6060');
      SD.Audio.play('steal');
      SD.Audio.play('squawk');
      this.flyAway();
    }
    stealPickup(game, pk) {
      pk.dead = true;
      this.loot = { kind: pk.kind, amount: pk.amount };
      SD.Audio.play('squawk');
      this.flyAway();
    }
    flyAway() {
      this.state = 'flee';
      this.vx = (this.x < 240 ? -1 : 1) * 95;
      this.dir = Math.sign(this.vx);
    }
    scare(game, hit, quiet) {
      if (this.state === 'flee' && !(hit && this.loot)) return;
      const wasFleeing = this.state === 'flee';
      this.flyAway();
      this.vx *= 1.3;
      SD.Audio.play('squawk');
      for (let i = 0; i < 5; i++)
        game.fx.spawn(this.x, this.y, { z: this.z, vx: U.rand(-30, 30), vy: U.rand(-10, 10), vz: U.rand(-5, 20), g: 25, life: 1.2, color: '#ffffff', kind: 'feather' });
      if (hit && this.loot) {
        const pk = new SD.Pickup(this.x, this.y, this.loot.kind, this.loot.amount);
        pk.z = this.z;
        pk.safeT = 3;
        game.pickups.push(pk);
        game.fx.text(this.x, this.y - this.z - 8, 'DROPPED IT!', '#80ff90');
        this.loot = null;
      }
      if (!wasFleeing && !quiet) game.onEnemyDefeated(this, 25, this.x, this.y - this.z - 6);
    }
    draw(ctx, sprites) {
      const x = Math.round(this.x), y = Math.round(this.y - this.z);
      // shadow on the sand
      E(ctx, this.x, this.y, 5, 1.5, 'rgba(60,40,20,0.25)');
      const dir = this.vx >= 0 ? 1 : -1;
      const flap = Math.sin(this.t * (this.state === 'flee' ? 22 : 12));
      const len = Math.round(3 + Math.abs(flap) * 5);
      // wings (top-down, spread across the flight direction)
      ctx.fillStyle = '#b8c0cc';
      for (let i = 1; i <= len; i++) {
        const w = Math.max(1, 4 - Math.floor(i / 2));
        ctx.fillRect(x - 1 - (dir > 0 ? 0 : w - 3), y - 1 - i, w, 1);
        ctx.fillRect(x - 1 - (dir > 0 ? 0 : w - 3), y + 1 + i, w, 1);
      }
      ctx.fillStyle = '#303040';
      ctx.fillRect(x - 1, y - 1 - len, 2, 1);
      ctx.fillRect(x - 1, y + 1 + len, 2, 1);
      // body, tail, head, beak
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(x - 4, y - 1, 8, 3);
      ctx.fillStyle = '#a0a8b8';
      ctx.fillRect(x - 5 * dir - (dir > 0 ? 0 : 1), y, 2, 1);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(x + 3 * dir - 1, y - 2, 3, 3);
      ctx.fillStyle = '#000';
      ctx.fillRect(x + 4 * dir, y - 2, 1, 1);
      ctx.fillStyle = '#f8a020';
      ctx.fillRect(x + 6 * dir - (dir > 0 ? 0 : 1), y - 1, 2, 1);
      if (this.loot) {
        const icon = sprites.icon[this.loot.kind];
        if (icon) ctx.drawImage(icon, x + 6 * dir - 4, y);
      }
    }
  }

  // ================================================================ KID
  class Kid {
    constructor(game, personality) {
      this.personality = personality;
      this.variant = U.randi(0, 3);
      this.x = U.rand(40, 440);
      this.y = 292;
      this.goal = { x: this.x, y: 250 };
      this.state = 'walk';
      this.speed = personality === 'curious' ? 30 : personality === 'kicker' ? 40 : 46;
      this.t = 0;
      this.walkT = 0;
      this.life = personality === 'curious' ? 16 : 30;
      this.kicks = 3 + Math.floor(game.tide.cycle / 3);
      this.targetSlot = null;
      this.kickT = 0;
      this.z = 0;
      this.dirX = 0;
      this.dirY = -1;
      this.pauseT = 0;
      this.lastTile = -1;
      this.say = '';
      this.sayT = 0;
    }
    update(dt, game) {
      this.t += dt;
      this.life -= dt;
      if (this.sayT > 0) this.sayT -= dt;
      if (this.state === 'flee' || this.state === 'leave') {
        const sp = this.state === 'flee' ? 95 : 40;
        this.move(this.x + (this.x < 240 ? -40 : 40), 330, sp, dt);
        if (this.state === 'flee' && U.chance(dt * 8)) game.fx.spawn(this.x + U.rand(-3, 3), this.y, { z: 14, vz: 20, life: 0.5, color: '#80c8ff' });
        if (this.y > 305) this.dead = true;
        return;
      }
      if (this.life <= 0) { this.state = 'leave'; return; }
      if (this.kickT > 0) {
        this.kickT -= dt;
        if (this.personality === 'stomper') this.z = Math.sin(Math.min(1, 1 - this.kickT / 0.6) * Math.PI) * 14;
        if (this.kickT <= 0) this.doKick(game);
        return;
      }
      if (this.pauseT > 0) { this.pauseT -= dt; return; }
      const castle = game.castle;
      if (this.personality === 'curious') {
        if (this.move(this.goal.x, this.goal.y, this.speed, dt) < 3) {
          this.pauseT = U.rand(0.6, 2);
          const nearCastle = U.chance(0.5);
          this.goal = nearCastle
            ? { x: U.rand(150, 330), y: U.rand(110, 270) }
            : { x: U.rand(20, 460), y: U.rand(Math.max(game.tide.L + 20, 90), 280) };
        }
        // clumsy feet
        const s = castle.slotAtPx(this.x, this.y);
        const id = s ? s.id : -1;
        if (id !== this.lastTile) {
          this.lastTile = id;
          if (s && s.level > 0 && s.type !== 'moat' && U.chance(0.35)) {
            castle.damage(s, s.type === 'deco' ? 5 : 4, game, 'kid');
            this.talk('OOPS!');
          }
        }
      } else {
        if (!this.targetSlot || this.targetSlot.level <= 0) {
          this.targetSlot = this.pickTarget(castle);
          if (!this.targetSlot) { this.state = 'leave'; return; }
        }
        const s = this.targetSlot;
        const stand = this.personality === 'stomper' ? { x: s.cx, y: s.py + s.ph + 2 } : { x: s.cx + (this.x < s.cx ? -3 : 3), y: s.py + s.ph + 3 };
        if (this.move(stand.x, stand.y, this.speed, dt) < 3) {
          this.kickT = 0.6;
          this.talk(this.personality === 'stomper' ? 'JUMP!' : U.choice(['HEH HEH', 'KICK!', 'HA!']));
        }
      }
    }
    pickTarget(castle) {
      let best = null, bd = 1e9;
      for (const s of castle.slots) {
        if (s.level <= 0 || s.type === 'moat' || (s.type === 'gate' && !s.raised)) continue;
        if (this.personality === 'stomper' && !(s.type === 'tower' || s.type === 'turret' || s.type === 'deco')) continue;
        if (s.type === 'keep' && this.personality !== 'kicker') continue;
        let d = U.dist(this.x, this.y, s.cx, s.cy);
        if (s.type === 'keep') d += 120;
        if (d < bd) { bd = d; best = s; }
      }
      if (!best && this.personality === 'stomper') {
        this.personality = 'kicker';
        return this.pickTarget(castle);
      }
      return best;
    }
    doKick(game) {
      const s = this.targetSlot;
      this.z = 0;
      if (!s || s.level <= 0) return;
      const dmg = this.personality === 'stomper' ? 20 : s.type === 'keep' ? 8 : 12;
      game.castle.damage(s, dmg, game, 'kid');
      game.fx.debris(s.cx, s.cy, 8);
      SD.Audio.play('kick');
      if (U.chance(0.5)) SD.Audio.play('laugh');
      if (this.personality === 'stomper') game.fx.shake(2, 0.15);
      this.kicks--;
      this.pauseT = 0.5;
      if (this.kicks <= 0) { this.state = 'leave'; this.talk('BYE!'); }
    }
    move(tx, ty, sp, dt) {
      const dx = tx - this.x, dy = ty - this.y;
      const d = Math.hypot(dx, dy);
      if (d > 0.5) {
        const k = Math.min(d, sp * dt) / d;
        this.x += dx * k;
        this.y += dy * k;
        this.dirX = dx / d;
        this.dirY = dy / d;
        this.walkT += dt;
      }
      return d;
    }
    talk(s) { this.say = s; this.sayT = 1.2; }
    scare(game) {
      if (this.state === 'flee') return;
      this.state = 'flee';
      this.kickT = 0;
      this.z = 0;
      this.talk(U.choice(['WAAAH!', 'SORRY!', 'MUM!!']));
      SD.Audio.play('cry');
      game.onEnemyDefeated(this, 50, this.x, this.y - 26);
    }
    draw(ctx, sprites) {
      const set = sprites.kid[this.variant];
      const x = Math.round(this.x), y = Math.round(this.y);
      E(ctx, x, y, 5, 2, 'rgba(80,50,20,0.35)');
      let img;
      const walking = this.pauseT <= 0 && this.kickT <= 0;
      const f = walking ? [0, 1, 0, 2][Math.floor(this.walkT * 8) % 4] : 0;
      if (this.kickT > 0 && this.personality === 'kicker') {
        img = (this.x <= (this.targetSlot ? this.targetSlot.cx : x) ? set.right : set.left)[this.kickT < 0.25 ? 2 : 0];
      } else if (Math.abs(this.dirX) > Math.abs(this.dirY)) {
        img = (this.dirX > 0 ? set.right : set.left)[f === 2 ? 1 : f];
      } else {
        img = set.down[f];
      }
      ctx.drawImage(img, x - 5, y - 14 - Math.round(this.z));
      if (this.sayT > 0 && this.say) {
        const w = SD.Font.measure(this.say) + 4;
        const by = y - 24 - Math.round(this.z);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(x - w / 2, by - 1, w, 7);
        ctx.fillRect(x - 1, by + 6, 2, 2);
        SD.Font.draw(ctx, this.say, x, by, '#201028', { align: 'center' });
      }
    }
  }

  // ================================================================ DOG
  const BREEDS = { runner: ['brown', 'black', 'spotty'], digger: ['brown'], helper: ['golden'], thief: ['spotty', 'black'] };
  class Dog {
    constructor(game, type, y) {
      this.type = type;
      this.breed = U.choice(BREEDS[type]);
      const fromLeft = U.chance(0.5);
      this.x = fromLeft ? -16 : SD.W + 16;
      this.y = y !== undefined ? y : U.rand(Math.max(game.tide.L + 20, 100), 265);
      this.vx = fromLeft ? 1 : -1;
      this.vy = 0;
      this.speed = { runner: 150, digger: 85, helper: 100, thief: 110 }[type];
      this.state = 'go';
      this.t = 0;
      this.life = type === 'helper' ? 20 : 30;
      this.trampled = new Set();
      this.digT = 0;
      this.carrying = false;
      this.carryT = 0;
      this.goal = null;
      this.barkT = U.rand(0.5, 2);
      // Yuka steering for the dogs that chase things: the helper pursues
      // crabs, the thief pursues the player and then evades them with the bucket
      if (AI.ok && (type === 'helper' || type === 'thief')) {
        this.agent = AI.vehicle(this, {
          maxSpeed: this.speed,
          mass: 0.3,
          behaviors: [
            ['evade', AI.Evade(70, 1), 1.6],
            ['pursuit', AI.Pursuit(1)],
            ['arrive', AI.Arrive(0.5)],
            ['wander', AI.Wander(8, 20, 40), 0.4],
          ],
        });
        this.agent.velocity.set(this.vx * this.speed * 0.5, 0, 0);
      }
    }
    // steer with the named behaviours active; vx stays a facing sign (+1 / -1)
    steer(dt, game, sp, active) {
      const a = this.agent;
      a.maxSpeed = sp;
      for (const k in a.b) a.b[k].active = active.includes(k);
      const face = this.vx;
      AI.step(this, dt);
      this.vx = Math.abs(a.velocity.x) > 3 ? Math.sign(a.velocity.x) : face;
      this.vy = 0;
      // stay on the dry beach (once it has run in from the edge of the screen)
      if (this.x > 8 && this.x < SD.W - 8) this.entered = true;
      const yMin = Math.max(game.tide.L + 10, 40);
      if (this.entered && this.x < 8 || this.x > SD.W - 8 || this.y < yMin || this.y > 282) {
        this.x = U.clamp(this.x, 8, SD.W - 8);
        this.y = U.clamp(this.y, yMin, 282);
        a.position.set(this.x, 0, this.y);
      }
    }
    update(dt, game) {
      this.t += dt;
      this.life -= dt;
      this.barkT -= dt;
      if (this.barkT <= 0) { SD.Audio.play('bark'); this.barkT = U.rand(2, 5); }
      const p = game.player;
      if (this.state === 'flee') {
        this.runTo(this.x < 240 ? -40 : SD.W + 40, this.y, 175, dt);
        if (this.x < -30 || this.x > SD.W + 30) this.dead = true;
        return;
      }
      if (this.life <= 0 && this.state !== 'flee') {
        if (this.carrying) this.dropBucket(game);
        this.state = 'flee';
        return;
      }
      switch (this.type) {
        case 'runner': {
          this.x += this.vx * this.speed * dt;
          this.y += Math.sin(this.t * 3) * 10 * dt;
          this.trample(game);
          if (this.x < -30 || this.x > SD.W + 30) this.dead = true;
          break;
        }
        case 'digger': {
          if (!this.goal) {
            const built = game.castle.slots.filter((s) => s.level > 0 && s.type !== 'moat' && s.type !== 'keep' && s.ring !== 'court');
            const s = built.length ? U.choice(built) : null;
            this.goal = s ? { x: s.cx + U.rand(-4, 4), y: s.py + s.ph + 5, slot: s } : { x: U.rand(60, 420), y: U.rand(140, 260) };
          }
          if (this.state === 'go') {
            if (this.runTo(this.goal.x, this.goal.y, this.speed, dt) < 3) { this.state = 'dig'; this.digT = 3; }
          } else if (this.state === 'dig') {
            this.digT -= dt;
            if (U.chance(dt * 25)) game.fx.spawn(this.x - this.vx * 6, this.y, { z: 3, vx: -this.vx * U.rand(20, 60), vy: U.rand(-10, 10), vz: U.rand(30, 70), life: 0.6, color: U.choice(['#f8d878', '#d8b060']) });
            if (U.chance(dt * 2)) SD.Audio.play('dig');
            if (this.digT <= 0) {
              game.world.addHole(this.x, this.y);
              const s = this.goal.slot;
              if (s && s.level > 0 && U.dist(s.cx, s.cy, this.x, this.y) < 20) {
                game.castle.damage(s, 10, game, 'dog');
                game.fx.text(s.cx, s.py - 10, 'UNDERMINED!', '#ff9060');
              }
              this.state = 'flee';
            }
          }
          break;
        }
        case 'helper': {
          let tg = null, bd = 1e9;
          for (const c of game.crabs) {
            if (c.dead || c.dying || c.underground) continue;
            const d = U.dist(c.x, c.y, this.x, this.y);
            if (d < bd) { bd = d; tg = c; }
          }
          if (tg) {
            if (this.agent && bd > 12) {
              this.agent.b.pursuit.evader = AI.proxy(tg);
              this.steer(dt, game, this.speed, ['pursuit']);
            } else this.runTo(tg.x, tg.y, this.speed, dt);
            if (bd < 9) {
              tg.hit(tg.type === 'giant' ? 1 : 99, game, this.x, this.y, 'dog');
              if (tg.dying) game.fx.text(this.x, this.y - 18, 'GOOD DOG!', '#ffe060');
              SD.Audio.play('bark');
              this.barkT = 1;
            }
          } else {
            if (U.dist(p.x, p.y, this.x, this.y) > 26) this.runTo(p.x + 14, p.y, this.speed * 0.8, dt);
          }
          break;
        }
        case 'thief': {
          if (this.carrying) {
            this.carryT -= dt;
            this.goalT = (this.goalT || 0) - dt;
            let arrived;
            if (this.agent && this.goal) {
              // head for the hiding spot, but swerve away when the player closes in
              this.agent.b.evade.pursuer = AI.proxy(p);
              AI.target(this.agent.b.arrive, this.goal.x, this.goal.y);
              this.steer(dt, game, this.speed * 0.85, ['evade', 'arrive', 'wander']);
              arrived = U.dist(this.goal.x, this.goal.y, this.x, this.y) < 6 || this.goalT <= 0;
            } else arrived = !this.goal || this.runTo(this.goal.x, this.goal.y, this.speed * 0.85, dt) < 4;
            if (arrived) {
              this.goalT = 2.5;
              // run somewhere away from the player
              let best = null, bd = -1;
              for (let i = 0; i < 6; i++) {
                const g = { x: U.rand(20, 460), y: U.rand(Math.max(game.tide.L + 16, 90), 280) };
                const d = U.dist(g.x, g.y, p.x, p.y);
                if (d > bd) { bd = d; best = g; }
              }
              this.goal = best;
            }
            this.graceT -= dt;
            if (this.graceT <= 0 && U.dist(p.x, p.y, this.x, this.y) < 10) this.giveBack(game);
            else if (this.carryT <= 0) { this.dropBucket(game); this.state = 'flee'; }
          } else if (p.hasBucket) {
            if (this.agent && U.dist(p.x, p.y, this.x, this.y) > 12) {
              // cut the player off rather than trail behind them
              this.agent.b.pursuit.evader = AI.proxy(p);
              this.steer(dt, game, this.speed, ['pursuit']);
            } else this.runTo(p.x, p.y, this.speed, dt);
            if (U.dist(p.x, p.y, this.x, this.y) < 9) {
              p.hasBucket = false;
              if (p.inv.water > 0) game.fx.water(p.x, p.y, 10);
              p.inv.water = 0;
              this.carrying = true;
              this.carryT = 14;
              this.graceT = 0.9;
              this.goal = null;
              game.fx.text(p.x, p.y - 28, 'BUCKET STOLEN!', '#ff6060', { life: 1.6 });
              SD.Audio.play('bark');
            }
          } else {
            this.type = 'runner';
          }
          break;
        }
      }
    }
    runTo(tx, ty, sp, dt) {
      const dx = tx - this.x, dy = ty - this.y;
      const d = Math.hypot(dx, dy);
      if (d > 0.5) {
        const k = Math.min(d, sp * dt) / d;
        this.x += dx * k;
        this.y += dy * k;
        if (Math.abs(dx) > 0.5) this.vx = dx > 0 ? 1 : -1;
      }
      return d;
    }
    trample(game) {
      const s = game.castle.slotAtPx(this.x, this.y);
      if (s && s.level > 0 && (game.castle.isSolid(s, true) || s.type === 'deco') && !this.trampled.has(s.id)) {
        this.trampled.add(s.id);
        game.castle.damage(s, 8, game, 'dog');
        game.fx.debris(s.cx, s.cy, 6);
        game.fx.text(s.cx, s.py - 8, 'TRAMPLE!', '#ff9060', { life: 0.7 });
      }
    }
    dropBucket(game) {
      if (!this.carrying) return;
      this.carrying = false;
      game.pickups.push(new SD.Pickup(this.x, this.y, 'bucket'));
      game.fx.text(this.x, this.y - 16, 'BUCKET DROPPED!', '#80ff90');
    }
    giveBack(game) {
      this.carrying = false;
      game.player.hasBucket = true;
      game.fx.text(this.x, this.y - 16, 'GOT MY BUCKET!', '#80ff90');
      SD.Audio.play('pickup');
      this.state = 'flee';
      game.onEnemyDefeated(this, 60, this.x, this.y - 24);
    }
    shoo(game) {
      if (this.type === 'helper' || this.state === 'flee') return;
      if (this.carrying) { this.giveBack(game); return; }
      this.state = 'flee';
      SD.Audio.play('bark');
      game.fx.text(this.x, this.y - 16, 'YIP!', '#ffffff');
      game.onEnemyDefeated(this, 30, this.x, this.y - 24);
    }
    draw(ctx, sprites) {
      const set = sprites.dog[this.breed];
      const f = this.state === 'dig' ? Math.floor(this.t * 10) % 2 : Math.floor(this.t * 12) % 2;
      const img = (this.vx >= 0 ? set.right : set.left)[f];
      const x = Math.round(this.x), y = Math.round(this.y);
      E(ctx, x, y, 7, 2, 'rgba(80,50,20,0.35)');
      ctx.drawImage(img, x - 8, y - 10);
      if (this.carrying) ctx.drawImage(sprites.icon.bucket, x + (this.vx >= 0 ? 6 : -14), y - 10);
      if (this.type === 'helper' && Math.floor(this.t * 3) % 3 === 0) {
        ctx.fillStyle = '#ff6080';
        ctx.fillRect(x - 2, y - 15, 1, 1); ctx.fillRect(x, y - 15, 1, 1); ctx.fillRect(x - 2, y - 14, 3, 1); ctx.fillRect(x - 1, y - 13, 1, 1);
      }
    }
  }

  // ================================================================ PELICAN
  // A big, slow bird that takes two bonks. It scoops up half your water, a
  // whole pickup or a castle decoration, and turrets and the scarecrow
  // don't scare it. It flies off slowly with its loot, so you can chase it.
  class Pelican {
    constructor(game) {
      const fromLeft = U.chance(0.5);
      this.x = fromLeft ? -20 : SD.W + 20;
      this.y = U.rand(Math.max(70, game.tide.L + 20), 220);
      this.z = 42;
      this.dir = fromLeft ? 1 : -1;
      this.vx = this.dir * 40;
      this.vy = 0;
      this.hp = 2;
      this.state = 'cruise';
      this.t = Math.random() * 3;
      this.loot = null;
      this.target = null;
      this.flash = 0;
      this.lookT = 1.5;
      SD.Audio.play('squawk');
      if (AI.ok) {
        this.agent = AI.vehicle(this, {
          maxSpeed: 40, maxForce: 120, mass: 0.9,
          behaviors: [['pursuit', AI.Pursuit(0.7)], ['seek', AI.Seek()], ['wander', AI.Wander(8, 20, 20), 0.5]],
        });
        this.agent.velocity.set(this.vx, 0, 0);
      }
    }
    steer(dt, sp, mode, tx, ty, evader) {
      const a = this.agent;
      if (!a) {
        const dx = tx - this.x, dy = ty - this.y, d = Math.max(1, Math.hypot(dx, dy));
        this.vx = (dx / d) * sp;
        this.vy = (dy / d) * sp;
        this.x += this.vx * dt;
        this.y += this.vy * dt;
        return;
      }
      a.maxSpeed = sp;
      a.b.pursuit.active = mode === 'pursuit';
      a.b.seek.active = mode !== 'pursuit';
      a.b.wander.active = mode === 'cruise';
      if (mode === 'pursuit') a.b.pursuit.evader = evader;
      else AI.target(a.b.seek, tx, ty);
      a.neighbors.length = 0;
      AI.step(this, dt);
    }
    pickTarget(game) {
      const p = game.player;
      if (p.hasBucket && p.inv.water >= 3 && U.dist(p.x, p.y, this.x, this.y) < 170) return p;
      let best = null, bd = 160;
      for (const pk of game.pickups) {
        if (pk.dead || pk.kind === 'bucket') continue;
        const d = U.dist(pk.x, pk.y, this.x, this.y);
        if (d < bd) { bd = d; best = pk; }
      }
      if (best) return best;
      bd = 200;
      for (const s of game.castle.slots) {
        if (s.type !== 'deco' || s.level <= 0) continue;
        const d = U.dist(s.cx, s.cy, this.x, this.y);
        if (d < bd) { bd = d; best = s; }
      }
      return best;
    }
    valid(tg, game) {
      if (!tg) return false;
      if (tg === game.player) return tg.hasBucket && tg.inv.water > 0;
      if (tg.def) return tg.level > 0;
      return !tg.dead;
    }
    update(dt, game) {
      this.t += dt;
      if (this.flash > 0) this.flash -= dt;
      const p = game.player;
      switch (this.state) {
        case 'cruise': {
          this.steer(dt, 40, 'cruise', this.x + this.dir * 80, U.clamp(this.y, game.tide.L + 30, 230));
          this.z = U.approach(this.z, 42, 20 * dt);
          this.lookT -= dt;
          if (this.lookT <= 0) {
            this.lookT = 0.8;
            const tg = this.pickTarget(game);
            if (tg) { this.target = tg; this.state = 'dive'; SD.Audio.play('squawk'); }
          }
          if (this.x < -40 || this.x > SD.W + 40) this.dead = true;
          break;
        }
        case 'dive': {
          const tg = this.target;
          if (!this.valid(tg, game)) { this.state = 'cruise'; this.lookT = 1; break; }
          const tx = tg.def ? tg.cx : tg.x, ty = tg.def ? tg.cy : tg.y;
          const d = U.dist(tx, ty - 4, this.x, this.y);
          if (tg === p && d > 16) this.steer(dt, 60, 'pursuit', tx, ty - 4, AI.ok ? AI.proxy(p) : null);
          else this.steer(dt, 60, 'seek', tx, ty - 4);
          this.z = U.approach(this.z, 10, 26 * dt);
          if (d < 10 && this.z < 16) this.scoop(game, tg);
          break;
        }
        case 'flee': {
          // laden and slow (catch it!), or empty-billed and fast
          const sp = this.loot ? 30 : 100;
          this.steer(dt, sp, 'seek', this.dir > 0 ? SD.W + 80 : -80, this.y - 10);
          this.z = Math.min(55, this.z + (this.loot ? 5 : 30) * dt);
          if (this.x < -40 || this.x > SD.W + 40) this.dead = true;
          break;
        }
      }
    }
    scoop(game, tg) {
      const p = game.player;
      if (tg === p) {
        const amt = Math.ceil(p.inv.water / 2);
        p.inv.water -= amt;
        this.loot = { kind: 'water', amount: amt };
        game.fx.water(p.x, p.y - 4, 10);
        game.fx.text(p.x, p.y - 28, '-' + amt + ' WATER!', '#ff6060');
      } else if (tg.def) {
        this.loot = { kind: 'shells', amount: 1 };
        game.fx.text(tg.cx, tg.py - 10, 'DECOR SCOOPED!', '#ff6060');
        game.castle.damage(tg, 999, game, 'pelican', true);
      } else {
        tg.dead = true;
        this.loot = { kind: tg.kind, amount: tg.amount };
      }
      SD.Audio.play('steal');
      SD.Audio.play('squawk');
      this.state = 'flee';
      this.dir = this.x < 240 ? -1 : 1;
      this.target = null;
    }
    hit(game) {
      if (this.state === 'flee' && !this.loot) return;
      this.hp--;
      this.flash = 0.15;
      SD.Audio.play('squawk');
      for (let i = 0; i < 6; i++)
        game.fx.spawn(this.x, this.y, { z: this.z, vx: U.rand(-30, 30), vy: U.rand(-10, 10), vz: U.rand(-5, 20), g: 25, life: 1.2, color: '#ffffff', kind: 'feather' });
      if (this.loot) {
        const pk = new SD.Pickup(this.x, this.y, this.loot.kind, this.loot.amount);
        pk.z = this.z;
        pk.safeT = 3;
        game.pickups.push(pk);
        game.fx.text(this.x, this.y - this.z - 8, 'DROPPED IT!', '#80ff90');
        this.loot = null;
      }
      if (this.hp <= 0) {
        game.onEnemyDefeated(this, 120, this.x, this.y - this.z - 6);
        this.state = 'flee';
        this.dir = this.x < 240 ? -1 : 1;
      } else if (this.state !== 'flee') {
        // knocked off its dive: it circles back for another go
        this.state = 'cruise';
        this.z += 12;
        this.lookT = 2;
        game.fx.text(this.x, this.y - this.z - 8, 'BONK!', '#ffffff', { life: 0.6 });
      }
    }
    draw(ctx, sprites) {
      const x = Math.round(this.x), y = Math.round(this.y - this.z);
      E(ctx, this.x, this.y, 9, 2.5, 'rgba(60,40,20,0.25)');
      const dir = this.vx >= 0 ? 1 : -1;
      const flap = Math.sin(this.t * (this.state === 'flee' && !this.loot ? 16 : 7));
      const len = Math.round(5 + Math.abs(flap) * 7);
      const white = this.flash > 0 ? '#ffd0d0' : '#f4f4f4';
      // broad grey-tipped wings
      for (let i = 1; i <= len; i++) {
        const w = Math.max(2, 7 - Math.floor(i / 2));
        ctx.fillStyle = i > len - 2 ? '#404048' : '#c8ccd4';
        ctx.fillRect(x - 3 - (dir > 0 ? 0 : w - 6), y - 2 - i, w, 1);
        ctx.fillRect(x - 3 - (dir > 0 ? 0 : w - 6), y + 2 + i, w, 1);
      }
      // body, head and the long beak with its pouch
      ctx.fillStyle = white;
      ctx.fillRect(x - 7, y - 2, 13, 5);
      ctx.fillRect(x + 5 * dir - (dir > 0 ? 0 : 3), y - 3, 4, 4);
      ctx.fillStyle = '#000';
      ctx.fillRect(x + 7 * dir - (dir > 0 ? 0 : 0), y - 2, 1, 1);
      ctx.fillStyle = '#f0a030';
      ctx.fillRect(x + (dir > 0 ? 9 : -16), y - 1, 8, 1);
      ctx.fillStyle = this.loot ? '#f8c050' : '#e8a040';
      ctx.fillRect(x + (dir > 0 ? 9 : -15), y, 6, this.loot ? 3 : 2);
      if (this.loot) {
        const icon = sprites.icon[this.loot.kind];
        if (icon) ctx.drawImage(icon, x + (dir > 0 ? 9 : -16), y - 1);
      }
    }
  }

  // ================================================================ BEACH BALL
  class Ball {
    constructor(game, x, y, vx, vy) {
      const fromLeft = U.chance(0.5);
      this.x = x !== undefined ? x : (fromLeft ? -6 : SD.W + 6);
      this.y = y !== undefined ? y : U.rand(Math.max(game.tide.L + 30, 120), 260);
      this.vx = vx !== undefined ? vx : (fromLeft ? 1 : -1) * U.rand(60, 90);
      this.vy = vy !== undefined ? vy : U.rand(-15, 15);
      this.z = 6;
      this.vz = 40;
      this.life = 18;
      this.roll = 0;
      this.hitCd = 0;
      this.kicked = 0;
      this.entering = true;
    }
    update(dt, game) {
      this.life -= dt;
      if (this.hitCd > 0) this.hitCd -= dt;
      if (this.kicked > 0) this.kicked -= dt;
      const ox = this.x, oy = this.y;
      this.x += this.vx * dt;
      this.y += this.vy * dt;
      this.roll += Math.hypot(this.vx, this.vy) * dt;
      const fr = 1 - 0.35 * dt;
      this.vx *= fr;
      this.vy *= fr;
      this.vz -= 300 * dt;
      this.z += this.vz * dt;
      if (this.z <= 0) {
        this.z = 0;
        this.vz = Math.abs(this.vz) > 30 ? -this.vz * 0.55 : 0;
      }
      if (this.x > 6 && this.x < SD.W - 6) this.entering = false;
      if (this.life > 0 && !this.entering) {
        if (this.x < 5 || this.x > SD.W - 5) { this.vx = -this.vx; this.x = U.clamp(this.x, 5, SD.W - 5); }
        if (this.y > 286) { this.vy = -Math.abs(this.vy); }
        if (this.y < game.tide.L + 4) { this.vy = Math.abs(this.vy) + 10; }
      } else if (this.life <= 0) {
        if (Math.abs(this.vx) < 50) this.vx = (this.x < 240 ? -1 : 1) * 60;
        if (this.x < -12 || this.x > SD.W + 12) this.dead = true;
      }
      // bump into the castle
      if (this.z < 10 && this.hitCd <= 0) {
        const s = game.castle.slotAtPx(this.x, this.y);
        if (s && game.castle.isSolid(s, true)) {
          const dmg = s.level <= 1 ? 7 : 3;
          game.castle.damage(s, dmg, game, 'ball');
          this.x = ox;
          this.y = oy;
          const sc = game.castle.slotAtPx(ox + this.vx * 0.05, oy);
          if (sc === s) this.vx = -this.vx * 0.7; else this.vy = -this.vy * 0.7;
          if (game.castle.slotAtPx(ox, oy + this.vy * 0.05) === s) this.vy = -this.vy * 0.7;
          this.vz = 60;
          this.hitCd = 0.3;
          SD.Audio.play('boing');
          game.fx.sand(this.x, this.y, 6);
        }
      }
      // kicked balls bowl over crabs
      if (this.kicked > 0) {
        for (const c of game.crabs) {
          if (c.dead || c.dying) continue;
          if (U.dist(c.x, c.y, this.x, this.y) < 5 + c.radius && this.z < 10) c.hit(2, game, this.x, this.y, 'ball');
        }
      }
      // touching the player kicks it
      const p = game.player;
      if (U.dist(p.x, p.y, this.x, this.y) < 8 && this.z < 8 && this.kicked <= 0.4) this.kick(game, p);
    }
    kick(game, p) {
      let dx = p.vx, dy = p.vy;
      if (Math.abs(dx) + Math.abs(dy) < 1) { const f = p.facing(); dx = f[0]; dy = f[1]; }
      const d = Math.hypot(dx, dy) || 1;
      this.vx = (dx / d) * 190;
      this.vy = (dy / d) * 190;
      this.vz = 110;
      this.kicked = 1.4;
      this.life = Math.max(this.life, 4);
      SD.Audio.play('kick');
      game.fx.sand(this.x, this.y, 5);
    }
    draw(ctx) {
      const x = Math.round(this.x), y = Math.round(this.y - this.z - 5);
      E(ctx, this.x, this.y, 5 - Math.min(2, this.z / 10), 2, 'rgba(80,50,20,0.35)');
      const cols = ['#e83838', '#ffffff', '#3070e8', '#ffffff', '#f8d020', '#ffffff'];
      const off = Math.floor(this.roll / 3);
      for (let yy = -5; yy <= 5; yy++) {
        const half = Math.round(Math.sqrt(25 - yy * yy));
        for (let xx = -half; xx < half; xx++) {
          ctx.fillStyle = cols[(Math.floor((xx + 6 + off) / 2) % 6 + 6) % 6];
          ctx.fillRect(x + xx, y + yy, 1, 1);
        }
      }
      ctx.fillStyle = 'rgba(255,255,255,0.8)';
      ctx.fillRect(x - 3, y - 3, 2, 1);
      ctx.fillStyle = 'rgba(0,0,0,0.2)';
      ctx.fillRect(x - 3, y + 3, 6, 1);
    }
  }

  SD.Crab = Crab;
  SD.Gull = Gull;
  SD.Kid = Kid;
  SD.Dog = Dog;
  SD.Ball = Ball;
  SD.Pelican = Pelican;
  SD.CRAB_TYPES = CRAB_TYPES;
})();
