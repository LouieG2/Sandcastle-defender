// ===================================================================
// Pixel-art sprite definitions, rendered once to offscreen canvases
// ===================================================================
(function () {
  const SD = window.SD;

  function make(rows, pal) {
    const h = rows.length, w = rows[0].length;
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const g = c.getContext('2d');
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const ch = rows[y][x];
        if (ch === '.' || ch === ' ' || !pal[ch]) continue;
        g.fillStyle = pal[ch];
        g.fillRect(x, y, 1, 1);
      }
    return c;
  }
  function flip(src) {
    const c = document.createElement('canvas');
    c.width = src.width;
    c.height = src.height;
    const g = c.getContext('2d');
    g.translate(src.width, 0);
    g.scale(-1, 1);
    g.drawImage(src, 0, 0);
    return c;
  }
  // 2x pixel doubling (for the giant crab)
  function scale2(src) {
    const c = document.createElement('canvas');
    c.width = src.width * 2;
    c.height = src.height * 2;
    const g = c.getContext('2d');
    g.imageSmoothingEnabled = false;
    g.drawImage(src, 0, 0, c.width, c.height);
    return c;
  }
  // white silhouette for hit flashes
  function silhouette(src, color = '#fff') {
    const c = document.createElement('canvas');
    c.width = src.width;
    c.height = src.height;
    const g = c.getContext('2d');
    g.drawImage(src, 0, 0);
    g.globalCompositeOperation = 'source-in';
    g.fillStyle = color;
    g.fillRect(0, 0, c.width, c.height);
    return c;
  }

  // ---------------------------------------------------------------- player
  const PLAYER_PAL = {
    y: '#f8d860', Y: '#c89830', r: '#e04848', s: '#f8b888', S: '#d08860', h: '#8a4a20',
    k: '#201828', m: '#d05860', t: '#20b8c8', T: '#10788a', w: '#f8f8f8', b: '#e83838',
    B: '#a01818', g: '#d8e0e8', d: '#a06830',
  };
  const P_DOWN_TOP = [
    '....yyyy....',
    '..yyyyyyyy..',
    '..yrrrrrry..',
    'yyyyyyyyyyyy',
    '.YhhsssshhY.',
    '..hskssksh..',
    '...ssssss...',
    '...ssmmss...',
    '..tttttttt..',
    '.stwttttwts.',
    '.sttttttttsg',
    'bbtTTTTTTt.g',
  ];
  const P_DOWN_LEGS = [
    ['bB.TT..TT..d', 'BB.ss..ss..d', '...ss..ss...', '..SSs..sSS..'],
    ['bB.TT..TT..d', 'BB.ss..ss..d', '...ss..ss...', '.......sSS..'],
    ['bB.TT..TT..d', 'BB.ss..ss..d', '...ss..ss...', '..SSs.......'],
  ];
  const P_UP_TOP = [
    '....yyyy....',
    '..yyyyyyyy..',
    '..yrrrrrry..',
    'yyyyyyyyyyyy',
    '.YhhhhhhhhY.',
    '..hhhhhhhh..',
    '...hhhhhh...',
    '...ssssss...',
    '..tttttttt..',
    '.sTttttttTs.',
    'gsttttttttsb',
    'g.tTTTTTTt.B',
  ];
  const P_UP_LEGS = [
    ['d..TT..TT...', 'd..ss..ss...', '...ss..ss...', '..SSs..sSS..'],
    ['d..TT..TT...', 'd..ss..ss...', '...ss..ss...', '.......sSS..'],
    ['d..TT..TT...', 'd..ss..ss...', '...ss..ss...', '..SSs.......'],
  ];
  const P_SIDE_TOP = [
    '....yyyy....',
    '..yyyyyyyy..',
    '..yrrrrrry..',
    '.yyyyyyyyyyy',
    '...hhsssss..',
    '...hhssks...',
    '...hssssss..',
    '....sssmm...',
    '....tttt.g..',
    '...ttttt.g..',
    '...tttttssd.',
    '..bTTTTT..d.',
  ];
  const P_SIDE_LEGS = [
    ['..BTT.TT..d.', '...ss.ss....', '...ss.ss....', '..SSs.SSs...'],
    ['..BTT..TT.d.', '...ss..ss...', '..ss....ss..', '.SSs....SSs.'],
    ['..BTTTT...d.', '....sss.....', '....ss......', '...SSs......'],
  ];

  // ---------------------------------------------------------------- crabs
  const CRAB_A = [
    '.RR.w..w.RR.',
    'RR.Rk..kR.RR',
    '.R.RRRRRR.R.',
    '..RRrRRrRR..',
    '.RRRRRRRRRR.',
    '..DDDDDDDD..',
    '.D.D.DD.D.D.',
    'D..D....D..D',
  ];
  const CRAB_B = [
    'RR..w..w..RR',
    '.RR.k..k.RR.',
    '..RRRRRRRR..',
    '..RRrRRrRR..',
    '.RRRRRRRRRR.',
    '..DDDDDDDD..',
    '..D.D..D.D..',
    '.D..D..D..D.',
  ];
  const CRAB_PALS = {
    red: { R: '#e04030', r: '#ff9070', D: '#902018', w: '#fff', k: '#000' },
    blue: { R: '#3070e0', r: '#90c0ff', D: '#183888', w: '#fff', k: '#000' },
    armor: { R: '#7a7a96', r: '#d8d8f0', D: '#3a3a52', w: '#ffe040', k: '#000' },
    giant: { R: '#c82838', r: '#ffa080', D: '#701020', w: '#fff', k: '#000' },
    burrow: { R: '#b8783a', r: '#f0c890', D: '#6a4418', w: '#fff', k: '#000' },
  };

  // ---------------------------------------------------------------- kid
  const KID_DOWN = [
    '...hhhh...',
    '..hhhhhh..',
    '.hhsssshh.',
    '..skssks..',
    '..ssmmss..',
    '...ssss...',
    '..cccccc..',
    '.sccccccs.',
    '.sccCCccs.',
    '..pppppp..',
  ];
  const KID_DOWN_LEGS = [
    ['..pp..pp..', '..ss..ss..', '..ss..ss..', '.SSs..sSS.'],
    ['..pp..pp..', '..ss..ss..', '..ss..ss..', '......sSS.'],
    ['..pp..pp..', '..ss..ss..', '..ss..ss..', '.SSs......'],
  ];
  const KID_SIDE = [
    '...hhhh...',
    '..hhhhhh..',
    '..hhssss..',
    '..hssks...',
    '..hsssss..',
    '...ssss...',
    '...cccc...',
    '..cccccs..',
    '..ccccc...',
    '..ppppp...',
  ];
  const KID_SIDE_LEGS = [
    ['..pp.pp...', '..ss.ss...', '..ss.ss...', '.SSsSSs...'],
    ['..pp..pp..', '..ss...ss.', '.ss.....ss', 'SSs.....Ss'],
    ['..pp..ppp.', '..ss....sS', '..ss......', '.SSs......'], // kick!
  ];
  const KID_VARIANTS = [
    { h: '#f0d040', c: '#e83878', C: '#a82058', p: '#3050c0' },
    { h: '#402010', c: '#40c040', C: '#208020', p: '#e8e8e8' },
    { h: '#c05020', c: '#f8a020', C: '#b86810', p: '#7040a0' },
    { h: '#101010', c: '#8060f0', C: '#5038b0', p: '#e04040' },
  ];
  const KID_BASE = { s: '#f0b080', S: '#c88058', k: '#201820', m: '#c04050' };

  // ---------------------------------------------------------------- dog
  const DOG_A = [
    '............EE..',
    'T..........DDDD.',
    '.T........DDkDDN',
    '..DDDDDDDDDDDDD.',
    '..DddddddDDDtt..',
    '..DDDDDDDDDD....',
    '..dDDDDDDDDd....',
    '..DD.....DD.....',
    '..DD.....DD.....',
    '..kk.....kk.....',
  ];
  const DOG_B = [
    '............EE..',
    '.T.........DDDD.',
    'T.........DDkDDN',
    '..DDDDDDDDDDDDD.',
    '..DddddddDDDtt..',
    '..DDDDDDDDDD....',
    '..dDDDDDDDDd....',
    '.DD.......DD....',
    'DD.........DD...',
    'k...........k...',
  ];
  const DOG_PALS = {
    brown: { D: '#a06030', d: '#d8a070', E: '#603010', k: '#402010', N: '#101010', t: '#f06080', T: '#a06030' },
    golden: { D: '#e8b040', d: '#f8e0a0', E: '#b87820', k: '#805010', N: '#101010', t: '#f06080', T: '#e8b040' },
    spotty: { D: '#f0f0f0', d: '#ffffff', E: '#303030', k: '#606060', N: '#101010', t: '#f06080', T: '#303030' },
    black: { D: '#383040', d: '#686070', E: '#181018', k: '#181018', N: '#000000', t: '#f06080', T: '#383040' },
  };

  // ---------------------------------------------------------------- materials (8x8)
  const ICONS = {
    sand: [['........', '...yy...', '..yYyy..', '.yyyyYy.', 'yyYyyyyy', 'YYYYYYYY', '........', '........'],
      { y: '#f8d878', Y: '#c8a048' }],
    water: [['...b....', '...b....', '..bbb...', '.bbwbb..', '.bwbbb..', '.bbbbb..', '..bbb...', '........'],
      { b: '#3898f0', w: '#d0f0ff' }],
    shells: [['..pppp..', '.pPpPpP.', 'pPpPpPpp', 'pPpPpPpp', '.pPpPpp.', '..pPpp..', '...PP...', '........'],
      { p: '#ffb0c0', P: '#e07090' }],
    pebbles: [['........', '..gggg..', '.gwGggg.', 'gGGgggga', 'ggggggaa', '.ggggaa.', '..aaaa..', '........'],
      { g: '#a8a8b8', G: '#c8c8d8', w: '#ffffff', a: '#686878' }],
    wood: [['........', '........', '.wwwwww.', 'wWWwWWwW', 'wwWWwwWk', '.kkkkkk.', '........', '........'],
      { w: '#b88050', W: '#8a5830', k: '#583418' }],
    starfish: [['...oo...', '...oo...', 'oooOOooo', '.ooOOoo.', '..oOOo..', '.oo..oo.', 'oo....oo', '........'],
      { o: '#f88830', O: '#ffd060' }],
    bucket: [['........', '.kkkkkk.', 'kbbbbbbk', '.bwbbbb.', '.bbbbbb.', '.BbbbbB.', '..BBBB..', '........'],
      { k: '#404040', b: '#e83838', B: '#a01818', w: '#ff9090' }],
  };

  // ---------------------------------------------------------------- power-up glyphs (7x7)
  const PW = {
    superSpade: [['...g...', '..ggg..', '..gGg..', '...d...', '...d...', '...d...', '..ddd..'], { g: '#e8f0f8', G: '#a8b8c8', d: '#7a4a20' }],
    magicBucket: [['.k...k.', '.kkkkk.', 'bbbbbbb', '.bwbbb.', '.bbbbb.', '.bbbbb.', '..bbb..'], { k: '#fff', b: '#c060f0', w: '#f0c0ff' }],
    reinforced: [['.......', 'yyyYyyy', 'yyyYyyy', 'YYYYYYY', 'yYyyyYy', 'yYyyyYy', 'YYYYYYY'], { y: '#f8d878', Y: '#906030' }],
    tidal: [['.bbbbb.', 'bwwbwwb', 'bwbbbwb', 'bbwwwbb', 'bbbbbbb', '.bbbbb.', '..bbb..'], { b: '#3070f0', w: '#c0e8ff' }],
    repellent: [['x.....x', '.x...x.', 'RRxRxRR', '.RRxRR.', '.RxRxR.', '.x...x.', 'x.....x'], { R: '#e04030', x: '#ffffff' }],
    scarecrow: [['..yyy..', '..sks..', 'ccccccc', '...c...', '..ccc..', '...d...', '...d...'], { y: '#f8d860', s: '#f8b888', k: '#000', c: '#c04030', d: '#7a4a20' }],
    boots: [['..rr...', '..rr...', '..rr...', '..rrr..', '.rrrrr.', 'rrrrrrr', 'kkkkkkk'], { r: '#fff4e0', k: '#402010' }],
    golden: [['..yyy..', '.yYyYy.', 'yYyYyYy', 'yYyYyYy', '.yYyYy.', '..yyy..', '...Y...'], { y: '#ffe040', Y: '#c08010' }],
  };

  function build() {
    const S = {};
    const legsFor = (top, legs) => legs.map((l) => make(top.concat(l), PLAYER_PAL));
    S.player = {
      down: legsFor(P_DOWN_TOP, P_DOWN_LEGS),
      up: legsFor(P_UP_TOP, P_UP_LEGS),
      right: legsFor(P_SIDE_TOP, P_SIDE_LEGS),
    };
    S.player.left = S.player.right.map(flip);
    S.playerFlash = silhouette(S.player.down[0]);

    S.crab = {};
    for (const k in CRAB_PALS) {
      S.crab[k] = [make(CRAB_A, CRAB_PALS[k]), make(CRAB_B, CRAB_PALS[k])];
      if (k === 'giant') S.crab[k] = S.crab[k].map(scale2);
    }
    S.crabFlash = [silhouette(make(CRAB_A, CRAB_PALS.red)), silhouette(make(CRAB_B, CRAB_PALS.red))];
    S.crabFlashGiant = S.crabFlash.map(scale2);

    S.kid = KID_VARIANTS.map((v) => {
      const pal = Object.assign({}, KID_BASE, v);
      const down = KID_DOWN_LEGS.map((l) => make(KID_DOWN.concat(l), pal));
      const right = KID_SIDE_LEGS.map((l) => make(KID_SIDE.concat(l), pal));
      return { down, right, left: right.map(flip) };
    });

    S.dog = {};
    for (const k in DOG_PALS) {
      const r = [make(DOG_A, DOG_PALS[k]), make(DOG_B, DOG_PALS[k])];
      S.dog[k] = { right: r, left: r.map(flip) };
    }

    S.icon = {};
    for (const k in ICONS) S.icon[k] = make(ICONS[k][0], ICONS[k][1]);

    S.power = {};
    for (const k in PW) S.power[k] = make(PW[k][0], PW[k][1]);
    return S;
  }

  SD.Sprites = { build, make, flip, silhouette };
})();
