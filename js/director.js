// ===================================================================
// Director - adaptive pacing (an "AI director") and tide curses
//
// Instead of spawning on fixed timers alone, the director watches how
// much trouble the player is in (keep and castle health, threats near
// the keep, recent damage, kids, dogs and big waves) and paces the beach
// in a loop:
//   build  - spawn rates ramp up while the player copes
//   peak   - once things get hot, hold the pressure for a few seconds
//   relax  - then ease right off until the player has recovered
// If the player stays comfortable for too long it injects a pressure
// spike (a crab squad, a gull pack, a pelican or burrowing crabs).
//
// Curses: between tides the player may pick one of two curses for the
// next tide, for bonus points if the castle survives it.
// ===================================================================
(function () {
  const SD = window.SD;
  const U = SD.U;

  SD.CURSES = {
    crabRush: { name: 'CRAB RUSH', desc: 'CRABS MOVE 30% FASTER', bonus: 600 },
    crabSwarm: { name: 'CRAB SWARM', desc: '50% MORE CRABS', bonus: 700 },
    brittle: { name: 'BRITTLE SAND', desc: 'CASTLE TAKES 25% MORE DAMAGE', bonus: 700 },
    noRepair: { name: 'NO HIGH TIDE REPAIRS', desc: 'NO REPAIRING AT HIGH TIDE', bonus: 800 },
    greedyGulls: { name: 'GREEDY GULLS', desc: 'GULLS DIVE TWICE AS OFTEN', bonus: 500 },
    leakyBucket: { name: 'LEAKY BUCKET', desc: 'BUCKET HOLDS HALF THE WATER', bonus: 500 },
    fastTide: { name: 'FAST TIDE', desc: 'THE TIDE RUSHES IN FASTER', bonus: 600 },
    noPowers: { name: 'NO POWER-UPS', desc: 'NO POWER-UPS THIS TIDE', bonus: 400 },
  };
  // two different curses to choose from
  SD.curseOffer = () => {
    const keys = Object.keys(SD.CURSES);
    const a = U.choice(keys);
    let b = U.choice(keys);
    while (b === a) b = U.choice(keys);
    return [a, b];
  };
  // a curse's bonus grows with the tide number
  SD.curseBonus = (k, cycle) => Math.round((SD.CURSES[k].bonus * (1 + 0.25 * (cycle - 1))) / 10) * 10;

  class Director {
    constructor() { this.reset(); }

    reset() {
      this.mode = 'build';
      this.t = 0;          // time in the current mode
      this.I = 0;          // smoothed intensity 0..1
      this.stress = 0;     // instantaneous stress 0..1
      this.mult = 0.9;     // spawn-rate multiplier handed to the spawner
      this.calmT = 0;
      this.injectCd = 25;
      this.lastDmg = 0;
      this.dmgRate = 0;
      this.injections = 0;
      this.peaks = 0;
    }

    set(mode) {
      this.mode = mode;
      this.t = 0;
      if (mode === 'peak') this.peaks++;
    }

    // how much trouble is the player in right now? 0 calm .. 1 overwhelmed
    measure(game) {
      const c = game.castle, k = c.keep;
      let s = (1 - U.clamp(k.hp / Math.max(1, k.maxHp), 0, 1)) * 0.6 + (1 - c.condition()) * 0.25;
      let near = 0, atk = 0;
      for (const cr of game.crabs) {
        if (cr.dying || cr.dead) continue;
        if (U.dist(cr.x, cr.y, k.cx, k.cy) < 120) near++;
        if (cr.attacking) atk++;
      }
      s += Math.min(0.35, near * 0.04 + atk * 0.05);
      s += Math.min(0.3, this.dmgRate / 12);
      let pests = game.pelicans.length;
      for (const kd of game.kids) if (kd.state === 'walk') pests++;
      for (const d of game.dogs) if (d.state !== 'flee' && d.type !== 'helper') pests++;
      s += pests * 0.04;
      if (game.tide.wave && game.tide.wave.big) s += 0.2;
      return U.clamp(s, 0, 1);
    }

    update(dt, game) {
      const dmg = game.stats.damageTaken;
      const rate = (dmg - this.lastDmg) / Math.max(dt, 1e-3);
      this.dmgRate += (rate - this.dmgRate) * (1 - Math.exp(-dt / 2));
      this.lastDmg = dmg;
      this.stress = this.measure(game);
      this.I += (this.stress - this.I) * (1 - Math.exp(-dt / 2.5));
      this.t += dt;
      const cyc = game.tide.cycle;
      const top = cyc === 1 ? 1.1 : Math.min(2.0, 1.2 + 0.1 * cyc);
      switch (this.mode) {
        case 'build':
          this.mult = Math.min(top, 0.95 + this.t * 0.02);
          if (this.I > 0.6) this.set('peak');
          break;
        case 'peak':
          this.mult = top;
          if (this.t > 6) this.set('relax');
          break;
        case 'relax':
          this.mult = 0.5;
          if (this.t > 7 && this.I < 0.35) this.set('build');
          break;
      }
      // a comfortable player gets a pressure spike
      this.calmT = this.I < 0.2 ? this.calmT + dt : 0;
      this.injectCd -= dt;
      const quiet = cyc === 1 && game.tide.phase === 'low';
      if (this.mode === 'build' && this.calmT > 8 && this.injectCd <= 0 && !quiet) {
        this.inject(game);
        this.injectCd = Math.max(12, 28 - cyc * 2);
        this.calmT = 0;
      }
    }

    inject(game) {
      const cyc = game.tide.cycle;
      const opts = [['squad', 4]];
      if (cyc >= 2) opts.push(['gulls', 2]);
      if (cyc >= 3) opts.push(['pelican', 2], ['burrowers', 2]);
      const kind = U.weighted(opts);
      this.injections++;
      this.lastInjection = kind;
      switch (kind) {
        case 'squad': {
          // a squad comes ashore together on one side of the castle
          const cx = U.choice([U.rand(40, 170), U.rand(310, 440)]);
          const n = 3 + Math.floor(cyc / 2);
          for (let i = 0; i < n; i++) {
            const type = U.weighted([['red', 5], ['blue', cyc >= 2 ? 3 : 0], ['armor', cyc >= 3 ? 2 : 0]].filter((w) => w[1] > 0));
            const c = game.spawnCrab(type);
            c.x = U.clamp(cx + U.rand(-24, 24), 12, SD.W - 12);
            if (c.agent) c.agent.position.set(c.x, 0, c.y);
          }
          break;
        }
        case 'gulls':
          for (let i = 0; i < 3; i++) game.gulls.push(new SD.Gull(game));
          break;
        case 'pelican':
          game.pelicans.push(new SD.Pelican(game));
          break;
        case 'burrowers':
          for (let i = 0; i < 1 + Math.floor(cyc / 4); i++) game.spawnCrab('burrow');
          break;
      }
    }
  }

  SD.Director = Director;
})();
