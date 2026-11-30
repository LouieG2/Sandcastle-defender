// ===================================================================
// Bitmap pixel font (3x5 glyphs) - crisp retro text at any scale
// ===================================================================
(function () {
  const SD = window.SD;
  const G = {
    A: '010101111101101', B: '110101110101110', C: '011100100100011', D: '110101101101110',
    E: '111100110100111', F: '111100110100100', G: '011100101101011', H: '101101111101101',
    I: '111010010010111', J: '001001001101010', K: '101101110101101', L: '100100100100111',
    M: '101111111101101', N: '110101101101101', O: '010101101101010', P: '110101110100100',
    Q: '010101101110011', R: '110101110101101', S: '011100010001110', T: '111010010010010',
    U: '101101101101111', V: '101101101101010', W: '101101111111101', X: '101101010101101',
    Y: '101101010010010', Z: '111001010100111',
    0: '111101101101111', 1: '010110010010111', 2: '110001010100111', 3: '110001010001110',
    4: '101101111001001', 5: '111100110001110', 6: '011100110101010', 7: '111001010010010',
    8: '010101010101010', 9: '010101011001110',
    '.': '000000000000010', ',': '000000000010100', '!': '010010010000010', '?': '110001010000010',
    ':': '000010000010000', '-': '000000111000000', '+': '000010111010000', '/': '001001010100100',
    "'": '010010000000000', '(': '001010010010001', ')': '100010010010100', '%': '101001010100101',
    '*': '000101010101000', '=': '000111000111000', '>': '100010001010100', '<': '001010100010001',
    '#': '101111101111101', '&': '010101010101011', '^': '010111010010010', '_': '000000000000111', '"': '101101000000000',
    ' ': '000000000000000',
  };
  const keys = Object.keys(G);
  const index = {};
  keys.forEach((k, i) => (index[k] = i));
  const atlases = {};

  function atlas(color) {
    if (atlases[color]) return atlases[color];
    const c = document.createElement('canvas');
    c.width = keys.length * 4;
    c.height = 5;
    const g = c.getContext('2d');
    g.fillStyle = color;
    keys.forEach((k, i) => {
      const s = G[k];
      for (let p = 0; p < 15; p++) if (s[p] === '1') g.fillRect(i * 4 + (p % 3), Math.floor(p / 3), 1, 1);
    });
    atlases[color] = c;
    return c;
  }

  function raw(ctx, str, x, y, color, s) {
    const a = atlas(color);
    let cx = x;
    for (let i = 0; i < str.length; i++) {
      let ch = str[i];
      if (ch >= 'a' && ch <= 'z') ch = ch.toUpperCase();
      const gi = index[ch];
      if (gi !== undefined && ch !== ' ') ctx.drawImage(a, gi * 4, 0, 3, 5, cx, y, 3 * s, 5 * s);
      cx += 4 * s;
    }
  }

  SD.Font = {
    measure(str, s = 1) {
      return str.length ? str.length * 4 * s - s : 0;
    },
    // opts: {scale, align:'left'|'center'|'right', shadow:color, outline:color}
    draw(ctx, str, x, y, color = '#fff', opts = {}) {
      str = String(str);
      const s = opts.scale || 1;
      const w = this.measure(str, s);
      x = Math.round(opts.align === 'center' ? x - w / 2 : opts.align === 'right' ? x - w : x);
      y = Math.round(y);
      if (opts.outline) {
        const o = opts.outline;
        for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [1, -1], [-1, 1], [1, 1]])
          raw(ctx, str, x + dx * s, y + dy * s, o, s);
      }
      if (opts.shadow) raw(ctx, str, x + s, y + s, opts.shadow, s);
      raw(ctx, str, x, y, color, s);
      return w;
    },
  };
})();
