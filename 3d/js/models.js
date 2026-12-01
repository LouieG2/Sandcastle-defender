// ===================================================================
// 3D models - low-poly meshes built from primitives for everything in
// the game: castle structures, the builder, crabs, gulls, kids, dogs,
// pickups, power-ups, traps and beach props. No external assets.
// ===================================================================
(function () {
  const SD = window.SD;
  const SD3 = (SD.SD3 = SD.SD3 || {});

  // ---------------------------------------------------------------- world mapping
  // The simulation works in the original 480x290 pixel space. One 16px tile = 1 unit.
  SD3.X = (x) => (x - 240) / 16;
  SD3.Z = (y) => (y - 145) / 16;
  SD3.H = (z) => z / 16;
  SD3.hpx = (h) => (h / 16) * 1.3; // pixel-art structure heights -> 3D heights

  // ---------------------------------------------------------------- materials
  const matCache = {};
  function mat(color, o = {}) {
    const key = color + '|' + JSON.stringify(o);
    if (matCache[key]) return matCache[key];
    const m = new THREE.MeshStandardMaterial({
      color, flatShading: o.smooth ? false : true, roughness: o.rough !== undefined ? o.rough : 0.92, metalness: o.metal || 0,
      emissive: o.emissive || 0x000000, emissiveIntensity: o.ei !== undefined ? o.ei : 1,
      transparent: !!o.opacity && o.opacity < 1, opacity: o.opacity || 1, side: o.side || THREE.FrontSide,
    });
    matCache[key] = m;
    return m;
  }
  SD3.mat = mat;

  const SAND = { 1: 0xf0d49a, 2: 0xe6c27c, 3: 0xd8b070, keep: 0xf4dca8 };
  SD3.SAND = SAND;
  SD3.sandMat = (color) => new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 1 });

  function mesh(geo, material, x = 0, y = 0, z = 0, shadow = true) {
    const m = new THREE.Mesh(geo, material);
    m.position.set(x, y, z);
    m.castShadow = shadow;
    m.receiveShadow = true;
    return m;
  }
  SD3.mesh = mesh;

  const geoCache = {};
  function geo(key, make) {
    if (!geoCache[key]) geoCache[key] = make();
    return geoCache[key];
  }
  const box = (w, h, d) => geo('b' + w + ',' + h + ',' + d, () => new THREE.BoxGeometry(w, h, d));
  const cyl = (rt, rb, h, n = 10) => geo('c' + rt + ',' + rb + ',' + h + ',' + n, () => new THREE.CylinderGeometry(rt, rb, h, n));
  const sph = (r, a = 10, b = 8) => geo('s' + r + ',' + a + ',' + b, () => new THREE.SphereGeometry(r, a, b));
  const cone = (r, h, n = 8) => geo('k' + r + ',' + h + ',' + n, () => new THREE.ConeGeometry(r, h, n));
  const hemi = (r, a = 10, b = 6) => geo('h' + r + ',' + a + ',' + b, () => new THREE.SphereGeometry(r, a, b, 0, Math.PI * 2, 0, Math.PI / 2));
  const cylOpen = (rt, rb, h, n = 10) => geo('o' + rt + ',' + rb + ',' + h + ',' + n, () => new THREE.CylinderGeometry(rt, rb, h, n, 1, true));
  SD3.geo = { box, cyl, sph, cone, hemi };

  // star shape for starfish
  function starGeo(r1, r2, depth) {
    return geo('star' + r1 + ',' + r2 + ',' + depth, () => {
      const s = new THREE.Shape();
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2 + Math.PI / 2;
        const r = i % 2 ? r2 : r1;
        if (i === 0) s.moveTo(Math.cos(a) * r, Math.sin(a) * r);
        else s.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelSize: 0.015, bevelThickness: 0.015, bevelSegments: 1 });
      g.rotateX(-Math.PI / 2);
      return g;
    });
  }

  // scallop shell: a flattened, ribbed fan
  function shellMesh(color = 0xffb0c0, s = 1) {
    const g = new THREE.Group();
    const fan = mesh(cone(0.16 * s, 0.05 * s, 9), mat(color), 0, 0.03 * s, 0);
    fan.scale.set(1, 1, 0.75);
    g.add(fan);
    const hinge = mesh(box(0.08 * s, 0.04 * s, 0.05 * s), mat(color), 0, 0.02 * s, 0.13 * s);
    g.add(hinge);
    return g;
  }
  SD3.shellMesh = shellMesh;

  function starfishMesh(color = 0xff8a3c, s = 1) {
    const m = mesh(starGeo(0.2 * s, 0.08 * s, 0.03 * s), mat(color), 0, 0.02, 0);
    return m;
  }

  function flag(color, w = 0.36, h = 0.22) {
    const g = new THREE.Group();
    g.add(mesh(cyl(0.018, 0.018, 0.75, 5), mat(0x8a5a2a), 0, 0.375, 0));
    const pivot = new THREE.Group();
    pivot.position.set(0, 0.64, 0);
    const f = mesh(geo('flag' + w + h, () => new THREE.BoxGeometry(w, h, 0.015)), mat(color, { side: THREE.DoubleSide }), w / 2, 0, 0, true);
    pivot.add(f);
    g.add(pivot);
    g.userData.flag = pivot;
    return g;
  }

  function crenels(r, y, n, size, sandMat) {
    const g = new THREE.Group();
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      g.add(mesh(box(size, size * 1.1, size), sandMat, Math.cos(a) * r, y + size * 0.55, Math.sin(a) * r));
    }
    return g;
  }

  function cannon(color = 0x3a8ae8) {
    const g = new THREE.Group();
    g.add(mesh(sph(0.16, 8, 6), mat(0x4070b0), 0, 0.1, 0));
    const barrel = mesh(cyl(0.06, 0.08, 0.5, 8), mat(color, { rough: 0.5 }), 0.25, 0.14, 0);
    barrel.rotation.z = Math.PI / 2;
    g.add(barrel);
    g.add(mesh(cyl(0.085, 0.085, 0.05, 8), mat(0xe8f4ff), 0.49, 0.14, 0).rotateZ(Math.PI / 2));
    return g;
  }

  // ---------------------------------------------------------------- castle structures
  // returns a group centred on the slot footprint, sitting on y=0
  // parts: { flag, cannon, pinwheel, bridge, water }
  SD3.buildStructure = function (s, level, sandMat, opts = {}) {
    const g = new THREE.Group();
    const parts = {};
    const def = s.def;
    const H = SD3.hpx(def.h[level] || 0);
    const pebble = mat(0x9a9aa8);
    const ringColor = s.ring === 'outer' ? 0x3a78e0 : s.ring === 'outpost' ? 0x40c060 : 0xe84848;
    switch (s.type) {
      case 'wall': {
        g.add(mesh(box(1.0, H, 0.6), sandMat, 0, H / 2, 0));
        if (level >= 2) for (const x of [-0.34, 0, 0.34]) g.add(mesh(box(0.22, 0.16, 0.6), sandMat, x, H + 0.08, 0));
        if (level >= 3) {
          const pg = geo('pebble', () => new THREE.DodecahedronGeometry(0.075, 0));
          [[-0.32, 0.25], [0.05, 0.5], [0.3, 0.2], [-0.12, 0.75], [0.36, 0.7]].forEach(([x, y], i) => {
            g.add(mesh(pg, pebble, x, y * H, 0.3));
            g.add(mesh(pg, pebble, -x, y * H, -0.3).rotateY(i));
          });
          g.add(mesh(box(1.0, 0.07, 0.64), mat(0xc49a5c), 0, H * 0.45, 0));
        }
        if (s.orient === 'v') g.rotation.y = Math.PI / 2;
        break;
      }
      case 'tower': {
        g.add(mesh(cyl(0.4, 0.47, H, 10), sandMat, 0, H / 2, 0));
        g.add(mesh(cyl(0.44, 0.4, 0.08, 10), sandMat, 0, H + 0.02, 0));
        g.add(crenels(0.36, H + 0.04, 6, 0.15, sandMat));
        if (level >= 2) {
          g.add(mesh(box(0.07, 0.22, 0.05), mat(0x5a3a1a), 0, H * 0.62, 0.42, false));
          g.add(mesh(box(0.07, 0.22, 0.05), mat(0x5a3a1a), 0, H * 0.62, -0.42, false));
        }
        if (level >= 3) {
          const f = flag(ringColor);
          f.position.set(level >= 4 ? -0.2 : 0, H + 0.05, 0);
          g.add(f);
          parts.flag = f.userData.flag;
        }
        if (level >= 4) {
          const c = cannon();
          c.position.set(0.05, H + 0.04, 0);
          g.add(c);
          parts.cannon = c;
        }
        break;
      }
      case 'turret': {
        g.add(mesh(cyl(0.48, 0.52, H, 12), sandMat, 0, H / 2, 0));
        g.add(crenels(0.42, H, 8, 0.13, sandMat));
        if (level >= 2) {
          const pole = mesh(cyl(0.02, 0.02, 0.6, 5), mat(0x8a5a2a), 0, H + 0.3, 0);
          g.add(pole);
          const pw = new THREE.Group();
          pw.position.set(0, H + 0.58, 0.05);
          const cols = [0xff4060, 0xffe040, 0x40c0ff, 0x60e070];
          const tri = geo('pinblade', () => {
            const sh = new THREE.Shape();
            sh.moveTo(0, 0);
            sh.lineTo(0.22, 0.05);
            sh.lineTo(0.05, 0.2);
            sh.lineTo(0, 0);
            return new THREE.ShapeGeometry(sh);
          });
          cols.forEach((c, i) => {
            const b = mesh(tri, mat(c, { side: THREE.DoubleSide }), 0, 0, 0, false);
            b.rotation.z = (i * Math.PI) / 2;
            pw.add(b);
          });
          g.add(pw);
          parts.pinwheel = pw;
        }
        if (level >= 3) {
          const c = cannon(0x2a9ad0);
          c.position.set(0, H, 0);
          g.add(c);
          parts.cannon = c;
          if (parts.pinwheel) parts.pinwheel.position.x = -0.3;
        }
        break;
      }
      case 'keep': {
        const base = mesh(box(2.3, H, 2.3), sandMat, 0, H / 2, 0);
        g.add(base);
        // battlements around the top
        for (let i = 0; i < 7; i++) {
          const t = -1.05 + i * 0.35;
          for (const [x, z] of [[t, 1.08], [t, -1.08], [1.08, t], [-1.08, t]]) g.add(mesh(box(0.18, 0.2, 0.18), sandMat, x, H + 0.1, z));
        }
        // doorway facing the boardwalk
        g.add(mesh(box(0.5, 0.6, 0.06), mat(0x5a3818), 0, 0.3, 1.16, false));
        g.add(mesh(cyl(0.25, 0.25, 0.06, 10, 1), mat(0x5a3818), 0, 0.6, 1.16, false).rotateX(Math.PI / 2));
        if (level >= 2) {
          for (const [x, z] of [[-1.05, -1.05], [1.05, -1.05], [-1.05, 1.05], [1.05, 1.05]]) {
            const th = H * 1.3;
            g.add(mesh(cyl(0.4, 0.46, th, 10), sandMat, x, th / 2, z));
            g.add(crenels(0.36, th, 6, 0.13, sandMat).translateX(x).translateZ(z));
            if (level >= 4) g.add(mesh(cone(0.48, 0.6, 10), mat(level >= 5 ? 0x8040e0 : 0xe04848), x, th + 0.45, z));
          }
        }
        if (level >= 3) {
          const th = H * 1.75;
          g.add(mesh(cyl(0.55, 0.65, th, 12), sandMat, 0, th / 2, 0));
          g.add(crenels(0.5, th, 8, 0.15, sandMat));
          if (level >= 4) {
            const roof = mesh(cone(0.68, 0.95, 12), mat(level >= 5 ? 0xffc820 : 0x3a6ae0, level >= 5 ? { metal: 0.6, rough: 0.35, emissive: 0x402800 } : {}), 0, th + 0.6, 0);
            g.add(roof);
          }
          const f = flag(level >= 5 ? 0xffd020 : 0xe84848, 0.5, 0.3);
          f.position.set(0, th + (level >= 4 ? 0.95 : 0.1), 0);
          g.add(f);
          parts.flag = f.userData.flag;
        }
        if (level >= 5) {
          // golden shells set into the walls
          for (const x of [-0.6, 0.6]) {
            const sh = shellMesh(0xffd040, 1.2);
            sh.rotation.x = -Math.PI / 2;
            sh.position.set(x, H * 0.6, 1.16);
            g.add(sh);
          }
        }
        break;
      }
      case 'moat': {
        const trench = mesh(geo('moatTrench', () => new THREE.BoxGeometry(1.0, 0.04, 1.0)), mat(0x8a6430), 0, 0.0, 0, false);
        g.add(trench);
        const water = mesh(geo('moatWater', () => new THREE.BoxGeometry(1.0, 0.02, 1.0)), new THREE.MeshStandardMaterial({ color: 0x2c8ed0, transparent: true, opacity: 0.85, roughness: 0.2, metalness: 0.1 }), 0, 0.03, 0, false);
        g.add(water);
        parts.water = water;
        break;
      }
      case 'gate': {
        for (const x of [-0.42, 0.42]) {
          g.add(mesh(box(0.18, 0.75, 0.62), sandMat, x, 0.375, 0));
          g.add(mesh(box(0.22, 0.12, 0.66), sandMat, x, 0.8, 0));
        }
        const pivot = new THREE.Group();
        pivot.position.set(0, 0.06, 0.25);
        for (let i = 0; i < 6; i++) pivot.add(mesh(box(0.62, 0.06, 0.29), mat(i % 2 ? 0xc08848 : 0xa87038), 0, 0, 0.16 + i * 0.3));
        pivot.add(mesh(box(0.05, 0.08, 1.8), mat(0x6a4420), -0.27, 0.05, 0.9));
        pivot.add(mesh(box(0.05, 0.08, 1.8), mat(0x6a4420), 0.27, 0.05, 0.9));
        g.add(pivot);
        parts.bridge = pivot;
        pivot.rotation.x = opts.raised ? -Math.PI / 2 : 0;
        break;
      }
      case 'deco': {
        const mound = mesh(sph(0.26, 8, 5), sandMat, 0, -0.06, 0);
        mound.scale.set(1, 0.5, 1);
        g.add(mound);
        const sh = shellMesh(0xffa8c0, 1.1);
        sh.position.set(level >= 3 ? -0.25 : 0, 0.05, level >= 2 ? 0.15 : 0);
        g.add(sh);
        if (level >= 2) {
          const st = starfishMesh(0xff8a3c, 0.9);
          st.position.set(0.18, 0.06, -0.12);
          st.rotation.y = 0.4;
          g.add(st);
        }
        if (level >= 3) {
          g.add(mesh(cyl(0.18, 0.22, 0.5, 8), sandMat, 0.12, 0.25, -0.05));
          g.add(mesh(cone(0.24, 0.3, 8), mat(0xe04848), 0.12, 0.65, -0.05));
        }
        break;
      }
    }
    return { group: g, parts, height: H };
  };

  // a sandy lump left behind by a collapsed structure
  SD3.rubble = function (s, sandMat) {
    const g = new THREE.Group();
    const n = s.w * s.h * 3 + 2;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + s.id;
      const r = 0.15 + ((i * 37) % 10) / 30;
      const m = mesh(sph(0.16 + ((i * 13) % 5) / 40, 6, 4), sandMat, Math.cos(a) * r * s.w * 0.6, 0.02, Math.sin(a) * r * s.h * 0.6);
      m.scale.y = 0.6;
      g.add(m);
    }
    return g;
  };

  // ---------------------------------------------------------------- people
  // facing +Z; returns group with animated parts
  SD3.person = function (o = {}) {
    const skin = mat(o.skin || 0xf0b080);
    const shirt = mat(o.shirt || 0xf04848);
    const shorts = mat(o.shorts || 0x3060d0);
    const hair = mat(o.hair || 0x5a3010);
    const root = new THREE.Group();
    const body = new THREE.Group();
    root.add(body);
    const legs = [];
    for (const x of [-0.08, 0.08]) {
      const leg = new THREE.Group();
      leg.position.set(x, 0.34, 0);
      leg.add(mesh(box(0.11, 0.32, 0.12), skin, 0, -0.16, 0));
      body.add(leg);
      legs.push(leg);
    }
    body.add(mesh(box(0.3, 0.13, 0.18), shorts, 0, 0.38, 0));
    body.add(mesh(box(0.32, 0.27, 0.2), shirt, 0, 0.57, 0));
    const head = mesh(sph(0.15, 10, 8), skin, 0, 0.84, 0);
    body.add(head);
    body.add(mesh(hemi(0.158, 10, 5), hair, 0, 0.86, -0.015));
    // eyes
    body.add(mesh(sph(0.025, 5, 4), mat(0x201010), -0.055, 0.86, 0.135, false));
    body.add(mesh(sph(0.025, 5, 4), mat(0x201010), 0.055, 0.86, 0.135, false));
    if (o.hat) {
      body.add(mesh(cyl(0.26, 0.26, 0.025, 12), mat(o.hat), 0, 0.97, 0));
      body.add(mesh(cyl(0.12, 0.15, 0.12, 12), mat(o.hat), 0, 1.03, 0));
      body.add(mesh(cyl(0.152, 0.152, 0.03, 12), mat(0xe84848), 0, 1.0, 0));
    }
    const arms = [];
    for (const x of [-0.21, 0.21]) {
      const arm = new THREE.Group();
      arm.position.set(x, 0.68, 0);
      arm.add(mesh(box(0.09, 0.28, 0.09), skin, 0, -0.13, 0));
      body.add(arm);
      arms.push(arm);
    }
    return { root, body, legs, arms, head };
  };

  SD3.player = function () {
    const p = SD3.person({ shirt: 0xffd030, shorts: 0xe84848, hat: 0xfff0c0, hair: 0x6a3a10 });
    // spade in the right hand
    const spade = new THREE.Group();
    spade.position.set(0, -0.26, 0.04);
    spade.add(mesh(cyl(0.02, 0.02, 0.4, 5), mat(0xc08040), 0, 0, 0.18).rotateX(Math.PI / 2));
    spade.add(mesh(box(0.14, 0.02, 0.16), mat(0xd0d8e4, { metal: 0.6, rough: 0.4 }), 0, 0, 0.42));
    p.arms[1].add(spade);
    // bucket in the left hand
    const bucket = new THREE.Group();
    bucket.position.set(0, -0.34, 0.02);
    bucket.add(mesh(cylOpen(0.11, 0.08, 0.17, 10), mat(0x30a0f0, { side: THREE.DoubleSide }), 0, -0.07, 0));
    bucket.add(mesh(cyl(0.08, 0.08, 0.01, 10), mat(0x30a0f0), 0, -0.155, 0));
    const handle = mesh(geo('handle', () => new THREE.TorusGeometry(0.1, 0.008, 4, 10, Math.PI)), mat(0xffffff), 0, 0.0, 0, false);
    bucket.add(handle);
    const water = mesh(cyl(0.1, 0.1, 0.01, 10), mat(0x58c8ff, { emissive: 0x104060 }), 0, -0.03, 0, false);
    bucket.add(water);
    const sand = mesh(sph(0.1, 8, 4), mat(0xf0d080), 0, -0.02, 0, false);
    sand.scale.y = 0.5;
    bucket.add(sand);
    p.arms[0].add(bucket);
    p.spade = spade;
    p.bucket = bucket;
    p.water = water;
    p.sand = sand;
    return p;
  };

  const KID_COLORS = [
    { shirt: 0x48c070, shorts: 0x2040a0, hair: 0x201008 },
    { shirt: 0xff70b0, shorts: 0xffffff, hair: 0xf0d040 },
    { shirt: 0x40a8ff, shorts: 0xf0a020, hair: 0x8a3010 },
    { shirt: 0xb070ff, shorts: 0x40d0c0, hair: 0x101010 },
  ];
  SD3.kid = function (variant) {
    const p = SD3.person(Object.assign({ skin: variant % 2 ? 0xd89060 : 0xf8c090 }, KID_COLORS[variant % 4]));
    p.root.scale.setScalar(0.78);
    return p;
  };
  SD3.walker = function (w) {
    const p = SD3.person({ shirt: new THREE.Color(w.shirt).getHex(), hair: new THREE.Color(w.hair).getHex(), shorts: 0x405070 });
    if (w.ice) {
      const ice = new THREE.Group();
      ice.position.set(0, -0.3, 0.05);
      ice.add(mesh(cone(0.05, 0.14, 6), mat(0xd0a060), 0, 0, 0).rotateX(Math.PI));
      ice.add(mesh(sph(0.06, 6, 5), mat(0xffb0d0), 0, 0.08, 0));
      p.arms[1].add(ice);
      p.arms[1].rotation.x = -1.2;
    }
    return p;
  };

  // ---------------------------------------------------------------- crabs
  const CRAB_COLORS = { red: 0xe84030, blue: 0x3078e0, armor: 0xb05030, giant: 0xc02020, burrow: 0xb8783a };
  SD3.crab = function (type) {
    const root = new THREE.Group();
    const body = new THREE.Group();
    root.add(body);
    const c = mat(CRAB_COLORS[type] || 0xe84030);
    const dark = mat(type === 'blue' ? 0x1a4a9a : 0x901810);
    const shell = mesh(sph(0.3, 10, 6), c, 0, 0.2, 0);
    shell.scale.set(1, 0.48, 0.78);
    body.add(shell);
    if (type === 'armor') {
      const dome = mesh(hemi(0.3, 10, 5), mat(0xa0a8b8, { metal: 0.7, rough: 0.35 }), 0, 0.22, 0);
      dome.scale.set(1.05, 0.7, 0.85);
      body.add(dome);
      body.add(mesh(cone(0.05, 0.12, 5), mat(0xd0d8e8, { metal: 0.7 }), 0, 0.45, 0));
    }
    if (type === 'giant') {
      for (let i = 0; i < 5; i++) body.add(mesh(cone(0.045, 0.14, 5), dark, -0.2 + i * 0.1, 0.34, -0.05 - Math.abs(i - 2) * 0.04));
    }
    // eyes on stalks
    for (const x of [-0.09, 0.09]) {
      body.add(mesh(cyl(0.015, 0.015, 0.14, 4), dark, x, 0.33, 0.13));
      body.add(mesh(sph(0.045, 6, 5), mat(0xffffff), x, 0.41, 0.13));
      body.add(mesh(sph(0.022, 5, 4), mat(0x101010), x, 0.42, 0.165, false));
    }
    // claws
    const claws = [];
    for (const s of [-1, 1]) {
      const arm = new THREE.Group();
      arm.position.set(s * 0.22, 0.2, 0.16);
      arm.add(mesh(box(0.06, 0.06, 0.18), c, 0, 0, 0.07).rotateY(-s * 0.4));
      const pincer = new THREE.Group();
      pincer.position.set(s * 0.06, 0.02, 0.2);
      const top = mesh(sph(0.09, 7, 5), c, 0, 0.02, 0.03);
      top.scale.set(0.8, 0.55, 1.3);
      pincer.add(top);
      const jaw = mesh(sph(0.06, 6, 4), dark, 0, -0.04, 0.05);
      jaw.scale.set(0.7, 0.45, 1.3);
      pincer.add(jaw);
      pincer.userData.jaw = jaw;
      arm.add(pincer);
      body.add(arm);
      claws.push(arm);
    }
    // legs
    const legs = [];
    for (const s of [-1, 1])
      for (let i = 0; i < 3; i++) {
        const leg = new THREE.Group();
        leg.position.set(s * 0.22, 0.17, -0.1 + i * 0.1);
        const l = mesh(box(0.2, 0.035, 0.035), dark, s * 0.09, -0.05, 0);
        l.rotation.z = s * -0.6;
        leg.add(l);
        body.add(leg);
        legs.push(leg);
      }
    if (type === 'giant') root.scale.setScalar(2.3);
    // the hump of sand a burrowing crab pushes along underground
    let mound = null;
    if (type === 'burrow') {
      mound = mesh(hemi(0.4, 10, 5), mat(0xd8b070), 0, 0, 0);
      mound.scale.set(1, 0.45, 1.2);
      mound.visible = false;
      root.add(mound);
    }
    return { root, body, claws, legs, mound };
  };

  // ---------------------------------------------------------------- gull
  SD3.gull = function () {
    const root = new THREE.Group();
    const white = mat(0xf8f8f8), grey = mat(0xa8b0c0), beak = mat(0xf8a020);
    const b = mesh(sph(0.18, 8, 6), white, 0, 0, 0);
    b.scale.set(0.8, 0.75, 1.5);
    root.add(b);
    root.add(mesh(sph(0.11, 8, 6), white, 0, 0.1, 0.25));
    root.add(mesh(cone(0.04, 0.14, 5), beak, 0, 0.08, 0.4).rotateX(Math.PI / 2));
    root.add(mesh(sph(0.02, 4, 3), mat(0x101010), -0.06, 0.14, 0.31, false));
    root.add(mesh(sph(0.02, 4, 3), mat(0x101010), 0.06, 0.14, 0.31, false));
    root.add(mesh(box(0.14, 0.03, 0.18), grey, 0, 0.02, -0.3));
    const wings = [];
    for (const s of [-1, 1]) {
      const w = new THREE.Group();
      w.position.set(s * 0.1, 0.06, 0);
      const m = mesh(box(0.45, 0.025, 0.2), grey, s * 0.23, 0, 0);
      w.add(m);
      w.add(mesh(box(0.12, 0.028, 0.18), mat(0x303038), s * 0.42, 0, -0.01));
      root.add(w);
      wings.push(w);
    }
    const loot = new THREE.Group();
    loot.position.set(0, -0.18, 0.05);
    root.add(loot);
    return { root, wings, loot };
  };

  // ---------------------------------------------------------------- pelican
  SD3.pelican = function () {
    const root = new THREE.Group();
    const white = mat(0xf4f4f4), grey = mat(0xc8ccd4), dark = mat(0x404048), beak = mat(0xf0a030);
    const b = mesh(sph(0.3, 10, 7), white, 0, 0, 0);
    b.scale.set(0.85, 0.75, 1.55);
    root.add(b);
    root.add(mesh(cyl(0.07, 0.09, 0.3, 6), white, 0, 0.15, 0.4).rotateX(-0.7));
    root.add(mesh(sph(0.13, 8, 6), white, 0, 0.27, 0.52));
    root.add(mesh(sph(0.025, 4, 3), mat(0x101010), -0.08, 0.31, 0.58, false));
    root.add(mesh(sph(0.025, 4, 3), mat(0x101010), 0.08, 0.31, 0.58, false));
    root.add(mesh(box(0.08, 0.04, 0.55), beak, 0, 0.26, 0.86));
    const pouch = mesh(sph(0.1, 8, 5), mat(0xe8a040), 0, 0.17, 0.82);
    pouch.scale.set(0.7, 0.8, 2.2);
    root.add(pouch);
    root.add(mesh(box(0.2, 0.04, 0.25), grey, 0, 0.02, -0.5));
    const wings = [];
    for (const s of [-1, 1]) {
      const w = new THREE.Group();
      w.position.set(s * 0.18, 0.08, 0);
      w.add(mesh(box(0.8, 0.03, 0.34), grey, s * 0.4, 0, 0));
      w.add(mesh(box(0.22, 0.035, 0.3), dark, s * 0.86, 0, -0.02));
      root.add(w);
      wings.push(w);
    }
    const loot = new THREE.Group();
    loot.position.set(0, 0.15, 0.8);
    root.add(loot);
    return { root, wings, loot, pouch };
  };

  // ---------------------------------------------------------------- dog
  const DOG = { brown: [0xa86030, 0x6a3818], black: [0x303034, 0x18181c], spotty: [0xf4f0e8, 0x303030], golden: [0xe8b050, 0xb07a30] };
  SD3.dog = function (breed) {
    const [c1, c2] = DOG[breed] || DOG.brown;
    const a = mat(c1), b = mat(c2);
    const root = new THREE.Group();
    const body = new THREE.Group();
    root.add(body);
    body.add(mesh(box(0.24, 0.22, 0.52), a, 0, 0.34, 0));
    if (breed === 'spotty') {
      body.add(mesh(box(0.25, 0.1, 0.14), b, 0, 0.42, -0.1));
      body.add(mesh(box(0.25, 0.08, 0.1), b, 0.01, 0.3, 0.12));
    }
    const head = new THREE.Group();
    head.position.set(0, 0.5, 0.3);
    head.add(mesh(box(0.2, 0.2, 0.2), a, 0, 0, 0));
    head.add(mesh(box(0.12, 0.1, 0.14), a, 0, -0.04, 0.15));
    head.add(mesh(sph(0.03, 5, 4), mat(0x101010), 0, -0.01, 0.23, false));
    head.add(mesh(box(0.06, 0.12, 0.04), b, -0.1, 0.08, -0.04).rotateZ(0.3));
    head.add(mesh(box(0.06, 0.12, 0.04), b, 0.1, 0.08, -0.04).rotateZ(-0.3));
    head.add(mesh(sph(0.022, 4, 3), mat(0x101010), -0.05, 0.04, 0.1, false));
    head.add(mesh(sph(0.022, 4, 3), mat(0x101010), 0.05, 0.04, 0.1, false));
    body.add(head);
    const legs = [];
    for (const [x, z] of [[-0.08, 0.18], [0.08, 0.18], [-0.08, -0.18], [0.08, -0.18]]) {
      const leg = new THREE.Group();
      leg.position.set(x, 0.25, z);
      leg.add(mesh(box(0.07, 0.25, 0.07), a, 0, -0.12, 0));
      body.add(leg);
      legs.push(leg);
    }
    const tail = new THREE.Group();
    tail.position.set(0, 0.42, -0.26);
    tail.add(mesh(box(0.04, 0.04, 0.18), b, 0, 0.05, -0.07).rotateX(0.6));
    body.add(tail);
    const bucket = new THREE.Group();
    bucket.position.set(0, -0.1, 0.25);
    bucket.add(mesh(cyl(0.1, 0.075, 0.15, 8), mat(0x30a0f0), 0, -0.07, 0));
    head.add(bucket);
    return { root, body, legs, tail, head, bucket };
  };

  // ---------------------------------------------------------------- beach ball
  SD3.ball = function () {
    const g = new THREE.SphereGeometry(0.24, 12, 8).toNonIndexed();
    const pos = g.attributes.position;
    const cols = [];
    const pal = [0xff4040, 0xffffff, 0x3080ff, 0xffffff, 0xffd020, 0xffffff].map((c) => new THREE.Color(c));
    for (let i = 0; i < pos.count; i += 3) {
      const x = (pos.getX(i) + pos.getX(i + 1) + pos.getX(i + 2)) / 3;
      const z = (pos.getZ(i) + pos.getZ(i + 1) + pos.getZ(i + 2)) / 3;
      const k = Math.floor(((Math.atan2(z, x) + Math.PI) / (Math.PI * 2)) * 6) % 6;
      for (let j = 0; j < 3; j++) cols.push(pal[k].r, pal[k].g, pal[k].b);
    }
    g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
    const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, flatShading: true }));
    m.castShadow = true;
    const root = new THREE.Group();
    root.add(m);
    return { root, ball: m };
  };

  // ---------------------------------------------------------------- pickups
  SD3.pickup = function (kind) {
    const root = new THREE.Group();
    const inner = new THREE.Group();
    root.add(inner);
    switch (kind) {
      case 'shells': {
        const s = shellMesh(0xffb0c0, 1.2);
        s.rotation.x = -0.5;
        inner.add(s);
        break;
      }
      case 'pebbles': {
        const pg = geo('pebble2', () => new THREE.DodecahedronGeometry(0.09, 0));
        [[0, 0, 0, 0x9a9aa8], [0.12, 0, 0.05, 0x80808c], [0.04, 0, -0.1, 0xb4b0a8]].forEach(([x, y, z, c]) => inner.add(mesh(pg, mat(c), x, 0.07 + y, z)));
        break;
      }
      case 'wood': {
        inner.add(mesh(cyl(0.06, 0.07, 0.5, 7), mat(0xa07040), 0, 0.07, 0).rotateZ(Math.PI / 2).rotateX(0.4));
        inner.add(mesh(cyl(0.03, 0.03, 0.15, 5), mat(0x8a5a2a), 0.05, 0.13, 0.06).rotateX(0.9));
        break;
      }
      case 'starfish': {
        inner.add(starfishMesh(0xff7a30, 1.0));
        break;
      }
      case 'bucket': {
        inner.add(mesh(cyl(0.15, 0.11, 0.24, 10), mat(0x30a0f0), 0, 0.12, 0));
        inner.add(mesh(geo('bhandle', () => new THREE.TorusGeometry(0.14, 0.012, 4, 10, Math.PI)), mat(0xffffff), 0, 0.24, 0));
        break;
      }
      case 'sand': {
        const m = mesh(sph(0.16, 8, 5), mat(0xf0d080), 0, 0.02, 0);
        m.scale.y = 0.55;
        inner.add(m);
        break;
      }
      case 'water': {
        inner.add(mesh(sph(0.12, 8, 6), mat(0x58c8ff, { emissive: 0x104870, rough: 0.2 }), 0, 0.15, 0));
        break;
      }
    }
    return { root, inner };
  };

  SD3.powerup = function (kind, iconCanvas) {
    const def = SD.POWERS[kind];
    const root = new THREE.Group();
    const col = new THREE.Color(def.color);
    const orb = new THREE.Mesh(sph(0.3, 14, 10), new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 0.45, transparent: true, opacity: 0.45, roughness: 0.1 }));
    root.add(orb);
    const cache = (SD3.powerTex = SD3.powerTex || {});
    let tex = cache[kind];
    if (!tex) {
      tex = cache[kind] = new THREE.CanvasTexture(iconCanvas);
      tex.magFilter = THREE.NearestFilter;
      tex.minFilter = THREE.NearestFilter;
    }
    const spr = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: true }));
    spr.scale.set(0.38, 0.38, 1);
    root.add(spr);
    const ring = new THREE.Mesh(geo('pring', () => new THREE.TorusGeometry(0.36, 0.025, 6, 20)), new THREE.MeshBasicMaterial({ color: col }));
    ring.rotation.x = Math.PI / 2;
    root.add(ring);
    return { root, orb, ring };
  };

  SD3.treasure = function () {
    const root = new THREE.Group();
    const xm = new THREE.Group();
    const red = new THREE.MeshStandardMaterial({ color: 0xe02020, emissive: 0x600000 });
    xm.add(mesh(box(0.7, 0.02, 0.12), red, 0, 0.015, 0).rotateY(Math.PI / 4));
    xm.add(mesh(box(0.7, 0.02, 0.12), red, 0, 0.015, 0).rotateY(-Math.PI / 4));
    root.add(xm);
    const mound = mesh(sph(0.3, 8, 5), mat(0xc89a58), 0, 0, 0);
    mound.scale.y = 0.3;
    root.add(mound);
    const chest = new THREE.Group();
    chest.add(mesh(box(0.5, 0.3, 0.34), mat(0x8a5020), 0, 0.15, 0));
    chest.add(mesh(box(0.52, 0.05, 0.36), mat(0xffc830, { metal: 0.7, rough: 0.3 }), 0, 0.28, 0));
    const lid = new THREE.Group();
    lid.position.set(0, 0.3, -0.17);
    lid.add(mesh(box(0.5, 0.1, 0.34), mat(0x9a5a28), 0, 0.05, 0.17));
    chest.add(lid);
    const gold = mesh(box(0.42, 0.06, 0.28), new THREE.MeshStandardMaterial({ color: 0xffd840, emissive: 0xa07000, metalness: 0.6, roughness: 0.3 }), 0, 0.3, 0, false);
    chest.add(gold);
    root.add(chest);
    return { root, xm, mound, chest, lid, red };
  };

  SD3.sandTrap = function () {
    const root = new THREE.Group();
    const pit = mesh(geo('pit', () => new THREE.CircleGeometry(0.42, 14)), mat(0x9a7038), 0, 0.012, 0, false);
    pit.rotation.x = -Math.PI / 2;
    root.add(pit);
    const swirl = mesh(geo('swirl', () => new THREE.TorusGeometry(0.28, 0.03, 4, 16)), mat(0x7a5428), 0, 0.02, 0, false);
    swirl.rotation.x = Math.PI / 2;
    root.add(swirl);
    const rim = mesh(geo('rim', () => new THREE.TorusGeometry(0.45, 0.07, 5, 16)), mat(0xd8b070), 0, 0.02, 0);
    rim.rotation.x = Math.PI / 2;
    root.add(rim);
    const marks = [];
    for (let i = 0; i < 3; i++) {
      const m = mesh(sph(0.05, 5, 4), mat(0xf0d088), -0.15 + i * 0.15, 0.06, 0.48);
      root.add(m);
      marks.push(m);
    }
    return { root, swirl, marks };
  };

  SD3.shellMine = function () {
    const root = new THREE.Group();
    const s = shellMesh(0xffc0d0, 1.3);
    root.add(s);
    const light = mesh(sph(0.04, 6, 4), new THREE.MeshBasicMaterial({ color: 0xff2020 }), 0, 0.1, 0, false);
    root.add(light);
    const boom = new THREE.Mesh(sph(1, 14, 10), new THREE.MeshBasicMaterial({ color: 0xfff0c0, transparent: true, opacity: 0.6 }));
    boom.visible = false;
    root.add(boom);
    return { root, light, boom, shell: s };
  };

  SD3.waterShot = function () {
    const root = new THREE.Group();
    root.add(new THREE.Mesh(sph(0.09, 8, 6), new THREE.MeshStandardMaterial({ color: 0x80d8ff, emissive: 0x2080c0, roughness: 0.1 })));
    return { root };
  };
  SD3.dropping = function () {
    const root = new THREE.Group();
    root.add(new THREE.Mesh(sph(0.06, 6, 5), mat(0xf8f8f0)));
    return { root };
  };

  // ---------------------------------------------------------------- props
  SD3.umbrella = function (u) {
    const root = new THREE.Group();
    root.add(mesh(cyl(0.03, 0.03, 1.4, 6), mat(0xe8e8e8), 0, 0.7, 0));
    const canopy = new THREE.Group();
    canopy.position.y = 1.35;
    const g = new THREE.ConeGeometry(0.95, 0.35, 10, 1, true).toNonIndexed();
    const c1 = new THREE.Color(u.c1), c2 = new THREE.Color(u.c2);
    const cols = [];
    const pos = g.attributes.position;
    for (let i = 0; i < pos.count; i += 3) {
      const x = (pos.getX(i) + pos.getX(i + 1) + pos.getX(i + 2)) / 3;
      const z = (pos.getZ(i) + pos.getZ(i + 1) + pos.getZ(i + 2)) / 3;
      const k = Math.floor(((Math.atan2(z, x) + Math.PI) / (Math.PI * 2)) * 10) % 2;
      const c = k ? c1 : c2;
      for (let j = 0; j < 3; j++) cols.push(c.r, c.g, c.b);
    }
    g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
    const cm = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, side: THREE.DoubleSide, roughness: 0.8 }));
    cm.castShadow = true;
    canopy.add(cm);
    root.add(canopy);
    // towel underneath
    const towel = mesh(box(0.7, 0.02, 1.3), mat(u.c1 === '#e84848' ? 0x40b0e0 : 0xff80b0), 0.75, 0.01, 0.2, false);
    root.add(towel);
    root.add(mesh(box(0.7, 0.021, 0.16), mat(0xffffff), 0.75, 0.011, -0.25, false));
    return { root, canopy };
  };

  SD3.rock = function (r) {
    const g = new THREE.Group();
    const m = mesh(geo('rock', () => new THREE.DodecahedronGeometry(0.5, 0)), mat(0x8a8478), 0, 0.15, 0);
    m.scale.set(r.w / 16 + 0.25, 0.75, r.h / 16 + 0.35);
    m.rotation.y = r.x;
    g.add(m);
    const m2 = mesh(geo('rock2', () => new THREE.DodecahedronGeometry(0.3, 0)), mat(0x9c968a), r.w / 40, 0.1, 0.15);
    g.add(m2);
    const weed = mesh(sph(0.15, 6, 4), mat(0x3a8a40), -r.w / 40, 0.08, 0.2);
    weed.scale.y = 0.4;
    g.add(weed);
    return g;
  };

  SD3.lifeguard = function () {
    const g = new THREE.Group();
    const wood = mat(0xf0f0f0), red = mat(0xe03030);
    for (const [x, z] of [[-0.6, -0.4], [0.6, -0.4], [-0.6, 0.4], [0.6, 0.4]]) g.add(mesh(box(0.1, 1.6, 0.1), wood, x, 0.8, z));
    g.add(mesh(box(1.5, 0.1, 1.1), wood, 0, 1.6, 0));
    g.add(mesh(box(1.3, 0.8, 0.9), red, 0, 2.05, -0.05));
    g.add(mesh(box(1.5, 0.08, 1.2), mat(0xffffff), 0, 2.5, -0.05));
    g.add(mesh(box(0.5, 0.12, 0.02), mat(0xffffff), 0, 2.1, 0.41, false));
    g.add(mesh(box(0.12, 0.5, 0.02), mat(0xffffff), 0, 2.1, 0.41, false));
    // ladder
    for (let i = 0; i < 5; i++) g.add(mesh(box(0.5, 0.05, 0.05), wood, 0, 0.3 + i * 0.3, 0.75));
    g.add(mesh(box(0.05, 1.7, 0.05), wood, -0.25, 0.8, 0.75).rotateX(-0.25));
    g.add(mesh(box(0.05, 1.7, 0.05), wood, 0.25, 0.8, 0.75).rotateX(-0.25));
    const f = flag(0xf8d020, 0.5, 0.3);
    f.position.set(0.6, 2.5, -0.4);
    g.add(f);
    g.userData.flag = f.userData.flag;
    g.userData.flagMesh = f.userData.flag.children[0];
    return g;
  };

  SD3.palm = function (seed) {
    const g = new THREE.Group();
    const trunkMat = mat(0xa07a48);
    const lean = 0.25 + (seed % 3) * 0.08;
    let x = 0, y = 0;
    for (let i = 0; i < 7; i++) {
      const seg = mesh(cyl(0.13 - i * 0.008, 0.16 - i * 0.008, 0.6, 7), trunkMat, x, y + 0.3, 0);
      seg.rotation.z = -lean * (i / 7);
      g.add(seg);
      x += Math.sin(lean * (i / 7)) * 0.6;
      y += Math.cos(lean * (i / 7)) * 0.57;
    }
    const top = new THREE.Group();
    top.position.set(x, y, 0);
    const leaf = mat(0x38a048, { side: THREE.DoubleSide });
    for (let i = 0; i < 7; i++) {
      const l = mesh(geo('leaf', () => {
        const s = new THREE.Shape();
        s.moveTo(0, 0);
        s.quadraticCurveTo(0.8, 0.35, 1.7, -0.3);
        s.quadraticCurveTo(0.8, 0.05, 0, 0);
        return new THREE.ShapeGeometry(s);
      }), leaf, 0, 0, 0);
      l.rotation.set(-Math.PI / 2 + 0.25, 0, 0);
      const holder = new THREE.Group();
      holder.rotation.y = (i / 7) * Math.PI * 2;
      holder.rotation.z = 0;
      holder.add(l);
      top.add(holder);
    }
    for (let i = 0; i < 3; i++) top.add(mesh(sph(0.09, 6, 5), mat(0x6a4a20), Math.cos(i * 2) * 0.12, -0.12, Math.sin(i * 2) * 0.12));
    g.add(top);
    g.userData.top = top;
    return g;
  };

  SD3.cloud = function (w) {
    const g = new THREE.Group();
    const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, flatShading: true, emissive: 0x606870 });
    const n = 4 + Math.floor(w / 15);
    for (let i = 0; i < n; i++) {
      const s = mesh(sph(0.9 + (i % 3) * 0.35, 7, 5), m, (i - n / 2) * 0.9, (i % 2) * 0.4, (i % 3) * 0.3, false);
      g.add(s);
    }
    g.scale.set(1.4, 0.8, 1);
    g.userData.mat = m;
    return g;
  };
})();
