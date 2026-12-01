// ===================================================================
// Player - the little beach builder
// ===================================================================
(function () {
  const SD = window.SD;
  const U = SD.U;

  const BASE_CAP = { sand: 15, water: 10, shells: 9, pebbles: 9, wood: 6 };
  const DIRS = { down: [0, 1], up: [0, -1], left: [-1, 0], right: [1, 0] };

  class Player {
    constructor() { this.reset(); }

    reset() {
      this.x = 240;
      this.y = 262;
      this.dir = 'up';
      this.inv = { sand: 6, water: 2, shells: 0, pebbles: 0, wood: 0 };
      this.hasBucket = true;
      this.magicBucket = false;
      this.boots = false;
      this.walkT = 0;
      this.moving = false;
      this.swingT = 0;
      this.swingCd = 0;
      this.actionT = 0;
      this.actionKind = '';
      this.target = null;
      this.trapType = 'sandTrap';
      this.stepAcc = 0;
      this.fullMsgT = 0;
      this.inWater = false;
      this.vx = 0;
      this.vy = 0;
      this.splashT = 0;
      this.braceSlot = null;
    }

    cap(k) {
      if (k === 'water') return BASE_CAP.water * (this.magicBucket ? 2 : 1);
      return BASE_CAP[k];
    }
    feet() { return { x: this.x - 4, y: this.y - 3, w: 8, h: 4 }; }
    facing() { return DIRS[this.dir]; }

    blocked(x, y, game) {
      const r = { x: x - 4, y: y - 3, w: 8, h: 4 };
      if (x < 6 || x > SD.W - 6 || y > 287) return true;
      if (game.world.isBlocked(r.x, r.y, r.w, r.h)) return true;
      if (game.castle.blocksRect(r.x, r.y, r.w, r.h)) return true;
      return false;
    }

    update(dt, game) {
      const input = game.input;
      let dx = 0, dy = 0;
      if (input.isDown('left')) dx -= 1;
      if (input.isDown('right')) dx += 1;
      if (input.isDown('up')) dy -= 1;
      if (input.isDown('down')) dy += 1;
      this.moving = dx !== 0 || dy !== 0;
      if (this.moving) {
        if (dx && dy) { dx *= 0.7071; dy *= 0.7071; }
        if (Math.abs(dx) > Math.abs(dy)) this.dir = dx > 0 ? 'right' : 'left';
        else this.dir = dy > 0 ? 'down' : 'up';
      }
      this.inWater = game.tide.isWater(this.x, this.y);
      let speed = 64;
      if (input.isDown('sprint')) speed *= 1.6;
      if (this.boots) speed *= 1.3;
      if (this.inWater) speed *= 0.65;
      const slot = game.castle.slotAtPx(this.x, this.y);
      if (slot && slot.type === 'moat' && slot.level > 0) speed *= slot.fill > 0.3 ? 0.6 : 0.8;
      if (this.actionT > 0) speed *= 0.4;
      this.vx = dx * speed;
      this.vy = dy * speed;
      const nx = this.x + this.vx * dt, ny = this.y + this.vy * dt;
      const ox = this.x, oy = this.y;
      if (!this.blocked(nx, this.y, game)) this.x = nx;
      if (!this.blocked(this.x, ny, game)) this.y = ny;
      // the rising tide pushes you up the beach
      const top = Math.max(game.tide.L + 4, 22);
      if (this.y < top) this.y = Math.min(top, 287);
      if (this.inWater && game.tide.advancing()) this.y += 14 * dt;
      const moved = Math.hypot(this.x - ox, this.y - oy);
      if (moved > 0) {
        this.walkT += dt * (input.isDown('sprint') ? 1.6 : 1);
        this.stepAcc += moved;
        if (this.stepAcc > 9) {
          this.stepAcc = 0;
          if (!this.inWater) game.world.addFootprint(this.x + (Math.floor(this.walkT * 8) % 2 ? -2 : 1), this.y - 1, this.dir);
          else {
            game.fx.water(this.x, this.y, 3);
            SD.Audio.play('splash');
          }
        }
      }
      if (this.swingT > 0) this.swingT -= dt;
      if (this.swingCd > 0) this.swingCd -= dt;
      if (this.fullMsgT > 0) this.fullMsgT -= dt;

      this.target = this.findTarget(game);

      // ---- SPACE: context-sensitive action
      const pressed = input.wasPressed('action');
      const held = input.isDown('action');
      if (pressed && game.threatNear(this.x, this.y - 4, 24)) {
        this.swing(game);
        this.actionT = 0;
        this.actionKind = '';
      } else if (held) {
        const act = this.contextAction(game);
        if (act) {
          if (act.kind !== this.actionKind) { this.actionKind = act.kind; this.actionT = 0; }
          this.actionDur = act.dur;
          this.actionT += dt;
          if (this.actionT >= act.dur) {
            this.actionT = 0;
            act.run();
          }
        } else {
          this.actionKind = '';
          this.actionT = 0;
          if (pressed) this.swing(game);
        }
      } else {
        this.actionKind = '';
        this.actionT = 0;
      }

      this.braceSlot = this.actionKind === 'brace' && held ? this.target : null;

      // ---- E: build / upgrade / interact
      if (input.wasPressed('build')) {
        if (this.target) game.castle.interact(this.target, game);
        else game.placeTrap();
      }
      // ---- Q: choose trap type
      if (input.wasPressed('trap')) {
        if (game.stage < 3) {
          game.fx.text(this.x, this.y - 26, 'TRAPS UNLOCK AT STAGE 3', '#ff9060');
          SD.Audio.play('error');
        } else {
          this.trapType = this.trapType === 'sandTrap' ? 'shellMine' : 'sandTrap';
          game.fx.text(this.x, this.y - 26, SD.TRAPS[this.trapType].name + ' SELECTED', '#ffe080');
          SD.Audio.play('menu');
        }
      }
    }

    full(k, game) {
      if (this.inv[k] >= this.cap(k)) {
        if (this.fullMsgT <= 0) {
          game.fx.text(this.x, this.y - 26, k.toUpperCase() + ' FULL!', '#ffb060');
          this.fullMsgT = 1.2;
        }
        return true;
      }
      return false;
    }

    // a braced structure (and its direct neighbours) takes half wave damage
    braces(s) {
      const b = this.braceSlot;
      if (!b || b.level <= 0) return false;
      return s === b || (s.type !== 'keep' && b.type !== 'keep' && Math.abs(s.c - b.c) + Math.abs(s.r - b.r) === 1);
    }

    contextAction(game) {
      const t = this.target;
      // brace against an incoming wave
      if (t && t.level > 0 && t.type !== 'moat' && t.type !== 'deco' && game.tide.waveThreat(t)) {
        return { kind: 'brace', dur: 99, run: () => {} };
      }
      // repair a damaged structure
      if (t && t.level > 0 && t.type !== 'moat' && t.hp < t.maxHp) {
        if (this.inv.sand <= 0) {
          if (this.fullMsgT <= 0) { game.fx.text(this.x, this.y - 26, 'NEED SAND TO REPAIR', '#ff6060'); this.fullMsgT = 1.2; }
          return null;
        }
        return {
          kind: 'repair', dur: 0.28,
          run: () => {
            this.inv.sand--;
            const amt = 10 + (game.powerActive('superSpade') ? 5 : 0);
            game.castle.repair(t, amt, game);
            game.addScore(2);
            game.fx.text(t.cx, t.py - 10, '+REPAIR', '#80ff90', { life: 0.6 });
          },
        };
      }
      // buried treasure
      const tr = game.treasureNear(this.x, this.y);
      if (tr) {
        return {
          kind: 'treasure', dur: 0.2,
          run: () => {
            tr.progress += 0.15;
            game.fx.sand(tr.x, tr.y, 6);
            SD.Audio.play('dig');
            if (tr.progress >= 1) game.openTreasure(tr);
          },
        };
      }
      // scoop sand from a dune
      const dune = game.world.duneAt(this.x, this.y);
      if (dune) {
        if (this.full('sand', game)) return null;
        return {
          kind: 'dig', dur: game.powerActive('superSpade') ? 0.13 : 0.4,
          run: () => {
            dune.amount = Math.max(0, dune.amount - 1);
            this.inv.sand++;
            game.fx.sand(this.x + this.facing()[0] * 8, this.y - 2, 8);
            SD.Audio.play('dig');
            game.fx.text(this.x, this.y - 22, '+1 SAND', '#f8d878', { life: 0.7 });
            game.addScore(1);
          },
        };
      }
      // fill the bucket at the shoreline or a tide pool
      const pool = game.world.poolAt(this.x, this.y);
      if (pool || game.tide.isWater(this.x, this.y - 6) || this.y < game.tide.L + 12) {
        if (!this.hasBucket) {
          if (this.fullMsgT <= 0) { game.fx.text(this.x, this.y - 26, 'A DOG HAS YOUR BUCKET!', '#ff6060'); this.fullMsgT = 1.5; }
          return null;
        }
        if (this.full('water', game)) return null;
        return {
          kind: 'fill', dur: 0.25,
          run: () => {
            this.inv.water++;
            game.fx.water(this.x, this.y - 2, 6);
            SD.Audio.play('fill');
            game.fx.text(this.x, this.y - 22, '+1 WATER', '#80c8ff', { life: 0.7 });
            game.addScore(1);
          },
        };
      }
      return null;
    }

    swing(game) {
      if (this.swingCd > 0) return;
      this.swingT = 0.22;
      this.swingCd = 0.3;
      SD.Audio.play('swing');
      const [fx, fy] = this.facing();
      game.playerSwing(this.x + fx * 11, this.y - 4 + fy * 9, 14);
    }

    findTarget(game) {
      const [fx, fy] = this.facing();
      const px = this.x + fx * 11, py = this.y - 3 + fy * 11;
      const ok = (s) => s.level > 0 || s.unlock <= game.stage;
      let best = null, bd = 1e9;
      for (const s of game.castle.slots) {
        if (!ok(s)) continue;
        const r = s.rect;
        const d = U.distToRect(px, py, r);
        if (d < 4 && d < bd) {
          // prefer the slot whose centre is closest to the probe
          const dc = d * 10 + U.dist(px, py, s.cx, s.cy) * 0.1;
          if (dc < bd) { bd = dc; best = s; }
        }
      }
      if (best) return best;
      for (const s of game.castle.slots) {
        if (!ok(s)) continue;
        const d = U.distToRect(this.x, this.y - 2, s.rect);
        if (d < 10 && d < bd) { bd = d; best = s; }
      }
      return best;
    }

    draw(ctx, sprites, time) {
      const x = Math.round(this.x), y = Math.round(this.y);
      SD.World.prototype.ellipse(ctx, x, y, 5, 2, 'rgba(80,50,20,0.35)');
      let frame = 0;
      if (this.moving) frame = [0, 1, 0, 2][Math.floor(this.walkT * 9) % 4];
      let bob = this.moving && frame !== 0 ? -1 : 0;
      if (this.actionT > 0) bob = Math.floor(time * 12) % 2 ? 1 : 0;
      const jit = this.actionKind === 'brace' ? (Math.floor(time * 30) % 2 ? 1 : -1) : 0;
      const img = sprites.player[this.dir][frame];
      if (this.inWater) {
        // only the upper body shows while wading
        ctx.drawImage(img, 0, 0, 12, 13, x - 6, y - 16 + bob + 3, 12, 13);
        const r = 5 + Math.floor(time * 4) % 3;
        ctx.fillStyle = 'rgba(255,255,255,0.8)';
        ctx.fillRect(x - r, y - 1, r * 2, 1);
      } else {
        ctx.drawImage(img, x - 6 + jit, y - 16 + bob);
        if (jit) {
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(x - 9, y - 12, 2, 1);
          ctx.fillRect(x + 8, y - 12, 2, 1);
          ctx.fillRect(x - 10, y - 9, 2, 1);
          ctx.fillRect(x + 9, y - 9, 2, 1);
        }
      }
      if (!this.hasBucket) {
        // no bucket! show an empty hand with a sad little sweat drop
        ctx.fillStyle = '#80c0ff';
        ctx.fillRect(x + 5, y - 19 + (Math.floor(time * 3) % 2), 1, 2);
      }
      // spade swing arc
      if (this.swingT > 0) {
        const [fx, fy] = this.facing();
        const k = 1 - this.swingT / 0.22;
        const base = Math.atan2(fy, fx);
        ctx.fillStyle = '#ffffff';
        for (let i = 0; i < 6; i++) {
          const a = base - 1.1 + k * 2.2 - i * 0.18;
          const rr = 10;
          ctx.globalAlpha = 1 - i * 0.15;
          ctx.fillRect(Math.round(x + Math.cos(a) * rr), Math.round(y - 6 + Math.sin(a) * rr * 0.8), 2, 2);
        }
        ctx.globalAlpha = 1;
        ctx.fillStyle = '#d8e0e8';
        const a = base - 1.1 + k * 2.2;
        ctx.fillRect(Math.round(x + Math.cos(a) * 9) - 1, Math.round(y - 6 + Math.sin(a) * 7) - 1, 3, 3);
      }
    }

    drawUI(ctx, game) {
      if (this.braceSlot) {
        const b = this.braceSlot, t = game.time;
        ctx.fillStyle = Math.floor(t * 10) % 2 ? '#80ffb0' : '#ffffff';
        const h = b.def.h[b.level] || 0;
        ctx.fillRect(b.px, b.py - h - 2, b.pw, 1);
        ctx.fillRect(b.px, b.py + b.ph - 1, b.pw, 1);
        ctx.fillRect(b.px, b.py - h - 2, 1, b.ph + h + 2);
        ctx.fillRect(b.px + b.pw - 1, b.py - h - 2, 1, b.ph + h + 2);
        SD.Font.draw(ctx, 'BRACE!', this.x, this.y - 28, '#80ffb0', { align: 'center', outline: '#201028' });
        return;
      }
      // action progress bar
      if (this.actionT > 0 && this.actionKind) {
        const k = Math.min(1, this.actionT / (this.actionDur || 1));
        const x = Math.round(this.x - 7), y = Math.round(this.y - 22);
        ctx.fillStyle = '#201028';
        ctx.fillRect(x - 1, y - 1, 16, 4);
        ctx.fillStyle = { dig: '#f8d060', fill: '#50b0ff', repair: '#60e070', treasure: '#ffb020' }[this.actionKind] || '#fff';
        ctx.fillRect(x, y, Math.round(14 * k), 2);
      }
    }
  }

  SD.Player = Player;
})();
