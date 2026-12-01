// ===================================================================
// Special beach events
// ===================================================================
(function () {
  const SD = window.SD;
  const U = SD.U;

  const EVENTS = {
    bigWave: { title: 'BIG WAVE WARNING!', sub: 'A MONSTER WAVE IS COMING - REINFORCE THE CASTLE!', color: '#40c0ff' },
    crabArmy: { title: 'CRAB ARMY!', sub: 'A HUGE GROUP OF CRABS EMERGES FROM THE SEA!', color: '#ff5040' },
    gullConvention: { title: 'SEAGULL CONVENTION!', sub: 'GUARD YOUR MATERIALS!', color: '#ffffff' },
    beachParty: { title: 'BEACH PARTY!', sub: 'MORE PEOPLE, MORE TROUBLE!', color: '#ff60c0' },
    dogStampede: { title: 'DOG STAMPEDE!', sub: 'WHO LET THE DOGS OUT?', color: '#e0a040' },
    storm: { title: 'STORM WARNING!', sub: 'WIND AND HUGE WAVES THIS TIDE!', color: '#a0a0ff' },
    treasure: { title: 'TREASURE DISCOVERY!', sub: 'DIG UP THE X WITH SPACE!', color: '#ffd020' },
    rogueWaves: { title: 'ROGUE WAVES!', sub: 'A SET OF SURGES WITH NO BREAK BETWEEN THEM!', color: '#40a0ff' },
    ripCurrent: { title: 'RIP CURRENT!', sub: 'WAVES HIT HARDEST BETWEEN THE RED FLAGS!', color: '#ff6040' },
  };

  class EventManager {
    constructor() { this.reset(); }
    reset() {
      this.plan = [];
      this.active = {};
      this.windT = 0;
      this.history = [];
      this.queue = [];
    }

    // game-time delayed callback (freezes while paused)
    later(fn, delay) {
      this.queue.push({ t: delay, fn });
    }

    // called at the start of every tide cycle
    planCycle(game) {
      const cyc = game.tide.cycle;
      this.plan = [];
      if (this.active.storm) this.endStorm(game);
      if (cyc === 1) {
        this.plan.push({ at: 32, kind: 'treasure', phase: 'low' });
        return;
      }
      const pool = [['crabArmy', 3], ['gullConvention', 3], ['beachParty', cyc >= 2 ? 2 : 0], ['dogStampede', 2], ['treasure', 2]];
      if (cyc >= 3) pool.push(['storm', 2]);
      const first = U.weighted(pool.filter((p) => p[1] > 0 && p[0] !== this.history[this.history.length - 1]));
      this.plan.push({ at: U.rand(8, 22), kind: first, phase: 'low' });
      this.history.push(first);
      if (cyc >= 3 && (U.chance(0.4) || cyc % 3 === 0)) this.plan.push({ at: 0.5, kind: 'bigWave', phase: 'incoming' });
      if (cyc >= 4) {
        const second = U.weighted([['crabArmy', 3], ['gullConvention', 1], ['dogStampede', 1], ['storm', cyc >= 5 ? 1 : 0]].filter((p) => p[1] > 0));
        this.plan.push({ at: U.rand(2, 8), kind: second, phase: 'high' });
      }
      if (cyc >= 5 && U.chance(0.5)) this.plan.push({ at: U.rand(4, 12), kind: 'treasure', phase: 'outgoing' });
      // the sea itself gets nastier: a rogue wave set or a rip current while the water is up
      const sea = U.choice(['rogueWaves', 'ripCurrent']);
      this.plan.push({ at: U.rand(1, 8), kind: sea, phase: U.chance(0.5) ? 'incoming' : 'high' });
      if (cyc >= 5) this.plan.push({ at: U.rand(2, 10), kind: sea === 'rogueWaves' ? 'ripCurrent' : 'rogueWaves', phase: 'high' });
    }

    update(dt, game) {
      for (const q of this.queue) {
        q.t -= dt;
        if (q.t <= 0) { q.done = true; q.fn(); }
      }
      this.queue = this.queue.filter((q) => !q.done);
      const tide = game.tide;
      for (const ev of this.plan) {
        if (ev.done || ev.phase !== tide.phase) continue;
        if (tide.t >= ev.at) {
          ev.done = true;
          this.trigger(ev.kind, game);
        }
      }
      // storm gusts
      if (this.active.storm) {
        this.windT -= dt;
        if (this.windT <= 0) {
          this.windT = U.rand(3, 6);
          this.gust(game, U.choice([-1, 1]) * U.rand(60, 100));
        }
      } else if (game.stage >= 2) {
        this.windT -= dt;
        if (this.windT <= 0) {
          this.windT = U.rand(20, 35);
          if (U.chance(0.5)) this.gust(game, U.choice([-1, 1]) * U.rand(45, 60));
        }
      }
    }

    gust(game, strength) {
      const world = game.world;
      world.windTarget = strength;
      SD.Audio.play('wind');
      this.later(() => { world.windTarget = this.active.storm ? strength * 0.3 : 0; }, 1.6);
      // strong winds damage decorations, flags and weak structures
      for (const s of game.castle.slots) {
        if (s.level <= 0) continue;
        if (s.type === 'deco') game.castle.damage(s, 3, game, 'wind', true);
        else if (s.type === 'tower' && s.level >= 3) game.castle.damage(s, 4, game, 'wind', true);
        else if (s.level === 1 && s.type !== 'moat' && s.type !== 'keep') game.castle.damage(s, 1.5, game, 'wind', true);
      }
      game.fx.text(240, 120, 'GUST OF WIND!', '#e0f0ff', { life: 1.4, scale: 2 });
    }

    trigger(kind, game) {
      const e = EVENTS[kind];
      game.fx.banner(e.title, e.sub, e.color, 3);
      SD.Audio.play(kind === 'bigWave' || kind === 'storm' ? 'alarm' : 'event');
      const cyc = game.tide.cycle;
      switch (kind) {
        case 'bigWave': {
          const delay = game.tide.duration('incoming') - game.tide.t + 4;
          game.tide.queueBigWave(delay);
          break;
        }
        case 'crabArmy': {
          const n = 10 + cyc * 2;
          for (let i = 0; i < n; i++) {
            this.later(() => {
              if (game.state !== 'playing') return;
              const type = U.weighted([['red', 6], ['blue', cyc >= 2 ? 3 : 0], ['armor', cyc >= 3 ? 2 : 0], ['burrow', cyc >= 4 ? 1 : 0]].filter((p) => p[1] > 0));
              game.spawnCrab(type);
            }, i * 0.28);
          }
          if (cyc >= 4) this.later(() => game.state === 'playing' && game.spawnCrab('giant'), n * 0.28);
          break;
        }
        case 'gullConvention':
          for (let i = 0; i < 6 + Math.min(6, cyc); i++) this.later(() => game.state === 'playing' && game.gulls.push(new SD.Gull(game)), i * 0.35);
          break;
        case 'beachParty': {
          const kinds = ['kicker', 'curious', 'stomper', 'curious', 'kicker'];
          for (let i = 0; i < 3 + Math.min(2, Math.floor(cyc / 3)); i++)
            this.later(() => game.state === 'playing' && game.kids.push(new SD.Kid(game, kinds[i % kinds.length])), i * 0.9);
          game.balls.push(new SD.Ball(game));
          break;
        }
        case 'dogStampede': {
          for (let i = 0; i < 5; i++) {
            this.later(() => {
              if (game.state !== 'playing') return;
              game.dogs.push(new SD.Dog(game, 'runner', U.rand(Math.max(game.tide.L + 20, 100), 265)));
            }, i * 0.45);
          }
          this.later(() => game.state === 'playing' && game.dogs.push(new SD.Dog(game, 'helper')), 3);
          break;
        }
        case 'rogueWaves': {
          const tide = game.tide;
          tide.waveSet = 2 + Math.min(3, Math.floor(cyc / 3));
          if (!tide.wave) tide.waitT = Math.min(tide.waitT, 0.6);
          break;
        }
        case 'ripCurrent': {
          // aim it at the seaward face of the castle
          const built = game.castle.slots.filter((s) => s.level > 0 && s.type !== 'moat' && s.type !== 'keep');
          let x = U.rand(150, 330);
          if (built.length) {
            const front = Math.min(...built.map((s) => s.r));
            x = U.choice(built.filter((s) => s.r === front)).cx;
          }
          game.tide.startRip(x, cyc);
          break;
        }
        case 'storm':
          this.active.storm = true;
          game.world.stormOn = true;
          game.tide.storm = true;
          this.windT = 2;
          break;
        case 'treasure': {
          let x, y, tries = 0;
          do {
            x = U.rand(30, 450);
            y = U.rand(Math.max(game.tide.L + 30, 100), 262);
            tries++;
          } while (tries < 30 && (game.castle.slotAtPx(x, y) || game.world.isBlocked(x - 8, y - 6, 16, 12)));
          game.treasures.push(new SD.Treasure(x, y));
          break;
        }
      }
    }

    endStorm(game) {
      this.active.storm = false;
      game.world.stormOn = false;
      game.world.windTarget = 0;
      game.tide.storm = false;
    }
  }

  SD.EventManager = EventManager;
})();
