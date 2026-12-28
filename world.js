// Everything that moves: the smith, the armour called Oboe, whatever was forged, and all light and sparks. The place itself is in stage.js.
(function () {
  'use strict';
  const T = THREE,
    R = Sim.R,
    RED = '#ff3a24',
    PAPER = '#fffdf7',
    INK = '#17130f',
    BLUE = '#3f86ff',
    { mesh, lathe, plate, light, weld, PIC, TYPE, TAU, GOLD } = Kit;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v)),
    lerp = (a, b, t) => a + (b - a) * t,
    bright = (c, k) => new T.Color(c).multiplyScalar(k);
  const mat = (color, o = {}) => new T.MeshStandardMaterial(Object.assign({ color, roughness: 0.55, metalness: 0 }, o));
  const box = (w, h, d, r = 0.08) => {
    const s = new T.Shape(),
      x = w / 2 - r,
      y = h / 2 - r;
    s.absarc(x, y, r, 0, Math.PI / 2);
    s.absarc(-x, y, r, Math.PI / 2, Math.PI);
    s.absarc(-x, -y, r, Math.PI, Math.PI * 1.5);
    s.absarc(x, -y, r, Math.PI * 1.5, Math.PI * 2);
    const g = new T.ExtrudeGeometry(s, {
      depth: d - r * 2,
      bevelEnabled: true,
      bevelSize: r * 0.6,
      bevelThickness: r,
      bevelSegments: 2,
      curveSegments: 3,
    });
    g.translate(0, 0, -(d - r * 2) / 2);
    return g;
  };

  // A character as a picture, for stamps, signs and the smith's coat.
  const faces = {};
  function face(ch, fg = PAPER, bg = INK) {
    const k = ch + fg + bg;
    if (faces[k]) return faces[k];
    const c = document.createElement('canvas');
    c.width = c.height = 256;
    const g = c.getContext('2d');
    g.fillStyle = bg;
    g.fillRect(0, 0, 256, 256);
    g.fillStyle = fg;
    g.font = `800 206px ${TYPE}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(ch, 128, 138);
    const t = new T.CanvasTexture(c);
    t.colorSpace = T.SRGBColorSpace;
    t.anisotropy = 4;
    return (faces[k] = t);
  }
  const signs = {};
  function sign(ch) {
    if (signs[ch]) return signs[ch];
    const c = document.createElement('canvas');
    c.width = c.height = 256;
    const g = c.getContext('2d');
    g.fillStyle = '#fff';
    g.beginPath();
    g.arc(128, 128, 124, 0, 7);
    g.fill();
    g.fillStyle = '#e0200e';
    g.beginPath();
    g.arc(128, 128, 111, 0, 7);
    g.fill();
    g.strokeStyle = 'rgba(255,255,255,.7)';
    g.lineWidth = 3;
    g.beginPath();
    g.arc(128, 128, 100, 0, 7);
    g.stroke();
    g.fillStyle = '#fff';
    g.font = `800 150px ${TYPE}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(ch, 128, 137);
    const t = new T.CanvasTexture(c);
    t.colorSpace = T.SRGBColorSpace;
    return (signs[ch] = t);
  }

  // One forged part. Sizes come from the smith (Claude) in metres, already checked by safeParts().
  const HUE = /^#[0-9a-f]{6}$/i;
  function safeParts(list, max = 12, reach = 1.5) {
    const n = (v, a, b, d) => {
        v = Number(v);
        return Number.isFinite(v) ? clamp(v, a, b) : d;
      },
      v3 = (v, a, b, d) => [0, 1, 2].map(i => n(Array.isArray(v) ? v[i] : undefined, a, b, d));
    return (Array.isArray(list) ? list : [])
      .slice(0, max)
      .filter(p => p && typeof p === 'object')
      .map(p => ({
        shape: ['box', 'ball', 'rod', 'cone', 'ring', 'disc'].includes(p.shape) ? p.shape : 'box',
        at: v3(p.at, -reach, reach, 0),
        size: v3(p.size, 0.03, reach, 0.2),
        turn: v3(p.turn, -180, 180, 0),
        color: HUE.test(p.color) ? p.color : '#8a8a8a',
        shine: !!p.shine,
      }));
  }
  // All parts of a thing are melted into one mesh (two when some of them shine), so a complicated tool costs no more than a simple one.
  const DULL = mat('#ffffff', { vertexColors: true, roughness: 0.52, metalness: 0.08 }),
    SHINY = mat('#ffffff', { vertexColors: true, roughness: 0.2, metalness: 0.75 }),
    SHAPES = {
      ball: new T.SphereGeometry(0.5, 20, 14),
      rod: new T.CylinderGeometry(0.5, 0.5, 1, 18),
      cone: new T.ConeGeometry(0.5, 1, 20),
      ring: new T.TorusGeometry(0.4, 0.1, 10, 26),
      disc: new T.CylinderGeometry(0.5, 0.5, 1, 28),
    };
  for (const k of Object.keys(SHAPES)) SHAPES[k] = SHAPES[k].toNonIndexed();
  function forge(parts) {
    const g = new T.Group(),
      D = new T.Object3D(),
      N = new T.Matrix3(),
      v = new T.Vector3(),
      c = new T.Color(),
      two = [null, null];
    for (const p of parts) {
      const [x, y, z] = p.size,
        q = p.shape === 'box' ? box(x, y, z, Math.min(0.05, x / 4, y / 4, z / 4)) : SHAPES[p.shape] || SHAPES.ball;
      D.position.set(...p.at);
      D.rotation.set(...p.turn.map(d => (d * Math.PI) / 180));
      D.scale.set(1, 1, 1);
      if (p.shape !== 'box') D.scale.set(x, y, z);
      D.updateMatrix();
      N.getNormalMatrix(D.matrix);
      c.set(p.color);
      const b = two[p.shine ? 1 : 0] || (two[p.shine ? 1 : 0] = { p: [], n: [], c: [] }),
        P = q.attributes.position,
        Q = q.attributes.normal;
      for (let i = 0; i < P.count; i++) {
        v.fromBufferAttribute(P, i).applyMatrix4(D.matrix);
        b.p.push(v.x, v.y, v.z);
        v.fromBufferAttribute(Q, i).applyMatrix3(N).normalize();
        b.n.push(v.x, v.y, v.z);
        b.c.push(c.r, c.g, c.b);
      }
      if (p.shape === 'box') q.dispose();
    }
    two.forEach((b, i) => {
      if (!b) return;
      const q = new T.BufferGeometry();
      q.setAttribute('position', new T.Float32BufferAttribute(b.p, 3));
      q.setAttribute('normal', new T.Float32BufferAttribute(b.n, 3));
      q.setAttribute('color', new T.Float32BufferAttribute(b.c, 3));
      g.add(mesh(q, i ? SHINY : DULL));
    });
    return g;
  }
  const fit = (g, size) => {
    const b = new T.Box3().setFromObject(g),
      s = b.getSize(new T.Vector3()),
      m = Math.max(s.x, s.y, s.z) || 1;
    g.scale.multiplyScalar(size / m);
    return g;
  };

  // The colour of each effect, for sparks, and simple stand-ins when the smith sent no picture of a thing.
  const TONE = {
    burn: '#ff7a1a',
    wet: '#3aa0ff',
    freeze: '#a9e2ff',
    shock: '#ffd23e',
    poison: '#9a4fe0',
    slow: '#8a8fa8',
    stun: '#ffc21a',
    blind: '#fff2a8',
    lure: '#ff9ab0',
    heal: '#6fd69a',
    weak: '#b0a0d0',
    mark: '#e23a22',
    confuse: '#ff6fd0',
    root: '#8a6a2a',
    crack: '#6b5a4a',
    forget: '#cfc6ff',
    push: '#ffffff',
    pull: '#5b6cff',
  };
  const toneOf = a => {
    if (!a) return null;
    if (a.tone === undefined) {
      const k = Object.keys(a.eff || {});
      a.tone = k.length ? TONE[k[0]] : null;
    }
    return a.tone;
  };
  const q = (shape, at, size, color, turn = [0, 0, 0], shine = false) => ({ shape, at, size, color, turn, shine });
  const STAND = {
    turret: c => [
      q('disc', [0, 0.1, 0], [0.7, 0.2, 0.7], '#3a3f58'),
      q('ball', [0, 0.42, 0], [0.5, 0.5, 0.5], c),
      q('rod', [0, 0.46, 0.34], [0.2, 0.6, 0.2], '#3a3f58', [90, 0, 0], true),
    ],
    helper: c => [
      q('ball', [0, 0.26, 0], [0.5, 0.52, 0.5], c),
      q('ball', [-0.1, 0.34, 0.22], [0.1, 0.13, 0.08], '#17130f'),
      q('ball', [0.1, 0.34, 0.22], [0.1, 0.13, 0.08], '#17130f'),
    ],
    decoy: c => [
      q('rod', [0, 0.4, 0], [0.08, 0.8, 0.08], '#8a5a34'),
      q('rod', [0, 0.62, 0], [0.07, 0.9, 0.07], '#8a5a34', [0, 0, 90]),
      q('ball', [0, 1, 0], [0.38, 0.38, 0.38], '#f1d7a0'),
      q('cone', [0, 1.24, 0], [0.56, 0.28, 0.56], '#d9a441'),
      q('box', [0, 0.62, 0], [0.46, 0.42, 0.2], c),
    ],
    grow: c => [
      q('rod', [0, 0.3, 0], [0.09, 0.6, 0.09], '#3f9d5f'),
      q('ball', [0.18, 0.3, 0], [0.3, 0.09, 0.18], '#4fb873', [0, 0, 25]),
      q('ball', [-0.18, 0.42, 0], [0.3, 0.09, 0.18], '#4fb873', [0, 0, -25]),
      q('ball', [0, 0.72, 0], [0.42, 0.42, 0.42], c),
      q('ring', [0, 0.72, 0], [0.62, 0.62, 0.62], '#ffffff', [90, 0, 0]),
    ],
    wall: c => [q('box', [0, 0.5, 0], [1.2, 1, 0.24], c), q('box', [0, 1.04, 0], [1.34, 0.12, 0.34], '#ffffff')],
    trap: c => [
      q('disc', [0, 0.05, 0], [0.9, 0.1, 0.9], '#3a3f58'),
      ...[0, 1, 2, 3, 4].map(i => q('cone', [Math.cos(i * 1.257) * 0.3, 0.2, Math.sin(i * 1.257) * 0.3], [0.14, 0.3, 0.14], c)),
    ],
    hook: c => [
      q('ring', [0, 0, 0], [0.5, 0.5, 0.5], c, [0, 90, 0], true),
      q('cone', [0, 0.16, 0.22], [0.16, 0.24, 0.16], '#ffffff', [40, 0, 0], true),
    ],
  };

  const STILL = 0.6; // seconds the last blow stands still
  class World {
    constructor(canvas) {
      const r = (this.gl = new T.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' }));
      r.shadowMap.enabled = true;
      r.shadowMap.type = T.PCFSoftShadowMap;
      r.toneMapping = T.NoToneMapping;
      r.outputColorSpace = T.LinearSRGBColorSpace;
      this.share = 1;
      this.level = 0;
      this.odd = false;
      const s = (this.scene = new T.Scene());
      this.cam = new T.PerspectiveCamera(38, 1, 0.1, 200);
      this.eye = new T.Vector3(0, 5, 17);
      this.aim = new T.Vector3(0, 2, 0);
      this.shake = 0;
      this.V = new T.Vector3();
      this.lash = null;
      this.died = false;
      this.hurt = 0;
      this.intro = 0;
      this.D = new T.Object3D();
      this.C = new T.Color();
      this.now = 0;
      this.stage = new Stage(r, s);
      this.lens = new Lens(r);
      s.add(new T.HemisphereLight('#8f9fff', '#ff6a30', 0.85));
      const sun = (this.sun = new T.DirectionalLight('#c3cfff', 2.7));
      sun.position.set(-7, 14, -5);
      sun.castShadow = true;
      sun.shadow.mapSize.set(1536, 1536);
      const c = sun.shadow.camera;
      c.left = c.bottom = -12;
      c.right = c.top = 12;
      c.far = 40;
      sun.shadow.radius = 3;
      sun.shadow.bias = -0.0006;
      sun.shadow.normalBias = 0.03;
      s.add(sun);
      const fill = new T.DirectionalLight('#ffd0a8', 1.7);
      fill.position.set(5, 7, 12);
      s.add(fill);
      this.lamp = new T.PointLight('#ff8a3a', 0, 12, 1.5);
      s.add(this.lamp); // the lamp flashes with big blows
      this.hero = this.smith();
      s.add(this.hero.root);
      this.boss = Oboe(this.stage);
      s.add(this.boss.root);
      this.anvil = this.block();
      s.add(this.anvil);
      this.things = new Map();
      this.protos = new Map();
      this.bits = [];
      this.splats();
      this.tellers();
      this.write('');
      this.resize();
    }
    write(words) {
      this.stage.write(words);
    }
    // How finely to draw: 0 is best, 3 is for the slowest devices. Fewer and fewer pixels, and no shadows at the end.
    quality(n) {
      this.level = n;
      this.share = [1, 0.84, 0.7, 0.6][n];
      this.sun.castShadow = n < 3;
      this.resize();
    }
    fonts() {
      this.stage.fonts();
      this.boss.fonts();
      this.write('');
    }
    // How far the boss has come: horns, the ring of letters, another fire.
    grow(n) {
      if (this.boss.rank !== n) this.boss.grow(n);
    }
    // The first look at the boss before a round.
    enter(d) {
      this.intro = this.introD = d;
    }

    // ---- the smith
    smith() {
      const root = new T.Group(),
        body = new T.Group(),
        skin = mat('#f0b88c', { roughness: 0.6 }),
        blue = mat('#2458d8', { roughness: 0.6, emissive: '#1238a8', emissiveIntensity: 0.22, side: T.DoubleSide }),
        navy = mat('#18275c', { roughness: 0.7 }),
        white = mat('#d9d6e4', { roughness: 0.75, side: T.DoubleSide }),
        hair = mat('#1d1720', { roughness: 0.42 }),
        gold = mat(GOLD, { metalness: 0.9, roughness: 0.3 });
      root.add(body);
      const still = new T.Group();
      body.add(still);
      still.add(
        mesh(
          lathe(
            [
              [0.36, 0.26],
              [0.34, 0.3],
              [0.25, 0.52],
              [0.245, 0.7],
              [0.2, 0.8],
              [0.1, 0.86],
            ],
            26,
          ),
          blue,
        ),
        mesh(
          lathe(
            [
              [0.365, 0.255],
              [0.352, 0.3],
            ],
            26,
          ),
          white,
        ),
        mesh(new T.TorusGeometry(0.252, 0.045, 8, 28).rotateX(Math.PI / 2), white, 0, 0.5, 0),
        mesh(new T.SphereGeometry(0.29, 28, 20), skin, 0, 1.09, 0),
        mesh(new T.TorusGeometry(0.285, 0.042, 8, 32).rotateX(Math.PI / 2), white, 0, 1.18, 0),
        mesh(new T.SphereGeometry(0.305, 24, 14, 0, TAU, 0, 1.25), hair, 0, 1.1, -0.015),
        mesh(new T.SphereGeometry(0.11, 14, 10), hair, 0, 1.45, -0.08),
        mesh(new T.TorusGeometry(0.06, 0.022, 6, 16).rotateX(Math.PI / 2), gold, 0, 1.38, -0.07),
      );
      for (const d of [-1, 1]) {
        const l = mesh(new T.BoxGeometry(0.055, 0.36, 0.02), white, d * 0.075, 0.68, 0.222);
        l.rotation.set(-0.1, 0, d * 0.32);
        still.add(l);
        const e = mesh(new T.SphereGeometry(0.036, 10, 8), hair, d * 0.1, 1.07, 0.272);
        e.scale.y = 1.35;
        still.add(e);
        const b = mesh(new T.BoxGeometry(0.1, 0.022, 0.02), hair, d * 0.105, 1.145, 0.285);
        b.rotation.z = d * 0.22;
        still.add(b);
        for (let i = 0; i < 3; i++) {
          const h = mesh(new T.ConeGeometry(0.06, 0.2, 7), hair, d * (0.17 + i * 0.05), 1.0 - i * 0.05, -0.18 - i * 0.02);
          h.rotation.set(-2.5, 0, d * 0.4);
          still.add(h);
        }
      }
      weld(still);
      const crest = new T.Mesh(
        new T.CircleGeometry(0.155, 28),
        new T.MeshStandardMaterial({ map: this.crest(), roughness: 0.7, color: '#d9d6e4', transparent: true }),
      );
      crest.position.set(0, 0.665, -0.262);
      crest.rotation.set(0.1, Math.PI, 0);
      body.add(crest);
      const tails = [-1, 1].map(d => {
        const g = new T.Group();
        g.position.set(d * 0.05, 1.18, -0.3);
        let at = g;
        const segs = [g];
        for (let i = 0; i < 4; i++) {
          at.add(mesh(new T.PlaneGeometry(0.085, 0.17).translate(0, -0.085, 0), white));
          if (i < 3) {
            const n = new T.Group();
            n.position.y = -0.165;
            at.add(n);
            segs.push(n);
            at = n;
          }
        }
        body.add(g);
        return segs;
      });
      const feet = [-1, 1].map(d => {
          const g = new T.Group();
          g.add(
            mesh(box(0.17, 0.12, 0.28, 0.04), hair, 0, 0, 0.02),
            mesh(new T.CylinderGeometry(0.115, 0.075, 0.22, 12), navy, 0, 0.13, -0.02),
          );
          weld(g);
          g.position.set(d * 0.13, 0.07, 0.03);
          root.add(g);
          return g;
        }),
        hands = [-1, 1].map(d => {
          const h = mesh(new T.SphereGeometry(0.092, 14, 10), skin, d * 0.36, 0.6, 0.12);
          body.add(h);
          return h;
        }),
        arms = [-1, 1].map(() => {
          const a = mesh(new T.CylinderGeometry(0.115, 0.07, 1, 12).rotateX(-Math.PI / 2).translate(0, 0, 0.5), blue);
          body.add(a);
          return a;
        });
      const grip = new T.Group();
      grip.position.set(0.36, 0.62, 0.16);
      body.add(grip);
      root.scale.setScalar(1.22);
      return { root, body, feet, hands, arms, tails, grip, step: 0, act: 0, face: 0 };
    }
    crest() {
      const c = document.createElement('canvas');
      c.width = c.height = 128;
      const g = c.getContext('2d'),
        draw = () => {
          g.clearRect(0, 0, 128, 128);
          g.fillStyle = '#fff';
          g.beginPath();
          g.arc(64, 64, 62, 0, 7);
          g.fill();
          g.fillStyle = '#17338f';
          g.font = `800 92px ${TYPE}`;
          g.textAlign = 'center';
          g.textBaseline = 'middle';
          g.fillText('鍛', 64, 70);
        };
      draw();
      const t = new T.CanvasTexture(c);
      t.colorSpace = T.SRGBColorSpace;
      if (document.fonts)
        document.fonts.ready.then(() => {
          draw();
          t.needsUpdate = true;
        });
      return t;
    }
    // The anvil, seen while the words are being forged.
    block() {
      const g = new T.Group(),
        iron = mat('#4a5270', { metalness: 0.85, roughness: 0.34 }),
        wood = mat('#5a3a26', { roughness: 0.8 }),
        hot = new T.MeshBasicMaterial({ color: bright('#ff7a22', 2.6) });
      g.add(
        mesh(new T.CylinderGeometry(0.34, 0.4, 0.34, 18), wood, 0, 0.17, 0),
        mesh(box(0.4, 0.14, 0.34, 0.04), iron, 0, 0.4, 0),
        mesh(box(0.22, 0.16, 0.22, 0.04), iron, 0, 0.52, 0),
        mesh(box(0.56, 0.16, 0.32, 0.04), iron, 0, 0.65, 0),
      );
      const h = mesh(new T.ConeGeometry(0.12, 0.42, 16), iron, -0.44, 0.67, 0);
      h.rotation.z = Math.PI / 2;
      g.add(h);
      weld(g);
      const bar = mesh(box(0.34, 0.07, 0.12, 0.02), hot, 0.02, 0.765, 0);
      bar.castShadow = false;
      g.add(bar);
      const s = new T.Sprite(
        new T.SpriteMaterial({
          map: PIC.glow(),
          color: '#ff7a22',
          transparent: true,
          opacity: 0.8,
          depthWrite: false,
          blending: T.AdditiveBlending,
          fog: false,
        }),
      );
      s.scale.setScalar(1.5);
      s.position.y = 0.8;
      g.add(s);
      g.visible = false;
      return g;
    }
    hold(parts) {
      const free = o => {
          if (o.geometry) o.geometry.dispose();
          if (o.material && o.material !== DULL && o.material !== SHINY && o.material.dispose) o.material.dispose();
        },
        g = this.hero.grip;
      g.traverse(free);
      g.clear();
      for (const p of this.protos.values()) p.traverse(free);
      this.protos.clear();
      this.toolMesh = null;
      if (!parts) return;
      const m = forge(parts),
        b = new T.Box3().setFromObject(m),
        s = b.getSize(new T.Vector3()),
        k = Math.min(1.25, 1.35 / Math.max(s.x, s.y, s.z, 0.3));
      m.scale.setScalar(k);
      g.add(m);
      this.toolMesh = m;
    }

    // ---- the boss
    faceOf(ch, hot) {
      this.boss.write(ch, hot);
    }
    // The names of the tools it has studied hang from its shoulders.
    learned(names, tools = []) {
      const M = this.boss,
        g = M.tags;
      g.clear();
      this.carry(tools);
      names.forEach((n, i) => {
        const c = document.createElement('canvas');
        c.width = 96;
        c.height = 384;
        const x = c.getContext('2d');
        x.fillStyle = PAPER;
        x.fillRect(0, 0, 96, 384);
        x.fillStyle = RED;
        x.fillRect(0, 0, 96, 14);
        x.fillStyle = INK;
        const t = [...n].slice(0, 9),
          s = Math.min(64, 350 / t.length);
        x.font = `800 ${s}px ${Kit.TYPE}`;
        x.textAlign = 'center';
        x.textBaseline = 'middle';
        t.forEach((q, j) => x.fillText(q, 48, 30 + s * (j + 0.55)));
        const tx = new T.CanvasTexture(c);
        tx.colorSpace = T.SRGBColorSpace;
        const d = i % 2 ? -1 : 1,
          m = mesh(
            new T.PlaneGeometry(0.34, 1.36).translate(0, -0.68, 0),
            new T.MeshStandardMaterial({ map: tx, color: '#b9ae9c', roughness: 0.95, side: T.DoubleSide }),
          );
        m.position.set(d * (0.74 + (i > 1 ? 0.16 : 0)), 1.5, 0.42 - (i > 1 ? 0.3 : 0));
        m.rotation.set(-0.25, d * 0.7, d * 0.12);
        g.add(m);
      });
    }
    // The tools that beat it, worn on its back like the seven weapons of an old warrior monk.
    carry(tools) {
      const g = this.boss.gear;
      g.traverse(o => {
        if (o.geometry) o.geometry.dispose();
      });
      g.clear();
      const n = tools.length;
      tools.forEach((p, i) => {
        const h = new T.Group(),
          m = fit(forge(p), 1.75),
          a = n < 2 ? -0.55 : lerp(-0.95, 0.95, i / (n - 1));
        m.position.y += 1.15;
        h.add(m);
        h.rotation.z = a;
        h.position.z = -i * 0.12;
        g.add(h);
      });
    }

    // ---- molten drops on the floor, sparks and warnings
    splats() {
      const s = new T.Shape(),
        n = 22,
        rnd = Sim.rng(8);
      for (let i = 0; i <= n; i++) {
        const a = (i / n) * TAU,
          r = 0.62 + rnd() * 0.38;
        i ? s.lineTo(Math.cos(a) * r, Math.sin(a) * r) : s.moveTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      const g = new T.ShapeGeometry(s);
      g.rotateX(-Math.PI / 2);
      this.ink = new T.InstancedMesh(
        g,
        new T.MeshBasicMaterial({
          color: '#ffffff',
          transparent: true,
          opacity: 0.92,
          polygonOffset: true,
          polygonOffsetFactor: -2,
          depthWrite: false,
        }),
        260,
      );
      this.ink.frustumCulled = false;
      this.ink.setColorAt(0, new T.Color('#000'));
      this.scene.add(this.ink);
      this.inkN = 0;
      this.ink.count = 0;
      this.warm = []; // drops that are still cooling
      const q = new T.OctahedronGeometry(0.5, 0);
      this.chips = new T.InstancedMesh(q, new T.MeshBasicMaterial({ color: '#ffffff', fog: false }), 360);
      this.chips.frustumCulled = false;
      this.chips.count = 0;
      this.chips.setColorAt(0, new T.Color('#fff'));
      this.scene.add(this.chips);
      this.stars = Array.from({ length: 10 }, () => {
        const m = new T.Sprite(
          new T.SpriteMaterial({
            map: PIC.glow(),
            transparent: true,
            depthWrite: false,
            depthTest: false,
            blending: T.AdditiveBlending,
            fog: false,
          }),
        );
        m.visible = false;
        m.t = 9;
        m.renderOrder = 6;
        this.scene.add(m);
        return m;
      });
      this.cracks = Array.from({ length: 5 }, (_, k) => {
        const c = document.createElement('canvas');
        c.width = c.height = 256;
        const x = c.getContext('2d'),
          r = Sim.rng(40 + k);
        x.lineCap = 'round';
        for (let i = 0; i < 11; i++) {
          let a = (i / 11) * TAU + r() * 0.4,
            px = 128,
            py = 128,
            w = 7;
          x.strokeStyle = '#fff';
          const len = 5 + Math.floor(r() * 5);
          for (let j = 0; j < len; j++) {
            a += (r() - 0.5) * 0.9;
            const nx = px + Math.cos(a) * 15,
              ny = py + Math.sin(a) * 15;
            x.lineWidth = w;
            x.beginPath();
            x.moveTo(px, py);
            x.lineTo(nx, ny);
            x.stroke();
            px = nx;
            py = ny;
            w *= 0.78;
          }
        }
        const m = new T.Mesh(
          new T.PlaneGeometry(2, 2),
          light(new T.CanvasTexture(c), '#ffffff', { polygonOffset: true, polygonOffsetFactor: -3 }),
        );
        m.rotation.x = -Math.PI / 2;
        m.position.y = 0.02;
        m.visible = false;
        m.t = 9;
        this.scene.add(m);
        return m;
      });
    }
    // A glowing drop that cools to black.
    blot(x, z, r) {
      if (Math.hypot(x, z) > R + 0.2) return;
      const D = this.D,
        i = this.inkN++ % 260;
      D.position.set(x, 0.012 + (i % 50) * 0.0002, z);
      D.rotation.set(0, Math.random() * 6.3, 0);
      D.scale.set(r, 1, r * (0.7 + Math.random() * 0.5));
      D.updateMatrix();
      this.ink.setMatrixAt(i, D.matrix);
      this.ink.setColorAt(i, this.C.set('#ff8a30'));
      this.ink.count = Math.min(260, this.inkN);
      this.ink.instanceMatrix.needsUpdate = this.ink.instanceColor.needsUpdate = true;
      this.warm.push({ i, t: 0 });
    }
    wash() {
      this.inkN = 0;
      this.ink.count = 0;
      this.warm = [];
      for (const m of this.cracks) {
        m.t = 9;
        m.visible = false;
      }
    }
    star(x, y, z, s, c) {
      const m = this.stars.reduce((a, b) => (a.t > b.t ? a : b));
      m.t = 0;
      m.s = s;
      m.position.set(x, y, z);
      m.material.color.copy(this.C.set(c)).multiplyScalar(1.6);
      m.visible = true;
    }
    flare(x, y, z, c, v) {
      if (v < this.lamp.intensity * 0.7) return;
      this.lamp.position.set(x, y, z);
      this.lamp.color.set(c);
      this.lamp.intensity = v;
    }
    crack(x, z, r) {
      const m = this.cracks.reduce((a, b) => (a.t > b.t ? a : b));
      m.t = 0;
      m.position.x = x;
      m.position.z = z;
      m.rotation.z = Math.random() * 6.3;
      m.scale.setScalar(r * 1.05);
      m.visible = true;
    }
    burst(x, y, z, n, colors, o = {}) {
      for (let i = 0; i < n && this.bits.length < 360; i++) {
        const a = Math.random() * 6.3,
          v = (o.v || 5) * (0.3 + Math.random() * 0.7);
        this.bits.push({
          x,
          y,
          z,
          vx: Math.cos(a) * v + (o.dx || 0),
          vy: (o.up || 4) * (0.4 + Math.random() * 0.8),
          vz: Math.sin(a) * v + (o.dz || 0),
          s: (o.size || 0.16) * (0.4 + Math.random() * 0.8),
          t: 0,
          life: o.life || 0.9,
          c: colors[Math.floor(Math.random() * colors.length)],
          ink: o.ink && Math.random() < 0.4,
        });
      }
    }
    tellers() {
      const flat = (g, m, y = 0.03) => {
          const q = new T.Mesh(g, m);
          q.rotation.x = -Math.PI / 2;
          q.position.y = y;
          q.visible = false;
          q.renderOrder = 2;
          this.scene.add(q);
          return q;
        },
        warn = (o, map = PIC.warn()) =>
          new T.MeshBasicMaterial({
            map,
            color: bright('#ff2a16', 1.35),
            transparent: true,
            opacity: o,
            depthWrite: false,
            fog: false,
            side: T.DoubleSide,
          }),
        arc = Sim.SK[5].arc;
      this.warn = flat(new T.PlaneGeometry(2, 2), warn(0.72));
      this.warnIn = flat(new T.PlaneGeometry(2, 2), warn(0.95));
      const lane = new T.PlaneGeometry(1.9, 7.6);
      lane.translate(0, 3.8, 0);
      this.lane = flat(lane, warn(0.8, PIC.lane()));
      this.fan = flat(new T.CircleGeometry(1, 40, -arc, arc * 2), warn(0.72));
      this.fanIn = flat(new T.CircleGeometry(1, 40, -arc, arc * 2), warn(0.95));
      this.ringM = flat(
        new T.RingGeometry(0.44, 0.52, 40),
        new T.MeshBasicMaterial({ color: BLUE, transparent: true, opacity: 0.95, depthWrite: false, fog: false }),
      );
      this.pool = flat(new T.PlaneGeometry(2.6, 2.6), light(PIC.glow(), '#2f6bff', { opacity: 0.55 }), 0.025);
      this.spot = flat(new T.PlaneGeometry(2, 2), light(PIC.halo(), BLUE));
      this.beam = new T.Group();
      const bg = new T.CylinderGeometry(1, 1, 1, 18, 1, true).rotateX(Math.PI / 2).translate(0, 0, 0.5);
      this.beamA = new T.Mesh(
        bg,
        new T.MeshBasicMaterial({
          color: '#ffffff',
          transparent: true,
          opacity: 0.45,
          depthWrite: false,
          blending: T.AdditiveBlending,
          fog: false,
        }),
      );
      this.beamB = new T.Mesh(bg, new T.MeshBasicMaterial({ color: bright('#ffffff', 2.4), fog: false }));
      this.beamB.scale.set(0.42, 0.42, 1);
      this.beam.add(this.beamA, this.beamB);
      this.beam.visible = false;
      this.scene.add(this.beam);
      this.waves = Array.from({ length: 12 }, () => {
        const m = flat(new T.PlaneGeometry(2, 2), light(PIC.ring(), '#ffffff'), 0.06);
        m.t = 9;
        return m;
      });
      this.arcs = Array.from({ length: 10 }, () => {
        const m = new T.Mesh(new T.BufferGeometry(), light(PIC.slash(), '#ffffff'));
        m.t = 9;
        m.visible = false;
        m.renderOrder = 4;
        this.scene.add(m);
        return m;
      });
      this.dome = new T.Mesh(
        new T.SphereGeometry(0.98, 28, 14, 0, 7, 0, 1.7),
        light(PIC.veil(), bright('#6fb0ff', 1.6), { opacity: 0.8 }),
      );
      this.dome.visible = false;
      this.scene.add(this.dome);
      // Shown through the boss when the hero stands behind it.
      this.here = new T.Mesh(
        new T.ConeGeometry(0.3, 0.5, 4),
        new T.MeshBasicMaterial({ color: '#ffffff', depthTest: false, transparent: true, fog: false }),
      );
      this.here.rotation.x = Math.PI;
      this.here.renderOrder = 9;
      this.here.visible = false;
      this.scene.add(this.here);
      this.hereIn = new T.Mesh(
        new T.ConeGeometry(0.2, 0.34, 4),
        new T.MeshBasicMaterial({ color: BLUE, depthTest: false, transparent: true, fog: false }),
      );
      this.hereIn.renderOrder = 10;
      this.here.add(this.hereIn);
      this.glow = new T.Group();
      this.glowA = new T.Mesh(new T.IcosahedronGeometry(0.42, 3), new T.MeshBasicMaterial({ color: '#ffffff', fog: false }));
      this.glowB = new T.Sprite(
        new T.SpriteMaterial({ map: PIC.glow(), transparent: true, depthWrite: false, blending: T.AdditiveBlending, fog: false }),
      );
      this.glowB.scale.setScalar(2.6);
      this.glow.add(this.glowA, this.glowB);
      this.glow.visible = false;
      this.scene.add(this.glow);
      this.beads = new T.InstancedMesh(
        new T.IcosahedronGeometry(0.5, 1),
        new T.MeshStandardMaterial({
          color: '#ffffff',
          roughness: 0.3,
          metalness: 0.3,
          emissive: '#ffffff',
          emissiveIntensity: 0.12,
        }),
        200,
      );
      this.beads.castShadow = true;
      this.beads.frustumCulled = false;
      this.beads.count = 0;
      this.beads.setColorAt(0, new T.Color('#fff'));
      this.scene.add(this.beads);
      this.bn = 0;
    }
    bead(x, y, z, s, c) {
      if (this.bn >= 200) return;
      const D = this.D;
      D.position.set(x, y, z);
      D.rotation.set(0, 0, 0);
      D.scale.setScalar(s);
      D.updateMatrix();
      this.beads.setMatrixAt(this.bn, D.matrix);
      this.beads.setColorAt(this.bn++, this.C.set(c));
    }
    // A rope of beads between two points. sag: how far it hangs; wig: how much it waves.
    rope(x0, y0, z0, x1, y1, z1, c, o = {}) {
      const n = o.n || 18,
        px = z0 - z1,
        pz = x1 - x0,
        l = Math.hypot(px, pz) || 1;
      for (let i = 0; i <= n; i++) {
        const g = i / n,
          w = (o.wig || 0) * Math.sin(g * 9 - (o.t || 0) * 22) * g,
          h = Math.sin(g * Math.PI);
        this.bead(
          lerp(x0, x1, g) + (px / l) * w,
          lerp(y0, y1, g) - (o.sag || 0) * h,
          lerp(z0, z1, g) + (pz / l) * w,
          (o.s || 0.13) * (o.tip ? 0.7 + g * 0.8 : 1),
          i % 3 === 2 && c !== '#ffffff' ? '#ffffff' : c,
        );
      }
    }
    // Where a place in the room is on the screen, for numbers and words that pop up.
    at(x, y, z) {
      const v = this.V.set(x, y, z).project(this.cam);
      return { x: ((v.x + 1) / 2) * innerWidth, y: ((1 - v.y) / 2) * innerHeight };
    }
    wave(x, z, r, c = '#ffffff', d = 0.4) {
      const m = this.waves.reduce((a, b) => (a.t > b.t ? a : b));
      m.t = 0;
      m.d = d;
      m.r = r * 1.05;
      m.position.set(x, 0.06, z);
      m.material.color.copy(this.C.set(c)).multiplyScalar(2);
      m.visible = true;
    }
    // The trail of a swing. It fades toward its tail, so it reads as movement.
    slash(x, z, dir, range, half, c) {
      const m = this.arcs.reduce((a, b) => (a.t > b.t ? a : b)),
        n = 30,
        p = [],
        u = [],
        ix = [],
        side = (this.side = -(this.side || 1));
      for (let i = 0; i <= n; i++) {
        const g = i / n,
          a = (g * 2 - 1) * half * side;
        for (const v of [0, 1]) {
          const q = lerp(range * (half < 0.5 ? 0.12 : 0.42), range, v);
          p.push(Math.cos(a) * q, (g - 0.5) * 0.3, -Math.sin(a) * q);
          u.push(half < 0.5 ? 0.9 : g, v);
        }
        if (i < n) {
          const k = i * 2;
          ix.push(k, k + 1, k + 2, k + 2, k + 1, k + 3);
        }
      }
      const g = new T.BufferGeometry();
      g.setAttribute('position', new T.Float32BufferAttribute(p, 3));
      g.setAttribute('uv', new T.Float32BufferAttribute(u, 2));
      g.setIndex(ix);
      m.geometry.dispose();
      m.geometry = g;
      m.t = 0;
      m.position.set(x, 0.8, z);
      m.rotation.y = dir;
      m.material.color.copy(this.C.set(c)).multiplyScalar(2.6);
      m.visible = true;
    }

    // ---- things the tool leaves in the room
    // Built once for each kind, then copied, so a tool that fires all the time costs nothing extra.
    dress(e, look) {
      const key = `${e.k}|${e.i}|${e.foe ? 1 : 0}|${e.k === 'ripple' || e.k === 'ringB' || e.k === 'wave' ? '' : e.r.toFixed(2)}|${e.w && (e.k === 'shot' || e.k === 'drop') ? e.w : 0}`;
      let p = this.protos.get(key);
      if (!p) {
        p = this.make(e, look);
        this.protos.set(key, p);
      }
      const g = p.clone(true);
      let halo = null;
      g.traverse(o => {
        if (o.name === 'spin') g.spin = o;
        if (o.name === 'disc') g.disc = o;
        if (o.isSprite && o.position.y > 90) halo = o;
      });
      if (halo) {
        halo.position.y = 0;
        if (g.spin) g.spin.add(halo);
      }
      g.turn0 = this.hero.root.rotation.y;
      return g;
    }
    make(e, look) {
      const g = new T.Group(),
        own = look && look.shot && look.shot.length ? look.shot : null,
        tint = look ? look.color : BLUE,
        flat = (geo, c, o, y = 0.035) => {
          const d = new T.Mesh(
            geo,
            new T.MeshBasicMaterial({ color: c, transparent: true, opacity: o, depthWrite: false, side: T.DoubleSide }),
          );
          d.rotation.x = -Math.PI / 2;
          d.position.y = y;
          d.name = 'disc';
          g.add(d);
          return d;
        };
      const hoop = (c, h, o) => {
        const m = new T.Mesh(new T.CylinderGeometry(1, 0.94, h, 64, 1, true), light(PIC.veil(), bright(c, 2.4), { opacity: o }));
        m.position.y = h / 2;
        g.add(m);
        const q = new T.Mesh(new T.PlaneGeometry(2, 2), light(PIC.halo(), bright(c, 1.8), { opacity: o }));
        q.rotation.x = -Math.PI / 2;
        q.position.y = 0.05;
        g.add(q);
      };
      const aura = (c, r, o = 0.5, y = 0) => {
        const q = new T.Sprite(
          new T.SpriteMaterial({
            map: PIC.glow(),
            color: c,
            transparent: true,
            opacity: o,
            depthWrite: false,
            blending: T.AdditiveBlending,
            fog: false,
          }),
        );
        q.scale.setScalar(r);
        q.position.y = y;
        g.add(q);
      };
      if (e.k === 'orb') {
        g.add(
          mesh(
            new T.IcosahedronGeometry(0.34, 1),
            mat('#2a0d10', { roughness: 0.3, metalness: 0.5, flatShading: true, emissive: '#ff2a18', emissiveIntensity: 1.6 }),
          ),
        );
        const rim = new T.Mesh(
          new T.SphereGeometry(0.42, 18, 14),
          new T.MeshBasicMaterial({ color: bright(RED, 1.8), side: T.BackSide }),
        );
        g.add(rim);
        aura(RED, 2.1, 0.75);
        return g;
      } // red rim: this one hurts
      if (e.k === 'ringB') {
        hoop('#ff3420', 0.75, 1);
        return g;
      }
      if (e.k === 'ripple') {
        hoop(tint, 0.7, 0.85);
        return g;
      }
      if (e.k === 'stamp') {
        const dark = mat('#2b2d42', { roughness: 0.3, metalness: 0.7 }),
          f = new T.MeshStandardMaterial({
            map: face('印', PAPER, RED),
            roughness: 0.4,
            emissive: '#ff3a20',
            emissiveIntensity: 0.4,
          }),
          m = mesh(new T.BoxGeometry(1.5, 2, 1.5), [dark, dark, dark, mat(RED), f, dark], 0, 1, 0);
        m.name = 'spin';
        g.add(m);
        const w = flat(new T.CircleGeometry(e.r, 40), '#ff3a2a', 0.8);
        w.material.map = PIC.warn();
        return g;
      }
      if (e.k === 'wave') {
        const m = new T.Group(),
          body = mat(tint, { roughness: 0.2, transparent: true, opacity: 0.92, emissive: tint, emissiveIntensity: 0.55 }),
          top = mat('#ffffff', { roughness: 0.4 });
        for (let i = 0; i < 9; i++) {
          const x = (i - 4) / 4,
            h = 0.95 - Math.abs(x) * 0.42 + (i % 2) * 0.18,
            c = mesh(new T.ConeGeometry(0.2, h, 5), body, x, h / 2 - 0.05, -Math.abs(x) * 0.25),
            t = mesh(new T.ConeGeometry(0.09, h * 0.34, 5), top, x, h * 0.82, -Math.abs(x) * 0.25 + 0.05);
          c.scale.z = 1.6;
          m.add(c, t);
        }
        m.name = 'spin';
        g.add(m);
        return g;
      }
      if (e.k === 'patch') {
        flat(new T.CircleGeometry(e.r, 28), tint, 0.5);
        const c = toneOf(e.a) || '#ffffff';
        for (let i = 0; i < 3; i++)
          g.add(
            mesh(new T.IcosahedronGeometry(0.09, 0), mat(c), Math.cos(i * 2.1) * e.r * 0.5, 0.07, Math.sin(i * 2.1) * e.r * 0.5),
          );
        return g;
      }
      if (e.k === 'cloud') {
        const c = mat('#ffffff', { roughness: 1 }),
          d = mat(tint, { roughness: 1 });
        [
          [0, 0, 0, 1],
          [0.7, -0.05, 0.1, 0.75],
          [-0.75, -0.08, 0, 0.8],
          [0.25, 0.25, -0.35, 0.8],
          [-0.3, 0.05, 0.45, 0.7],
        ].forEach(([x, y, z, k], i) => g.add(mesh(new T.IcosahedronGeometry(0.62 * k, 2), i % 2 ? d : c, x, y, z)));
        flat(new T.CircleGeometry(1.6, 36), tint, 0.18, -4.36);
        return g;
      }
      if (e.k === 'tornado') {
        const m = new T.Group(),
          c = mat(tint, {
            transparent: true,
            opacity: 0.7,
            side: T.DoubleSide,
            roughness: 0.4,
            emissive: tint,
            emissiveIntensity: 0.35,
          }),
          w = mat('#ffffff', { transparent: true, opacity: 0.8, roughness: 0.5 });
        for (let i = 0; i < 6; i++) {
          const t = mesh(
            new T.TorusGeometry(e.r * (0.22 + i * 0.17), 0.07 + i * 0.012, 8, 26, 5),
            i % 2 ? w : c,
            Math.sin(i * 1.7) * 0.09,
            0.14 + i * 0.4,
            Math.cos(i * 1.7) * 0.09,
          );
          t.rotation.set(Math.PI / 2, 0, i * 1.3);
          m.add(t);
        }
        if (own) {
          const o = fit(forge(own), 0.7);
          o.position.set(e.r * 0.6, 1.3, 0);
          m.add(o);
        }
        m.name = 'spin';
        g.add(m);
        flat(new T.CircleGeometry(e.r, 40), tint, 0.25);
        return g;
      }
      const blast = (e.a && e.a.blast) || 1,
        size =
          {
            shot: e.w === 1 ? Math.max(0.3, e.r * 2) : Math.max(0.42, e.r * 2.3),
            split: 0.85,
            bounce: Math.max(0.55, e.r * 2.4),
            boomerang: Math.max(0.8, e.r * 2.6),
            sticky: Math.max(0.5, e.r * 2.4),
            hook: 0.75,
            lob: 0.75,
            drop: e.w ? 0.55 : clamp(blast * 1.25, 1.2, 3),
            trap: e.r * 1.7,
            grow: clamp(blast * 0.75, 0.9, 2.2),
            zone: Math.min(1.3, e.r),
            wall: e.r * 2.2,
            turret: 1.05,
            helper: Math.max(0.75, e.r * 2.6),
            orbit: Math.max(0.42, e.r * 2.1),
            roll: e.r * 2.1,
            decoy: 1.6,
          }[e.k] || 0.6;
      const stand = STAND[e.k],
        m = own
          ? fit(forge(own), size)
          : stand
            ? fit(forge(stand(tint)), size)
            : mesh(new T.IcosahedronGeometry(size / 2, 1), mat(tint)),
        b = new T.Box3().setFromObject(m),
        low = ['trap', 'grow', 'zone', 'wall', 'turret', 'helper', 'decoy'].includes(e.k);
      const hold = new T.Group();
      m.position.y -= low ? b.min.y : (b.min.y + b.max.y) / 2;
      hold.add(m);
      hold.name = 'spin';
      g.add(hold);
      if (!low && e.k !== 'hook') aura(toneOf(e.a) || tint, size * 2.6, 0.5, e.k === 'drop' ? 99 : 0);
      if (e.k === 'zone' || e.k === 'trap') flat(new T.CircleGeometry(e.r, 40), tint, e.k === 'zone' ? 0.42 : 0.25);
      if (e.k === 'grow') flat(new T.RingGeometry(0.94, 1, 48), tint, 0.7);
      if (e.k === 'drop') flat(new T.CircleGeometry(blast, 40), tint, e.w ? 0.2 : 0.32);
      if (e.k === 'decoy') flat(new T.CircleGeometry(0.7, 32), tint, 0.3);
      return g;
    }
    // Where each thing is and how it moves, once a frame.
    place(g, e, s, dt) {
      const { time, mix, f } = s,
        back = (1 - mix) * Sim.DT,
        x = e.x - e.vx * back,
        z = e.y - e.vy * back,
        q = Math.min(1, e.age * 9) * Math.min(1, Math.max(0.05, (e.life - e.age) * 6)),
        along = Math.atan2(e.vx, e.vy);
      g.position.x = x;
      g.position.z = z;
      g.scale.setScalar(Math.max(0.05, q));
      switch (e.k) {
        case 'shot':
        case 'split':
          g.position.y = 0.85;
          g.rotation.y = along;
          g.spin.rotation.z += dt * (e.w === 2 ? 11 : 7);
          break;
        case 'bounce':
          g.position.y = 0.55 + Math.abs(Math.sin(e.age * 7)) * 0.5;
          g.rotation.y += dt * 6;
          g.spin.rotation.x += dt * 9;
          break;
        case 'boomerang':
          g.position.y = 0.85;
          g.rotation.y += dt * 15;
          break;
        case 'lob': {
          const h = Math.min(1, e.age / e.life);
          g.position.y = 0.7 + Math.sin(h * Math.PI) * 2.6;
          g.spin.rotation.x += dt * 6;
          break;
        }
        case 'drop': {
          const h = Math.min(1, e.age / e.life),
            y = (e.w ? 4 : 8.5) * (1 - h * h) + (e.w ? 0.2 : 0.55);
          g.scale.setScalar(1);
          g.position.y = 0;
          g.spin.position.y = y;
          g.spin.rotation.y += dt * (e.w ? 4 : 1.2);
          g.disc.scale.setScalar(0.35 + h * 0.65);
          break;
        }
        case 'cloud':
          g.scale.setScalar(Math.min(1, e.age * 5) * Math.min(1, Math.max(0.05, (e.life - e.age) * 4)));
          g.position.y = 4.4 + Math.sin(time * 3) * 0.1;
          break;
        case 'wave': {
          const k = Math.min(1, e.age * 7);
          g.position.y = 0;
          g.rotation.y = Math.atan2(e.sx, e.sy);
          g.spin.scale.set(e.w, k * (1 + Math.sin(time * 16) * 0.12), 1);
          g.scale.setScalar(1);
          break;
        }
        case 'ripple':
        case 'ringB':
          g.scale.set(Math.max(0.05, e.r), 1, Math.max(0.05, e.r));
          g.position.y = 0;
          g.visible = e.k === 'ringB' || e.age >= e.next;
          break;
        case 'hook':
          g.position.y = 0.95;
          g.scale.setScalar(1);
          g.rotation.y = e.on ? along + Math.PI : along;
          break;
        case 'sticky':
          g.position.y = e.on ? 1.15 : 0.95;
          g.rotation.y = e.on ? Math.atan2(-e.sx, -e.sy) : along;
          g.scale.setScalar(e.on ? 1 + Math.sin(e.age * (8 + 26 * Math.min(1, e.age / e.life))) * 0.18 : 1);
          break;
        case 'grow': {
          const w = e.w,
            r = e.a.blast * (0.45 + 0.55 * w);
          g.scale.setScalar(1);
          g.spin.scale.setScalar(0.22 + 0.95 * w + (w > 0.9 ? Math.sin(time * 22) * 0.05 : 0));
          g.spin.rotation.y += dt * 0.6;
          g.disc.scale.setScalar(r);
          break;
        }
        case 'zone':
          g.spin.rotation.y += dt * 1.6;
          g.disc.material.opacity = 0.34 + Math.sin(time * 9) * 0.08;
          break;
        case 'wall':
          g.rotation.y = g.turn0;
          break;
        case 'turret':
          g.rotation.y = Math.atan2(e.sx, e.sy);
          g.spin.position.z = -0.14 * Math.max(0, 1 - (e.a.gap - (e.next + 0.35 - e.age)) * 7) * (e.age > 0.5 ? 1 : 0);
          break;
        case 'helper':
          g.position.y = Math.abs(Math.sin(time * 9 + e.id)) * 0.3;
          g.rotation.y = along;
          break;
        case 'orbit':
          g.position.y = 0.8;
          g.spin.rotation.y += dt * 8;
          break;
        case 'tornado':
          g.spin.rotation.y += dt * 11;
          break;
        case 'roll': {
          g.position.y = e.r;
          g.rotation.y = along;
          g.scale.setScalar(Math.min(1, e.age * 9));
          g.spin.rotation.x += (dt * Math.hypot(e.vx, e.vy)) / e.r;
          break;
        }
        case 'decoy':
          g.rotation.y = Math.sin(time * 5) * 0.25 + g.turn0;
          break;
        case 'stamp': {
          const h = Math.min(1, e.age / e.life);
          g.scale.setScalar(1);
          g.spin.position.y = 1 + 8 * (1 - h * h * h);
          g.disc.material.opacity = 0.4;
          g.disc.scale.setScalar(0.4 + 0.6 * h);
          break;
        }
        case 'orb':
          g.position.y = 0.8;
      }
      if (e.k === 'hook')
        this.rope(this.px, 0.95, this.py, x, 0.95, z, s.look && s.look[e.i] ? s.look[e.i].color : BLUE, {
          n: 20,
          s: 0.18,
          sag: e.on ? 0 : 0.2,
        });
      const c = toneOf(e.a);
      if (c && e.k !== 'patch' && Math.random() < dt * (e.k === 'zone' || e.k === 'tornado' ? 14 : 9)) {
        const w = e.k === 'zone' || e.k === 'tornado' ? e.r : 0.25;
        this.burst(x + (Math.random() - 0.5) * w * 1.6, g.position.y + 0.2, z + (Math.random() - 0.5) * w * 1.6, 1, [c], {
          v: 0.8,
          up: 2.6,
          size: 0.13,
          life: 0.6,
        });
      }
    }
    clearThings() {
      for (const g of this.things.values()) this.scene.remove(g);
      this.things.clear();
      this.lash = null;
      this.died = false;
      this.hurt = 0;
    }

    // ---- turns what happened in the rules into pictures
    show(ev, f, look) {
      const B = f.B,
        P = f.P,
        tint = look ? look.color : BLUE,
        sp = [tint, '#ffffff', BLUE],
        up = (n, c, o) => this.burst(ev.x, 1.2, ev.y, n, c, o);
      switch (ev.k) {
        case 'fire': {
          this.hero.act = 1;
          const a = ev.a,
            d = Math.atan2(-ev.fy, ev.fx);
          if (ev.form === 'swing') this.slash(ev.x, ev.y, d, a.range + 0.5, Math.min(a.arc, 1.5), tint);
          else if (ev.form === 'thrust') this.slash(ev.x, ev.y, d, a.range + 0.7, 0.12 + a.wide * 0.25, tint);
          else if (ev.form === 'pulse') {
            this.wave(ev.x, ev.y, a.range + 0.4, tint, 0.35);
            this.burst(ev.x, 0.2, ev.y, 9, sp, { v: 6, up: 3 });
          } else if (ev.form === 'whip') this.lash = { t: 0, x: ev.fx, y: ev.fy, range: a.range + 0.6, c: tint, hit: false };
          else if (ev.form === 'dash' || ev.form === 'ride')
            this.burst(ev.x, 0.2, ev.y, 12, sp, { v: 3, dx: -ev.fx * 6, dz: -ev.fy * 6, up: 3 });
          else if (ev.form === 'leap') {
            this.wave(ev.x, ev.y, 1.3, '#ffffff', 0.3);
            this.burst(ev.x, 0.1, ev.y, 10, ['#ffffff', tint], { v: 4, up: 3 });
          } else if (ev.form === 'self') {
            this.wave(ev.x, ev.y, 1.5, tint, 0.5);
            this.burst(ev.x, 0.4, ev.y, 14, [tint, '#ffffff'], { v: 1.5, up: 7 });
          } else if (ev.form === 'trail') this.burst(ev.x, 0.1, ev.y, 10, sp, { v: 3 });
          break;
        }
        case 'hit': {
          const p = Math.min(1, ev.v / 30),
            k = Object.keys(ev.e || {});
          this.boss.hit = ev.tick ? 0.45 : 1;
          if (!ev.tick) {
            this.star(ev.x, 1.5, ev.y, 1.2 + p * 2.6, tint);
            if (p > 0.5) this.flare(ev.x, 2, ev.y, tint, 20 * p);
          }
          this.shake = Math.max(this.shake, (ev.tick ? 0.03 : 0.08) + p * 0.3);
          up((ev.tick ? 2 : 5) + Math.round(p * 16), ['#ffb45a', '#ffffff', tint, tint], {
            v: 4 + p * 6,
            up: 3 + p * 4,
            ink: true,
            size: 0.1 + p * 0.1,
          });
          if (k.length)
            up(
              ev.tick ? 2 : 6,
              k.map(q => TONE[q]),
              { v: 3, up: 5, size: 0.15 },
            );
          if (Math.random() < 0.15 + p * 0.7)
            this.blot(ev.x + (Math.random() - 0.5) * 1.6, ev.y + (Math.random() - 0.5) * 1.6, 0.18 + p * 0.55);
          break;
        }
        case 'block':
          up(9, ['#ffd27a', '#ffffff'], { v: 7 });
          break;
        case 'boom': {
          const big = ev.form === 'drop' || ev.form === 'grow' || ev.form === 'leap';
          this.wave(ev.x, ev.y, ev.r, tint, 0.45);
          this.star(ev.x, 0.8, ev.y, ev.r * 1.9, tint);
          this.flare(ev.x, 1.5, ev.y, tint, 14 + ev.r * 8);
          this.burst(ev.x, 0.4, ev.y, 8 + Math.round(ev.r * 6), sp, { v: 4 + ev.r * 1.6, up: 6 });
          if (big) this.shake = Math.max(this.shake, 0.12 + ev.r * 0.07);
          break;
        }
        case 'whirl':
          this.slash(ev.x, ev.y, Math.random() * 6.3, ev.r + 0.4, 2.2, tint);
          break;
        case 'jab': {
          const d = Math.atan2(-ev.fy, ev.fx) + (ev.end ? 0 : ev.n % 2 ? 0.35 : -0.35);
          this.hero.act = 1;
          this.slash(ev.x, ev.y, d, ev.r + (ev.end ? 0.9 : 0.4), ev.end ? 1 : 0.35, ev.end ? '#ffffff' : tint);
          if (ev.end) this.slash(ev.x, ev.y, d, ev.r + 0.6, 0.8, tint);
          break;
        }
        case 'loose':
          this.hero.act = 1;
          this.wave(ev.x, ev.y, 0.8 + ev.g * 1.4, ev.g > 0.95 ? '#ffb81a' : tint, 0.3);
          this.burst(ev.x, 0.9, ev.y, Math.round(4 + ev.g * 14), sp, { v: 3 + ev.g * 4 });
          if (ev.g > 0.95) this.shake = Math.max(this.shake, 0.2);
          break;
        case 'warp':
          this.burst(ev.x, 0.7, ev.y, 22, ['#ffffff', '#d9d2c4', tint], { v: 3, up: 4, size: 0.26, life: 0.7 });
          this.puff = true;
          break;
        case 'burst':
          this.burst(ev.x, 0.9, ev.y, 14, [tint, '#ffffff', '#ffd23e'], { v: 6, up: 5 });
          this.wave(ev.x, ev.y, 1.3, tint, 0.25);
          break;
        case 'hop':
          this.burst(ev.x, 0.5, ev.y, 4, sp, { v: 3, up: 3, size: 0.1 });
          break;
        case 'pew':
          this.burst(ev.x, 0.6, ev.y, 3, [tint], { v: 2, size: 0.09, life: 0.4 });
          break;
        case 'snap':
          this.burst(ev.x, 0.9, ev.y, 8, sp, { v: 4 });
          break;
        case 'yank':
          this.shake = Math.max(this.shake, 0.25);
          up(10, sp, { v: 5 });
          break;
        case 'strong':
          this.wave(ev.x, ev.y, 1.3, '#ffb81a', 0.35);
          this.burst(ev.x, 0.5, ev.y, 8, ['#ffb81a', '#ffffff'], { v: 2.5, up: 6 });
          break;
        case 'special':
          this.flare(ev.x, 2.5, ev.y, tint, 60);
          this.stage.pulse = 1;
          this.lens.flash = 0.35;
          this.star(ev.x, 1.2, ev.y, 7, tint);
          this.wave(ev.x, ev.y, 4.5, tint, 0.6);
          this.wave(ev.x, ev.y, 2.6, '#ffffff', 0.45);
          this.burst(ev.x, 0.5, ev.y, 34, [tint, '#ffffff', '#ffb81a'], { v: 5, up: 9, size: 0.2, life: 1.2 });
          this.shake = Math.max(this.shake, 0.3);
          break;
        case 'combo': {
          this.stage.pulse = Math.max(this.stage.pulse, 0.6);
          const c = [
            ['#ffd23e', '#3aa0ff'],
            ['#a9e2ff', '#3aa0ff'],
            ['#ffffff', '#ff7a1a'],
            ['#a9e2ff', '#ffffff'],
            ['#9a4fe0', '#ff7a1a'],
            [RED, '#ffffff'],
          ][ev.n];
          this.wave(ev.x, ev.y, 2.6, c[0], 0.5);
          this.star(ev.x, 1.5, ev.y, 5, c[0]);
          this.flare(ev.x, 2, ev.y, c[0], 40);
          this.burst(ev.x, 1.3, ev.y, 26, c, { v: 7, up: 7, size: 0.22 });
          this.shake = Math.max(this.shake, 0.35);
          break;
        }
        case 'ice':
          this.wave(ev.x, ev.y, 2, '#a9e2ff', 0.5);
          up(16, ['#a9e2ff', '#ffffff'], { v: 4, up: 5 });
          break;
        case 'jolt':
          up(8, ['#ffd23e', '#ffffff'], { v: 6, up: 4, size: 0.1, life: 0.35 });
          break;
        case 'forgot':
          this.burst(ev.x, 2.4, ev.y, 8, ['#cfc6ff', '#ffffff'], { v: 2, up: 4 });
          break;
        case 'slam':
        case 'land':
          this.wave(ev.x, ev.y, ev.r + 0.4, '#ff5a2a', 0.45);
          this.crack(ev.x, ev.y, ev.r);
          this.stage.pulse = Math.max(this.stage.pulse, 0.5);
          this.flare(ev.x, 1, ev.y, '#ff5a1a', 30);
          this.shake = Math.max(this.shake, 0.36);
          this.burst(ev.x, 0.2, ev.y, 24, ['#ff7a2a', '#ffc070', '#7d86a6', '#4a5170'], { v: 8, up: 6, ink: true });
          break;
        case 'sweep':
          this.slash(ev.x, ev.y, Math.atan2(-ev.uy, ev.ux), ev.r, Sim.SK[5].arc, '#ff4a24');
          this.slash(ev.x, ev.y, Math.atan2(-ev.uy, ev.ux), ev.r * 0.76, Sim.SK[5].arc, '#ffb060');
          this.shake = Math.max(this.shake, 0.22);
          break;
        case 'gong':
          this.wave(ev.x, ev.y, 2.4, RED, 0.4);
          this.flare(ev.x, 1.5, ev.y, '#ff3a1a', 24);
          this.shake = Math.max(this.shake, 0.25);
          break;
        case 'stamp':
          this.wave(ev.x, ev.y, ev.r + 0.4, RED, 0.35);
          this.shake = Math.max(this.shake, 0.25);
          this.burst(ev.x, 0.2, ev.y, 12, [RED, '#ffb45a', '#7d86a6'], { v: 6, up: 5 });
          break;
        case 'ouch':
          this.shake = ev.soft ? 0.2 : 0.42;
          this.hurt = ev.soft ? 0.55 : 1;
          this.star(ev.x, 1, ev.y, 2.6, '#ff4030');
          this.burst(ev.x, 0.9, ev.y, 14, ['#6fa8ff', '#ffffff', RED], { v: 7 });
          break;
        case 'parry':
          this.wave(ev.x, ev.y, 1.7, '#ffffff', 0.3);
          this.star(ev.x, 1, ev.y, 3, '#bfe0ff');
          this.burst(ev.x, 1, ev.y, 12, ['#ffffff', '#9cc3ff'], { v: 7 });
          break;
        case 'just':
          this.wave(ev.x, ev.y, 2.2, '#9cc3ff', 0.45);
          this.burst(ev.x, 0.7, ev.y, 10, ['#9cc3ff', '#ffffff'], { v: 4 });
          break;
        case 'roll':
          this.burst(ev.x, 0.15, ev.y, 7, ['#aab8e6', '#7d86a6'], { v: 2.5, up: 2, life: 0.5 });
          break;
        case 'stun':
          this.wave(ev.x, ev.y, 1.8, '#ffc21a', 0.5);
          this.burst(ev.x, 2.4, ev.y, 9, ['#ffc21a', '#ffffff'], { v: 3 });
          break;
        case 'thud':
          this.shake = Math.max(this.shake, 0.25);
          this.burst(ev.x, 0.6, ev.y, 9, ['#7d86a6', '#ffb45a'], { v: 6 });
          break;
        case 'heal':
          this.burst(P.x, 0.8, P.y, 5, ['#ffffff', '#6fd69a'], { v: 1.5, up: 5 });
          break;
        case 'gone':
          if (!['orb', 'ringB', 'stamp', 'patch', 'cloud', 'ripple', 'drop'].includes(ev.kind))
            this.burst(ev.x, 0.5, ev.y, 4, sp, { v: 2.5 });
      }
    }
    fall(B) {
      this.died = true;
      this.shake = 0.8;
      this.stage.pulse = 1.6;
      this.lens.flash = 0.8;
      this.flare(B.x, 2, B.y, '#ffffff', 90);
      this.star(B.x, 1.8, B.y, 13, '#ffb050');
      this.wave(B.x, B.y, 7, '#ffb050', 0.9);
      this.wave(B.x, B.y, 4, '#ffffff', 0.6);
      this.crack(B.x, B.y, 4);
      for (let i = 0; i < 22; i++)
        this.blot(B.x + (Math.random() - 0.5) * 7, B.y + (Math.random() - 0.5) * 7, 0.15 + Math.random() * 0.6);
      this.burst(B.x, 1.6, B.y, 120, ['#ff7a2a', '#ffd08a', '#ffffff', '#8d97ba', RED], {
        v: 11,
        up: 11,
        ink: true,
        size: 0.24,
        life: 1.7,
      });
    }

    resize() {
      const w = innerWidth,
        h = innerHeight;
      this.gl.setPixelRatio(1);
      this.ratio = Math.max(0.6, this.share * Math.min(devicePixelRatio || 1, 1.6, Math.sqrt(2e6 / (w * h))));
      /* never more than two million pixels */ const W = Math.max(2, Math.round(w * this.ratio)),
        H = Math.max(2, Math.round(h * this.ratio));
      this.gl.setSize(W, H, false);
      this.lens.size(W, H);
      this.stage.u.uPx.value = H;
      this.cam.aspect = w / h;
      this.push(this.off || 0);
    }
    // Slides the whole picture sideways, to make room for a panel.
    push(v) {
      this.off = v;
      const w = innerWidth,
        h = innerHeight;
      if (v) this.cam.setViewOffset(w, h, -w * v, 0, w, h);
      else this.cam.clearViewOffset();
      this.cam.updateProjectionMatrix();
    }

    // s: { f, prev (positions one tick ago), mix, mode, time, dt, look, face, level, dead, calm, spin, show, hot }
    draw(s) {
      const { f, mix, time, dt, mode } = s,
        P = f.P,
        B = f.B,
        O = s.prev || { px: P.x, py: P.y, bx: B.x, by: B.y },
        px = lerp(O.px, P.x, mix),
        py = lerp(O.py, P.y, mix),
        bx = lerp(O.bx, B.x, mix),
        by = lerp(O.by, B.y, mix),
        fightOn = mode === 'fight';
      this.now = time;
      this.px = px;
      this.py = py;
      this.bn = 0;
      if (f.over > 0 && !this.died && fightOn) this.fall(B);
      if (this.intro > 0) this.intro -= dt;
      this.drawHero(s, px, py, bx, by, fightOn);
      this.drawBoss(s, px, py, bx, by, fightOn);
      const live = new Set();
      if (!(s.end >= 0))
        for (const e of f.ents) {
          live.add(e.id);
          let g = this.things.get(e.id);
          if (!g) {
            g = this.dress(e, e.foe ? null : s.look && s.look[e.i]);
            this.scene.add(g);
            this.things.set(e.id, g);
          }
          this.place(g, e, s, dt);
        }
      for (const [id, g] of this.things)
        if (!live.has(id)) {
          this.scene.remove(g);
          this.things.delete(id);
        }
      this.beads.count = this.bn;
      this.beads.instanceMatrix.needsUpdate = true;
      if (this.beads.instanceColor) this.beads.instanceColor.needsUpdate = true;
      this.drawSparks(dt);
      this.camera(s, px, py, bx, by, fightOn);
      const low = fightOn && !s.dead && P.hp / P.max < 0.3 ? 0.35 + Math.sin(time * 6) * 0.12 : 0;
      this.hurt = Math.max(0, this.hurt - dt * 2.4);
      this.lens.hurt = Math.max(low, this.hurt);
      this.lens.flash = s.calm ? 0 : Math.max(0, this.lens.flash - dt * 2.6);
      this.lens.ink = 0;
      if (s.won && !s.calm) {
        if (s.end < STILL) {
          this.lens.ink = 1;
          this.lens.flash = 0;
          this.shake = 0.1;
          this.lamp.intensity = 0;
          this.boss.hit = 0;
        } else this.lens.ink = Math.max(0, 1 - (s.end - STILL) * 9);
      }
      this.lamp.intensity =
        mode === 'forge' && !s.show ? 4 + Math.sin(time * 21) * 0.7 : this.lamp.intensity * Math.pow(0.004, dt);
      if (mode === 'forge' && !s.show) {
        this.lamp.color.set('#ff8a35');
        this.lamp.position.set(px + 0.9, 1.2, py + 1.3);
      }
      this.stage.tick(time, dt, this.cam);
      this.odd = !this.odd;
      this.gl.shadowMap.autoUpdate = this.odd || dt === 0;
      /* the shadows are drawn again every second picture */ this.lens.draw(this.scene, this.cam);
    }
    drawHero(s, px, py, bx, by, fightOn) {
      const { f, time, dt, mode } = s,
        P = f.P,
        H = this.hero,
        Q = fightOn ? P.do : null,
        kind = Q ? Q.k : '',
        v = fightOn && kind !== 'ride' ? Math.hypot(P.vx, P.vy) : 0,
        sw = Math.min(1, v / 4),
        turn = Math.atan2(bx - px, by - py),
        tone = s.look && Q && s.look[Q.i] ? s.look[Q.i].color : BLUE;
      H.step += dt * (2 + v * 2.6);
      const high =
        kind === 'leap'
          ? Math.sin(Math.min(1, Q.t / Q.a.dur) * Math.PI) * 2.5
          : kind === 'ride'
            ? 0.5 + Math.sin(time * 18) * 0.04
            : 0;
      H.root.position.set(px, high, py);
      H.root.rotation.y = mode === 'forge' ? s.spin : kind === 'spin' ? time * 21 : kind === 'ride' ? Math.PI / 2 - Q.an : turn;
      if (this.puff) {
        this.puff = false;
        this.burst(px, 0.7, py, 16, ['#ffffff', '#9fb6ff'], { v: 3, up: 4, size: 0.24, life: 0.6 });
      }
      H.act = Math.max(0, H.act - dt * 4.5);
      H.feet.forEach((o, i) => {
        const q = Math.sin(H.step * 1.5 + i * Math.PI);
        o.position.z = 0.03 + q * 0.2 * sw;
        o.position.y = 0.07 + Math.max(0, Math.cos(H.step * 1.5 + i * Math.PI)) * 0.14 * sw;
      });
      H.body.position.y = Math.abs(Math.sin(H.step * 1.5)) * 0.06 * sw + Math.sin(time * 2.4) * 0.012;
      H.body.rotation.set(P.roll > 0 ? ((0.26 - P.roll) / 0.26) * 6.28 : sw * 0.14, 0, 0);
      if (P.roll > 0) H.body.position.y = 0.25;
      const wind = fightOn && P.act ? 1 : 0,
        hit = H.act;
      H.grip.rotation.set(wind ? -1.5 : hit > 0 ? 1.5 * hit : 0.25, 0, wind ? -0.4 : 0);
      H.grip.position.set(0.36, 0.62, 0.16 + hit * 0.35);
      if (kind === 'spin') {
        H.grip.rotation.set(0, 0, -1.5);
        H.grip.position.set(0.42, 0.7, 0);
      } else if (kind === 'ride') {
        H.grip.position.set(0, -0.34, -0.35);
        H.grip.rotation.set(1.5, 0, 0);
        H.body.rotation.x = 0.15;
      } else if (kind === 'charge') H.grip.rotation.set(-0.5, 0, 0);
      else if (kind === 'leap') {
        H.grip.rotation.set(-2, 0, 0);
        H.body.rotation.x = 0.35;
      } else if (kind === 'dash') {
        H.grip.rotation.set(1.4, 0, 0);
        H.grip.position.z = 0.6;
        H.body.rotation.x = 0.4;
      }
      H.hands[1].position.copy(H.grip.position);
      H.hands[0].position.set(-0.36, 0.6 + (hit ? 0.1 : 0), 0.12 + sw * Math.sin(H.step * 1.5) * 0.15);
      H.arms.forEach((a, i) => {
        const d = i ? 1 : -1;
        a.position.set(d * 0.16, 0.76, 0);
        this.V.copy(H.hands[i].position).sub(a.position);
        const l = this.V.length() || 1;
        a.scale.set(1, 1, l);
        a.quaternion.setFromUnitVectors(new T.Vector3(0, 0, 1), this.V.divideScalar(l));
      });
      H.tails.forEach((segs, i) =>
        segs.forEach((g, j) => {
          g.rotation.x =
            (j ? 0.12 : 0.35) + sw * (j ? 0.16 : 0.75) + Math.sin(time * (3 + sw * 9) - j * 0.9 + i) * (0.1 + sw * 0.16);
          if (!j) g.rotation.z = (i ? 1 : -1) * 0.22 + Math.sin(time * 2 + i) * 0.08;
        }),
      );
      H.root.visible = !(P.inv > 0 && P.roll <= 0 && !kind && !P.act && Math.floor(time * 18) % 2 && P.hp < P.max && fightOn);
      this.anvil.visible = mode === 'forge' && !s.show;
      if (this.anvil.visible) this.anvil.position.set(px + 0.5, 0, py + 0.75);
      const back = fightOn && !s.dead && py < by - 0.2 && Math.abs(px - bx) < 1.7 + (by - py) * 0.12 && by - py < 5;
      this.here.visible = back;
      if (back) this.here.position.set(px, 2.35 + Math.sin(time * 7) * 0.12, py);
      const show = fightOn && this.intro <= 0;
      this.ringM.position.set(px, 0.04, py);
      this.pool.position.set(px, 0.025, py);
      this.ringM.visible = this.pool.visible = show;
      this.ringM.material.color.copy(this.C.set(s.hot ? '#ffb81a' : BLUE)).multiplyScalar(1.8);
      this.pool.material.color.set(s.hot ? '#ffa01a' : '#2f6bff');
      this.ringM.scale.setScalar(s.hot ? 1.25 + Math.sin(time * 12) * 0.08 : 1);
      this.ringM.material.depthTest = !back;
      this.ringM.renderOrder = back ? 8 : 0;
      this.spot.visible = kind === 'leap';
      if (kind === 'leap') {
        this.spot.position.set(Q.tx, 0.045, Q.ty);
        this.spot.scale.setScalar(Q.a.blast);
        this.spot.material.color.copy(this.C.set(tone)).multiplyScalar(2);
      }
      this.glow.visible = kind === 'charge';
      if (kind === 'charge') {
        const g = Math.min(1, Q.t / Q.a.dur);
        this.glow.position.set(px + P.fx * 0.75, 0.95, py + P.fy * 0.75);
        this.glow.scale.setScalar((0.25 + g * 0.95) * (1 + Math.sin(time * 30) * 0.07));
        this.glowA.material.color.copy(this.C.set(g >= 1 && Math.floor(time * 14) % 2 ? '#ffffff' : tone)).multiplyScalar(1.8);
        this.glowB.material.color.set(tone);
      }
      if ((kind === 'dash' || kind === 'ride' || (fightOn && P.haste > 0)) && Math.random() < dt * 40)
        this.burst(px, 0.3, py, 1, [tone, '#ffffff'], { v: 1, up: 2, size: 0.18, life: 0.4 });
      this.dome.visible = P.guard > 0;
      this.dome.position.set(px, 0.2, py);
      if (kind === 'beam') {
        const a = Q.a,
          d = Math.min(a.range + 1, Math.hypot(bx - px, by - py));
        this.beam.visible = true;
        this.beam.position.set(px, 0.85, py);
        this.beam.rotation.y = turn;
        this.beam.scale.set(a.wide * (1 + Math.sin(time * 40) * 0.15), a.wide, d);
        this.beamA.material.color.copy(this.C.set(tone)).multiplyScalar(1.6);
        H.act = 0.8;
        const c = toneOf(a) || '#ffffff';
        if (Math.random() < dt * 60)
          this.burst(px + P.fx * d * Math.random(), 0.85, py + P.fy * d * Math.random(), 1, [c, tone], {
            v: 1.4,
            up: 2,
            size: 0.13,
            life: 0.4,
          });
        this.flare(px + P.fx * d * 0.8, 1.2, py + P.fy * d * 0.8, tone, 12);
      } else this.beam.visible = false;
      if (P.tie && fightOn)
        this.rope(px, 0.9, py, bx, 1.3, by, s.look && s.look[P.tie.i] ? s.look[P.tie.i].color : BLUE, {
          n: 28,
          s: 0.22,
          sag: 0.35 + Math.sin(time * 9) * 0.1,
        });
      if (this.lash) {
        const w = this.lash;
        w.t += dt;
        const e = Math.min(1, w.t / 0.13),
          o = w.t > 0.26 ? 1 - (w.t - 0.26) / 0.16 : 1,
          l = w.range * e * Math.max(0, o);
        if (w.t > 0.42) this.lash = null;
        else {
          this.rope(px, 0.9, py, px + w.x * l, 0.9, py + w.y * l, w.c, {
            n: 26,
            s: 0.25,
            wig: 0.7 * (1.1 - e),
            t: w.t,
            tip: true,
          });
          if (e >= 1 && !w.hit) {
            w.hit = true;
            this.star(px + w.x * l, 1, py + w.y * l, 2, w.c);
            this.burst(px + w.x * l, 1, py + w.y * l, 9, ['#ffffff', w.c], { v: 5, size: 0.12, life: 0.4 });
          }
        }
      }
    }
    drawBoss(s, px, py, bx, by, fightOn) {
      const { f, time, dt, mode } = s,
        B = f.B,
        M = this.boss,
        k = fightOn && !(s.end >= 0) ? B.sk : null,
        sk = k ? Sim.SK[k.n] : null,
        wob = Math.min(1, Math.hypot(B.vx, B.vy) / 3) * (fightOn ? 1 : 0),
        [L, Q] = M.fists;
      M.wob += dt * (3 + wob * 7);
      let up = 0,
        sq = 1,
        lean = 0,
        hot = false,
        ch = s.face || '無';
      const ease = Math.min(1, dt * 16),
        rest = (g, d) => {
          g.position.x = lerp(g.position.x, d * 1.35, ease);
          g.position.y = lerp(g.position.y, 1.08 + Math.sin(M.wob + d) * 0.1, ease);
          g.position.z = lerp(g.position.z, 0.45, ease);
          g.rotation.x = lerp(g.rotation.x, 0, ease);
        };
      rest(L, -1);
      rest(Q, 1);
      if (k) {
        const g = sk.wind ? Math.min(1, k.t / sk.wind) : 1;
        ch = ['', '打', '突', '弾', '跳', '払', '輪', '印', '守', ch, ch][k.n];
        hot = k.n <= Sim.ATK && k.ph < 2;
        if (k.n === 1) {
          const y = k.ph === 0 ? 1.2 + g * 2.3 : 0.4;
          L.position.y = Q.position.y = y;
          L.position.z = Q.position.z = k.ph ? 1.15 : 0.35 - g * 0.4;
          L.rotation.x = Q.rotation.x = k.ph ? 0.9 : -0.7 * g;
          sq = k.ph === 0 ? 1 + g * 0.1 : 0.9;
        } else if (k.n === 2) {
          lean = k.ph === 0 ? -0.3 * g : k.ph === 1 ? 0.38 : 0;
          L.position.z = Q.position.z = k.ph === 1 ? 1.35 : -0.6 * g;
        } else if (k.n === 3) {
          L.position.z = Q.position.z = k.ph ? 1.2 : 0.4;
          L.position.x = -0.95;
          Q.position.x = 0.95;
          L.position.y = Q.position.y = 1.5;
          sq = 1 + (k.ph ? -0.06 : g * 0.08);
        } else if (k.n === 4) {
          if (k.ph === 0) sq = 1 - 0.22 * g;
          else if (k.ph === 1) {
            up = Math.sin(Math.min(1, k.t / sk.act) * Math.PI) * 3.6;
            sq = 1.08;
          } else sq = 0.84 + Math.min(0.16, k.t * 0.5);
        } else if (k.n === 5) {
          const w = k.ph === 0 ? -g : k.ph === 1 ? 1 : 1 - k.t / sk.rec;
          Q.position.set(1.4 + 0.6 * Math.abs(w), 1.15, k.ph ? 1.7 * w : -1 * g);
          L.position.set(-1.3, 1.1, k.ph ? -0.6 * w : 0.5 * g);
          M.body.rotation.y = k.ph === 0 ? 0.6 * g : k.ph === 1 ? -0.7 : -0.7 * (1 - k.t / sk.rec);
        } else if (k.n === 6) {
          const y = k.ph === 0 ? 1.1 + g * 1.9 : 0.35;
          L.position.set(-0.8, y, 1);
          Q.position.set(0.8, y, 1);
          sq = k.ph === 0 ? 1 + g * 0.08 : 0.92;
        } else if (k.n === 7) Q.position.set(1.15, 1.3 + (k.ph === 1 ? 1.7 - ((k.t / 0.27) % 1) * 1.6 : g * 1.7), 0.7);
        else if (k.n === 8) {
          L.position.set(-0.55, 1.4, 1.25);
          Q.position.set(0.55, 1.4, 1.25);
        }
      }
      if (this.intro > 0) {
        const g = clamp(1 - this.intro / this.introD, 0, 1),
          r = Math.sin(clamp((g - 0.28) / 0.5, 0, 1) * Math.PI);
        const o = innerWidth < innerHeight ? 0.1 : 0.55;
        L.position.set(-1.35 - r * o, 1.1 + r * 1.7, 0.7);
        Q.position.set(1.35 + r * o, 1.1 + r * 1.7, 0.7);
        lean = -0.16 * r;
        sq = 1 + r * 0.04;
        if (g > 0.3 && !this.roared) {
          this.roared = true;
          this.stage.pulse = 1.3;
          this.shake = 0.3;
          this.wave(bx, by, 6, '#ff9a4a', 0.8);
          this.star(bx, 2, by, 8, '#ff8a3a');
          this.burst(bx, 0.3, by, 40, ['#ff7a2a', '#ffd08a'], { v: 6, up: 9, life: 1.3 });
        }
      } else this.roared = false;
      if (!(k && k.n === 5)) M.body.rotation.y *= Math.pow(0.0002, dt);
      if (B.stun > 0 && fightOn) {
        lean = B.ice > 0 ? 0 : Math.sin(time * 26) * 0.06;
        ch = B.ice > 0 ? '凍' : '？';
        hot = false;
      }
      M.ice.visible = fightOn && B.ice > 0;
      const weak = B.weakT > 0 && fightOn ? 0.72 : 1;
      M.fists.forEach(g => {
        g.scale.setScalar(lerp(g.scale.x, weak, 0.15));
        g.visible = !s.dead;
      });
      const blind = B.blind > 0 && fightOn;
      M.eyes.forEach(o => {
        o.visible = !blind;
      });
      M.gaze.visible = !blind && !s.dead;
      if (fightOn && !s.dead) {
        const em = (n, c, o) => {
          if (Math.random() < dt * n)
            this.burst(
              bx + (Math.random() - 0.5) * 1.7,
              up + 0.4 + Math.random() * 2.4,
              by + (Math.random() - 0.5) * 1.6,
              1,
              c,
              o,
            );
        };
        if (B.burnT > 0) em(30, ['#ff7a1a', '#ffd23e', '#ff4a22'], { v: 0.7, up: 7, size: 0.22, life: 0.6 });
        if (B.psn > 0) em(5 + B.psn * 3, ['#b45cff', '#d9a0ff'], { v: 0.6, up: 4, size: 0.2, life: 0.7 });
        if (B.wet > 0) em(16, ['#3aa0ff', '#a9d8ff'], { v: 0.8, up: 1, size: 0.14, life: 0.6 });
        if (B.shockT > 0) em(18, ['#ffd23e', '#ffffff'], { v: 6, up: 3, size: 0.09, life: 0.25 });
        if (B.cold > 15) em(B.cold * 0.14, ['#d9f3ff', '#a9e2ff'], { v: 0.6, up: 1.5, size: 0.14, life: 0.8 });
        if (B.crackT > 0) em(7, ['#8d97ba', '#ff9a4a'], { v: 1.5, up: 2, size: 0.13 });
        if (B.root > 0) em(14, ['#9ac24a', '#c9a24a'], { v: 1.4, up: 1.5, size: 0.2, life: 0.5 });
      }
      M.hit = Math.max(0, M.hit - dt * 6);
      this.faceOf(s.dead ? '亡' : ch, hot);
      const tell = hot && k.ph === 0;
      M.sign.visible = tell;
      if (tell) {
        if (M.sign.ch !== ch) {
          M.sign.ch = ch;
          M.sign.material.map = sign(ch);
          M.sign.material.needsUpdate = true;
        }
        const g = Math.min(1, k.t * 9);
        M.sign.position.set(0, 4.25, 0);
        M.sign.scale.setScalar(1.55 * (1.5 - 0.5 * g));
      }
      let a = Math.atan2(B.ux, B.uy) - M.a;
      if (!fightOn) a = (mode === 'title' ? Math.atan2(this.eye.x - bx, this.eye.z - by) : Math.atan2(px - bx, py - by)) - M.a;
      a = Math.atan2(Math.sin(a), Math.cos(a));
      M.a += a * Math.min(1, dt * (fightOn ? 14 : 4));
      M.root.position.set(bx, up + 0.06 + Math.sin(time * 1.8) * 0.05, by);
      M.root.rotation.y = M.a;
      M.root.visible = !s.noBoss;
      const sp = Math.min(1, dt * 18);
      M.body.rotation.x = s.dead
        ? lerp(M.body.rotation.x, -1.35, Math.min(1, dt * 4))
        : lerp(M.body.rotation.x, lean + wob * 0.08, sp);
      M.body.rotation.z = Math.sin(M.wob) * 0.045 * (0.4 + wob);
      M.body.scale.set(1 / Math.sqrt(sq), sq, 1 / Math.sqrt(sq));
      M.body.position.y = Math.abs(Math.sin(M.wob)) * 0.08 * wob;
      M.shield.visible = !!(k && k.n === Sim.GUARD && k.ph === 1);
      const cs = Math.cos(M.a),
        sn = Math.sin(M.a),
        vx = fightOn ? B.vx : 0,
        vy = fightOn ? B.vy : 0;
      M.live(time, dt, wob, fightOn ? 1 - clamp(B.hp / B.max, 0, 1) : 0, vx * cs - vy * sn, vx * sn + vy * cs, s.dead);
      // warnings on the floor
      this.warn.visible = this.warnIn.visible = this.lane.visible = this.fan.visible = this.fanIn.visible = false;
      if (!k) return;
      const g = sk.wind ? clamp(k.t / sk.wind, 0, 1) : 1,
        put = (m, x, z, r) => {
          m.visible = true;
          m.position.x = x;
          m.position.z = z;
          m.scale.setScalar(Math.max(0.05, r));
          m.position.y = m === this.warnIn || m === this.fanIn ? 0.036 : 0.03;
        };
      if (k.n === 5 && k.ph === 0)
        for (const [m, q] of [
          [this.fan, 1],
          [this.fanIn, g],
        ]) {
          put(m, bx, by, sk.range * q);
          m.rotation.z = Math.atan2(-B.uy, B.ux);
        }
      if (k.n === 6 && k.ph === 0) put(this.warnIn, bx, by, 1.5 * g + 0.1);
      if (k.n === 1 && k.ph === 0) {
        put(this.warn, bx, by, sk.range);
        put(this.warnIn, bx, by, sk.range * g);
      } else if (k.n === 4 && k.ph === 1) {
        put(this.warn, k.tx, k.ty, sk.range);
        put(this.warnIn, k.tx, k.ty, sk.range * clamp(k.t / sk.act, 0, 1));
      } else if (k.n === 2 && k.ph === 0) {
        this.lane.visible = true;
        this.lane.position.set(bx, 0.03, by);
        this.lane.rotation.z = Math.atan2(-B.ux, -B.uy);
        this.lane.scale.set(1, 0.3 + 0.7 * g, 1);
      }
    }
    drawSparks(dt) {
      let n = 0;
      const D = this.D,
        Z = new T.Vector3(0, 0, 1);
      for (let i = this.bits.length - 1; i >= 0; i--) {
        const b = this.bits[i];
        b.t += dt;
        b.vy -= 17 * dt;
        b.x += b.vx * dt;
        b.y += b.vy * dt;
        b.z += b.vz * dt;
        if (b.y < 0.03 && Math.hypot(b.x, b.z) < R + 0.6) {
          if (b.ink) {
            this.blot(b.x, b.z, b.s * (0.8 + Math.random()));
            b.t = 99;
          }
          b.y = 0.03;
          b.vy *= -0.3;
          b.vx *= 0.6;
          b.vz *= 0.6;
        }
        if (b.t > b.life) this.bits.splice(i, 1);
        else {
          const v = Math.hypot(b.vx, b.vy, b.vz),
            q = b.s * Math.min(1, (b.life - b.t) * 4);
          D.position.set(b.x, b.y, b.z);
          D.quaternion.setFromUnitVectors(Z, this.V.set(b.vx, b.vy, b.vz).divideScalar(v || 1));
          D.scale.set(q * 0.55, q * 0.55, q * (0.8 + Math.min(2.6, v * 0.26)));
          D.updateMatrix();
          this.chips.setMatrixAt(n, D.matrix);
          this.chips.setColorAt(n, this.C.set(b.c).multiplyScalar(1.9));
          n++;
        }
      }
      this.chips.count = n;
      this.chips.instanceMatrix.needsUpdate = true;
      if (this.chips.instanceColor) this.chips.instanceColor.needsUpdate = true;
      for (const m of this.waves) {
        m.t += dt / (m.d || 0.4);
        m.visible = m.t < 1;
        if (m.visible) {
          m.scale.setScalar(m.r * (0.25 + 0.75 * Math.sqrt(m.t)));
          m.material.opacity = 1 - m.t;
        }
      }
      for (const m of this.arcs) {
        m.t += dt / 0.24;
        m.visible = m.t < 1;
        if (m.visible) {
          m.material.opacity = 1 - m.t * m.t;
          m.scale.setScalar(0.92 + m.t * 0.1);
        }
      }
      for (const m of this.stars) {
        m.t += dt / 0.22;
        m.visible = m.t < 1;
        if (m.visible) {
          m.scale.setScalar(m.s * (0.6 + m.t * 0.5));
          m.material.opacity = (1 - m.t) * 0.95;
        }
      }
      for (const m of this.cracks) {
        m.t += dt / 2.6;
        m.visible = m.t < 1;
        if (m.visible) m.material.color.set('#ff5a18').multiplyScalar(2.6 * Math.pow(1 - m.t, 1.7));
      }
      if (this.warm.length) {
        const A = new T.Color('#ff8a30'),
          Z2 = (this.cold = this.cold || new T.Color('#0f1220'));
        this.warm = this.warm.filter(w => {
          w.t += dt / 1.8;
          const g = Math.min(1, w.t);
          this.ink.setColorAt(
            w.i,
            this.C.copy(A)
              .multiplyScalar(1.8 * Math.pow(1 - g, 2))
              .add(Z2),
          );
          return g < 1;
        });
        this.ink.instanceColor.needsUpdate = true;
      }
    }
    camera(s, px, py, bx, by, fightOn) {
      const { time, dt, mode } = s,
        tall = innerWidth < innerHeight,
        V = (x, y, z) => new T.Vector3(x, y, z),
        go = (e, a, k) => {
          this.eye.lerp(e, 1 - Math.pow(1 - k, dt * 60));
          this.aim.lerp(a, 1 - Math.pow(1 - k, dt * 60));
        };
      let fov = tall ? 50 : 38;
      if (mode === 'forge') {
        const q = s.show || 0;
        if (tall) go(V(px + 0.1, 2.1 + q * 0.4, py + 5 + q * 2.2), V(px, -0.2 - q * 1.35, py), 0.08);
        else go(V(px - 1.6 - q * 0.3, 1.8, py + 4.9 - q * 0.7), V(px - 1.75 + q * 0.15, 1.2, py), 0.08);
      } else if (mode === 'title') {
        const w = Math.sin(time * 0.16);
        if (tall && s.last) go(V(1.9 + w * 0.5, 4.6, by + 13), V(1.9, -4.4, by), 0.05);
        else if (tall) go(V(w * 0.9, 2.2, by + 14.4), V(0, -0.1, by), 0.05);
        else go(V(-0.6 + w * 0.9, 2.2, by + 9.4), V(bx - 3.1, 2.15, by), 0.05);
        fov = tall ? 46 : 40;
      } else if (s.end >= 0 && !s.calm) this.lastCam(s, px, py, bx, by, tall, go);
      else if (this.intro > 0) {
        const g = clamp(1 - this.intro / this.introD, 0, 1),
          d = Math.hypot(px - bx, py - by) || 1,
          ux = (px - bx) / d,
          uy = (py - by) / d,
          r = (tall ? 8 : 5.6) - g * 0.9;
        if (g < 0.06) {
          this.eye.set(bx + ux * r + uy * 1.6, 0.9, by + uy * r - ux * 1.6);
          this.aim.set(bx, 2.1, by);
        }
        if (g < 0.8)
          go(
            V(bx + ux * r + uy * (1.6 - g * 2.4), 0.9 + g * 0.7, by + uy * r - ux * (1.6 - g * 2.4)),
            V(bx, tall ? 2.0 : 2.1, by),
            0.2,
          );
        else this.fightCam(px, py, bx, by, tall, go, 0.12);
      } else this.fightCam(px, py, bx, by, tall, go, 0.09);
      if (this.cam.fov !== fov) {
        this.cam.fov = Math.abs(this.cam.fov - fov) < 0.1 ? fov : lerp(this.cam.fov, fov, 0.12);
        this.cam.updateProjectionMatrix();
      }
      const to = (s.mode === 'fight' && !(s.end >= 0) && this.slide) || 0;
      if (to !== (this.off || 0)) {
        const v = lerp(this.off || 0, to, 0.08);
        this.push(Math.abs(v - to) < 0.002 ? to : v);
      }
      this.shake = Math.max(0, this.shake - dt * 1.3);
      const j = s.calm || this.still ? 0 : this.shake;
      this.cam.position.set(this.eye.x + (Math.random() - 0.5) * j, this.eye.y + (Math.random() - 0.5) * j, this.eye.z);
      this.cam.lookAt(this.aim);
    }
    // After the last blow. A win: both from the side, close to the floor, then over the winner's shoulder. A loss: up at the boss, who has learned something.
    lastCam(s, px, py, bx, by, tall, go) {
      const d = Math.max(0.6, Math.hypot(px - bx, py - by)),
        ux = (px - bx) / d,
        uy = (py - by) / d,
        mx = (px + bx) / 2,
        my = (py + by) / 2,
        side = mx * uy - my * ux > 0 ? -1 : 1,
        sx = uy * side,
        sy = -ux * side,
        V = (x, y, z) => new T.Vector3(x, y, z);
      if (!s.won) {
        go(V(bx + ux * (tall ? 8 : 5.6) + sx, 0.8, by + uy * (tall ? 8 : 5.6) + sy), V(bx, tall ? 1.6 : 2.2, by), 0.07);
        return;
      }
      if (s.end < STILL) {
        const r = tall ? 9 + d * 1.5 : 5.4 + d * 0.75;
        this.eye.set(mx + sx * r, tall ? 3 : 1.1, my + sy * r);
        this.aim.set(mx, tall ? 1.2 : 1.5, my);
        this.cut = true;
        return;
      }
      const back = (tall ? 6.2 : 4.2) + (s.end - STILL) * 0.35;
      if (this.cut) {
        this.cut = false;
        this.eye.set(px + ux * back * 0.8 + sx * 2.6, tall ? 2.6 : 1.3, py + uy * back * 0.8 + sy * 2.6);
        this.aim.set(bx, 1.4, by);
      }
      go(
        V(px + ux * back + sx * 1.9, tall ? 3 : 1.7, py + uy * back + sy * 1.9),
        V((bx * 2 + px) / 3, tall ? 0.4 : 1.1, (by * 2 + py) / 3),
        0.05,
      );
    }
    fightCam(px, py, bx, by, tall, go, k) {
      const far = Math.hypot(px - bx, py - by),
        my = lerp(py, by, 0.4);
      if (!tall) {
        const mx = lerp(px, bx, 0.4),
          z = 11 + far * 0.45;
        go(
          new T.Vector3(mx * 0.75, z * 0.68, my * 0.6 + z * 0.86),
          new T.Vector3(mx * 0.85, 0.6, my * 0.8 - (this.cam.aspect > 1.7 ? 1.3 : 0.5)),
          k,
        );
        return;
      }
      // Upright phones are narrow: step back until both fighters fit side by side.
      const mx = lerp(px, bx, 0.5),
        need = (Math.abs(px - bx) / 2 + 2) / (Math.tan((this.cam.fov * Math.PI) / 360) * this.cam.aspect) / 1.09,
        z = Math.min(25, Math.max(14 + far * 0.35, need));
      go(new T.Vector3(mx * 0.95, z * 0.74, my * 0.6 + z * 0.8), new T.Vector3(mx * 0.95, 0.6, my * 0.8 + (1.7 * z) / 15), k);
    }
  }
  World.safeParts = safeParts;
  World.TONE = TONE;
  window.World = World;
})();
