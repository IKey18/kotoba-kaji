// Oboe, the armour made of printing type. It carries the tools that beat it on its back, and grows horns, flames and a ring of letters as it learns.
(function () {
  'use strict';
  const T = THREE,
    { std, mesh, lathe, plate, tube, canvas, tex, PIC, light, weld, TYPE, GOLD, VERMILION, TAU } = Kit,
    clamp = (v, a, b) => Math.max(a, Math.min(b, v)),
    lerp = (a, b, t) => a + (b - a) * t;
  // The fire inside, by how many times it has practised.
  const FIRE = [
    ['#ff7a22', '#ffb257'],
    ['#ffb31f', '#ffe08a'],
    ['#ff2d3f', '#ff8a7a'],
    ['#9d5bff', '#d9b8ff'],
    ['#4fd2ff', '#d8f6ff'],
  ];

  // Rows of small lacquered type held together with red cord.
  function scales() {
    const S = 512,
      n = 10,
      m = 5,
      w = S / n,
      h = S / m,
      set = [...'言葉心声名詩文字歌刀火花鉄風雷光影夢'],
      rnd = Sim.rng(14),
      bump = document.createElement('canvas');
    bump.width = bump.height = S;
    const b = bump.getContext('2d');
    b.fillStyle = '#000';
    b.fillRect(0, 0, S, S);
    const c = canvas(S, S, g => {
      g.fillStyle = '#07070d';
      g.fillRect(0, 0, S, S);
      for (let y = 0; y < m; y++)
        for (let x = 0; x < n; x++) {
          const X = x * w + 2,
            Y = y * h + 2,
            W = w - 4,
            H = h - 5,
            q = g.createLinearGradient(X, 0, X + W, 0);
          q.addColorStop(0, '#5d6484');
          q.addColorStop(0.22, '#2b2e45');
          q.addColorStop(0.8, '#191a2a');
          q.addColorStop(1, '#0c0c16');
          g.fillStyle = q;
          g.beginPath();
          g.roundRect(X, Y, W, H, 9);
          g.fill();
          g.fillStyle = 'rgba(200,215,255,.25)';
          g.fillRect(X + 6, Y + H - 8, W - 12, 3);
          g.fillStyle = 'rgba(150,165,210,.42)';
          g.font = `800 ${w * 0.6}px ${TYPE}`;
          g.textAlign = 'center';
          g.textBaseline = 'middle';
          g.fillText(set[Math.floor(rnd() * set.length)], X + W / 2, Y + H * 0.68);
          b.fillStyle = '#9a9a9a';
          b.beginPath();
          b.roundRect(X, Y, W, H, 9);
          b.fill();
          b.fillStyle = '#d0d0d0';
          b.fillRect(X + 5, Y + 8, W * 0.35, H - 16);
        }
      for (let y = 0; y < m; y++) {
        const Y = y * h;
        for (let x = 0; x < n; x++)
          for (const o of [0.3, 0.7]) {
            const X = (x + o) * w;
            g.strokeStyle = '#3f0a05';
            g.lineWidth = 10;
            g.beginPath();
            g.moveTo(X, Y - 6);
            g.lineTo(X, Y + h * 0.3);
            g.stroke();
            g.strokeStyle = '#e0401f';
            g.lineWidth = 6.5;
            g.beginPath();
            g.moveTo(X, Y - 6);
            g.lineTo(X, Y + h * 0.3);
            g.stroke();
            g.strokeStyle = 'rgba(255,190,150,.7)';
            g.lineWidth = 1.6;
            for (let k = 0; k < 4; k++) {
              g.beginPath();
              g.moveTo(X - 3, Y + k * 9);
              g.lineTo(X + 3, Y + k * 9 + 4);
              g.stroke();
            }
            b.strokeStyle = '#fff';
            b.lineWidth = 7;
            b.beginPath();
            b.moveTo(X, Y - 6);
            b.lineTo(X, Y + h * 0.3);
            b.stroke();
          }
      }
    });
    return [tex(c, true, true), tex(bump, false, true)];
  }
  const glyphs = {}; // white letters on black, for the mirror on its chest
  function glyph(ch) {
    if (glyphs[ch]) return glyphs[ch];
    return (glyphs[ch] = tex(
      canvas(256, 256, g => {
        g.fillStyle = '#000';
        g.fillRect(0, 0, 256, 256);
        g.strokeStyle = 'rgba(255,255,255,.55)';
        g.lineWidth = 5;
        g.beginPath();
        g.arc(128, 128, 116, 0, 7);
        g.stroke();
        g.font = `800 172px ${TYPE}`;
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.shadowColor = '#fff';
        g.shadowBlur = 14;
        g.fillStyle = '#fff';
        g.fillText(ch, 128, 137);
      }),
    ));
  }

  function Oboe(stage) {
    const root = new T.Group(),
      body = new T.Group(),
      [sMap, sBump] = scales(),
      rep = (u, v) => {
        const a = sMap.clone(),
          b = sBump.clone();
        a.repeat.set(u, v);
        b.repeat.set(u, v);
        a.needsUpdate = b.needsUpdate = true;
        return std('#ffffff', { map: a, bumpMap: b, bumpScale: 3, roughness: 0.36, metalness: 0.45 });
      };
    root.add(body);
    const mail = rep(3, 1),
      mailS = rep(0.8, 0.8),
      mailH = rep(3.2, 0.5),
      black = std('#23253a', { roughness: 0.26, metalness: 0.72 }),
      red = std(VERMILION, { roughness: 0.28, metalness: 0.25 }),
      gold = std(GOLD, { roughness: 0.24, metalness: 0.95 }),
      bone = std('#efe3c8', { roughness: 0.6 }),
      dark = std('#0b0a12', { roughness: 0.9 }),
      fire = new T.MeshBasicMaterial({ color: '#ff7a22' }),
      fire2 = new T.MeshBasicMaterial({ color: '#ffb257' });
    const mats = [mail, mailS, mailH, black, red];

    // skirt: seven hanging plates around a burning hollow
    const skirt = [];
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU + TAU / 16,
        p = new T.Group(),
        g = new T.Group(),
        m = mesh(plate(0.6, 0.92, 0.07, 0.42, 0.28), mailS),
        t = mesh(plate(0.62, 0.09, 0.1, 0.42, 0), gold);
      m.material.side = T.DoubleSide;
      t.position.y = -0.9;
      t.scale.x = 1.26;
      g.add(m, t);
      g.rotation.x = -0.4;
      p.position.set(Math.sin(a) * 0.66, 1.2, Math.cos(a) * 0.58);
      p.rotation.y = a;
      p.add(g);
      body.add(p);
      skirt.push(g);
    }
    body.add(
      mesh(
        lathe(
          [
            [0.02, 0.32],
            [0.34, 0.42],
            [0.56, 0.8],
            [0.6, 1.2],
          ],
          20,
        ),
        dark,
      ),
    );
    const under = new T.Sprite(
      new T.SpriteMaterial({
        map: PIC.glow(),
        transparent: true,
        depthWrite: false,
        blending: T.AdditiveBlending,
        fog: false,
        opacity: 0.8,
      }),
    );
    under.scale.set(2.6, 1.3, 1);
    under.position.y = 0.36;
    body.add(under);

    // chest
    const trunk = mesh(
      lathe(
        [
          [0.6, 1.14],
          [0.66, 1.24],
          [0.8, 1.55],
          [0.84, 1.85],
          [0.72, 2.12],
          [0.42, 2.26],
          [0.2, 2.3],
        ],
        36,
      ),
      mail,
    );
    trunk.scale.z = 0.84;
    const belt = mesh(new T.TorusGeometry(0.66, 0.085, 10, 40).rotateX(Math.PI / 2), gold, 0, 1.2, 0);
    belt.scale.z = 0.86;
    const collar = mesh(
      lathe(
        [
          [0.5, 2.16],
          [0.6, 2.36],
          [0.52, 2.38],
          [0.4, 2.2],
        ],
        30,
      ),
      red,
    );
    collar.scale.z = 0.9;
    body.add(trunk, belt, collar);
    const mirror = new T.Group();
    mirror.position.set(0, 1.58, 0.68);
    mirror.rotation.x = -0.16;
    mirror.scale.setScalar(0.84);
    const front = new T.MeshStandardMaterial({
        color: '#1a0f12',
        emissiveMap: glyph('無'),
        emissive: '#ffb257',
        emissiveIntensity: 2.2,
        roughness: 0.25,
        metalness: 0.6,
      }),
      disc = mesh(new T.CylinderGeometry(0.55, 0.55, 0.1, 44), [gold, front, gold], 0, 0, 0.05);
    disc.rotation.set(Math.PI / 2, Math.PI / 2, 0);
    const bezel = mesh(new T.TorusGeometry(0.57, 0.075, 12, 48), gold, 0, 0, 0.08);
    mirror.add(disc, bezel);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU,
        s = mesh(new T.SphereGeometry(0.055, 10, 8), gold, Math.cos(a) * 0.68, Math.sin(a) * 0.68, 0.02);
      mirror.add(s);
    }
    body.add(mirror);

    // head: a bowl with ribs, a neck guard, a snarling mask, horns
    const head = new T.Group();
    head.position.set(0, 2.74, 0.1);
    head.scale.setScalar(1.14);
    body.add(head);
    const bowlG = new T.SphereGeometry(0.52, 64, 18, 0, TAU, 0, Math.PI * 0.52),
      bp = bowlG.attributes.position;
    for (let i = 0; i < bp.count; i++) {
      const x = bp.getX(i),
        y = bp.getY(i),
        z = bp.getZ(i),
        a = Math.atan2(z, x),
        k = 1 + 0.035 * Math.pow(Math.abs(Math.cos(a * 8)), 10);
      bp.setXYZ(i, x * k, y * 1.02, z * k * 1.06);
    }
    bowlG.computeVertexNormals();
    head.add(
      mesh(bowlG, black, 0, 0.08, 0),
      mesh(
        lathe(
          [
            [0.02, 0],
            [0.12, 0],
            [0.09, 0.07],
            [0.05, 0.09],
            [0.045, 0.16],
            [0, 0.18],
          ],
          16,
        ),
        gold,
        0,
        0.6,
        0,
      ),
    );
    const rimH = mesh(new T.TorusGeometry(0.53, 0.035, 8, 40).rotateX(Math.PI / 2), gold, 0, 0.08, 0);
    rimH.scale.z = 1.06;
    head.add(rimH);
    for (let i = 0; i < 3; i++) {
      const g = lathe(
          [
            [0.56 + i * 0.09, 0.05 - i * 0.17],
            [0.7 + i * 0.1, -0.16 - i * 0.17],
          ],
          30,
          Math.PI * 0.32,
          Math.PI * 1.36,
        ),
        m = mesh(g, mailH);
      m.material.side = T.DoubleSide;
      head.add(m);
      head.add(
        mesh(
          lathe(
            [
              [0.69 + i * 0.1, -0.15 - i * 0.17],
              [0.72 + i * 0.1, -0.15 - i * 0.17],
              [0.72 + i * 0.1, -0.19 - i * 0.17],
              [0.69 + i * 0.1, -0.19 - i * 0.17],
            ],
            30,
            Math.PI * 0.32,
            Math.PI * 1.36,
          ),
          gold,
        ),
      );
    }
    for (const d of [-1, 1]) {
      const w = mesh(plate(0.3, 0.34, 0.05, 0.6), red, d * 0.66, 0.16, 0.28);
      w.rotation.set(-0.15, d * 0.75, d * -0.25);
      const c = mesh(new T.CylinderGeometry(0.07, 0.07, 0.06, 16).rotateX(Math.PI / 2), gold, d * 0.69, 0.0, 0.32);
      c.rotation.y = d * 0.75;
      head.add(w, c);
    }
    const brim = mesh(plate(0.9, 0.17, 0.04, 0.8), black, 0, 0.15, 0.58);
    brim.rotation.x = -1.15;
    head.add(brim);
    const face = mesh(new T.SphereGeometry(0.41, 28, 20), dark, 0, -0.14, 0.05);
    head.add(face);
    const jaw = mesh(
      new T.SphereGeometry(0.44, 30, 18, Math.PI * 0.08, Math.PI * 0.84, Math.PI * 0.56, Math.PI * 0.34),
      red,
      0,
      -0.06,
      0.06,
    );
    jaw.material.side = T.DoubleSide;
    const nose = mesh(new T.ConeGeometry(0.085, 0.2, 4), red, 0, -0.13, 0.5);
    nose.rotation.set(-0.25, Math.PI / 4, 0);
    head.add(jaw, nose);
    for (const d of [-1, 1]) {
      const mo = mesh(new T.ConeGeometry(0.055, 0.34, 8), bone, d * 0.17, -0.25, 0.47);
      mo.rotation.set(0.25, 0, d * 1.95);
      head.add(mo);
      const fang = mesh(new T.ConeGeometry(0.032, 0.13, 8), bone, d * 0.13, -0.31, 0.46);
      head.add(fang);
    }
    for (let i = 0; i < 5; i++)
      head.add(mesh(new T.BoxGeometry(0.045, 0.05, 0.03), gold, (i - 2) * 0.055, -0.335, 0.47 - Math.abs(i - 2) * 0.012));
    const es = new T.Shape();
    es.moveTo(-0.13, 0.015);
    es.quadraticCurveTo(0.02, 0.085, 0.13, 0.085);
    es.quadraticCurveTo(0.1, -0.035, -0.02, -0.045);
    es.quadraticCurveTo(-0.1, -0.035, -0.13, 0.015);
    const eyes = [-1, 1].map(d => {
      const e = new T.Group(),
        q = mesh(new T.ShapeGeometry(es, 8), fire2);
      q.material.side = T.DoubleSide;
      q.castShadow = false;
      e.add(q);
      e.scale.x = d;
      e.scale.multiplyScalar(1.12);
      e.position.set(d * 0.165, -0.03, 0.478);
      e.rotation.y = d * 0.3;
      head.add(e);
      return e;
    });
    const gaze = new T.Sprite(
      new T.SpriteMaterial({
        map: PIC.glow(),
        transparent: true,
        depthWrite: false,
        blending: T.AdditiveBlending,
        fog: false,
        opacity: 0.75,
      }),
    );
    gaze.scale.set(1.25, 0.5, 1);
    gaze.position.set(0, -0.02, 0.6);
    head.add(gaze);
    // horns: a small pair at first, a great pair later
    const horn = (len, open, up, w) => {
        const c = new T.CatmullRomCurve3(
            [
              [0.12, 0.2, 0.52],
              [0.34, 0.34, 0.6],
              [0.34 + open * 0.75, 0.42 + up * 0.38, 0.62],
              [0.34 + open, 0.42 + up * 0.8, 0.52],
              [0.3 + open * 0.82, 0.42 + up * 1.08, 0.42],
            ].map(p => new T.Vector3(...p)),
          ),
          g = tube(
            c,
            t => w * (1 - Math.pow(t, 2.2) * 0.93) * (0.55 + Math.sin((Math.min(1, t * 1.6) * Math.PI) / 2) * 0.45),
            34,
            10,
          );
        return g;
      },
      hornsA = new T.Group(),
      hornsB = new T.Group();
    for (const [grp, g] of [
      [hornsA, horn(1, 0.28, 0.52, 0.06)],
      [hornsB, horn(1, 0.78, 1.3, 0.105)],
    ]) {
      for (const d of [-1, 1]) {
        const m = mesh(g, gold);
        m.scale.x = d;
        grp.add(m);
      }
      head.add(grp);
      m0(grp);
    }
    function m0(g) {
      g.children[0].material.side = T.DoubleSide;
    }
    const crest = mesh(new T.CylinderGeometry(0.15, 0.15, 0.05, 28).rotateX(Math.PI / 2), gold, 0, 0.27, 0.62),
      crestIn = mesh(new T.CylinderGeometry(0.105, 0.105, 0.07, 24).rotateX(Math.PI / 2), fire, 0, 0.27, 0.62);
    crestIn.castShadow = false;
    head.add(crest, crestIn);

    // shoulders
    const sode = [-1, 1].map(d => {
      const p = new T.Group();
      p.position.set(d * 0.86, 2.2, 0.06);
      for (let i = 0; i < 3; i++) {
        const m = mesh(plate(0.86, 0.34, 0.08, 0.32, 0.06), mailS, d * i * 0.045, -i * 0.26, 0);
        m.rotation.set(0, d * 1.02, 0);
        p.add(m);
        const t = mesh(plate(0.9, 0.05, 0.1, 0.32), i === 2 ? gold : red, d * (i * 0.045 + 0.012), -i * 0.26 - 0.32, 0);
        t.rotation.y = d * 1.02;
        p.add(t);
      }
      const cap = mesh(new T.SphereGeometry(0.3, 20, 12, 0, TAU, 0, Math.PI / 2), black, d * -0.05, -0.04, 0);
      cap.scale.set(1, 0.6, 1.3);
      p.add(cap);
      p.rotation.z = d * 0.42;
      body.add(weld(p));
      return p;
    });

    // fists: heavy gauntlets that float, tied to the shoulders by a string of type
    const fists = [-1, 1].map(d => {
      const g = new T.Group(),
        box = new T.BoxGeometry(0.56, 0.52, 0.5, 4, 4, 4),
        p = box.attributes.position,
        v = new T.Vector3();
      for (let i = 0; i < p.count; i++) {
        v.fromBufferAttribute(p, i);
        const l = v.length();
        v.multiplyScalar(lerp(1, 0.36 / l, 0.45));
        p.setXYZ(i, v.x, v.y, v.z);
      }
      box.computeVertexNormals();
      g.add(mesh(box, black));
      for (let i = 0; i < 4; i++) {
        const f = mesh(new T.CapsuleGeometry(0.075, 0.17, 4, 10), black, (i - 1.5) * 0.142, -0.04, 0.27);
        g.add(f);
        g.add(mesh(new T.SphereGeometry(0.052, 10, 8), gold, (i - 1.5) * 0.142, 0.15, 0.25));
      }
      const th = mesh(new T.CapsuleGeometry(0.075, 0.16, 4, 10), black, -d * 0.29, -0.02, 0.12);
      th.rotation.x = 1.1;
      g.add(th);
      const back = mesh(plate(0.5, 0.42, 0.06, 0.5), red, 0, 0.3, -0.2);
      back.rotation.x = -Math.PI / 2 + 0.12;
      back.position.set(0, 0.29, -0.2);
      g.add(back);
      const cuff = mesh(
        lathe(
          [
            [0.24, 0],
            [0.3, 0.06],
            [0.4, 0.34],
            [0.36, 0.36],
            [0.24, 0.1],
          ],
          24,
        ),
        mailS,
        0,
        0,
        -0.18,
      );
      cuff.rotation.x = -Math.PI / 2;
      g.add(cuff);
      const ring = mesh(new T.TorusGeometry(0.385, 0.035, 8, 30), gold, 0, 0, -0.53);
      g.add(ring);
      const core = mesh(new T.SphereGeometry(0.22, 16, 12), fire, 0, 0, -0.44);
      core.castShadow = false;
      g.add(core);
      weld(g);
      g.position.set(d * 1.35, 1.1, 0.35);
      const h = new T.Sprite(
        new T.SpriteMaterial({
          map: PIC.glow(),
          transparent: true,
          depthWrite: false,
          blending: T.AdditiveBlending,
          fog: false,
          opacity: 0.5,
        }),
      );
      h.position.z = -0.45;
      h.scale.setScalar(1.3);
      g.add(h);
      g.glow = h;
      root.add(g);
      return g;
    });
    const link = [-1, 1].map(() =>
      Array.from({ length: 4 }, (_, i) => {
        const m = mesh(new T.BoxGeometry(0.17, 0.17, 0.17), i % 2 ? black : red);
        root.add(m);
        return m;
      }),
    );

    // what it carries, and the ring of letters
    const gear = new T.Group();
    gear.position.set(0, 1.7, -0.62);
    body.add(gear);
    const tags = new T.Group();
    body.add(tags);
    const halo = new T.Group();
    halo.position.set(0, 2.35, -0.78);
    body.add(halo);
    const hr = mesh(new T.TorusGeometry(1.32, 0.035, 8, 72), fire);
    hr.castShadow = false;
    halo.add(hr);
    const slugs = stage.ring(12, 1.32, 0.36);
    halo.add(slugs);
    const flames = [0, 1, 2, 3, 4].map(i => {
      const s = new T.Sprite(
        new T.SpriteMaterial({
          map: PIC.glow(),
          transparent: true,
          depthWrite: false,
          blending: T.AdditiveBlending,
          fog: false,
          opacity: 0.4,
        }),
      );
      s.p = i * 1.7;
      body.add(s);
      return s;
    });

    const sign = new T.Sprite(new T.SpriteMaterial({ transparent: true, depthTest: false, fog: false }));
    sign.scale.setScalar(1.5);
    sign.renderOrder = 20;
    sign.visible = false;
    root.add(sign);
    const shield = mesh(
      new T.CylinderGeometry(1.9, 1.9, 2.7, 36, 1, true, -1.15, 2.3),
      light(
        tex(
          canvas(512, 256, g => {
            g.clearRect(0, 0, 512, 256);
            g.strokeStyle = '#fff';
            g.lineWidth = 5;
            for (let y = 0; y < 5; y++)
              for (let x = 0; x < 11; x++) {
                const X = x * 52 + (y % 2) * 26 - 20,
                  Y = y * 58;
                g.globalAlpha = 0.25 + ((x * 7 + y * 3) % 5) * 0.12;
                g.strokeRect(X + 3, Y + 3, 46, 50);
                g.fillStyle = 'rgba(255,255,255,.35)';
                g.fillRect(X + 8, Y + 8, 36, 40);
              }
          }),
        ),
        '#ffcf7a',
        { opacity: 0.85 },
      ),
      0,
      1.45,
      0,
    );
    shield.castShadow = false;
    shield.visible = false;
    root.add(shield);
    const ice = mesh(
      new T.IcosahedronGeometry(1.95, 1),
      new T.MeshStandardMaterial({
        color: '#a9e2ff',
        transparent: true,
        opacity: 0.5,
        roughness: 0.05,
        metalness: 0.2,
        flatShading: true,
        emissive: '#2a7ab8',
        emissiveIntensity: 0.5,
      }),
      0,
      1.5,
      0,
    );
    ice.castShadow = false;
    ice.visible = false;
    root.add(ice);
    const lamp = new T.PointLight('#ff7a22', 16, 9, 1.6);
    lamp.position.set(0, 1.5, 1.5);
    root.add(lamp);

    for (const g of [hornsA, hornsB]) {
      weld(g);
      head.remove(g);
    }
    weld(head);
    head.add(hornsA, hornsB);
    for (const o of [head, mirror, gear, tags, halo, ...skirt.map(g => g.parent), ...sode]) body.remove(o);
    weld(body);
    body.add(head, mirror, gear, tags, halo, ...skirt.map(g => g.parent), ...sode);
    skirt.forEach(weld);
    weld(mirror);
    const M = {
      root,
      body,
      head,
      front,
      eyes,
      gaze,
      fists,
      link,
      skirt,
      sode,
      shield,
      sign,
      tags,
      gear,
      halo,
      slugs,
      hornsA,
      hornsB,
      ice,
      lamp,
      under,
      flames,
      mats,
      fire,
      fire2,
      hit: 0,
      wob: 0,
      a: 0,
      kanji: '無',
      rank: 0,
      hot: 0,
      tint: new T.Color(),
      tint2: new T.Color(),
      C: new T.Color(),
    };
    // How far it has come: 0 the plain armour, 1 great horns, 2 the ring of letters, 3 and more: another fire.
    M.grow = n => {
      M.rank = n;
      M.hornsA.visible = n < 1;
      M.hornsB.visible = n >= 1;
      M.halo.visible = n >= 2;
      const f = FIRE[Math.min(4, n)];
      M.tint.set(f[0]);
      M.tint2.set(f[1]);
    };
    M.write = (ch, hot) => {
      const k = ch + (hot ? 1 : 0);
      if (M.kanji === k) return;
      M.kanji = k;
      M.front.emissiveMap = glyph(ch);
      M.front.needsUpdate = true;
      M.hot = hot ? 1 : 0;
    };
    M.fonts = () => {
      for (const k of Object.keys(glyphs)) {
        const c = glyphs[k].image,
          g = c.getContext('2d');
        g.shadowBlur = 0;
        g.fillStyle = '#000';
        g.fillRect(0, 0, 256, 256);
        g.strokeStyle = 'rgba(255,255,255,.55)';
        g.lineWidth = 5;
        g.beginPath();
        g.arc(128, 128, 116, 0, 7);
        g.stroke();
        g.shadowBlur = 14;
        g.fillStyle = '#fff';
        g.fillText(k, 128, 137);
        glyphs[k].needsUpdate = true;
      }
    };
    // Small life of its own: plates swing, the ring turns, the fire breathes. low: how badly it is hurt (0 to 1).
    M.live = (time, dt, wob, low, speedX, speedZ, dead) => {
      const heat = (dead ? 0.12 : 1) * (1 + Math.sin(time * 5) * 0.12 + low * 0.7 + M.hit * 1.2),
        C = M.C,
        hot = M.hot;
      M.fire.color.copy(M.tint).multiplyScalar(1.9 * heat);
      M.fire2.color.copy(M.tint2).multiplyScalar(2 * heat);
      if (hot) {
        M.fire2.color.set('#ff4a3a').multiplyScalar(3);
      }
      M.front.emissive.copy(hot ? C.set('#ff3a24') : M.tint2);
      M.front.emissiveIntensity = (hot ? 3.4 : 1.7) * (dead ? 0.15 : 1);
      for (const s of [M.gaze, M.under, ...M.flames, M.fists[0].glow, M.fists[1].glow])
        s.material.color.copy(hot && s === M.gaze ? C.set('#ff2a1a') : M.tint);
      M.lamp.color.copy(hot ? C.set('#ff3a1a') : M.tint);
      M.lamp.intensity = (dead ? 1 : 13) * (hot ? 1.8 : 1) * (1 + Math.sin(time * 9) * 0.08);
      M.skirt.forEach((g, i) => {
        const a = (i / 8) * TAU + TAU / 16;
        g.rotation.x = lerp(
          g.rotation.x,
          -0.4 -
            0.12 * Math.sin(time * 2.2 + i * 1.3) -
            wob * 0.16 * Math.abs(Math.sin(M.wob + i)) +
            clamp((Math.sin(a) * speedX + Math.cos(a) * speedZ) * 0.05, -0.35, 0.3),
          0.2,
        );
      });
      M.sode.forEach((g, i) => {
        const d = i ? 1 : -1;
        g.rotation.z = d * (0.42 + Math.sin(time * 1.9 + i) * 0.04 + wob * 0.08 * Math.sin(M.wob * 2));
      });
      M.head.rotation.y = Math.sin(time * 0.9) * 0.05;
      M.head.position.y = 2.74 + Math.sin(time * 2.1) * 0.015;
      if (M.halo.visible) {
        M.slugs.rotation.z = -time * (0.35 + 0.25 * M.hot);
      }
      const fl = M.rank >= 3 ? 1 : M.rank * 0.25 + low * 0.5;
      M.flames.forEach((s, i) => {
        const g = (time * 0.9 + s.p) % 1;
        s.position.set(Math.sin(s.p * 5) * 0.75, 1.6 + g * 2.1, -0.4 + Math.cos(s.p * 3) * 0.3);
        s.scale.setScalar((1.5 - g) * 1.25);
        s.material.opacity = dead ? 0 : fl * 0.5 * Math.sin(g * Math.PI);
      });
      for (const m of M.mats) {
        m.emissive.set(M.hit > 0.02 ? '#ffffff' : '#ff3a10');
        m.emissiveIntensity = M.hit > 0.02 ? M.hit * 0.55 : low * 0.1;
      }
      // the string of type between shoulder and fist
      M.link.forEach((l, s) => {
        const d = s ? 1 : -1,
          F = M.fists[s].position;
        l.forEach((m, i) => {
          const t = (i + 1) / 5,
            x = d * 0.98,
            y = 1.85 * M.body.scale.y + M.body.position.y,
            z = 0;
          m.position.set(
            lerp(x, F.x, t),
            lerp(y, F.y, t) + Math.sin(t * Math.PI) * -0.12 + Math.sin(time * 3 + i) * 0.02,
            lerp(z, F.z - 0.4, t),
          );
          m.rotation.set(time * 0.7 + i, time * 0.5 + i * 2, 0);
          m.visible = !dead;
        });
      });
    };
    M.grow(0);
    return M;
  }
  window.Oboe = Oboe;
})();
