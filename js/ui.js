// ===================================================================
// User interface - HUD, build prompts, title, tally, pause, game over
// ===================================================================
(function () {
  const SD = window.SD;
  const U = SD.U;
  const F = SD.Font;
  const MATS = ['sand', 'water', 'shells', 'pebbles', 'wood'];
  const STAGE_NAMES = ['', 'SANDCASTLE BEGINNER', 'CASTLE BUILDER', 'BEACH ARCHITECT', 'SANDCASTLE MASTER', 'THE ULTIMATE FORTRESS'];
  const OUT = '#201028';

  function panel(ctx, x, y, w, h, border = '#f8d060') {
    ctx.fillStyle = 'rgba(24,12,40,0.86)';
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = border;
    ctx.fillRect(x, y, w, 1);
    ctx.fillRect(x, y + h - 1, w, 1);
    ctx.fillRect(x, y, 1, h);
    ctx.fillRect(x + w - 1, y, 1, h);
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.fillRect(x + 1, y + 1, w - 2, 1);
  }

  function costRow(ctx, sprites, cost, inv, x, y) {
    let cx = x;
    for (const k of MATS) {
      if (!cost[k]) continue;
      ctx.drawImage(sprites.icon[k], cx, y - 2);
      const ok = (inv[k] || 0) >= cost[k];
      F.draw(ctx, String(cost[k]), cx + 9, y, ok ? '#ffffff' : '#ff5050', { shadow: '#000' });
      cx += 9 + F.measure(String(cost[k])) + 4;
    }
    return cx - x;
  }
  function costWidth(cost) {
    let w = 0;
    for (const k of MATS) if (cost[k]) w += 9 + F.measure(String(cost[k])) + 4;
    return w;
  }

  const UI = {
    STAGE_NAMES,
    panel,

    // ---------------------------------------------------------------- in-game HUD
    drawHUD(ctx, game) {
      const S = game.sprites, p = game.player, t = game.time;
      // top bar
      ctx.fillStyle = 'rgba(20,10,40,0.8)';
      ctx.fillRect(0, 0, SD.W, SD.HUD_TOP);
      ctx.fillStyle = '#f8d060';
      ctx.fillRect(0, SD.HUD_TOP, SD.W, 1);
      F.draw(ctx, 'SCORE', 4, 4, '#f8d060');
      F.draw(ctx, U.pad(game.score, 7), 28, 4, '#ffffff');
      F.draw(ctx, 'HI', 62, 4, '#f8d060');
      F.draw(ctx, U.pad(Math.max(game.hiScore, game.score), 7), 72, 4, '#ffffff');
      F.draw(ctx, 'STAGE ' + game.stage, 108, 4, '#80f0ff');
      F.draw(ctx, STAGE_NAMES[game.stage], 140, 4, '#ffffff');
      F.draw(ctx, 'TIDE ' + game.tide.cycle, 236, 4, '#80f0ff');
      // tide gauge
      const tide = game.tide;
      const gx = 266, gw = 90;
      ctx.fillStyle = '#e8c880';
      ctx.fillRect(gx, 3, gw, 7);
      const wl = Math.round(gw * (0.15 + tide.level01 * 0.85));
      ctx.fillStyle = tide.phase === 'high' ? '#2060d0' : '#3090e0';
      ctx.fillRect(gx, 3, wl, 7);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(gx + wl - 1, 3, 2, 7);
      ctx.fillStyle = '#000';
      ctx.fillRect(gx + Math.round(gw * 0.15) - 1, 2, 1, 1);
      const urgent = tide.phase === 'incoming' || tide.phase === 'high' || (tide.phase === 'low' && tide.timeLeft < 8);
      const col = urgent && Math.floor(t * 4) % 2 ? '#ff6060' : '#ffffff';
      F.draw(ctx, tide.phaseName, gx + gw + 4, 4, col);
      F.draw(ctx, Math.ceil(tide.timeLeft) + 'S', gx + gw + 44, 4, '#f8d060');
      // mute icon
      this.drawSpeaker(ctx, 468, 3, SD.Audio.muted);

      // bottom panel
      const by = SD.HUD_Y;
      ctx.fillStyle = 'rgba(24,12,40,0.92)';
      ctx.fillRect(0, by, SD.W, SD.H - by);
      ctx.fillStyle = '#f8d060';
      ctx.fillRect(0, by, SD.W, 1);
      // inventory
      MATS.forEach((k, i) => {
        const x = 4 + i * 38, y = by + 4;
        ctx.drawImage(S.icon[k], x, y);
        const n = p.inv[k], cap = p.cap(k);
        const c = n === 0 ? '#a08090' : n >= cap ? '#ffb040' : '#ffffff';
        F.draw(ctx, n + '/' + cap, x + 10, y + 2, c);
      });
      // second row: bucket / trap / hints
      if (!p.hasBucket) {
        if (Math.floor(t * 3) % 2) F.draw(ctx, 'BUCKET STOLEN! CATCH THAT DOG!', 4, by + 18, '#ff6060');
      } else if (game.stage >= 3) {
        F.draw(ctx, 'Q TRAP:', 4, by + 18, '#80f0ff');
        const tp = SD.TRAPS[p.trapType];
        F.draw(ctx, tp.name, 34, by + 18, '#ffffff');
        costRow(ctx, S, tp.cost, p.inv, 80, by + 18);
      } else {
        F.draw(ctx, 'SPACE: DIG/SCOOP/BONK   E: BUILD', 4, by + 18, '#b0a0c0');
      }
      // keep health + castle condition
      const kx = 196;
      F.draw(ctx, 'KEEP', kx, by + 5, '#f8d060');
      const keep = game.castle.keep;
      const kr = U.clamp(keep.hp / keep.maxHp, 0, 1);
      ctx.fillStyle = '#401828';
      ctx.fillRect(kx + 18, by + 4, 62, 7);
      ctx.fillStyle = kr > 0.6 ? '#40d060' : kr > 0.3 ? '#f8c030' : (Math.floor(t * 6) % 2 ? '#ff3030' : '#a01818');
      ctx.fillRect(kx + 19, by + 5, Math.round(60 * kr), 5);
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      ctx.fillRect(kx + 19, by + 5, Math.round(60 * kr), 1);
      const cond = Math.round(game.castle.condition() * 100);
      F.draw(ctx, 'CASTLE ' + cond + '%', kx, by + 18, cond > 60 ? '#a0ffa0' : cond > 30 ? '#ffe080' : '#ff8080');
      F.draw(ctx, 'SIZE ' + game.castle.size(), kx + 50, by + 18, '#ffffff');
      // castle condition minimap
      this.drawMinimap(ctx, game, 286, by + 4);
      // power-ups
      let px = 330;
      for (const k in SD.POWERS) {
        const def = SD.POWERS[k];
        const perm = (k === 'magicBucket' && p.magicBucket) || (k === 'boots' && p.boots);
        const left = game.powers[k] || 0;
        if (!perm && left <= 0) continue;
        if (px > SD.W - 14) break;
        SD.World.prototype.ellipse(ctx, px + 5, by + 9, 6, 6, def.color);
        ctx.drawImage(S.power[k], px + 2, by + 6);
        if (!perm) {
          const k01 = left / def.dur;
          ctx.fillStyle = '#401828';
          ctx.fillRect(px, by + 18, 11, 3);
          ctx.fillStyle = left < 4 && Math.floor(t * 6) % 2 ? '#ff4040' : def.color;
          ctx.fillRect(px, by + 18, Math.round(11 * k01), 3);
        } else {
          F.draw(ctx, '*', px + 4, by + 18, '#ffffff');
        }
        px += 15;
      }
    },

    drawSpeaker(ctx, x, y, muted) {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(x, y + 2, 2, 3);
      ctx.fillRect(x + 2, y + 1, 1, 5);
      ctx.fillRect(x + 3, y, 1, 7);
      if (muted) {
        ctx.fillStyle = '#ff5050';
        for (let i = 0; i < 5; i++) { ctx.fillRect(x + 5 + i, y + 1 + i, 1, 1); ctx.fillRect(x + 9 - i, y + 1 + i, 1, 1); }
      } else {
        ctx.fillRect(x + 5, y + 2, 1, 3);
        ctx.fillRect(x + 7, y + 1, 1, 5);
      }
    },

    drawMinimap(ctx, game, x, y) {
      ctx.fillStyle = '#e8c880';
      ctx.fillRect(x - 1, y - 1, 36, 24);
      for (const s of game.castle.slots) {
        const mx = x + (s.c - 7) * 2, my = y + (s.r - 6) * 2;
        if (s.c < 7 || s.c > 23) continue;
        if (s.level <= 0) {
          if (s.unlock <= game.stage && s.type !== 'moat') {
            ctx.fillStyle = 'rgba(120,80,40,0.35)';
            ctx.fillRect(mx, my, s.w * 2, s.h * 2);
          }
          continue;
        }
        if (s.type === 'moat') ctx.fillStyle = s.fill > 0.3 ? '#3090e0' : '#a07838';
        else {
          const r = s.hp / s.maxHp;
          ctx.fillStyle = r > 0.6 ? '#40c050' : r > 0.3 ? '#f0c030' : '#e03030';
          if (s.type === 'keep') ctx.fillStyle = r > 0.6 ? '#60f080' : r > 0.3 ? '#ffe040' : (Math.floor(game.time * 6) % 2 ? '#ff3030' : '#801010');
        }
        ctx.fillRect(mx, my, s.w * 2, s.h * 2);
      }
    },

    // ---------------------------------------------------------------- build target prompt
    drawTargetPrompt(ctx, game) {
      const p = game.player, s = p.target, S = game.sprites, t = game.time;
      if (!s) {
        this.drawTrapPrompt(ctx, game);
        return;
      }
      const castle = game.castle;
      const info = castle.nextInfo(s, game.stage);
      const blink = Math.floor(t * 4) % 2;
      // ghost preview of what would be built
      if (info && !info.locked && s.type !== 'moat') {
        ctx.globalAlpha = 0.35 + 0.15 * Math.sin(t * 8);
        castle.drawSlot(ctx, s, info.level, true);
        ctx.globalAlpha = 1;
      }
      // selection corners
      const h = s.level > 0 ? (s.def.h[s.level] || 0) : 0;
      const hTip = Math.max(h, info && !info.locked ? (s.def.h[info.level] || 0) + 4 : 0);
      const x0 = s.px - 1, y0 = s.py - 1 - h, w = s.pw + 2, hh = s.ph + 2 + h;
      ctx.fillStyle = blink ? '#ffffff' : '#ffe040';
      const L = 4;
      ctx.fillRect(x0, y0, L, 1); ctx.fillRect(x0, y0, 1, L);
      ctx.fillRect(x0 + w - L, y0, L, 1); ctx.fillRect(x0 + w - 1, y0, 1, L);
      ctx.fillRect(x0, y0 + hh - 1, L, 1); ctx.fillRect(x0, y0 + hh - L, 1, L);
      ctx.fillRect(x0 + w - L, y0 + hh - 1, L, 1); ctx.fillRect(x0 + w - 1, y0 + hh - L, 1, L);

      // tooltip
      let line1, cost = null, col = '#ffffff';
      if (s.type === 'gate' && s.level > 0) line1 = 'E: ' + (s.raised ? 'LOWER' : 'RAISE') + ' DRAWBRIDGE';
      else if (s.type === 'moat' && s.level > 0) {
        if (s.fill > 0.7) { line1 = 'MOAT IS FULL'; col = '#80d0ff'; }
        else { line1 = 'E: FILL MOAT'; cost = { water: 2 }; }
      } else if (!info) { line1 = s.name + ' - MAX LEVEL'; col = '#ffe080'; }
      else if (info.locked) { line1 = info.name + ' - STAGE ' + info.locked; col = '#ff9060'; }
      else {
        line1 = (s.level === 0 ? (s.type === 'moat' ? 'E: DIG ' : 'E: BUILD ') : 'E: UPGRADE TO ') + info.name;
        cost = info.cost;
      }
      const damaged = s.level > 0 && s.type !== 'moat' && s.hp < s.maxHp;
      const line2 = damaged ? 'HOLD SPACE: REPAIR' : null;
      let w2 = F.measure(line1);
      if (cost && Object.keys(cost).length) w2 = Math.max(w2, costWidth(cost));
      if (line2) w2 = Math.max(w2, F.measure(line2) + 10);
      const rows = 1 + (cost && Object.keys(cost).length ? 1 : 0) + (line2 ? 1 : 0) + (s.level > 0 && s.type !== 'moat' ? 1 : 0);
      const bw = w2 + 8, bh = rows * 9 + 4;
      let bx = Math.round(s.cx - bw / 2), byy = Math.round(s.py - hTip - bh - 6);
      if (byy < SD.HUD_TOP + 2) byy = s.py + s.ph + 4;
      bx = U.clamp(bx, 2, SD.W - bw - 2);
      panel(ctx, bx, byy, bw, bh, '#f8d060');
      let ry = byy + 3;
      F.draw(ctx, line1, bx + 4, ry, col);
      ry += 9;
      if (cost && Object.keys(cost).length) {
        costRow(ctx, S, cost, p.inv, bx + 4, ry + 1);
        ry += 9;
      }
      if (s.level > 0 && s.type !== 'moat') {
        const r = U.clamp(s.hp / s.maxHp, 0, 1);
        ctx.fillStyle = '#401828';
        ctx.fillRect(bx + 4, ry + 1, w2, 4);
        ctx.fillStyle = r > 0.6 ? '#40d060' : r > 0.3 ? '#f8c030' : '#ff4040';
        ctx.fillRect(bx + 4, ry + 1, Math.round(w2 * r), 4);
        ry += 9;
      }
      if (line2) {
        ctx.drawImage(S.icon.sand, bx + 4, ry - 2);
        F.draw(ctx, line2, bx + 14, ry, '#80ff90');
      }
    },

    drawTrapPrompt(ctx, game) {
      if (game.stage < 3) return;
      const spot = game.trapSpot();
      if (!spot) return;
      const p = game.player, tp = SD.TRAPS[p.trapType];
      const t = game.time;
      ctx.fillStyle = Math.floor(t * 4) % 2 ? 'rgba(255,255,255,0.7)' : 'rgba(255,224,64,0.7)';
      for (let i = 0; i < 16; i += 3) {
        ctx.fillRect(spot.x - 8 + i, spot.y - 8, 2, 1);
        ctx.fillRect(spot.x - 8 + i, spot.y + 7, 2, 1);
        ctx.fillRect(spot.x - 8, spot.y - 8 + i, 1, 2);
        ctx.fillRect(spot.x + 7, spot.y - 8 + i, 1, 2);
      }
      const line = 'E: PLACE ' + tp.name;
      const bw = Math.max(F.measure(line), costWidth(tp.cost)) + 8;
      const bx = U.clamp(Math.round(spot.x - bw / 2), 2, SD.W - bw - 2), by = spot.y - 34;
      panel(ctx, bx, by, bw, 22, '#80f0ff');
      F.draw(ctx, line, bx + 4, by + 3, '#ffffff');
      costRow(ctx, game.sprites, tp.cost, p.inv, bx + 4, by + 13);
    },

    drawTutorial(ctx, game) {
      if (game.bot.on) {
        if (Math.floor(game.time * 2) % 2) F.draw(ctx, 'AUTOPILOT - PRESS B TO TAKE OVER', 240, SD.HUD_TOP + 5, '#80f0ff', { align: 'center', outline: OUT });
        return;
      }
      if (game.tide.cycle > 1 || game.state !== 'playing') return;
      const p = game.player;
      let msg = null;
      if (game.time < 6) msg = 'BUILD THE BIGGEST SANDCASTLE AND PROTECT THE KEEP!';
      else if (game.stats.built === 0 && p.inv.sand < 6) msg = 'HOLD SPACE ON A SPARKLY SAND DUNE TO SCOOP SAND';
      else if (game.stats.built === 0) msg = 'STAND BY A FLASHING PLOT NEAR THE CASTLE AND PRESS E';
      else if (p.inv.water === 0 && game.stats.built < 4) msg = 'HOLD SPACE IN THE SEA OR A TIDE POOL TO FILL YOUR BUCKET';
      else if (game.crabs.length > 0 && game.stats.enemies === 0) msg = 'BONK CRABS WITH SPACE BEFORE THEY NIBBLE YOUR WALLS!';
      else if (game.tide.phase !== 'low') msg = 'HOLD SPACE NEXT TO DAMAGED WALLS TO REPAIR THEM WITH SAND';
      else if (game.stats.built < 6) msg = 'UPGRADE WALLS & TOWERS - WAVES HIT THE FRONT FIRST!';
      if (!msg) return;
      const w = F.measure(msg) + 10;
      ctx.fillStyle = 'rgba(24,12,40,0.7)';
      ctx.fillRect(240 - w / 2, SD.HUD_TOP + 3, w, 9);
      F.draw(ctx, msg, 240, SD.HUD_TOP + 5, Math.floor(game.time * 2) % 2 ? '#ffffff' : '#ffe080', { align: 'center' });
    },

    drawWarnings(ctx, game) {
      const tide = game.tide, t = game.time;
      if (tide.bigWaveT >= 0 && tide.bigWaveT < 10 && Math.floor(t * 4) % 2) {
        F.draw(ctx, 'BIG WAVE IN ' + Math.ceil(tide.bigWaveT) + '!', 240, 42, '#ff4040', { align: 'center', scale: 2, outline: OUT });
      } else if (tide.phase === 'low' && tide.timeLeft < 8 && tide.timeLeft > 0) {
        F.draw(ctx, 'TIDE TURNS IN ' + Math.ceil(tide.timeLeft), 240, 42, '#ffe040', { align: 'center', scale: 2, outline: OUT });
      }
      if (game.curse) F.draw(ctx, 'CURSE: ' + SD.CURSES[game.curse].name, SD.W - 4, SD.HUD_TOP + 4, '#ff80a0', { align: 'right', outline: OUT });
      const keep = game.castle.keep;
      if (keep.hp / keep.maxHp < 0.3 && Math.floor(t * 3) % 2)
        F.draw(ctx, 'THE KEEP IS CRUMBLING!', 240, 270, '#ff4040', { align: 'center', outline: OUT });
    },

    // ---------------------------------------------------------------- title screen
    drawLogo(ctx, t, y = 20) {
      const word1 = 'SANDCASTLE', word2 = 'DEFENDER';
      const s1 = 5, s2 = 4;
      let x = 240 - F.measure(word1, s1) / 2;
      for (let i = 0; i < word1.length; i++) {
        const yy = y + Math.round(Math.sin(t * 3 + i * 0.5) * 2);
        F.draw(ctx, word1[i], x + 2, yy + 3, '#5a2a10', { scale: s1 });
        F.draw(ctx, word1[i], x, yy, '#201028', { scale: s1, outline: '#201028' });
        // sandy gradient: draw twice with clipping bands
        ctx.save();
        ctx.beginPath();
        ctx.rect(x - 2, yy, 24, 12);
        ctx.clip();
        F.draw(ctx, word1[i], x, yy, '#fff0a0', { scale: s1 });
        ctx.restore();
        ctx.save();
        ctx.beginPath();
        ctx.rect(x - 2, yy + 12, 24, 14);
        ctx.clip();
        F.draw(ctx, word1[i], x, yy, '#e8a840', { scale: s1 });
        ctx.restore();
        x += 4 * s1;
      }
      x = 240 - F.measure(word2, s2) / 2;
      const y2 = y + 32;
      for (let i = 0; i < word2.length; i++) {
        const yy = y2 + Math.round(Math.sin(t * 3 + 2 + i * 0.5) * 2);
        F.draw(ctx, word2[i], x + 2, yy + 2, '#401020', { scale: s2 });
        F.draw(ctx, word2[i], x, yy, '#201028', { scale: s2, outline: '#201028' });
        const c = Math.floor(t * 6 + i) % 8 === 0 ? '#ffffff' : '#ff5040';
        F.draw(ctx, word2[i], x, yy, c, { scale: s2 });
        ctx.save();
        ctx.beginPath();
        ctx.rect(x - 2, yy + 10, 20, 12);
        ctx.clip();
        F.draw(ctx, word2[i], x, yy, '#c02030', { scale: s2 });
        ctx.restore();
        x += 4 * s2;
      }
      // sparkle on the logo
      const sx = 140 + ((t * 60) % 200), sy = y + 4 + Math.sin(t * 2) * 6;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(sx, sy - 2, 1, 5);
      ctx.fillRect(sx - 2, sy, 5, 1);
    },

    drawTitle(ctx, game) {
      const t = game.time;
      this.drawLogo(ctx, t, 20);
      // controls panel
      panel(ctx, 6, 92, 136, 138, '#80f0ff');
      F.draw(ctx, 'CONTROLS', 74, 97, '#80f0ff', { align: 'center' });
      const ctl = [['ARROWS/WASD', 'MOVE'], ['SPACE', 'DIG, SCOOP,'], ['', 'REPAIR, BONK'], ['E', 'BUILD/UPGRADE'], ['SHIFT', 'SPRINT'], ['Q', 'CHOOSE TRAP'], ['P', 'PAUSE'], ['M', 'MUTE'], ['B', 'AUTOPILOT']];
      ctl.forEach(([k, v], i) => {
        F.draw(ctx, k, 11, 110 + i * 13, '#ffe060');
        F.draw(ctx, v, 137, 110 + i * 13, '#ffffff', { align: 'right' });
      });
      // how to play panel
      panel(ctx, 338, 92, 136, 128, '#f8d060');
      F.draw(ctx, 'HOW TO PLAY', 406, 97, '#f8d060', { align: 'center' });
      const how = ['1 SCOOP SAND AT DUNES', '2 FILL BUCKET IN THE SEA', '3 PRESS E AT A PLOT TO', '  BUILD AND UPGRADE', '4 BONK CRABS, SHOO GULLS', '  KIDS AND DOGS', '5 REPAIR AS THE TIDE', '  RISES AND SURVIVE!', 'DON\'T LOSE THE KEEP!'];
      how.forEach((l, i) => F.draw(ctx, l, 343, 110 + i * 12, i === 8 ? '#ff8080' : '#ffffff'));
      // start prompt + high score
      if (Math.floor(t * 2.5) % 2) {
        const msg = document.body.classList.contains('touch') ? 'TAP TO START GAME' : 'PRESS SPACE TO START GAME';
        F.draw(ctx, msg, 240, 276, '#ffffff', { align: 'center', scale: 2, outline: OUT });
      }
      F.draw(ctx, 'HIGH SCORE ' + U.pad(game.hiScore, 7), 240, 298, '#f8d060', { align: 'center', outline: OUT });
      F.draw(ctx, 'B - WATCH THE AUTOPILOT PLAY', 240, 310, '#80f0ff', { align: 'center' });
    },

    // ---------------------------------------------------------------- pause
    drawPause(ctx, game) {
      ctx.fillStyle = 'rgba(16,8,32,0.6)';
      ctx.fillRect(0, 0, SD.W, SD.H);
      panel(ctx, 140, 90, 200, 120, '#80f0ff');
      F.draw(ctx, 'PAUSED', 240, 102, '#ffffff', { align: 'center', scale: 3, outline: OUT });
      F.draw(ctx, 'P / ESC - RESUME', 240, 132, '#ffe060', { align: 'center' });
      F.draw(ctx, 'M - MUTE (' + (SD.Audio.muted ? 'OFF' : 'ON') + ')', 240, 144, '#ffffff', { align: 'center' });
      F.draw(ctx, 'SPACE DIG/ACT  E BUILD  Q TRAP', 240, 162, '#b0a0c0', { align: 'center' });
      F.draw(ctx, 'SHIFT SPRINT', 240, 172, '#b0a0c0', { align: 'center' });
      F.draw(ctx, 'STAGE ' + game.stage + ' - ' + STAGE_NAMES[game.stage], 240, 190, '#80f0ff', { align: 'center' });
    },

    // ---------------------------------------------------------------- tide survived tally
    // the score lines count up, then the player may take a curse for the next tide
    drawTally(ctx, game) {
      const tl = game.tally;
      if (!tl) return;
      ctx.fillStyle = 'rgba(16,8,32,0.55)';
      ctx.fillRect(0, 0, SD.W, SD.H);
      panel(ctx, 100, 18, 280, 270, '#f8d060');
      F.draw(ctx, 'TIDE ' + tl.cycle + ' SURVIVED!', 240, 26, '#ffe040', { align: 'center', scale: 2, outline: OUT });
      const shown = Math.min(tl.lines.length, Math.floor(tl.t / 0.35));
      for (let i = 0; i < shown; i++) {
        const [label, detail, pts] = tl.lines[i];
        const y = 44 + i * 12;
        F.draw(ctx, label, 112, y, label === 'CURSE SURVIVED' ? '#ff80a0' : '#ffffff');
        F.draw(ctx, detail, 260, y, '#b0a0c0', { align: 'right' });
        F.draw(ctx, (pts >= 0 ? '+' : '') + pts, 368, y, pts >= 0 ? '#80ff90' : '#ff7070', { align: 'right' });
      }
      tl.boxes = null;
      if (shown < tl.lines.length) return;
      const L = 44 + shown * 12;
      ctx.fillStyle = '#f8d060';
      ctx.fillRect(112, L, 256, 1);
      F.draw(ctx, 'TIDE BONUS', 112, L + 6, '#ffe040');
      F.draw(ctx, '+' + tl.total, 368, L + 4, '#ffe040', { align: 'right', scale: 2 });
      if (tl.stageUp) {
        const c = Math.floor(game.time * 6) % 2 ? '#80f0ff' : '#ffffff';
        F.draw(ctx, 'STAGE UP! ' + STAGE_NAMES[tl.stageUp], 240, L + 22, c, { align: 'center', outline: OUT });
      } else {
        F.draw(ctx, 'NEXT TIDE WILL BE STRONGER...', 240, L + 22, '#ff9080', { align: 'center' });
      }
      if (!tl.offer) {
        if (Math.floor(game.time * 2.5) % 2) F.draw(ctx, 'PRESS SPACE TO CONTINUE', 240, L + 44, '#ffffff', { align: 'center' });
        return;
      }
      // curse offer: two cards and a "no curse" button
      const touch = document.body.classList.contains('touch');
      F.draw(ctx, 'TAKE A CURSE FOR THE NEXT TIDE?', 240, L + 36, '#ff80a0', { align: 'center' });
      const cy = L + 46, blink = Math.floor(game.time * 4) % 2;
      tl.boxes = [];
      tl.offer.forEach((k, i) => {
        const c = SD.CURSES[k], x = i === 0 ? 108 : 246, sel = tl.sel === i;
        panel(ctx, x, cy, 126, 44, sel ? (blink ? '#ffffff' : '#ff80a0') : '#5a3a70');
        F.draw(ctx, c.name, x + 63, cy + 6, sel ? '#ffffff' : '#d0c0e0', { align: 'center' });
        F.draw(ctx, c.desc, x + 63, cy + 17, '#b0a0c0', { align: 'center' });
        F.draw(ctx, '+' + SD.curseBonus(k, tl.cycle + 1) + ' IF YOU SURVIVE', x + 63, cy + 30, '#80ff90', { align: 'center' });
        tl.boxes.push({ x, y: cy, w: 126, h: 44 });
      });
      const nx = 196, ny = cy + 52, nsel = tl.sel === 2;
      panel(ctx, nx, ny, 88, 13, nsel ? (blink ? '#ffffff' : '#ffe040') : '#5a3a70');
      F.draw(ctx, 'NO CURSE', 240, ny + 4, nsel ? '#ffffff' : '#d0c0e0', { align: 'center' });
      tl.boxes.push({ x: nx, y: ny, w: 88, h: 13 });
      F.draw(ctx, touch ? 'TAP A CHOICE' : 'ARROWS: CHOOSE   SPACE: CONFIRM', 240, ny + 22, '#ffffff', { align: 'center' });
    },
    // which curse choice (0, 1, 2) is at a point on the tally screen, or -1
    tallyChoiceAt(game, x, y) {
      const tl = game.tally;
      if (!tl || !tl.boxes) return -1;
      return tl.boxes.findIndex((b) => x >= b.x && x < b.x + b.w && y >= b.y && y < b.y + b.h);
    },

    // ---------------------------------------------------------------- game over
    drawGameOver(ctx, game) {
      const st = game.stats, t = game.time;
      ctx.fillStyle = 'rgba(16,8,32,0.6)';
      ctx.fillRect(0, 0, SD.W, SD.H);
      panel(ctx, 90, 24, 300, 270, '#ff5040');
      const s = 'GAME OVER';
      let x = 240 - F.measure(s, 4) / 2;
      for (let i = 0; i < s.length; i++) {
        F.draw(ctx, s[i], x, 34 + Math.round(Math.sin(t * 4 + i * 0.7) * 2), Math.floor(t * 5 + i) % 6 ? '#ff5040' : '#ffffff', { scale: 4, outline: OUT });
        x += 16;
      }
      F.draw(ctx, 'YOUR CASTLE WAS WASHED AWAY!', 240, 62, '#ffffff', { align: 'center' });
      F.draw(ctx, 'FINAL SCORE', 240, 78, '#f8d060', { align: 'center' });
      F.draw(ctx, U.pad(game.score, 7), 240, 88, '#ffffff', { align: 'center', scale: 3, outline: OUT });
      if (game.newHigh && Math.floor(t * 4) % 2) F.draw(ctx, 'NEW HIGH SCORE!', 240, 110, '#80ff90', { align: 'center', scale: 2, outline: OUT });
      const rows = [
        ['HIGHEST STAGE', st.highestStage + ' ' + STAGE_NAMES[st.highestStage]],
        ['TIDES SURVIVED', String(st.tides)],
        ['BIGGEST CASTLE', 'SIZE ' + st.biggestCastle],
        ['STRUCTURES BUILT', String(st.built)],
        ['ENEMIES DEFEATED', String(st.enemies)],
        ['HIGH SCORE', U.pad(game.hiScore, 7)],
      ];
      rows.forEach(([a, b], i) => {
        F.draw(ctx, a, 104, 134 + i * 14, '#80f0ff');
        F.draw(ctx, b, 376, 134 + i * 14, '#ffffff', { align: 'right' });
      });
      if (game.overT > 1.5 && Math.floor(t * 2.5) % 2) {
        const msg = document.body.classList.contains('touch') ? 'TAP TO PLAY AGAIN' : 'PRESS SPACE TO PLAY AGAIN';
        F.draw(ctx, msg, 240, 232, '#ffffff', { align: 'center', scale: 2, outline: OUT });
      }
      if (game.overT > 1.5) F.draw(ctx, 'ESC - TITLE SCREEN', 240, 256, '#b0a0c0', { align: 'center' });
      F.draw(ctx, 'THE SEA ALWAYS WINS... EVENTUALLY.', 240, 278, '#f8d060', { align: 'center' });
    },
  };

  SD.UI = UI;
})();
