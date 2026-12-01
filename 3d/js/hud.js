// ===================================================================
// HUD3D - world-anchored overlay elements for the 3D edition: build
// tooltips, trap prompts, action bars, floating texts and speech.
// Positions come from projecting 3D points onto the 480x320 overlay.
// Screen-space HUD (score bar, inventory, banners, menus) is drawn by
// the original SD.UI unchanged.
// ===================================================================
(function () {
  const SD = window.SD;
  const U = SD.U;
  const F = SD.Font;
  const SD3 = SD.SD3;
  const MATS = ['sand', 'water', 'shells', 'pebbles', 'wood'];
  const OUT = '#201028';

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

  const HUD3D = {
    targetPrompt(ctx, game, view) {
      const p = game.player, s = p.target, S = game.sprites;
      if (!s) {
        this.trapPrompt(ctx, game, view);
        return;
      }
      const castle = game.castle;
      const info = castle.nextInfo(s, game.stage);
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
      const hasCost = cost && Object.keys(cost).length;
      let w2 = F.measure(line1);
      if (hasCost) w2 = Math.max(w2, costWidth(cost));
      if (line2) w2 = Math.max(w2, F.measure(line2) + 10);
      const showHp = s.level > 0 && s.type !== 'moat';
      const rows = 1 + (hasCost ? 1 : 0) + (line2 ? 1 : 0) + (showHp ? 1 : 0);
      const bw = w2 + 8, bh = rows * 9 + 4;
      // anchor above the top of the structure (or of the preview)
      let h = s.level > 0 ? SD3.hpx(s.def.h[s.level] || 0) : 0;
      if (info && !info.locked) h = Math.max(h, SD3.hpx(s.def.h[info.level] || 0));
      const a = view.projectPx(s.cx, s.cy, h + 0.45);
      let bx = Math.round(a.x - bw / 2), by = Math.round(a.y - bh - 4);
      bx = U.clamp(bx, 2, SD.W - bw - 2);
      by = U.clamp(by, SD.HUD_TOP + 14, SD.HUD_Y - bh - 2);
      SD.UI.panel(ctx, bx, by, bw, bh, '#f8d060');
      let ry = by + 3;
      F.draw(ctx, line1, bx + 4, ry, col);
      ry += 9;
      if (hasCost) {
        costRow(ctx, S, cost, p.inv, bx + 4, ry + 1);
        ry += 9;
      }
      if (showHp) {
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

    trapPrompt(ctx, game, view) {
      if (game.stage < 3) return;
      const spot = game.trapSpot();
      if (!spot) return;
      const p = game.player, tp = SD.TRAPS[p.trapType];
      const line = 'E: PLACE ' + tp.name;
      const bw = Math.max(F.measure(line), costWidth(tp.cost)) + 8;
      const a = view.projectPx(spot.x, spot.y, 0.4);
      const bx = U.clamp(Math.round(a.x - bw / 2), 2, SD.W - bw - 2);
      const by = U.clamp(Math.round(a.y - 30), SD.HUD_TOP + 14, SD.HUD_Y - 24);
      SD.UI.panel(ctx, bx, by, bw, 22, '#80f0ff');
      F.draw(ctx, line, bx + 4, by + 3, '#ffffff');
      costRow(ctx, game.sprites, tp.cost, p.inv, bx + 4, by + 13);
    },

    actionBar(ctx, game, view) {
      const p = game.player;
      if (!(p.actionT > 0 && p.actionKind)) return;
      const k = Math.min(1, p.actionT / (p.actionDur || 1));
      const a = view.projectPx(p.x, p.y, 1.35);
      if (p.actionKind === 'brace') {
        F.draw(ctx, 'BRACE!', Math.round(a.x), Math.round(a.y) - 4, Math.floor(game.time * 10) % 2 ? '#80ffb0' : '#ffffff', { align: 'center', outline: OUT });
        return;
      }
      const x = Math.round(a.x - 7), y = Math.round(a.y);
      ctx.fillStyle = '#201028';
      ctx.fillRect(x - 1, y - 1, 16, 4);
      ctx.fillStyle = { dig: '#f8d060', fill: '#50b0ff', repair: '#60e070', treasure: '#ffb020' }[p.actionKind] || '#fff';
      ctx.fillRect(x, y, Math.round(14 * k), 2);
    },

    // floating score/info texts: the 2D game spawns them a little above an
    // object (y - offset) and lets them drift up, so anchor them in 3D at
    // the object's ground spot and convert the drift into height
    floatingTexts(ctx, game, view) {
      for (const t of game.fx.texts) {
        if (t._y0 === undefined) t._y0 = t.y;
        const rise = (t._y0 - t.y) / 16;
        const a = view.projectPx(t.x, t._y0 + 14, 1.3 + rise);
        if (a.behind) continue;
        ctx.globalAlpha = Math.min(1, (t.life / t.max) * 3);
        F.draw(ctx, t.str, Math.round(a.x), Math.round(a.y), t.color, { align: 'center', outline: OUT, scale: t.scale });
      }
      ctx.globalAlpha = 1;
    },

    speech(ctx, game, view) {
      for (const k of game.kids) {
        if (!(k.sayT > 0) || !k.say) continue;
        const a = view.projectPx(k.x, k.y, 1.2 + (k.z || 0) / 16);
        const w = F.measure(k.say) + 6;
        const x = Math.round(a.x - w / 2), y = Math.round(a.y - 10);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(x, y, w, 9);
        ctx.fillRect(Math.round(a.x) - 1, y + 9, 3, 2);
        F.draw(ctx, k.say, x + 3, y + 2, '#201028');
      }
    },

    cameraHint(ctx, game, view) {
      if (view.hintT <= 0) return;
      const names = ['FOLLOW CAMERA', 'OVERVIEW CAMERA', 'CLOSE-UP CAMERA'];
      ctx.globalAlpha = Math.min(1, view.hintT * 2);
      F.draw(ctx, 'C: ' + names[view.camMode], SD.W - 4, SD.HUD_Y - 10, '#80f0ff', { align: 'right', outline: OUT });
      ctx.globalAlpha = 1;
    },
  };

  SD3.HUD = HUD3D;
})();
