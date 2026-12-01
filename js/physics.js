// ===================================================================
// Physics - Matter.js rigid bodies (js/vendor/matter.min.js)
//
// A top-down 2D physics world on the beach, with no gravity. Built
// walls, towers and raised gates are static bodies. When a structure
// collapses it breaks into sand chunks that tumble out, knock into each
// other and bounce off the walls still standing. Defeated crabs are
// thrown as spinning bodies that ricochet off walls too.
// Height (z) is not part of the 2D world: each body keeps its own
// simple ballistic z, and airborne chunks fly over walls.
// Both the 2D and the 3D renderers draw `chunks` and use crab.angle.
// If Matter.js failed to load, `ok` is false and nothing is simulated.
// ===================================================================
(function () {
  const SD = window.SD;
  const U = SD.U;
  const M = window.Matter;

  const STEP = 1 / 60;        // fixed physics step (seconds)
  const MAX_CHUNKS = 90;
  // collision categories
  const WALL = 0x1, CHUNK = 0x2, CRAB = 0x4;
  const SAND_COLS = ['#e8c068', '#d8b058', '#c8a048', '#f0d488'];

  class Physics {
    constructor() {
      this.ok = !!M;
      this.chunks = [];
      this.tumblers = [];
      this.acc = 0;
      if (!this.ok) return;
      this.engine = M.Engine.create({ gravity: { x: 0, y: 0, scale: 0 } });
      this.world = this.engine.world;
      this.walls = new Map(); // slot id -> static body
      this.slotsRef = null;
      // the edges of the beach and the boardwalk keep everything on screen
      const edge = { isStatic: true, restitution: 0.4, collisionFilter: { category: WALL } };
      M.Composite.add(this.world, [
        M.Bodies.rectangle(-20, 150, 40, 400, edge),
        M.Bodies.rectangle(SD.W + 20, 150, 40, 400, edge),
        M.Bodies.rectangle(SD.W / 2, SD.BOARD_Y + 22, SD.W + 80, 40, edge),
      ]);
    }

    reset() {
      if (!this.ok) return;
      for (const c of this.chunks) M.Composite.remove(this.world, c.body);
      for (const t of this.tumblers) if (t.body) M.Composite.remove(this.world, t.body);
      for (const b of this.walls.values()) M.Composite.remove(this.world, b);
      this.chunks.length = 0;
      this.tumblers.length = 0;
      this.walls.clear();
      this.slotsRef = null;
      this.acc = 0;
    }

    // ------------------------------------------------------------- walls
    // keep a static body on every solid structure (cheap: ~100 slots)
    syncWalls(castle) {
      if (castle.slots !== this.slotsRef) {
        for (const b of this.walls.values()) M.Composite.remove(this.world, b);
        this.walls.clear();
        this.slotsRef = castle.slots;
      }
      for (const s of castle.slots) {
        const want = castle.isSolid(s, true);
        const body = this.walls.get(s.id);
        if (want && !body) {
          const b = M.Bodies.rectangle(s.cx, s.cy, s.pw - 2, s.ph - 2, {
            isStatic: true, restitution: 0.5, friction: 0.1, collisionFilter: { category: WALL },
          });
          this.walls.set(s.id, b);
          M.Composite.add(this.world, b);
        } else if (!want && body) {
          M.Composite.remove(this.world, body);
          this.walls.delete(s.id);
        }
      }
    }

    // ------------------------------------------------------------- spawning
    // break a structure into tumbling sand chunks
    crumble(s, n, power = 1) {
      if (!this.ok) return;
      // the structure is gone: drop its wall now so the chunks don't spawn inside it
      const wall = this.walls.get(s.id);
      if (wall) {
        M.Composite.remove(this.world, wall);
        this.walls.delete(s.id);
      }
      const tall = s.type === 'tower' || s.type === 'keep' || s.type === 'turret';
      for (let i = 0; i < n; i++) {
        const w = U.randi(3, tall ? 7 : 6), h = U.randi(3, tall ? 6 : 5);
        const x = s.cx + U.rand(-s.pw / 2 + 3, s.pw / 2 - 3);
        const y = s.cy + U.rand(-s.ph / 2 + 3, s.ph / 2 - 3);
        const body = M.Bodies.rectangle(x, y, w, h, {
          restitution: 0.35, friction: 0.2, frictionAir: 0.02, density: 0.002,
          angle: U.rand(0, Math.PI),
          collisionFilter: { category: CHUNK, mask: CHUNK | CRAB },
        });
        // fly outward from the middle of the structure
        const a = Math.atan2(y - s.cy, x - s.cx) + U.rand(-0.5, 0.5);
        const sp = U.rand(30, 85) * power;
        M.Body.setVelocity(body, { x: (Math.cos(a) * sp) * STEP, y: (Math.sin(a) * sp * 0.8) * STEP });
        M.Body.setAngularVelocity(body, U.rand(-0.25, 0.25));
        M.Composite.add(this.world, body);
        this.chunks.push({
          body, x, y, w, h,
          d: U.randi(3, tall ? 7 : 5),                  // height of the block
          z: U.rand(4, tall ? 22 : 12), vz: U.rand(40, 110) * power,
          angle: body.angle, roll: 0, rollV: U.rand(-12, 12),
          color: U.choice(SAND_COLS),
          life: U.rand(4, 6.5), max: 0,
        });
      }
      for (const c of this.chunks) if (!c.max) c.max = c.life;
      // too many: the oldest crumble away first
      while (this.chunks.length > MAX_CHUNKS) this.removeChunk(this.chunks[0], null);
    }

    // a defeated crab is thrown as a spinning body
    tumble(crab, fx, fy) {
      if (!this.ok) return;
      const a = Math.atan2(crab.y - fy, crab.x - fx);
      const giant = crab.type === 'giant';
      const sp = giant ? 25 : 95;
      const body = M.Bodies.circle(crab.x, crab.y, giant ? 9 : 4, {
        restitution: 0.75, friction: 0.05, frictionAir: 0.015, density: giant ? 0.02 : 0.003,
        collisionFilter: { category: CRAB, mask: WALL | CHUNK | CRAB },
      });
      M.Body.setVelocity(body, { x: Math.cos(a) * sp * STEP, y: Math.sin(a) * sp * STEP });
      M.Body.setAngularVelocity(body, (Math.random() < 0.5 ? -1 : 1) * U.rand(0.25, 0.45));
      M.Composite.add(this.world, body);
      crab.body = body;
      crab.angle = 0;
      this.tumblers.push(crab);
    }

    removeChunk(c, game) {
      M.Composite.remove(this.world, c.body);
      const i = this.chunks.indexOf(c);
      if (i >= 0) this.chunks.splice(i, 1);
      if (game) game.fx.sand(c.x, c.y, 3, 30);
    }

    // ------------------------------------------------------------- update
    update(dt, game) {
      if (!this.ok) return;
      this.syncWalls(game.castle);
      const tide = game.tide, p = game.player;
      // per-frame forces and the z (height) of each chunk
      for (let i = this.chunks.length - 1; i >= 0; i--) {
        const c = this.chunks[i], b = c.body;
        const air = c.z > 0.5;
        c.vz -= 260 * dt;
        c.z += c.vz * dt;
        if (c.z <= 0) {
          c.z = 0;
          c.vz = c.vz < -25 ? -c.vz * 0.3 : 0;
        }
        // in the air chunks clear the walls; on the ground they bump into them and drag on the sand
        b.collisionFilter.mask = c.z > 7 ? CHUNK : WALL | CHUNK | CRAB;
        b.frictionAir = air ? 0.01 : 0.09;
        c.roll += c.rollV * dt;
        if (!air) c.rollV *= 1 - 6 * dt;
        // the sea washes chunks inland and dissolves them
        if (tide.isWater(c.x, c.y)) {
          c.life -= dt * 2;
          if (tide.advancing() || game.state === 'collapse') M.Body.applyForce(b, b.position, { x: 0, y: b.mass * 0.00025 });
        }
        // the builder kicks chunks out of the way
        if (!air && p && !p.washed) {
          const dx = c.x - p.x, dy = c.y - (p.y - 2), d = Math.hypot(dx, dy);
          if (d < 7 && d > 0.01) {
            const push = (p.moving ? 0.0005 : 0.0002) * b.mass;
            M.Body.applyForce(b, b.position, { x: (dx / d) * push, y: (dy / d) * push });
          }
        }
        c.life -= dt;
        if (c.life <= 0) this.removeChunk(c, game);
      }
      // fixed-step simulation
      this.acc = Math.min(this.acc + dt, STEP * 4);
      while (this.acc >= STEP) {
        M.Engine.update(this.engine, STEP * 1000);
        this.acc -= STEP;
      }
      for (const c of this.chunks) {
        c.x = c.body.position.x;
        c.y = c.body.position.y;
        c.angle = c.body.angle;
      }
      // dying crabs follow their bodies until the crab is gone
      for (let i = this.tumblers.length - 1; i >= 0; i--) {
        const cr = this.tumblers[i];
        if (cr.dead) {
          M.Composite.remove(this.world, cr.body);
          cr.body = null;
          this.tumblers.splice(i, 1);
          continue;
        }
        cr.x = cr.body.position.x;
        cr.y = U.clamp(cr.body.position.y, 4, 286);
        cr.angle = cr.body.angle;
      }
    }

    // ------------------------------------------------------------- 2D drawing
    // chunks join the depth-sorted draw list
    drawables(list) {
      for (const c of this.chunks) list.push({ y: c.y, draw: (ctx) => this.drawChunk(ctx, c) });
    }
    drawChunk(ctx, c) {
      const fade = Math.min(1, c.life / 0.8);
      // pixel-art blocks don't rotate smoothly: swap the footprint every quarter turn
      const q = Math.abs(Math.sin(c.angle)) > 0.7;
      const w = Math.max(1, Math.round((q ? c.h : c.w) * fade)), h = Math.max(1, Math.round((q ? c.w : c.h) * fade));
      const d = Math.max(1, Math.round(c.d * fade));
      // 3/4 view: the top face sits d pixels above the footprint, the front face hangs below it
      const x = Math.round(c.x - w / 2), top = Math.round(c.y - c.z - h / 2 - d);
      SD.World.prototype.ellipse(ctx, c.x, c.y + 1, w / 2 + 1, 1.5, 'rgba(80,50,20,0.3)');
      ctx.fillStyle = c.color;
      ctx.fillRect(x, top, w, h);
      ctx.fillStyle = 'rgba(255,248,220,0.55)';
      ctx.fillRect(x, top, w, 1);
      ctx.fillStyle = '#a88038';
      ctx.fillRect(x, top + h, w, d);
    }
  }

  SD.Physics = Physics;
})();
