// ===================================================================
// Defences - water cannon shots, sand traps, shell mines, gull drops
// ===================================================================
(function () {
  const SD = window.SD;
  const U = SD.U;

  SD.TRAPS = {
    sandTrap: { name: 'SAND TRAP', cost: { sand: 2, wood: 1 } },
    shellMine: { name: 'SHELL MINE', cost: { shells: 2, sand: 1 } },
  };

  class WaterShot {
    constructor(x, y, target, game) {
      this.x0 = x;
      this.y0 = y + 10; // ground y under the muzzle
      this.z0 = 12;
      // lead the target a little
      const lead = 0.25;
      this.tx = target.x + (target.vx || 0) * lead;
      this.ty = target.y + (target.vy || 0) * lead;
      const d = U.dist(this.x0, this.y0, this.tx, this.ty);
      this.dur = U.clamp(d / 170, 0.18, 0.6);
      this.t = 0;
      this.x = this.x0;
      this.y = this.y0;
      this.z = this.z0;
      this.target = target;
    }
    update(dt, game) {
      this.t += dt;
      const k = Math.min(1, this.t / this.dur);
      this.x = U.lerp(this.x0, this.tx, k);
      this.y = U.lerp(this.y0, this.ty, k);
      this.z = U.lerp(this.z0, 0, k) + Math.sin(k * Math.PI) * 14;
      if (U.chance(0.5)) game.fx.spawn(this.x, this.y, { z: this.z, vz: 0, g: 60, life: 0.25, color: '#a8e8ff' });
      if (k >= 1) {
        this.dead = true;
        game.fx.water(this.x, this.y, 8);
        SD.Audio.play('splash');
        for (const c of game.crabs) if (!c.dead && !c.dying && U.dist(c.x, c.y, this.x, this.y) < 9 + c.radius) c.hit(1, game, this.x, this.y, 'cannon');
        for (const g of game.gulls) if (!g.dead && U.dist(g.x, g.y, this.x, this.y) < 14) g.scare(game, true);
        for (const pe of game.pelicans) if (!pe.dead && pe.z < 48 && U.dist(pe.x, pe.y, this.x, this.y) < 16) pe.hit(game);
      }
    }
    draw(ctx) {
      const x = Math.round(this.x), y = Math.round(this.y - this.z);
      ctx.fillStyle = '#2878d8';
      ctx.fillRect(x - 2, y - 1, 4, 3);
      ctx.fillStyle = '#c8f0ff';
      ctx.fillRect(x - 1, y - 1, 2, 1);
    }
  }

  class SandTrap {
    constructor(x, y) {
      this.x = x;
      this.y = y;
      this.uses = 3;
      this.t = 0;
      this.anim = 1;
      this.kind = 'sandTrap';
    }
    update(dt, game) {
      this.t += dt;
      if (this.anim > 0) this.anim -= dt * 3;
      if (game.tide.advancing() && game.tide.isWater(this.x, this.y)) {
        this.dead = true;
        game.fx.water(this.x, this.y, 8);
        game.fx.text(this.x, this.y - 8, 'TRAP WASHED AWAY', '#80d0ff');
        return;
      }
      for (const c of game.crabs) {
        if (c.dead || c.dying || c.trapped > 0) continue;
        if (U.dist(c.x, c.y, this.x, this.y) < 7 + c.radius * 0.3) {
          if (c.type === 'giant') {
            this.dead = true;
            game.fx.sand(this.x, this.y, 12);
            game.fx.text(this.x, this.y - 10, 'TOO BIG!', '#ff9060');
            return;
          }
          if (c.underground) { c.surface(game, true); c.surfaceT = 0; } // the pit catches burrowers too
          c.trapped = 4;
          c.x = this.x;
          c.y = this.y;
          this.uses--;
          this.anim = 0.6;
          SD.Audio.play('trap');
          game.fx.sand(this.x, this.y, 10);
          game.fx.text(this.x, this.y - 10, 'TRAPPED!', '#ffe060');
          if (this.uses <= 0) { this.dead = true; break; }
        }
      }
    }
    drawGround(ctx) {
      const x = Math.round(this.x), y = Math.round(this.y);
      const E = SD.World.prototype.ellipse;
      E(ctx, x, y, 7, 4, '#c8a060');
      E(ctx, x, y + 1, 6, 3, '#8a6430');
      E(ctx, x, y + 1, 4, 2, '#5a3a18');
      // twig camouflage
      ctx.fillStyle = '#8a5828';
      ctx.fillRect(x - 5, y - 1, 4, 1);
      ctx.fillRect(x + 1, y + 1, 5, 1);
      ctx.fillStyle = '#f0d088';
      for (let i = 0; i < this.uses; i++) ctx.fillRect(x - 3 + i * 3, y - 4, 2, 1);
    }
  }

  class ShellMine {
    constructor(x, y) {
      this.x = x;
      this.y = y;
      this.t = Math.random() * 5;
      this.kind = 'shellMine';
      this.armed = 0.8;
      this.boomT = -1;
    }
    update(dt, game) {
      this.t += dt;
      if (this.boomT >= 0) {
        this.boomT += dt;
        if (this.boomT > 0.45) this.dead = true;
        return;
      }
      if (this.armed > 0) { this.armed -= dt; return; }
      let trigger = false;
      for (const c of game.crabs) if (!c.dead && !c.dying && U.dist(c.x, c.y, this.x, this.y) < 11 + c.radius) trigger = true;
      for (const k of game.kids) if (!k.dead && k.state !== 'flee' && U.dist(k.x, k.y, this.x, this.y) < 9) trigger = true;
      for (const d of game.dogs) if (!d.dead && d.type !== 'helper' && U.dist(d.x, d.y, this.x, this.y) < 10) trigger = true;
      if (trigger) this.explode(game);
    }
    explode(game) {
      this.boomT = 0;
      SD.Audio.play('boom');
      game.fx.shake(3, 0.3);
      game.fx.sand(this.x, this.y, 30, 140);
      game.fx.burst(this.x, this.y, 10, { colors: ['#ffb0c0', '#ffffff', '#e07090'], up: 120 });
      for (const c of game.crabs) if (!c.dead && !c.dying && U.dist(c.x, c.y, this.x, this.y) < 28 + c.radius) c.hit(c.type === 'giant' ? 3 : 2, game, this.x, this.y, 'mine');
      for (const k of game.kids) if (!k.dead && U.dist(k.x, k.y, this.x, this.y) < 30) k.scare(game);
      for (const d of game.dogs) if (!d.dead && U.dist(d.x, d.y, this.x, this.y) < 30) d.shoo(game);
    }
    drawGround(ctx, sprites) {
      const x = Math.round(this.x), y = Math.round(this.y);
      if (this.boomT >= 0) {
        const r = 4 + this.boomT * 60;
        ctx.globalAlpha = Math.max(0, 1 - this.boomT * 2.2);
        ctx.fillStyle = '#fff0c0';
        for (let a = 0; a < Math.PI * 2; a += 0.15) ctx.fillRect(Math.round(x + Math.cos(a) * r), Math.round(y + Math.sin(a) * r * 0.6), 2, 2);
        ctx.globalAlpha = 1;
        return;
      }
      ctx.drawImage(sprites.icon.shells, x - 4, y - 6);
      if (this.armed <= 0 && Math.floor(this.t * 2) % 4 === 0) {
        ctx.fillStyle = '#ff3030';
        ctx.fillRect(x, y - 3, 1, 1);
      }
    }
  }

  // seagull "surprise" falling from above
  class Dropping {
    constructor(x, y, z, slot) {
      this.x = x;
      this.y = y;
      this.z = z;
      this.vz = 0;
      this.slot = slot;
    }
    update(dt, game) {
      this.vz -= 240 * dt;
      this.z += this.vz * dt;
      if (this.z <= (this.slot ? this.slot.def.h[this.slot.level] || 0 : 0)) {
        this.dead = true;
        SD.Audio.play('splat');
        game.fx.burst(this.x, this.y, 5, { colors: ['#ffffff', '#e0e0d0'], up: 30, z: this.z });
        if (this.slot && this.slot.level > 0) {
          if (this.slot.splats.length < 6) this.slot.splats.push([U.randi(2, this.slot.pw - 4), U.randi(1, 8)]);
          game.castle.damage(this.slot, 3, game, 'gull');
          game.fx.text(this.x, this.y - 20, 'SPLAT!', '#ffffff');
        } else if (game.player && U.dist(game.player.x, game.player.y, this.x, this.y) < 8) {
          game.fx.text(this.x, this.y - 26, 'EWW!', '#ffffff');
        }
      }
    }
    draw(ctx) {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(Math.round(this.x), Math.round(this.y - this.z), 2, 3);
    }
  }

  SD.WaterShot = WaterShot;
  SD.SandTrap = SandTrap;
  SD.ShellMine = ShellMine;
  SD.Dropping = Dropping;
})();
