// ===================================================================
// SANDCASTLE DEFENDER - core constants & helpers
// ===================================================================
(function () {
  const SD = (window.SD = window.SD || {});

  SD.W = 480;          // virtual resolution
  SD.H = 320;
  SD.T = 16;           // tile size
  SD.GX = -8;          // grid x origin (so the castle centres on x=240)
  SD.COLS = 31;
  SD.ROWS = 18;        // rows 0..17 are the beach (row 17 = boardwalk)
  SD.HUD_TOP = 13;
  SD.BOARD_Y = 272;    // boardwalk top
  SD.HUD_Y = 290;      // bottom HUD panel top

  SD.tileX = (c) => SD.GX + c * SD.T;
  SD.tileY = (r) => r * SD.T;
  SD.colOf = (x) => Math.floor((x - SD.GX) / SD.T);
  SD.rowOf = (y) => Math.floor(y / SD.T);

  const U = (SD.U = {
    clamp: (v, a, b) => (v < a ? a : v > b ? b : v),
    lerp: (a, b, t) => a + (b - a) * t,
    rand: (a, b) => a + Math.random() * (b - a),
    randi: (a, b) => Math.floor(a + Math.random() * (b - a + 1)),
    choice: (arr) => arr[Math.floor(Math.random() * arr.length)],
    chance: (p) => Math.random() < p,
    dist: (ax, ay, bx, by) => Math.hypot(ax - bx, ay - by),
    approach: (v, t, d) => (v < t ? Math.min(v + d, t) : Math.max(v - d, t)),
    smooth: (t) => t * t * (3 - 2 * t),
    easeOutBack: (t) => {
      const c1 = 1.70158, c3 = c1 + 1;
      return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
    },
    rectsOverlap: (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y,
    pointInRect: (px, py, r) => px >= r.x && px < r.x + r.w && py >= r.y && py < r.y + r.h,
    // distance from point to rectangle (0 if inside)
    distToRect: (px, py, r) => {
      const dx = Math.max(r.x - px, 0, px - (r.x + r.w));
      const dy = Math.max(r.y - py, 0, py - (r.y + r.h));
      return Math.hypot(dx, dy);
    },
    weighted: (items) => {
      let total = 0;
      for (const it of items) total += it[1];
      let r = Math.random() * total;
      for (const it of items) {
        r -= it[1];
        if (r <= 0) return it[0];
      }
      return items[items.length - 1][0];
    },
    pad: (n, len) => {
      let s = String(Math.max(0, Math.floor(n)));
      while (s.length < len) s = '0' + s;
      return s;
    },
    // remove dead objects in-place (cheap object management)
    sweep: (arr) => {
      let j = 0;
      for (let i = 0; i < arr.length; i++) if (!arr[i].dead) arr[j++] = arr[i];
      arr.length = j;
    },
  });

  // tiny binary min-heap used by the crab pathfinder
  SD.Heap = class {
    constructor() { this.a = []; }
    get size() { return this.a.length; }
    push(node, pri) {
      const a = this.a;
      a.push([pri, node]);
      let i = a.length - 1;
      while (i > 0) {
        const p = (i - 1) >> 1;
        if (a[p][0] <= a[i][0]) break;
        [a[p], a[i]] = [a[i], a[p]];
        i = p;
      }
    }
    pop() {
      const a = this.a;
      const top = a[0];
      const last = a.pop();
      if (a.length) {
        a[0] = last;
        let i = 0;
        for (;;) {
          const l = i * 2 + 1, r = l + 1;
          let m = i;
          if (l < a.length && a[l][0] < a[m][0]) m = l;
          if (r < a.length && a[r][0] < a[m][0]) m = r;
          if (m === i) break;
          [a[m], a[i]] = [a[i], a[m]];
          i = m;
        }
      }
      return top;
    }
  };

  SD.storage = {
    get(k, def) {
      try {
        const v = localStorage.getItem(k);
        return v === null ? def : v;
      } catch (e) {
        return def;
      }
    },
    set(k, v) {
      try { localStorage.setItem(k, v); } catch (e) { /* storage unavailable */ }
    },
  };
})();
