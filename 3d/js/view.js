// ===================================================================
// View - the three.js scene. Reads the (unchanged) simulation state
// every frame and mirrors it in 3D: beach, sea & tide, castle,
// creatures, pickups, particles, weather and the camera.
// ===================================================================
(function () {
  const SD = window.SD;
  const U = SD.U;
  const SD3 = SD.SD3;
  const { X, Z, H } = SD3;

  const TAU = Math.PI * 2;
  const angLerp = (a, b, k) => {
    let d = ((b - a + Math.PI) % TAU + TAU) % TAU - Math.PI;
    return a + d * k;
  };
  const colorCache = new Map();
  function parseColor(str) {
    let c = colorCache.get(str);
    if (!c) {
      const m = /^rgba?\(([^)]+)\)$/.exec(str);
      if (m) {
        const p = m[1].split(',').map((v) => parseFloat(v));
        c = new THREE.Color(p[0] / 255, p[1] / 255, p[2] / 255);
      } else c = new THREE.Color(str);
      colorCache.set(str, c);
    }
    return c;
  }

  // dashed corner brackets for empty building plots
  function bracketTexture(dotted) {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d');
    g.fillStyle = '#fff';
    if (dotted) {
      for (let i = 4; i < 60; i += 8) {
        g.fillRect(i, 4, 4, 4);
        g.fillRect(i, 56, 4, 4);
      }
    } else {
      const L = 18, T = 5;
      for (const [x, y, sx, sy] of [[3, 3, 1, 1], [61, 3, -1, 1], [3, 61, 1, -1], [61, 61, -1, -1]]) {
        g.fillRect(sx > 0 ? x : x - L, sy > 0 ? y : y - T, L, T);
        g.fillRect(sx > 0 ? x : x - T, sy > 0 ? y : y - L, T, L);
      }
    }
    const t = new THREE.CanvasTexture(c);
    return t;
  }

  function sandTexture() {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d');
    g.fillStyle = '#ffffff';
    g.fillRect(0, 0, 128, 128);
    for (let i = 0; i < 2600; i++) {
      const v = 200 + Math.floor(Math.random() * 55);
      g.fillStyle = `rgb(${v},${v - 6},${v - 18})`;
      g.fillRect(Math.random() * 128, Math.random() * 128, 1 + Math.random() * 2, 1 + Math.random() * 2);
    }
    for (let i = 0; i < 60; i++) {
      g.fillStyle = 'rgba(255,255,255,0.9)';
      g.fillRect(Math.random() * 128, Math.random() * 128, 1, 1);
    }
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(40, 40);
    return t;
  }

  class View {
    constructor(canvas) {
      const r = (this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true }));
      r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      r.shadowMap.enabled = true;
      r.shadowMap.type = THREE.PCFSoftShadowMap;
      this.scene = new THREE.Scene();
      this.camera = new THREE.PerspectiveCamera(42, 1.5, 0.1, 500);
      this.camPos = new THREE.Vector3(0, 16, 22);
      this.camLook = new THREE.Vector3(0, 0, 0);
      this.camMode = 0; // 0 follow, 1 overview, 2 close
      this.zoom = 1;
      this.frame = 0;
      this.time = 0;
      this.last = performance.now();
      this.ents = {};
      this.slotRecs = new Map();
      this.castleRef = null;
      this.ghosts = new Map();
      this.v3 = new THREE.Vector3();

      this.buildLights();
      this.buildSky();
      this.buildGround();
      this.buildSea();
      this.buildProps();
      this.buildCastleLayer();
      this.buildParticles();
      this.effects = new SD3.Effects(this.scene);
      this.chunkGeo = new THREE.BoxGeometry(1, 1, 1);
      this.chunkMats = new Map();
    }

    setSize(w, h) {
      this.renderer.setSize(w, h, false);
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
    }

    // ---------------------------------------------------------------- setup
    buildLights() {
      const s = this.scene;
      this.hemi = new THREE.HemisphereLight(0xd8eeff, 0xb89a68, 0.55);
      s.add(this.hemi);
      const sun = (this.sun = new THREE.DirectionalLight(0xfff0d8, 0.85));
      sun.position.set(-9, 20, 9);
      sun.castShadow = true;
      sun.shadow.mapSize.set(2048, 2048);
      const sc = sun.shadow.camera;
      sc.left = -22; sc.right = 22; sc.top = 18; sc.bottom = -18; sc.near = 1; sc.far = 60;
      sun.shadow.bias = -0.0008;
      sun.shadow.normalBias = 0.02;
      s.add(sun);
      s.add(sun.target);
      this.ambient = new THREE.AmbientLight(0xffffff, 0.08);
      s.add(this.ambient);
    }

    buildSky() {
      const g = new THREE.SphereGeometry(320, 24, 12);
      const cols = [];
      const pos = g.attributes.position;
      this.skyTop = new THREE.Color(0x3d8fe8);
      this.skyHor = new THREE.Color(0xc4ecff);
      for (let i = 0; i < pos.count; i++) cols.push(0, 0, 0);
      g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
      this.sky = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false }));
      this.scene.add(this.sky);
      this.scene.fog = new THREE.Fog(0xc4ecff, 60, 230);
      this.paintSky(0);
      // sun disc
      const sunDisc = new THREE.Mesh(new THREE.CircleGeometry(10, 20), new THREE.MeshBasicMaterial({ color: 0xfff6d0, fog: false }));
      sunDisc.position.set(-90, 120, -250);
      sunDisc.lookAt(0, 0, 0);
      this.scene.add(sunDisc);
      this.sunDisc = sunDisc;
    }

    paintSky(storm) {
      const top = this.skyTop.clone().lerp(new THREE.Color(0x384050), storm);
      const hor = this.skyHor.clone().lerp(new THREE.Color(0x8890a0), storm);
      const pos = this.sky.geometry.attributes.position, col = this.sky.geometry.attributes.color;
      const c = new THREE.Color();
      for (let i = 0; i < pos.count; i++) {
        const k = U.clamp(pos.getY(i) / 200, 0, 1);
        c.copy(hor).lerp(top, Math.pow(k, 0.6));
        col.setXYZ(i, c.r, c.g, c.b);
      }
      col.needsUpdate = true;
      this.scene.fog.color.copy(hor);
      this.paintedStorm = storm;
    }

    groundY(x, z) {
      // the beach shelves away under the sea
      let y = z < -8 ? (z + 8) * 0.14 : 0;
      if (z > 10.5) y += (z - 10.5) * 0.05;
      return y;
    }

    buildGround() {
      const g = new THREE.PlaneGeometry(220, 160, 110, 80);
      g.rotateX(-Math.PI / 2);
      g.translate(0, 0, -30);
      const pos = g.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i), z = pos.getZ(i);
        let y = this.groundY(x, z);
        // gentle dunes beyond the play area
        if (Math.abs(x) > 17 || z > 11) y += (Math.sin(x * 0.4) * Math.cos(z * 0.5) + 1) * 0.15 * U.clamp((Math.abs(x) - 17) / 4 + (z > 11 ? 1 : 0), 0, 1);
        pos.setY(i, y);
      }
      g.computeVertexNormals();
      const m = new THREE.MeshStandardMaterial({ color: 0xecca8e, map: sandTexture(), roughness: 1 });
      const ground = new THREE.Mesh(g, m);
      ground.receiveShadow = true;
      this.scene.add(ground);
    }

    buildSea() {
      // columns: fine across the play area (one per 2px tide column), coarse outside
      const xs = [-150, -80, -40, -24];
      for (let i = 0; i < 240; i++) xs.push(X(i * 2 + 1));
      xs.push(24, 40, 80, 150);
      this.seaXs = xs;
      const rows = 5;
      this.seaRows = rows;
      const n = xs.length * rows;
      const g = new THREE.BufferGeometry();
      const pos = new Float32Array(n * 3);
      const col = new Float32Array(n * 3);
      const rowCols = [[0.78, 0.96, 0.95], [0.4, 0.84, 0.88], [0.17, 0.62, 0.8], [0.08, 0.42, 0.7], [0.05, 0.25, 0.52]];
      for (let j = 0; j < xs.length; j++)
        for (let k = 0; k < rows; k++) {
          const v = j * rows + k;
          col.set(rowCols[k], v * 3);
        }
      const idx = [];
      for (let j = 0; j < xs.length - 1; j++)
        for (let k = 0; k < rows - 1; k++) {
          const a = j * rows + k, b = (j + 1) * rows + k;
          idx.push(a, a + 1, b, b, a + 1, b + 1);
        }
      g.setIndex(idx);
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      this.seaGeo = g;
      const m = new THREE.MeshStandardMaterial({ vertexColors: true, transparent: true, opacity: 0.86, roughness: 0.25, metalness: 0.15, flatShading: false, side: THREE.DoubleSide });
      this.sea = new THREE.Mesh(g, m);
      this.sea.receiveShadow = true;
      this.scene.add(this.sea);

      // foam strip along the waterline
      const fg = new THREE.BufferGeometry();
      const fpos = new Float32Array(xs.length * 3 * 3);
      const fcol = new Float32Array(xs.length * 3 * 4);
      for (let j = 0; j < xs.length; j++) {
        fcol.set([1, 1, 1, 0], (j * 3) * 4);
        fcol.set([1, 1, 1, 0.95], (j * 3 + 1) * 4);
        fcol.set([1, 1, 1, 0.0], (j * 3 + 2) * 4);
      }
      const fidx = [];
      for (let j = 0; j < xs.length - 1; j++)
        for (let k = 0; k < 2; k++) {
          const a = j * 3 + k, b = (j + 1) * 3 + k;
          fidx.push(a, a + 1, b, b, a + 1, b + 1);
        }
      fg.setIndex(fidx);
      fg.setAttribute('position', new THREE.BufferAttribute(fpos, 3));
      fg.setAttribute('color', new THREE.BufferAttribute(fcol, 4));
      this.foam = new THREE.Mesh(fg, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
      this.foam.renderOrder = 2;
      this.scene.add(this.foam);

      // wet sand left behind by the receding surge
      const wg = new THREE.BufferGeometry();
      const wpos = new Float32Array(xs.length * 2 * 3);
      const widx = [];
      for (let j = 0; j < xs.length - 1; j++) {
        const a = j * 2, b = (j + 1) * 2;
        widx.push(a, a + 1, b, b, a + 1, b + 1);
      }
      wg.setIndex(widx);
      wg.setAttribute('position', new THREE.BufferAttribute(wpos, 3));
      this.wet = new THREE.Mesh(wg, new THREE.MeshBasicMaterial({ color: 0x8a6430, transparent: true, opacity: 0.28, depthWrite: false, side: THREE.DoubleSide }));
      this.wet.renderOrder = 1;
      this.scene.add(this.wet);

      // a happy swimmer and a sailboat far out
      const sw = new THREE.Group();
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.1, 6, 14), SD3.mat(0xf84868));
      ring.rotation.x = Math.PI / 2;
      sw.add(ring);
      sw.add(SD3.mesh(SD3.geo.sph(0.15, 8, 6), SD3.mat(0xf0b080), 0, 0.2, 0));
      sw.add(SD3.mesh(SD3.geo.hemi(0.155, 8, 4), SD3.mat(0x402010), 0, 0.22, 0));
      this.scene.add(sw);
      this.swimmer = sw;
      const boat = new THREE.Group();
      boat.add(SD3.mesh(SD3.geo.box(3, 0.6, 1), SD3.mat(0xffffff), 0, 0.3, 0));
      boat.add(SD3.mesh(SD3.geo.cyl(0.06, 0.06, 4, 5), SD3.mat(0x8a5a2a), 0, 2.4, 0));
      const sail = new THREE.Mesh(new THREE.ShapeGeometry(new THREE.Shape([new THREE.Vector2(0, 0), new THREE.Vector2(1.6, 0), new THREE.Vector2(0, 3.4)])), SD3.mat(0xff6040, { side: THREE.DoubleSide }));
      sail.position.set(0.1, 0.8, 0);
      boat.add(sail);
      boat.position.set(0, 0, -70);
      this.scene.add(boat);
      this.boat = boat;
    }

    updateSea(tide, dt) {
      const xs = this.seaXs, rows = this.seaRows;
      const pos = this.seaGeo.attributes.position.array;
      const fpos = this.foam.geometry.attributes.position.array;
      const wpos = this.wet.geometry.attributes.position.array;
      const t = this.time;
      const big = (tide.wave && tide.wave.big) || tide.giant;
      const adv = tide.advancing();
      const crestH = big ? 1.4 : 0.06 + U.clamp(tide.surge / 60, 0, 1) * 0.25;
      const swell = tide.bigWaveT >= 0 && tide.bigWaveT < 6 ? (1 - tide.bigWaveT / 6) * 1.5 : 0;
      for (let j = 0; j < xs.length; j++) {
        const x = xs[j];
        const fi = U.clamp(Math.round((x * 16 + 240 - 1) / 2), 0, 239);
        const fz = Z(tide.fronts[fi]);
        const wz = Z(tide.wet[fi]);
        const zr = [fz, fz - (big ? 1.2 : 0.4), fz - (big ? 3.2 : 1.6), Math.min(fz - 6, -14), -170];
        for (let k = 0; k < rows; k++) {
          const v = (j * rows + k) * 3;
          let y = 0.05;
          if (k === 1) y += crestH * (0.75 + 0.25 * Math.sin(x * 0.7 + t * 3));
          if (k === 2) y += crestH * 0.35 + 0.05 * Math.sin(x * 0.5 - t * 1.6);
          if (k === 3) y += 0.08 * Math.sin(x * 0.3 + t * 1.2) + swell;
          pos[v] = x;
          pos[v + 1] = y;
          pos[v + 2] = zr[k];
        }
        // foam: thin bright band hugging the front, wider while the surge advances
        const fw = adv ? 0.55 : 0.3;
        const f = j * 9;
        fpos[f] = x; fpos[f + 1] = 0.07; fpos[f + 2] = fz + 0.12;
        fpos[f + 3] = x; fpos[f + 4] = 0.08 + (big ? crestH * 0.6 : 0); fpos[f + 5] = fz - 0.12 - (big ? 0.6 : 0);
        fpos[f + 6] = x; fpos[f + 7] = 0.09 + (big ? crestH : 0.02); fpos[f + 8] = fz - fw - (big ? 1.0 : 0) - 0.15 * (1 + Math.sin(x * 2.3 + t * 4));
        const w = j * 6;
        wpos[w] = x; wpos[w + 1] = 0.012; wpos[w + 2] = Math.max(fz, wz);
        wpos[w + 3] = x; wpos[w + 4] = 0.012; wpos[w + 5] = fz - 0.05;
      }
      this.seaGeo.attributes.position.needsUpdate = true;
      this.seaGeo.computeVertexNormals();
      this.seaGeo.computeBoundingSphere();
      this.foam.geometry.attributes.position.needsUpdate = true;
      this.foam.geometry.computeBoundingSphere();
      this.wet.geometry.attributes.position.needsUpdate = true;
      this.wet.geometry.computeBoundingSphere();
      // swimmer & boat
      const sx = 300 + Math.sin(t * 0.2) * 40;
      this.swimmer.visible = tide.L > 40;
      this.swimmer.position.set(X(sx), 0.05 + Math.sin(t * 2) * 0.06, Z(tide.L - 34));
      this.boat.position.x = ((t * 0.8) % 220) - 110;
      this.boat.position.y = Math.sin(t * 0.9) * 0.15 - 0.3;
      this.boat.rotation.z = Math.sin(t * 0.7) * 0.05;
    }

    buildProps() {
      const s = this.scene;
      this.props = new THREE.Group();
      s.add(this.props);
      // boardwalk along the back of the beach
      const bw = new THREE.Group();
      const z0 = Z(272), z1 = Z(292);
      for (let i = 0; i < 8; i++) {
        const z = z0 + ((z1 - z0) / 8) * (i + 0.5);
        bw.add(SD3.mesh(new THREE.BoxGeometry(70, 0.1, (z1 - z0) / 8 - 0.03), SD3.mat(i % 2 ? 0xb88850 : 0xa87a44), 0, 0.05, z));
      }
      for (let x = -34; x <= 34; x += 2) {
        bw.add(SD3.mesh(SD3.geo.box(0.12, 0.8, 0.12), SD3.mat(0xf4f0e8), x, 0.45, z1 + 0.1));
      }
      bw.add(SD3.mesh(new THREE.BoxGeometry(70, 0.1, 0.16), SD3.mat(0xf4f0e8), 0, 0.85, z1 + 0.1));
      this.props.add(bw);
      // beach huts and an ice cream stand behind the boardwalk
      const hutCols = [0xff7090, 0x60b8ff, 0xffd84a, 0x70d890, 0xc890ff];
      for (let i = 0; i < 9; i++) {
        const x = -24 + i * 6 + (i % 2) * 0.6;
        const hut = new THREE.Group();
        hut.add(SD3.mesh(SD3.geo.box(2.4, 2, 2), SD3.mat(hutCols[i % 5]), 0, 1, 0));
        const roof = SD3.mesh(SD3.geo.cone(2.0, 1.0, 4), SD3.mat(0xf8f4ec), 0, 2.5, 0);
        roof.rotation.y = Math.PI / 4;
        hut.add(roof);
        hut.add(SD3.mesh(SD3.geo.box(0.8, 1.4, 0.05), SD3.mat(0xffffff), 0, 0.7, -1.01));
        hut.position.set(x, this.groundY(x, z1 + 3), z1 + 3.2);
        this.props.add(hut);
      }
      // palms around the edges
      this.palms = [];
      [[-17.5, 3], [-18.5, -2], [17.8, 6.5], [18.6, 0], [-16.8, 9.8], [16.5, 10.5], [-22, 6], [22, 3]].forEach(([x, z], i) => {
        const p = SD3.palm(i);
        p.position.set(x, 0, z);
        p.rotation.y = i * 1.3;
        this.props.add(p);
        this.palms.push(p);
      });
      // a couple of rock jetties in the surf
      [[-20, -9], [21, -10]].forEach(([x, z]) => {
        for (let i = 0; i < 5; i++) {
          const r = SD3.mesh(new THREE.DodecahedronGeometry(0.9 + (i % 2) * 0.3, 0), SD3.mat(0x7a756c), x + (i % 2) * 0.5, -0.2, z - i * 1.4);
          r.rotation.set(i, i * 2, 0);
          this.props.add(r);
        }
      });
      // world objects that are rebuilt on reset
      this.worldGroup = new THREE.Group();
      s.add(this.worldGroup);
      this.worldRef = null;
      // footprints
      const fpGeo = new THREE.CircleGeometry(0.06, 6);
      fpGeo.rotateX(-Math.PI / 2);
      fpGeo.scale(1, 1, 1.7);
      this.footprints = new THREE.InstancedMesh(fpGeo, new THREE.MeshBasicMaterial({ color: 0xc8a060 }), 140);
      this.footprints.count = 0;
      s.add(this.footprints);
      // clouds
      this.clouds = [];
      for (let i = 0; i < 6; i++) {
        const c = SD3.cloud(30 + i * 6);
        c.position.set(0, 18 + (i % 3) * 3, -45 - i * 9);
        s.add(c);
        this.clouds.push(c);
      }
      // tidal protection shield
      const sc = document.createElement('canvas');
      sc.width = 64;
      sc.height = 64;
      const sg = sc.getContext('2d');
      const grad = sg.createLinearGradient(0, 0, 0, 64);
      grad.addColorStop(0, 'rgba(160,240,255,0)');
      grad.addColorStop(0.7, 'rgba(120,220,255,0.6)');
      grad.addColorStop(1, 'rgba(200,250,255,0.95)');
      sg.fillStyle = grad;
      sg.fillRect(0, 0, 64, 64);
      sg.fillStyle = 'rgba(255,255,255,0.8)';
      for (let y = 8; y < 64; y += 10) sg.fillRect(0, y, 64, 1);
      const stex = new THREE.CanvasTexture(sc);
      stex.wrapS = THREE.RepeatWrapping;
      stex.repeat.set(4, 1);
      this.shieldTex = stex;
      this.shield = new THREE.Mesh(new THREE.CylinderGeometry(9, 9, 1.8, 40, 1, true, -0.75, 1.5), new THREE.MeshBasicMaterial({ map: stex, transparent: true, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }));
      this.shield.rotation.y = Math.PI;
      this.shield.position.set(0, 0.9, Z(92) + 9);
      this.shield.visible = false;
      s.add(this.shield);
    }

    // rebuilt whenever the world resets (new game)
    syncWorld(world) {
      if (this.worldRef !== world || this.worldDunes !== world.dunes) {
        this.worldRef = world;
        this.worldDunes = world.dunes;
        const g = this.worldGroup;
        while (g.children.length) g.remove(g.children[0]);
        this.duneMeshes = world.dunes.map((d) => {
          const grp = new THREE.Group();
          const m = SD3.mesh(SD3.geo.hemi(1, 14, 6), SD3.mat(0xf8dc98), 0, 0, 0);
          grp.add(m);
          const sparkles = [];
          for (let i = 0; i < 5; i++) {
            const sp = new THREE.Mesh(new THREE.OctahedronGeometry(0.06, 0), new THREE.MeshBasicMaterial({ color: 0xffffff }));
            grp.add(sp);
            sparkles.push(sp);
          }
          grp.position.set(X(d.x), 0, Z(d.y));
          g.add(grp);
          return { grp, m, sparkles };
        });
        for (const p of world.pools) {
          const pg = new THREE.Group();
          const water = new THREE.Mesh(new THREE.CircleGeometry(1, 20), new THREE.MeshStandardMaterial({ color: 0x40a8e0, roughness: 0.15, transparent: true, opacity: 0.85 }));
          water.rotation.x = -Math.PI / 2;
          water.position.y = 0.025;
          water.scale.set(p.rx / 16 + 0.1, p.ry / 16 + 0.1, 1);
          pg.add(water);
          for (let i = 0; i < 12; i++) {
            const a = (i / 12) * TAU;
            const r = SD3.mesh(new THREE.DodecahedronGeometry(0.12 + (i % 3) * 0.04, 0), SD3.mat(i % 2 ? 0x8a8478 : 0xa09a8c), Math.cos(a) * (p.rx / 16 + 0.2), 0.04, Math.sin(a) * (p.ry / 16 + 0.2));
            pg.add(r);
          }
          pg.position.set(X(p.x), 0, Z(p.y));
          g.add(pg);
        }
        for (const r of world.rocks) {
          const m = SD3.rock(r);
          m.position.set(X(r.x + r.w / 2), 0, Z(r.y + r.h / 2));
          g.add(m);
        }
        this.umbrellas = world.umbrellas.map((u) => {
          const m = SD3.umbrella(u);
          m.root.position.set(X(u.x), 0, Z(u.y));
          g.add(m.root);
          return m;
        });
        this.lifeguard = SD3.lifeguard();
        this.lifeguard.position.set(X(world.lifeguard.x), 0, Z(world.lifeguard.y));
        this.lifeguard.rotation.y = -0.35;
        g.add(this.lifeguard);
        this.holeMap = new Map();
      }
      const t = this.time;
      world.dunes.forEach((d, i) => {
        const dm = this.duneMeshes[i];
        const k = d.amount / d.max;
        dm.m.scale.set(d.rx / 16 + 0.25, 0.12 + 0.5 * k, d.ry / 16 + 0.2);
        dm.sparkles.forEach((sp, j) => {
          const a = j * 1.7 + d.x;
          sp.visible = k > 0.05 && Math.sin(t * 3 + j * 2.1 + i) > 0.2;
          sp.position.set(Math.cos(a) * (d.rx / 16) * 0.6, 0.15 + 0.45 * k + Math.sin(t * 2 + j) * 0.05, Math.sin(a) * (d.ry / 16) * 0.5);
          sp.rotation.y = t * 3;
        });
      });
      // dog-dug holes
      const seen = new Set();
      for (const h of world.holes) {
        let m = this.holeMap.get(h);
        if (!m) {
          m = SD3.mesh(SD3.geo.hemi(0.5, 10, 4), SD3.mat(0xd8b070), X(h.x), 0, Z(h.y));
          this.worldGroup.add(m);
          this.holeMap.set(h, m);
        }
        m.scale.set(1, 0.2 + 0.4 * (h.amount / h.max), 0.7);
        seen.add(h);
      }
      for (const [h, m] of this.holeMap) if (!seen.has(h)) { this.worldGroup.remove(m); this.holeMap.delete(h); }
      // umbrellas sway in the wind
      this.umbrellas.forEach((u, i) => {
        const wu = world.umbrellas[i];
        u.canopy.rotation.z = (Math.sin(world.time * 1.7 + wu.phase) * 1.2 + world.wind * 0.04) * 0.05;
      });
      // lifeguard flag colour shows the storm warning
      const lf = this.lifeguard.userData.flagMesh;
      lf.material = SD3.mat(world.stormOn ? 0xe02020 : 0xf8d020, { side: THREE.DoubleSide });
      this.lifeguard.userData.flag.rotation.y = Math.sin(world.flagT * 5) * 0.4 - world.wind * 0.01;
      for (const p of this.palms) p.userData.top.rotation.z = Math.sin(t * 0.8 + p.position.x) * 0.04 + world.wind * 0.002;
      // clouds drift with the wind
      world.clouds.forEach((c, i) => {
        const m = this.clouds[i];
        if (!m) return;
        m.position.x = X(c.x) * 2.4;
        m.userData.mat.color.setScalar(1 - world.storm * 0.45);
        m.userData.mat.emissive.setScalar(0.38 - world.storm * 0.25);
      });
      // footprints
      const fp = this.footprints;
      const mtx = new THREE.Matrix4();
      const q = new THREE.Quaternion();
      const yAxis = new THREE.Vector3(0, 1, 0);
      const one = new THREE.Vector3(1, 1, 1);
      let n = 0;
      for (const f of world.footprints) {
        if (n >= 140) break;
        const yaw = f.dir === 'left' || f.dir === 'right' ? Math.PI / 2 : 0;
        q.setFromAxisAngle(yAxis, yaw);
        mtx.compose(this.v3.set(X(f.x), 0.012, Z(f.y)), q, one.setScalar(Math.min(1, f.t / 2)));
        fp.setMatrixAt(n++, mtx);
      }
      fp.count = n;
      fp.instanceMatrix.needsUpdate = true;
    }

    // ---------------------------------------------------------------- castle
    buildCastleLayer() {
      this.castleGroup = new THREE.Group();
      this.scene.add(this.castleGroup);
      this.hintMat = new THREE.MeshBasicMaterial({ map: bracketTexture(false), color: 0x8a5a20, transparent: true, depthWrite: false });
      this.hintMatMoat = new THREE.MeshBasicMaterial({ map: bracketTexture(true), color: 0x2a70a0, transparent: true, depthWrite: false });
      this.hintGeo = new THREE.PlaneGeometry(0.96, 0.96).rotateX(-Math.PI / 2);
      // selection box + ghost preview
      this.selBox = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1)), new THREE.LineBasicMaterial({ color: 0xffffff }));
      this.selBox.visible = false;
      this.scene.add(this.selBox);
      this.ghostMat = new THREE.MeshBasicMaterial({ color: 0xfff4c0, transparent: true, opacity: 0.35, depthWrite: false });
      this.ghostHolder = new THREE.Group();
      this.scene.add(this.ghostHolder);
      this.trapMarker = new THREE.Mesh(this.hintGeo, new THREE.MeshBasicMaterial({ map: bracketTexture(false), color: 0x80f0ff, transparent: true, depthWrite: false }));
      this.trapMarker.visible = false;
      this.scene.add(this.trapMarker);
    }

    slotBaseColor(s, level) {
      if (s.type === 'keep') return SD3.SAND.keep;
      if (s.type === 'deco') return SD3.SAND[1];
      return SD3.SAND[Math.min(3, Math.max(1, level))];
    }

    syncCastle(castle, game, showHints) {
      if (castle !== this.castleRef || castle.slots !== this.slotsRef) {
        // new castle, or the same castle reset for a new game (fresh slot objects)
        this.castleRef = castle;
        this.slotsRef = castle.slots;
        this.ghosts.clear();
        while (this.castleGroup.children.length) this.castleGroup.remove(this.castleGroup.children[0]);
        this.slotRecs = new Map();
      }
      const t = this.time;
      const stage = game.stage;
      const wet = new THREE.Color(0x9a7440);
      const hintPulse = 0.35 + 0.25 * Math.sin(t * 3);
      const xray = (game.state === 'playing' || game.state === 'paused') && this.camMode !== 1;
      this.hintMat.opacity = hintPulse;
      this.hintMatMoat.opacity = hintPulse * 0.8;
      for (const s of castle.slots) {
        let rec = this.slotRecs.get(s);
        if (!rec) {
          rec = { root: new THREE.Group(), key: '', model: null, parts: {}, mat: SD3.sandMat(0xf0d49a), rubble: null, hint: null, bridgeA: s.raised ? 1 : 0 };
          rec.root.position.set(X(s.cx), 0, Z(s.cy));
          this.castleGroup.add(rec.root);
          this.slotRecs.set(s, rec);
        }
        const key = s.level + '';
        if (key !== rec.key) {
          rec.key = key;
          if (rec.model) rec.root.remove(rec.model);
          rec.model = null;
          rec.parts = {};
          if (s.level > 0) {
            const b = SD3.buildStructure(s, s.level, rec.mat, { raised: s.raised });
            rec.model = b.group;
            rec.parts = b.parts;
            rec.height = b.height;
            rec.root.add(b.group);
            rec.bridgeA = s.raised ? 1 : 0;
          }
        }
        if (rec.model) {
          // weathering: damaged sand darkens and slumps
          const r = s.maxHp ? U.clamp(s.hp / s.maxHp, 0, 1) : 1;
          rec.mat.color.set(this.slotBaseColor(s, s.level)).lerp(wet, (1 - r) * 0.7);
          // see-through when it hides the builder from the camera
          const pl = game.player;
          const hides = xray && s.type !== 'moat' && s.cy > pl.y && s.cy - pl.y < (s.type === 'keep' ? 80 : 60) && Math.abs(s.cx - pl.x) < 10 + s.pw / 2;
          const op = U.approach(rec.mat.opacity, hides ? 0.4 : 1, 0.08);
          if (op !== rec.mat.opacity) {
            rec.mat.opacity = op;
            const tr = op < 0.999;
            if (tr !== rec.mat.transparent) { rec.mat.transparent = tr; rec.mat.depthWrite = !tr; rec.mat.needsUpdate = true; }
          }
          if (s.hitT > 0) rec.mat.emissive.setRGB(0.5, 0.12, 0.05);
          else if (game.powerActive && game.powerActive('golden') && game.state === 'playing') rec.mat.emissive.setRGB(0.07, 0.05, 0.0);
          else rec.mat.emissive.setRGB(0, 0, 0);
          let sy = 0.8 + 0.2 * r;
          if (s.anim > 0) sy *= Math.max(0.05, U.easeOutBack(1 - s.anim));
          if (s.type === 'moat' || s.type === 'gate') sy = 1;
          rec.model.scale.set(1, sy, 1);
          const p = rec.parts;
          if (p.flag) p.flag.rotation.y = Math.sin(t * 5 + s.id) * 0.35 - 0.3;
          if (p.pinwheel) p.pinwheel.rotation.z += 0.15;
          if (p.cannon) p.cannon.rotation.y = angLerp(p.cannon.rotation.y, -s.aim, 0.2);
          if (p.bridge) {
            rec.bridgeA = U.approach(rec.bridgeA, s.raised ? 1 : 0, 0.06);
            p.bridge.rotation.x = -rec.bridgeA * Math.PI * 0.48;
          }
          if (p.water) {
            p.water.visible = s.fill > 0.05 && game.tide.frontAt(s.cx) < s.py;
            p.water.material.opacity = 0.35 + 0.55 * s.fill;
            p.water.position.y = 0.0 + 0.035 * s.fill + Math.sin(t * 2 + s.id) * 0.004;
          }
        }
        // rubble from collapsed structures
        const showRubble = s.level === 0 && s.rubble > 0;
        if (showRubble && !rec.rubble) {
          rec.rubble = SD3.rubble(s, SD3.mat(0xc8a060));
          rec.root.add(rec.rubble);
        }
        if (rec.rubble) {
          rec.rubble.visible = showRubble;
          if (showRubble) rec.rubble.scale.setScalar(U.clamp(s.rubble / 4, 0.2, 1));
        }
        // build hints on empty unlocked plots
        const hint = showHints && s.level === 0 && s.unlock <= stage && s.type !== 'keep';
        if (hint && !rec.hint) {
          rec.hint = new THREE.Mesh(this.hintGeo, s.type === 'moat' ? this.hintMatMoat : this.hintMat);
          rec.hint.position.y = 0.02;
          rec.hint.scale.set(s.w, 1, s.h);
          rec.root.add(rec.hint);
        }
        if (rec.hint) rec.hint.visible = hint;
      }
    }

    syncSelection(game) {
      const playing = game.state === 'playing' || game.state === 'paused';
      const p = game.player;
      const s = playing ? p.target : null;
      const t = this.time;
      this.selBox.visible = false;
      this.ghostHolder.visible = false;
      this.trapMarker.visible = false;
      if (!playing) return;
      if (!s) {
        if (game.stage >= 3) {
          const spot = game.trapSpot();
          if (spot) {
            this.trapMarker.visible = true;
            this.trapMarker.position.set(X(spot.x), 0.03, Z(spot.y));
            this.trapMarker.material.color.set(Math.floor(t * 4) % 2 ? 0xffffff : 0x80f0ff);
          }
        }
        return;
      }
      const castle = game.castle;
      const info = castle.nextInfo(s, game.stage);
      const rec = this.slotRecs.get(s);
      const curH = s.level > 0 ? (rec && rec.height) || SD3.hpx(s.def.h[s.level] || 0) : 0;
      let h = Math.max(curH, 0.15);
      if (info && !info.locked) h = Math.max(h, SD3.hpx(s.def.h[info.level] || 0));
      h += 0.15;
      this.selBox.visible = true;
      this.selBox.position.set(X(s.cx), h / 2, Z(s.cy));
      this.selBox.scale.set(s.w * 1.04, h, s.h * 1.04);
      this.selBox.material.color.set(Math.floor(t * 4) % 2 ? 0xffffff : 0xffe040);
      if (info && !info.locked && s.type !== 'moat') {
        const key = s.id + '|' + info.level + '|' + castle.slots.length;
        let gm = this.ghosts.get(key);
        if (!gm) {
          gm = SD3.buildStructure(s, info.level, this.ghostMat, { raised: false }).group;
          gm.traverse((o) => {
            if (o.isMesh) { o.material = this.ghostMat; o.castShadow = false; o.receiveShadow = false; }
          });
          this.ghosts.set(key, gm);
        }
        while (this.ghostHolder.children.length) this.ghostHolder.remove(this.ghostHolder.children[0]);
        this.ghostHolder.add(gm);
        this.ghostHolder.position.set(X(s.cx), 0.002, Z(s.cy));
        this.ghostHolder.scale.set(1.02, 1.01, 1.02);
        this.ghostHolder.visible = true;
        this.ghostMat.opacity = 0.28 + 0.14 * Math.sin(t * 8);
      }
    }

    // ---------------------------------------------------------------- entities
    sync(name, list, create, update) {
      let map = this.ents[name];
      if (!map) map = this.ents[name] = new Map();
      const f = this.frame;
      for (const e of list) {
        if (e.dead) continue;
        let rec = map.get(e);
        if (!rec) {
          rec = create(e);
          rec.yaw = 0;
          rec.px = e.x;
          rec.py = e.y;
          this.scene.add(rec.root);
          map.set(e, rec);
        }
        rec.seen = f;
        update(e, rec);
        rec.px = e.x;
        rec.py = e.y;
      }
      for (const [e, rec] of map)
        if (rec.seen !== f) {
          this.scene.remove(rec.root);
          map.delete(e);
        }
    }
    // turn to face the direction of travel
    heading(rec, e, k = 0.25, offset = 0) {
      const dx = e.x - rec.px, dy = e.y - rec.py;
      if (dx * dx + dy * dy > 0.0004) rec.yaw = angLerp(rec.yaw, Math.atan2(dx, dy) + offset, k);
      rec.root.rotation.y = rec.yaw;
      return Math.hypot(dx, dy);
    }
    walkAnim(p, phase, amt) {
      const a = Math.sin(phase) * amt;
      p.legs[0].rotation.x = a;
      p.legs[1].rotation.x = -a;
      p.arms[0].rotation.x = -a * 0.8;
      p.arms[1].rotation.x = a * 0.8;
    }

    syncEntities(game) {
      const t = this.time;
      const S = game.sprites;

      // ---- the builder
      const pl = game.player;
      this.sync('player', game.state === 'title' ? [] : [pl], () => SD3.player(), (p, r) => {
        r.root.visible = !p.washed && game.state !== 'gameover';
        r.root.position.set(X(p.x), p.inWater ? -0.22 : 0, Z(p.y));
        const want = { down: 0, up: Math.PI, left: -Math.PI / 2, right: Math.PI / 2 }[p.dir];
        r.yaw = angLerp(r.yaw, want, 0.3);
        r.root.rotation.y = r.yaw;
        r.body.rotation.x = 0;
        r.body.position.y = 0;
        if (p.moving) this.walkAnim(r, p.walkT * 13, 0.7);
        else this.walkAnim(r, 0, 0);
        if (p.actionT > 0) {
          // digging / scooping / repairing: chop the spade down
          r.arms[1].rotation.x = -0.6 + Math.sin(t * 18) * 0.6;
          r.arms[0].rotation.x = -0.4;
          r.body.rotation.x = 0.25;
          r.body.position.y = -0.03;
        }
        if (p.swingT > 0) {
          const k = 1 - p.swingT / 0.22;
          r.arms[1].rotation.x = -2.6 + k * 3.2;
          r.body.rotation.x = 0.15;
        }
        r.bucket.visible = p.hasBucket;
        r.water.visible = p.inv.water > 0;
        r.water.position.y = -0.14 + 0.11 * (p.inv.water / p.cap('water'));
        r.sand.visible = false;
      });

      // ---- crabs
      this.sync('crabs', game.crabs, (c) => SD3.crab(c.type), (c, r) => {
        const sink = c.trapped > 0 ? -0.08 : 0;
        r.root.position.set(X(c.x), H(c.z || 0) + sink, Z(c.y));
        if (c.attacking && !c.dying) {
          r.yaw = angLerp(r.yaw, Math.atan2(c.attacking.cx - c.x, c.attacking.cy - c.y), 0.2);
          r.root.rotation.y = r.yaw;
          for (const cl of r.claws) cl.rotation.x = -0.3 + Math.sin(t * 16 + cl.position.x * 10) * 0.45;
        } else {
          const moved = this.heading(r, c, 0.2, Math.PI / 2);
          for (const cl of r.claws) cl.rotation.x = Math.sin(t * 4) * 0.1;
          r.legs.forEach((l, i) => (l.rotation.x = moved > 0.01 ? Math.sin(t * 30 + i * 1.7) * 0.5 : 0));
        }
        if (r.mound) {
          // underground: only the moving hump of sand shows; then it climbs out
          const under = c.underground && !c.dying;
          r.mound.visible = under || c.surfaceT > 0;
          r.body.visible = !under;
          if (under) r.mound.scale.set(1, 0.4 + Math.sin(t * 14) * 0.06, 1.2);
          r.body.position.y = c.surfaceT > 0 ? -0.35 * (c.surfaceT / 0.8) : 0;
        }
        if (c.dying) {
          r.body.rotation.z += 0.35;
          r.body.rotation.x += 0.2;
          if (c.body) r.root.rotation.y = -c.angle; // thrown by Matter.js (js/physics.js)
        }
        const pop = c.flash > 0 ? 1.25 : 1;
        r.body.scale.setScalar(pop);
      });

      // ---- gulls
      this.sync('gulls', game.gulls, () => SD3.gull(), (g, r) => {
        r.root.position.set(X(g.x), H(g.z || 0) + 0.3, Z(g.y));
        this.heading(r, g, 0.12);
        const flap = g.state === 'dive' ? Math.sin(t * 6) * 0.25 + 0.5 : Math.sin(t * 11 + g.x * 0.1) * 0.65;
        r.wings[0].rotation.z = flap;
        r.wings[1].rotation.z = -flap;
        r.root.rotation.z = U.clamp((g.vx || 0) * -0.004, -0.3, 0.3);
        if (g.loot && !r.lootKind) {
          r.lootKind = g.loot.kind;
          const m = SD3.pickup(g.loot.kind === 'starfish' ? 'starfish' : g.loot.kind);
          m.root.scale.setScalar(0.8);
          r.loot.add(m.root);
        } else if (!g.loot && r.lootKind) {
          r.lootKind = null;
          while (r.loot.children.length) r.loot.remove(r.loot.children[0]);
        }
      });

      // ---- pelicans
      this.sync('pelicans', game.pelicans, () => SD3.pelican(), (pe, r) => {
        r.root.position.set(X(pe.x), H(pe.z || 0) + 0.35, Z(pe.y));
        this.heading(r, pe, 0.08);
        const flap = pe.state === 'dive' ? Math.sin(t * 4) * 0.2 + 0.35 : Math.sin(t * 6 + pe.x * 0.1) * 0.5;
        r.wings[0].rotation.z = flap;
        r.wings[1].rotation.z = -flap;
        r.root.rotation.z = U.clamp((pe.vx || 0) * -0.004, -0.3, 0.3);
        r.pouch.scale.y = pe.loot ? 1.4 : 0.8;
        const kind = pe.loot ? pe.loot.kind : null;
        if (kind !== r.lootKind) {
          r.lootKind = kind;
          while (r.loot.children.length) r.loot.remove(r.loot.children[0]);
          if (kind) {
            const m = SD3.pickup(kind);
            m.root.scale.setScalar(0.7);
            r.loot.add(m.root);
          }
        }
      });

      // ---- kids
      this.sync('kids', game.kids, (k) => SD3.kid(k.variant), (k, r) => {
        r.root.position.set(X(k.x), H(k.z || 0), Z(k.y));
        const moved = this.heading(r, k, 0.2);
        this.walkAnim(r, k.t * 12, moved > 0.05 ? 0.7 : 0);
        if (k.kickT > 0) {
          r.legs[1].rotation.x = -1.2 * Math.sin((1 - k.kickT / 0.6) * Math.PI);
          r.arms[0].rotation.x = -1.2;
          r.arms[1].rotation.x = -1.2;
        }
        if (k.state === 'flee') {
          r.arms[0].rotation.z = -2.6;
          r.arms[1].rotation.z = 2.6;
        } else {
          r.arms[0].rotation.z = 0;
          r.arms[1].rotation.z = 0;
        }
      });

      // ---- dogs
      this.sync('dogs', game.dogs, (d) => SD3.dog(d.breed), (d, r) => {
        r.root.position.set(X(d.x), 0, Z(d.y));
        const moved = this.heading(r, d, 0.25);
        const run = moved > 0.05;
        r.legs.forEach((l, i) => (l.rotation.x = run ? Math.sin(t * 22 + (i % 2 ? 0 : Math.PI) + (i > 1 ? 0.6 : 0)) * 0.8 : 0));
        r.tail.rotation.y = Math.sin(t * (d.type === 'helper' ? 25 : 12)) * 0.6;
        const dig = d.state === 'dig';
        r.body.rotation.x = dig ? 0.35 : 0;
        if (dig) {
          r.legs[0].rotation.x = Math.sin(t * 30) * 1.0;
          r.legs[1].rotation.x = -Math.sin(t * 30) * 1.0;
        }
        r.body.position.y = run ? Math.abs(Math.sin(t * 22)) * 0.05 : 0;
        r.bucket.visible = !!d.carrying;
      });

      // ---- beach balls
      this.sync('balls', game.balls, () => SD3.ball(), (b, r) => {
        r.root.position.set(X(b.x), H(b.z || 0) + 0.24, Z(b.y));
        r.ball.rotation.z -= (b.vx || 0) * 0.0025;
        r.ball.rotation.x += (b.vy || 0) * 0.0025;
      });

      // ---- materials lying on the sand
      this.sync('pickups', game.pickups, (pk) => SD3.pickup(pk.kind), (pk, r) => {
        r.root.visible = !(pk.life < 5 && Math.floor(pk.t * 8) % 2);
        r.root.position.set(X(pk.x), H(pk.z || 0) + 0.02 + Math.sin(pk.t * 3) * 0.04, Z(pk.y));
        r.inner.rotation.y = pk.t * 0.8;
      });

      // ---- power-ups
      this.sync('powerups', game.powerups, (pw) => SD3.powerup(pw.kind, S.power[pw.kind]), (pw, r) => {
        r.root.visible = !(pw.life < 4 && Math.floor(pw.t * 10) % 2);
        r.root.position.set(X(pw.x), 0.55 + Math.sin(pw.t * 4) * 0.1, Z(pw.y));
        r.ring.rotation.z = pw.t * 2;
        r.orb.scale.setScalar(1 + Math.sin(pw.t * 6) * 0.05);
      });

      // ---- buried treasure
      this.sync('treasures', game.treasures, () => SD3.treasure(), (tr, r) => {
        r.root.position.set(X(tr.x), 0, Z(tr.y));
        r.xm.visible = !tr.opened;
        r.mound.visible = !tr.opened && tr.progress > 0;
        r.mound.scale.set(1, 0.3 + tr.progress * 0.6, 1);
        r.chest.visible = tr.opened;
        r.red.emissive.setHex(Math.floor(tr.t * 4) % 2 ? 0x900000 : 0x300000);
        if (tr.opened) {
          r.chest.position.y = Math.min(0.3, tr.openT * 0.6);
          r.lid.rotation.x = -Math.min(1.9, tr.openT * 4);
          r.chest.rotation.y = tr.openT * 1.5;
        }
      });

      // ---- traps
      this.sync('traps', game.traps, (tp) => (tp.kind === 'sandTrap' ? SD3.sandTrap() : SD3.shellMine()), (tp, r) => {
        r.root.position.set(X(tp.x), 0, Z(tp.y));
        if (tp.kind === 'sandTrap') {
          r.swirl.rotation.z = t * 2;
          r.marks.forEach((m, i) => (m.visible = i < tp.uses));
          const a = Math.max(0, tp.anim || 0);
          r.root.scale.setScalar(1 + a * 0.3);
        } else {
          const boom = tp.boomT >= 0;
          r.shell.visible = !boom;
          r.light.visible = !boom && tp.armed <= 0 && Math.floor(tp.t * 2) % 4 === 0;
          r.boom.visible = boom;
          if (boom) {
            r.boom.scale.setScalar((4 + tp.boomT * 60) / 16);
            r.boom.material.opacity = Math.max(0, 0.7 - tp.boomT * 1.6);
          }
        }
      });

      // ---- water cannon shots & gull droppings
      this.sync('shots', game.projectiles, (pr) => (pr instanceof SD.WaterShot ? SD3.waterShot() : SD3.dropping()), (pr, r) => {
        r.root.position.set(X(pr.x), H(pr.z || 0) + 0.15, Z(pr.y));
      });

      // ---- boardwalk strollers
      this.sync('walkers', game.world.walkers, (w) => SD3.walker(w), (w, r) => {
        r.root.position.set(X(w.x), 0.1, Z(w.y) + 0.2);
        r.root.rotation.y = w.dir > 0 ? Math.PI / 2 : -Math.PI / 2;
        r.legs[0].rotation.x = Math.sin(w.t * 9) * 0.5;
        r.legs[1].rotation.x = -Math.sin(w.t * 9) * 0.5;
        if (!w.ice) r.arms[1].rotation.x = -Math.sin(w.t * 9) * 0.4;
        r.arms[0].rotation.x = Math.sin(w.t * 9) * 0.4;
      });
    }

    // ---------------------------------------------------------------- particles
    buildParticles() {
      const N = 900;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3));
      g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(N * 3), 3));
      g.setDrawRange(0, 0);
      this.partGeo = g;
      this.parts = new THREE.Points(g, new THREE.PointsMaterial({ size: 0.11, vertexColors: true, sizeAttenuation: true }));
      this.parts.frustumCulled = false;
      this.scene.add(this.parts);
    }
    syncParticles(fx) {
      const pos = this.partGeo.attributes.position.array;
      const col = this.partGeo.attributes.color.array;
      let n = 0;
      for (const p of fx.parts) {
        if (n >= 900) break;
        if (p.lib) continue; // drawn by three.quarks / three-nebula (effects.js)
        pos[n * 3] = X(p.x);
        pos[n * 3 + 1] = H(p.z) + 0.03;
        pos[n * 3 + 2] = Z(p.y);
        const c = parseColor(p.color);
        col[n * 3] = c.r;
        col[n * 3 + 1] = c.g;
        col[n * 3 + 2] = c.b;
        n++;
      }
      this.partGeo.setDrawRange(0, n);
      this.partGeo.attributes.position.needsUpdate = true;
      this.partGeo.attributes.color.needsUpdate = true;
    }

    // red flags either side of a rip current (js/tide.js)
    syncRip(tide) {
      if (!this.ripFlags) {
        this.ripFlags = [0, 1].map(() => {
          const g = new THREE.Group();
          g.add(SD3.mesh(SD3.geo.cyl(0.025, 0.025, 1.1, 5), SD3.mat(0xd8d8d8), 0, 0.55, 0));
          const f = SD3.mesh(SD3.geo.box(0.45, 0.3, 0.02), SD3.mat(0xe02020, { side: THREE.DoubleSide }), 0.24, 0.92, 0);
          g.add(f);
          g.userData.flag = f;
          g.visible = false;
          this.scene.add(g);
          return g;
        });
      }
      const r = tide.rip;
      this.ripFlags.forEach((g, i) => {
        g.visible = !!r;
        if (!r) return;
        g.position.set(X(U.clamp(r.x + (i ? r.w : -r.w), 4, SD.W - 4)), 0, Z(tide.L + 18));
        g.userData.flag.material = SD3.mat(!r.on && Math.floor(this.time * 4) % 2 ? 0xffffff : 0xe02020, { side: THREE.DoubleSide });
        g.userData.flag.rotation.y = Math.sin(this.time * 5 + i) * 0.4;
      });
    }

    // castle chunks simulated by Matter.js (js/physics.js)
    syncChunks(game) {
      const list = game.state === 'title' || !game.physics ? [] : game.physics.chunks;
      this.sync('chunks', list, (c) => {
        let mat = this.chunkMats.get(c.color);
        if (!mat) this.chunkMats.set(c.color, (mat = new THREE.MeshLambertMaterial({ color: c.color })));
        const mesh = new THREE.Mesh(this.chunkGeo, mat);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        const root = new THREE.Group();
        root.add(mesh);
        return { root, mesh };
      }, (c, r) => {
        const f = Math.min(1, c.life / 0.8);
        const hgt = SD3.hpx(c.d) * f;
        r.mesh.scale.set((c.w / 16) * f, hgt, (c.h / 16) * f);
        r.mesh.rotation.x = c.roll;
        r.root.position.set(X(c.x), H(c.z) + hgt / 2, Z(c.y));
        r.root.rotation.y = -c.angle;
      });
    }

    // ---------------------------------------------------------------- camera
    updateCamera(game, dt) {
      const st = game.state;
      const p = game.player;
      const look = new THREE.Vector3(), off = new THREE.Vector3();
      let k = 1 - Math.exp(-dt * 3);
      if (st === 'title') {
        const a = Math.sin(this.time * 0.12) * 0.55;
        look.set(0, 0.6, -0.5);
        off.set(Math.sin(a) * 15, 7.5, Math.cos(a) * 15);
      } else if (st === 'collapse' || st === 'gameover') {
        look.set(0, 0, 0);
        off.set(0, 17, 16);
        k = 1 - Math.exp(-dt * 1.5);
      } else {
        const mode = this.camMode;
        const px = X(p.x), pz = Z(p.y);
        if (mode === 1) {
          look.set(0, 0, -0.5);
          off.set(0, 24, 17);
        } else if (mode === 2) {
          look.set(px, 0.6, pz - 1.6);
          off.set(0, 5.2, 6.4);
          k = 1 - Math.exp(-dt * 5);
        } else {
          look.set(px * 0.6, 0.3, pz * 0.55 - 0.9);
          off.set(0, 11.5, 11.5);
        }
        off.multiplyScalar(this.zoom);
      }
      const camTarget = look.clone().add(off);
      this.camPos.lerp(camTarget, k);
      this.camLook.lerp(look, k);
      const [sx, sy] = game.fx.shakeOffset();
      this.camera.position.copy(this.camPos);
      this.camera.position.x += sx * 0.05;
      this.camera.position.y += sy * 0.05;
      this.camera.lookAt(this.camLook);
      // keep the shadow frustum centred on what we are looking at
      this.sun.position.set(this.camLook.x - 9, 20, this.camLook.z + 9);
      this.sun.target.position.set(this.camLook.x, 0, this.camLook.z);
    }

    // world point -> overlay pixel coordinates (480x320)
    project(x, y, z) {
      const v = this.v3.set(x, y, z).project(this.camera);
      return { x: (v.x + 1) * 0.5 * SD.W, y: (1 - v.y) * 0.5 * SD.H, behind: v.z > 1 };
    }
    projectPx(px, py, height) {
      return this.project(X(px), height, Z(py));
    }

    // ---------------------------------------------------------------- frame
    render(game) {
      const now = performance.now();
      const dt = U.clamp((now - this.last) / 1000, 0, 0.1);
      this.last = now;
      this.time += dt;
      this.frame++;
      const world = game.world;
      // weather & lighting
      const storm = world.storm;
      if (Math.abs(storm - (this.paintedStorm || 0)) > 0.02) this.paintSky(storm);
      const flash = world.lightning > 0 ? 1.2 : 0;
      this.sun.intensity = 0.85 * (1 - storm * 0.65) + flash;
      this.hemi.intensity = 0.55 * (1 - storm * 0.4) + flash * 0.5;
      this.sunDisc.visible = storm < 0.5;
      const title = game.state === 'title';
      this.syncWorld(world);
      this.updateSea(game.tide, dt);
      this.syncCastle(title ? game.titleCastle : game.castle, game, game.state === 'playing' || game.state === 'paused');
      this.syncSelection(game);
      this.syncEntities(game);
      this.syncParticles(game.fx);
      this.syncChunks(game);
      this.syncRip(game.tide);
      this.effects.update(dt, game);
      this.shield.visible = game.powerActive('tidal') && (game.state === 'playing' || game.state === 'paused');
      if (this.shield.visible) {
        this.shield.material.opacity = 0.7 + 0.3 * Math.sin(this.time * 6);
        this.shieldTex.offset.set(this.time * 0.3, -this.time * 0.5);
      }
      this.updateCamera(game, dt);
      this.renderer.render(this.scene, this.camera);
    }
  }

  SD3.View = View;
})();
