// ===================================================================
// Effects - 3D particle effects built with two particle libraries:
//
//  three.quarks (vendor/three.quarks.min.js, THREE.QUARKS):
//    water. Splashes wherever the game splashes, plus sea spray thrown up
//    along the waterline as each surge runs in, and a wall of spray on the
//    crest of a big wave.
//  three-nebula (vendor/three-nebula.umd.js, window.Nebula):
//    sand. Soft sand puffs (sprites) where crabs nibble, things are dug or
//    trampled, and tumbling sand blocks (meshes) that bounce on the beach
//    when part of the castle breaks.
//
// The simulation's FX module announces each sand / water / debris burst
// (SD.FX.on); bursts drawn here are skipped by the view's plain points.
// If a library is missing, its bursts stay as plain points.
// ===================================================================
(function () {
  const SD = window.SD;
  const U = SD.U;
  const SD3 = SD.SD3;
  const { X, Z, H } = SD3;
  const Q = THREE.QUARKS;
  const N = window.Nebula;

  // soft round dot, shared by both libraries
  function dotTexture() {
    const c = document.createElement('canvas');
    c.width = c.height = 32;
    const g = c.getContext('2d');
    const grd = g.createRadialGradient(16, 16, 0, 16, 16, 16);
    grd.addColorStop(0, 'rgba(255,255,255,1)');
    grd.addColorStop(0.45, 'rgba(255,255,255,0.85)');
    grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd;
    g.fillRect(0, 0, 32, 32);
    return new THREE.CanvasTexture(c);
  }

  class Effects {
    constructor(scene) {
      this.scene = scene;
      this.tex = dotTexture();
      this.m = new THREE.Matrix4();
      this.up = new THREE.Matrix4().makeRotationX(-Math.PI / 2); // quarks cones point along +Z
      this.quarks = false;
      this.nebula = false;
      try { if (Q) this.buildQuarks(); } catch (e) { console.warn('three.quarks effects disabled:', e); this.quarks = false; }
      try { if (N) this.buildNebula(); } catch (e) { console.warn('three-nebula effects disabled:', e); this.nebula = false; }
      this.sprayAcc = new Float32Array(20);
      this.fx = null;
    }

    // ------------------------------------------------------------- three.quarks
    buildQuarks() {
      const V4 = THREE.Vector4;
      this.batch = new Q.BatchedRenderer();
      this.scene.add(this.batch);
      const fade = () => new Q.ColorOverLife(new Q.ColorRange(new V4(1, 1, 1, 1), new V4(1, 1, 1, 0)));
      const shrink = () => new Q.SizeOverLife(new Q.PiecewiseBezier([[new Q.Bezier(1, 0.95, 0.7, 0.3), 0]]));
      const system = (o) => {
        const ps = new Q.ParticleSystem(Object.assign({
          duration: 1, looping: true, worldSpace: true,
          emissionOverTime: new Q.ConstantValue(0), // spawned by hand, see spawnQuarks
          texture: this.tex, blending: THREE.NormalBlending, transparent: true,
          startRotation: new Q.ConstantValue(0),
        }, o));
        this.scene.add(ps.emitter);
        this.batch.addSystem(ps);
        return ps;
      };
      // droplets: fast, heavy, blue-white
      this.splash = system({
        shape: new Q.ConeEmitter({ radius: 0.2, angle: 0.55, thickness: 1 }),
        startLife: new Q.IntervalValue(0.45, 0.85),
        startSpeed: new Q.IntervalValue(2.6, 5.2),
        startSize: new Q.IntervalValue(0.07, 0.16),
        startColor: new Q.RandomColor(new V4(1, 1, 1, 0.95), new V4(0.45, 0.8, 1, 0.9)),
        behaviors: [new Q.ApplyForce(new THREE.Vector3(0, -1, 0), new Q.ConstantValue(15)), shrink(), fade()],
      });
      // spray: light white mist that hangs a moment and drifts inland
      this.sprayNormal = new Q.IntervalValue(0.8, 2.0);
      this.sprayBig = new Q.IntervalValue(3.0, 6.0);
      this.spray = system({
        shape: new Q.ConeEmitter({ radius: 0.35, angle: 0.7, thickness: 1 }),
        startLife: new Q.IntervalValue(0.5, 1.1),
        startSpeed: this.sprayNormal,
        startSize: new Q.IntervalValue(0.1, 0.26),
        startColor: new Q.RandomColor(new V4(1, 1, 1, 0.8), new V4(0.8, 0.95, 1, 0.6)),
        behaviors: [
          new Q.ApplyForce(new THREE.Vector3(0, -1, 0), new Q.ConstantValue(5)),
          new Q.ApplyForce(new THREE.Vector3(0, 0, 1), new Q.ConstantValue(1.2)),
          shrink(), fade(),
        ],
      });
      this.quarks = true;
    }
    // spawn n particles of a quarks system at a world point, emitting upward.
    // ParticleSystem.spawn is internal to three.quarks 0.9 (pinned version),
    // and lets one system emit at many places in the same frame.
    spawnQuarks(ps, n, x, y, z) {
      this.m.copy(this.up).setPosition(x, y, z);
      ps.spawn(n, ps.emissionState, this.m);
    }

    // ------------------------------------------------------------- three-nebula
    buildNebula() {
      // sand puffs: sprites
      this.sandSys = new N.System();
      this.sandSys.addRenderer(new N.SpriteRenderer(this.scene, THREE));
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.tex, color: 0xffffff, transparent: true, depthWrite: false }));
      this.sandEm = this.emitter(this.sandSys, [
        new N.Position(new N.SphereZone(0, 0, 0, 0.12)),
        new N.Mass(1),
        new N.Radius(0.12, 0.26),
        new N.Life(0.35, 0.8),
        new N.Body(sprite),
        new N.RadialVelocity(new N.Span(0.012, 0.03), new N.Vector3D(0, 1, 0), 55),
      ], [
        new N.Alpha(0.9, 0),
        new N.Scale(1, 1.8),
        new N.Color('#f8dc8c', '#d8b060'),
        new N.Gravity(0.06),
      ]);
      // castle debris: small tumbling sand blocks
      this.debrisSys = new N.System();
      this.debrisSys.addRenderer(new N.MeshRenderer(this.scene, THREE));
      const block = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.11, 0.13), new THREE.MeshLambertMaterial({ color: 0xe8c068 }));
      this.debrisEm = this.emitter(this.debrisSys, [
        new N.Position(new N.SphereZone(0, 0, 0, 0.3)),
        new N.Mass(1),
        new N.Life(0.9, 1.6),
        new N.Body(block),
        new N.RadialVelocity(new N.Span(0.025, 0.06), new N.Vector3D(0, 1, 0), 60),
      ], [
        new N.Scale(1.2, 0.5),
        new N.Color('#f0d080', '#b89040'),
        new N.Rotate(9, 7, 5),
        new N.Gravity(0.15),
      ]);
      this.nebula = true;
    }
    emitter(system, initializers, behaviours) {
      const e = new N.Emitter();
      // no automatic emission: bursts call createParticle at the burst position
      e.setRate(new N.Rate(new N.Span(0, 0), new N.Span(1, 1)))
        .setInitializers(initializers)
        .setBehaviours(behaviours)
        .emit();
      system.addEmitter(e);
      return e;
    }
    burstNebula(em, n, x, y, z) {
      em.position.set(x, y, z);
      for (let i = 0; i < n; i++) em.createParticle();
    }
    // nebula has no ground: let debris land, bounce and settle on the sand
    groundNebula(em, floor) {
      for (const p of em.particles) {
        if (p.position.y < floor) {
          p.position.y = floor;
          p.velocity.y = Math.abs(p.velocity.y) > 1 ? -p.velocity.y * 0.35 : 0;
          p.velocity.x *= 0.7;
          p.velocity.z *= 0.7;
        }
      }
    }

    // ------------------------------------------------------------- FX bursts
    listen(fx) {
      if (this.fx === fx) return;
      this.fx = fx;
      fx.on((kind, x, y, n, o) => this.onBurst(kind, x, y, n, o));
    }
    // returns true when the burst is drawn here (so the plain points skip it)
    onBurst(kind, x, y, n, o) {
      if (kind === 'water' && this.quarks) {
        this.spawnQuarks(this.splash, Math.ceil(n * 1.6), X(x), H(4), Z(y));
        return true;
      }
      if (kind === 'sand' && this.nebula) {
        if (this.sandEm.particles.length > 220) return false;
        const up = o && o.up ? o.up / 80 : 1;
        this.burstNebula(this.sandEm, Math.min(30, Math.ceil(n * 0.8)), X(x), H(3 + 2 * up), Z(y));
        return true;
      }
      if (kind === 'debris' && this.nebula && !(o && o.colors)) {
        if (this.debrisEm.particles.length > 160) return false;
        // debris is announced a few pixels up-screen (y - 6): that is height in 3D
        this.burstNebula(this.debrisEm, Math.min(36, Math.ceil(n * 0.9)), X(x), H(14), Z(y + 6));
        return true;
      }
      return false;
    }

    // ------------------------------------------------------------- per frame
    update(dt, game) {
      this.listen(game.fx);
      if (this.quarks) {
        if (game.state === 'playing' || game.state === 'collapse' || game.state === 'title') this.seaSpray(dt, game.tide, game.state);
        this.batch.update(dt);
      }
      if (this.nebula) {
        this.sandSys.update(dt);
        this.debrisSys.update(dt);
        this.groundNebula(this.debrisEm, 0.06);
        this.groundNebula(this.sandEm, 0.04);
      }
    }

    // spray thrown up along the waterline, strongest while a surge runs in
    seaSpray(dt, tide, state) {
      const big = state === 'collapse' ? tide.giant : !!(tide.wave && tide.wave.big && tide.advancing());
      const run = tide.wave && tide.advancing() ? U.clamp(tide.surge / 50, 0.3, 1.5) : 0.12;
      const rate = big ? 22 : 2.2 * run; // particles per second per segment
      this.spray.startSpeed = big ? this.sprayBig : this.sprayNormal;
      const n = this.sprayAcc.length, seg = SD.W / n;
      for (let i = 0; i < n; i++) {
        this.sprayAcc[i] += rate * dt * U.rand(0.5, 1.5);
        if (this.sprayAcc[i] < 1) continue;
        const k = Math.floor(this.sprayAcc[i]);
        this.sprayAcc[i] -= k;
        const x = (i + Math.random()) * seg;
        const front = tide.frontAt(x);
        // a big wave throws its spray from the top of the cresting wall
        this.spawnQuarks(this.spray, k, X(x), big ? 1.2 : 0.08, Z(front) - (big ? 0.8 : 0.1));
      }
    }
  }

  SD3.Effects = Effects;
})();
