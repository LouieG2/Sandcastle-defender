// ===================================================================
// Resource pickups, power-ups and buried treasure
// ===================================================================
(function () {
  const SD = window.SD;
  const U = SD.U;

  SD.POWERS = {
    superSpade: { name: 'SUPER SPADE', desc: 'DIG MUCH FASTER!', dur: 22, color: '#f8a020' },
    magicBucket: { name: 'MAGIC BUCKET', desc: 'CARRY 2X WATER - FOREVER!', dur: 0, color: '#c060f0', perm: true },
    reinforced: { name: 'REINFORCED SAND', desc: 'CASTLE TAKES HALF DAMAGE!', dur: 25, color: '#c08040' },
    tidal: { name: 'TIDAL PROTECTION', desc: 'WAVES CAN\'T HURT THE CASTLE!', dur: 18, color: '#3080f0' },
    repellent: { name: 'CRAB REPELLENT', desc: 'CRABS RUN AWAY!', dur: 18, color: '#40c040' },
    scarecrow: { name: 'SEAGULL SCARECROW', desc: 'NO MORE THIEVING GULLS!', dur: 25, color: '#e0c030' },
    boots: { name: "BUILDER'S BOOTS", desc: 'RUN FASTER - FOREVER!', dur: 0, color: '#e03030', perm: true },
    golden: { name: 'GOLDEN SHELL', desc: 'DOUBLE BUILD POINTS!', dur: 20, color: '#ffd020' },
  };

  class Pickup {
    // kind: shells | pebbles | wood | starfish | bucket | sand | water (sand/water only from loot drops)
    constructor(x, y, kind, amount = 1) {
      this.x = x;
      this.y = y;
      this.kind = kind;
      this.amount = amount;
      this.life = kind === 'bucket' ? 999 : 45;
      this.t = Math.random() * 10;
      this.safeT = 1.5;
      this.z = 0;
      this.vz = 0;
    }
    update(dt, game) {
      this.t += dt;
      this.life -= dt;
      this.safeT -= dt;
      if (this.vz || this.z > 0) {
        this.vz -= 300 * dt;
        this.z += this.vz * dt;
        if (this.z <= 0) { this.z = 0; this.vz = 0; }
      }
      if (this.life <= 0) this.dead = true;
      // washed away by the waves
      if (this.safeT <= 0 && this.kind !== 'bucket' && game.tide.advancing() && game.tide.isWater(this.x, this.y)) {
        this.dead = true;
        game.fx.water(this.x, this.y, 5);
      }
      if (this.kind === 'bucket' && game.tide.isDeep(this.x, this.y)) this.y += 30 * dt;
      // drift in strong wind
      if (Math.abs(game.world.wind) > 40 && this.kind !== 'pebbles' && this.kind !== 'bucket') this.x = U.clamp(this.x + game.world.wind * 0.08 * dt, 6, 474);
    }
    draw(ctx, sprites) {
      if (this.life < 5 && Math.floor(this.t * 8) % 2) return;
      const bob = Math.round(Math.sin(this.t * 3) * 1);
      SD.World.prototype.ellipse(ctx, this.x, this.y + 1, 4, 1.5, 'rgba(90,60,20,0.3)');
      const key = this.kind === 'bucket' ? 'bucket' : this.kind;
      const img = sprites.icon[key];
      if (img) ctx.drawImage(img, Math.round(this.x - 4), Math.round(this.y - 7 - this.z + bob));
      if (Math.floor(this.t * 2) % 6 === 0) {
        ctx.fillStyle = '#fff';
        ctx.fillRect(Math.round(this.x + 3), Math.round(this.y - 8 + bob - this.z), 1, 1);
      }
    }
  }

  class PowerUp {
    constructor(x, y, kind) {
      this.x = x;
      this.y = y;
      this.kind = kind;
      this.life = 15;
      this.t = 0;
    }
    update(dt) {
      this.t += dt;
      this.life -= dt;
      if (this.life <= 0) this.dead = true;
    }
    draw(ctx, sprites) {
      if (this.life < 4 && Math.floor(this.t * 10) % 2) return;
      const def = SD.POWERS[this.kind];
      const y = Math.round(this.y - 10 + Math.sin(this.t * 4) * 2);
      const x = Math.round(this.x);
      SD.World.prototype.ellipse(ctx, x, this.y + 1, 5, 2, 'rgba(90,60,20,0.35)');
      // glowing coin badge
      SD.World.prototype.ellipse(ctx, x, y, 7, 7, '#201028');
      SD.World.prototype.ellipse(ctx, x, y, 6, 6, def.color);
      SD.World.prototype.ellipse(ctx, x - 1, y - 1, 4, 4, '#ffffff');
      SD.World.prototype.ellipse(ctx, x, y, 4.5, 4.5, def.color);
      ctx.drawImage(sprites.power[this.kind], x - 3, y - 3);
      if (Math.floor(this.t * 6) % 3 === 0) {
        ctx.fillStyle = '#fff';
        ctx.fillRect(x + 5, y - 7, 1, 3);
        ctx.fillRect(x + 4, y - 6, 3, 1);
      }
    }
  }

  // an X marks the spot - dig it up with SPACE
  class Treasure {
    constructor(x, y) {
      this.x = x;
      this.y = y;
      this.progress = 0;
      this.t = 0;
      this.life = 40;
      this.opened = false;
      this.openT = 0;
    }
    update(dt) {
      this.t += dt;
      if (this.opened) {
        this.openT += dt;
        if (this.openT > 2.5) this.dead = true;
      } else {
        this.life -= dt;
        if (this.life <= 0) this.dead = true;
      }
    }
    draw(ctx) {
      const x = Math.round(this.x), y = Math.round(this.y);
      if (!this.opened) {
        const pulse = Math.floor(this.t * 4) % 2;
        ctx.fillStyle = pulse ? '#e02020' : '#ff6040';
        for (let i = -4; i <= 4; i++) {
          ctx.fillRect(x + i, y + i * 0.6, 2, 1);
          ctx.fillRect(x + i, y - i * 0.6, 2, 1);
        }
        if (this.progress > 0) {
          SD.World.prototype.ellipse(ctx, x, y, 4 + this.progress * 5, 2 + this.progress * 2, '#a07838');
        }
      } else {
        // open chest
        const lift = Math.min(1, this.openT * 3);
        ctx.fillStyle = '#6a3a10';
        ctx.fillRect(x - 7, y - 6, 14, 8);
        ctx.fillStyle = '#a06020';
        ctx.fillRect(x - 6, y - 5, 12, 6);
        ctx.fillStyle = '#ffd020';
        ctx.fillRect(x - 5, y - 7, 10, 3);
        ctx.fillStyle = '#fff8a0';
        ctx.fillRect(x - 3, y - 8, 2, 1);
        ctx.fillStyle = '#6a3a10';
        ctx.fillRect(x - 7, y - 10 - lift * 4, 14, 4);
        ctx.fillStyle = '#e0b020';
        ctx.fillRect(x - 1, y - 4, 2, 2);
      }
    }
  }

  SD.Pickup = Pickup;
  SD.PowerUp = PowerUp;
  SD.Treasure = Treasure;
})();
