// ===================================================================
// Steering AI - a thin bridge between the game and Yuka (js/vendor/yuka.min.js)
//
// Game entities keep their own x/y; each one that steers owns a Yuka Vehicle
// (`agent`). Every frame the entity copies its position into the agent, sets
// the behaviours it wants, steps the agent and copies the result back.
// The beach is a flat plane, so game (x, y) maps to Yuka (x, 0, y).
// If Yuka failed to load, SD.AI.ok is false and enemies use their old movement.
// ===================================================================
(function () {
  const SD = window.SD;
  const Y = window.YUKA;

  const AI = (SD.AI = { ok: !!Y });
  if (!Y) return;

  // A vehicle with the given behaviours. `mass` sets how quickly it turns:
  // acceleration is force / mass, and forces are in pixels per second.
  AI.vehicle = function (ent, opts) {
    const v = new Y.Vehicle();
    v.maxSpeed = opts.maxSpeed;
    v.maxForce = opts.maxForce || opts.maxSpeed * 4;
    v.mass = opts.mass || 0.25;
    v.position.set(ent.x, 0, ent.y);
    v.b = {};
    // order matters: Yuka spends the force budget on earlier behaviours first
    for (const [name, b, w] of opts.behaviors) {
      b.weight = w === undefined ? 1 : w;
      v.steering.add(b);
      v.b[name] = b;
    }
    return v;
  };

  AI.Separation = () => new Y.SeparationBehavior();
  AI.Alignment = () => new Y.AlignmentBehavior();
  AI.Cohesion = () => new Y.CohesionBehavior();
  AI.Arrive = (decel) => new Y.ArriveBehavior(new Y.Vector3(), decel);
  AI.Seek = () => new Y.SeekBehavior(new Y.Vector3());
  AI.Pursuit = (prediction) => new Y.PursuitBehavior(null, prediction);
  AI.Evade = (panic, prediction) => new Y.EvadeBehavior(null, panic, prediction);
  AI.Wander = (radius, distance, jitter) => new Y.WanderBehavior(radius, distance, jitter);

  AI.target = (b, x, y) => b.target.set(x, 0, y);

  // Fill agent.neighbors with the agents of `list` (entities owning an
  // `agent`) within `radius`, optionally filtered.
  AI.neighbors = function (ent, list, radius, filter) {
    const out = ent.agent.neighbors;
    out.length = 0;
    const r2 = radius * radius;
    for (const o of list) {
      if (o === ent || !o.agent || o.dead || o.dying) continue;
      const dx = o.x - ent.x, dy = o.y - ent.y;
      if (dx * dx + dy * dy > r2) continue;
      if (filter && !filter(o)) continue;
      out.push(o.agent);
    }
  };

  // Step the agent from the entity's current position; writes back x, y and
  // the velocity into ent.vx / ent.vy. Returns the agent.
  AI.step = function (ent, dt) {
    const a = ent.agent;
    a.position.x = ent.x;
    a.position.z = ent.y;
    a.update(dt);
    ent.x = a.position.x;
    ent.y = a.position.z;
    ent.vx = a.velocity.x;
    ent.vy = a.velocity.z;
    return a;
  };

  // The thing to pursue or evade, as a Yuka entity with a position, velocity
  // and heading so Pursuit and Evade can predict where it is going. A steered
  // entity is its own agent; anything else (the player) gets a cached proxy.
  const look = new Y.Vector3();
  AI.proxy = function (ent) {
    if (ent.agent) {
      ent.agent.position.set(ent.x, 0, ent.y); // knockback etc. move x/y directly
      return ent.agent;
    }
    let p = ent._aiProxy;
    if (!p) p = ent._aiProxy = new Y.MovingEntity();
    p.position.set(ent.x, 0, ent.y);
    p.velocity.set(ent.vx || 0, 0, ent.vy || 0);
    if (p.getSpeedSquared() > 1e-6) p.lookAt(look.copy(p.position).add(p.velocity));
    return p;
  };
})();
