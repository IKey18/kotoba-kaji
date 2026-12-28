// The place: an iron floor over a sea of molten metal, a forest of printing type, a great gate and the moon. Also the lens (glow and colour).
(function () {
  'use strict';
  const T = THREE,
    R = Sim.R,
    TAU = Math.PI * 2,
    TYPE = '"Shippori Mincho B1","Hiragino Mincho ProN","Yu Mincho",serif';
  const HOT = '#ff7a22',
    NIGHT = '#1a1230',
    GOLD = '#d9a441',
    VERMILION = '#c7321a';

  // ---- small tools shared by the stage, the boss and the world
  const std = (color, o = {}) => new T.MeshStandardMaterial(Object.assign({ color, roughness: 0.5, metalness: 0 }, o));
  const mesh = (g, m, x = 0, y = 0, z = 0) => {
    const o = new T.Mesh(g, m);
    o.position.set(x, y, z);
    o.castShadow = true;
    return o;
  };
  const lathe = (pts, seg = 28, a = 0, l = TAU) =>
    new T.LatheGeometry(
      pts.map(p => new T.Vector2(p[0], p[1])),
      seg,
      a,
      l,
    );
  const canvas = (w, h, draw) => {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    draw(c.getContext('2d'), w, h);
    return c;
  };
  const tex = (c, srgb = true, repeat = false) => {
    const t = new T.CanvasTexture(c);
    if (srgb) t.colorSpace = T.SRGBColorSpace;
    if (repeat) t.wrapS = t.wrapT = T.RepeatWrapping;
    t.anisotropy = 4;
    return t;
  };
  // A bent plate: w wide, h high (hanging down from y 0), curved like a piece of a barrel.
  function plate(w, h, t, bend, flare = 0, seg = 8) {
    const g = new T.BoxGeometry(w, h, t, seg, 3, 1);
    g.translate(0, -h / 2, 0);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i),
        y = p.getY(i),
        k = 1 + flare * (-y / h);
      p.setXYZ(i, x * k, y, p.getZ(i) - x * x * bend);
    }
    g.computeVertexNormals();
    return g;
  }
  // A tube along a curve whose thickness changes: rad(t) metres, and twist strands for a rope.
  function tube(curve, rad, seg = 40, round = 10, strands = 0, turns = 0) {
    const F = curve.computeFrenetFrames(seg, false),
      pos = [],
      idx = [],
      uv = [],
      v = new T.Vector3();
    for (let i = 0; i <= seg; i++) {
      const t = i / seg,
        c = curve.getPointAt(t);
      for (let j = 0; j <= round; j++) {
        const a = (j / round) * TAU,
          r = rad(t) * (strands ? 0.86 + 0.2 * Math.abs(Math.sin((a * strands + t * turns * TAU) / 2)) : 1);
        v.copy(F.normals[i])
          .multiplyScalar(Math.cos(a) * r)
          .addScaledVector(F.binormals[i], Math.sin(a) * r)
          .add(c);
        pos.push(v.x, v.y, v.z);
        uv.push(t, j / round);
        if (i < seg && j < round) {
          const k = i * (round + 1) + j;
          idx.push(k, k + round + 1, k + 1, k + 1, k + round + 1, k + round + 2);
        }
      }
    }
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  }
  // Melts all plain meshes of a group into one mesh per material, so that a phone has little to draw.
  function weld(group) {
    group.updateMatrixWorld(true);
    const inv = new T.Matrix4().copy(group.matrixWorld).invert(),
      by = new Map(),
      gone = [],
      M = new T.Matrix4(),
      N = new T.Matrix3(),
      v = new T.Vector3();
    group.traverse(o => {
      if (!o.isMesh || o.isInstancedMesh || Array.isArray(o.material) || o.userData.loose) return;
      const k = o.material.uuid + (o.castShadow ? 1 : 0);
      if (!by.has(k)) by.set(k, { m: o.material, c: o.castShadow, p: [], n: [], u: [] });
      const b = by.get(k),
        g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry,
        P = g.attributes.position,
        Q = g.attributes.normal,
        U = g.attributes.uv;
      M.multiplyMatrices(inv, o.matrixWorld);
      N.getNormalMatrix(M);
      const flip = M.determinant() < 0;
      for (let i = 0; i < P.count; i++) {
        const j = flip ? i - (i % 3) + (2 - (i % 3)) : i;
        v.fromBufferAttribute(P, j).applyMatrix4(M);
        b.p.push(v.x, v.y, v.z);
        v.fromBufferAttribute(Q, j).applyMatrix3(N).normalize();
        b.n.push(v.x, v.y, v.z);
        b.u.push(U ? U.getX(j) : 0, U ? U.getY(j) : 0);
      }
      gone.push(o);
    });
    for (const o of gone) o.removeFromParent();
    for (const b of by.values()) {
      const g = new T.BufferGeometry();
      g.setAttribute('position', new T.Float32BufferAttribute(b.p, 3));
      g.setAttribute('normal', new T.Float32BufferAttribute(b.n, 3));
      g.setAttribute('uv', new T.Float32BufferAttribute(b.u, 2));
      const m = new T.Mesh(g, b.m);
      m.castShadow = b.c;
      group.add(m);
    }
    return group;
  }
  // Soft pictures for light: a glow, a ring, a warning disc, a lane, a sword trail, a curtain of light.
  const soft = {};
  const pic = (k, w, h, draw) => soft[k] || (soft[k] = tex(canvas(w, h, draw)));
  const grad = (g, s, stops) => {
    const r = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    stops.forEach(([o, a]) => r.addColorStop(o, `rgba(255,255,255,${a})`));
    g.fillStyle = r;
    g.fillRect(0, 0, s, s);
  };
  const PIC = {
    glow: () =>
      pic('glow', 128, 128, (g, s) =>
        grad(g, s, [
          [0, 1],
          [0.18, 0.55],
          [0.45, 0.16],
          [1, 0],
        ]),
      ),
    ring: () =>
      pic('ring', 256, 256, (g, s) =>
        grad(g, s, [
          [0, 0],
          [0.45, 0.03],
          [0.78, 0.2],
          [0.93, 1],
          [0.97, 0.7],
          [1, 0],
        ]),
      ),
    halo: () =>
      pic('halo', 256, 256, (g, s) =>
        grad(g, s, [
          [0, 0],
          [0.8, 0],
          [0.84, 1],
          [0.93, 1],
          [0.97, 0],
          [1, 0],
        ]),
      ),
    warn: () =>
      pic('warn', 512, 512, (g, s) => {
        grad(g, s, [
          [0, 0.32],
          [0.7, 0.42],
          [0.93, 0.62],
          [0.935, 1],
          [0.985, 1],
          [0.99, 0],
          [1, 0],
        ]);
        g.globalCompositeOperation = 'source-atop';
        g.strokeStyle = 'rgba(255,255,255,.34)';
        g.lineWidth = 9;
        for (let i = -s; i < s; i += 34) {
          g.beginPath();
          g.moveTo(i, 0);
          g.lineTo(i + s, s);
          g.stroke();
        }
      }),
    lane: () =>
      pic('lane', 128, 512, (g, w, h) => {
        const q = g.createLinearGradient(0, h, 0, 0);
        q.addColorStop(0, 'rgba(255,255,255,.75)');
        q.addColorStop(1, 'rgba(255,255,255,.22)');
        g.fillStyle = q;
        g.fillRect(0, 0, w, h);
        g.strokeStyle = 'rgba(255,255,255,.9)';
        g.lineWidth = 12;
        for (let y = 60; y < h + 60; y += 74) {
          g.beginPath();
          g.moveTo(14, y);
          g.lineTo(w / 2, y - 42);
          g.lineTo(w - 14, y);
          g.stroke();
        }
        g.fillStyle = '#fff';
        g.fillRect(0, 0, 6, h);
        g.fillRect(w - 6, 0, 6, h);
      }),
    slash: () =>
      pic('slash', 256, 64, (g, w, h) => {
        const d = g.createImageData(w, h);
        for (let y = 0; y < h; y++)
          for (let x = 0; x < w; x++) {
            const u = x / w,
              v = y / h,
              a =
                Math.pow(u, 1.6) *
                Math.min(1, (1 - u) * 14) *
                Math.pow(Math.sin(Math.min(1, v * 1.02) * Math.PI * 0.5), 2.2) *
                (v > 0.96 ? (1 - v) / 0.04 : 1),
              i = (y * w + x) * 4;
            d.data[i] = d.data[i + 1] = d.data[i + 2] = 255;
            d.data[i + 3] = a * 255;
          }
        g.putImageData(d, 0, 0);
      }),
    veil: () =>
      pic('veil', 8, 128, (g, w, h) => {
        const q = g.createLinearGradient(0, h, 0, 0);
        q.addColorStop(0, 'rgba(255,255,255,1)');
        q.addColorStop(0.2, 'rgba(255,255,255,.55)');
        q.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = q;
        g.fillRect(0, 0, w, h);
      }),
  };
  const light = (map, color, o = {}) =>
    new T.MeshBasicMaterial(
      Object.assign(
        { map, color, transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide, fog: false },
        o,
      ),
    );

  // Four soft noises that repeat without a seam, for the lava, the moon, the hills and the iron.
  let noiseT = null;
  function noise() {
    if (noiseT) return noiseT;
    const N = 256,
      d = new Uint8Array(N * N * 4),
      rnd = Sim.rng(77);
    for (let c = 0; c < 4; c++) {
      const out = new Float32Array(N * N);
      let amp = 1,
        sum = 0;
      for (let q = [4, 6, 4, 16][c]; q <= 64; q *= 2) {
        const L = Float32Array.from({ length: q * q }, () => rnd());
        for (let y = 0; y < N; y++) {
          const fy = (y / N) * q,
            y0 = Math.floor(fy),
            ty = fy - y0,
            sy = ty * ty * (3 - 2 * ty),
            a = (y0 % q) * q,
            b = ((y0 + 1) % q) * q;
          for (let x = 0; x < N; x++) {
            const fx = (x / N) * q,
              x0 = Math.floor(fx),
              tx = fx - x0,
              sx = tx * tx * (3 - 2 * tx),
              x1 = (x0 + 1) % q;
            out[y * N + x] +=
              amp * ((L[a + x0] * (1 - sx) + L[a + x1] * sx) * (1 - sy) + (L[b + x0] * (1 - sx) + L[b + x1] * sx) * sy);
          }
        }
        sum += amp;
        amp *= 0.5;
      }
      for (let i = 0; i < N * N; i++) d[i * 4 + c] = Math.min(255, (out[i] / sum) * 255);
    }
    noiseT = new T.DataTexture(d, N, N, T.RGBAFormat);
    noiseT.wrapS = noiseT.wrapT = T.RepeatWrapping;
    noiseT.magFilter = T.LinearFilter;
    noiseT.minFilter = T.LinearMipmapLinearFilter;
    noiseT.generateMipmaps = true;
    noiseT.needsUpdate = true;
    return noiseT;
  }

  // ---- the letters on the type: red = the letter, green = how worn the metal is. The first square is a plain side.
  const COLS = 8,
    ROWS = 4,
    CELL = 160,
    LETTERS = '言葉道具火花鉄槌刃盾弓雷氷風糸夢星海山森光影月心声名詩文字歌刀';
  function letters(c) {
    const g = c.getContext('2d'),
      rnd = Sim.rng(5);
    g.fillStyle = 'rgb(0,200,0)';
    g.fillRect(0, 0, c.width, c.height);
    for (let i = 0; i < COLS * ROWS; i++) {
      const x = (i % COLS) * CELL,
        y = Math.floor(i / COLS) * CELL;
      g.save();
      g.beginPath();
      g.rect(x, y, CELL, CELL);
      g.clip();
      for (let k = 0; k < 46; k++) {
        const v = Math.floor(120 + rnd() * 130);
        g.strokeStyle = `rgba(0,${v},0,.35)`;
        g.lineWidth = 1 + rnd() * 3;
        const px = x + rnd() * CELL,
          py = y + rnd() * CELL;
        g.beginPath();
        g.moveTo(px, i ? py : y);
        g.lineTo(px + (i ? (rnd() - 0.5) * 90 : 0), i ? py + (rnd() - 0.5) * 90 : y + CELL);
        g.stroke();
      }
      if (i) {
        g.strokeStyle = 'rgb(0,255,0)';
        g.lineWidth = 9;
        g.strokeRect(x + 5, y + 5, CELL - 10, CELL - 10);
        g.globalCompositeOperation = 'lighter';
        g.fillStyle = 'rgb(255,0,0)';
        g.font = `800 ${CELL * 0.76}px ${TYPE}`;
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText(LETTERS[i - 1], x + CELL / 2, y + CELL * 0.54);
      } else {
        g.fillStyle = 'rgba(0,60,0,.8)';
        for (const q of [0.18, 0.78]) g.fillRect(x, y + CELL * q, CELL, 8);
      }
      g.restore();
    }
  }
  // Metal type. aAll: 1 where the face carries a letter. aCell: which letter. aHot: how much it glows.
  function typeMat(u, atlas) {
    const m = std('#7c86a8', { map: atlas, roughness: 0.4, metalness: 0.82 });
    m.onBeforeCompile = s => {
      s.uniforms.uT = u.uT;
      s.uniforms.uPulse = u.uPulse;
      s.vertexShader =
        'attribute float aAll; attribute vec2 aCell; attribute float aHot; varying float vHot; varying float vWy; varying float vFace;\n' +
        s.vertexShader.replace(
          '#include <uv_vertex>',
          `#include <uv_vertex>\n vMapUv = (uv + (aAll > .5 ? aCell : vec2(0., ${ROWS - 1}.))) / vec2(${COLS}., ${ROWS}.); vHot = aHot; vFace = aAll; vWy = (modelMatrix * instanceMatrix * vec4(position, 1.)).y;`,
        );
      s.fragmentShader =
        'uniform float uT; uniform float uPulse; varying float vHot; varying float vWy; varying float vFace;\n' +
        s.fragmentShader
          .replace(
            '#include <map_fragment>',
            'vec4 tx = texture2D(map, vMapUv); diffuseColor.rgb *= tx.g * (1. - .8 * tx.r * vFace);',
          )
          .replace(
            '#include <emissivemap_fragment>',
            `float beat = .75 + .25 * sin(uT * (1. + fract(vHot * 7.3)) + vHot * 40.); totalEmissiveRadiance += vec3(1., .34, .07) * tx.r * vFace * (vHot * 2.6 * beat + uPulse * 2.2) + vec3(1., .2, .04) * pow(clamp((-.4 - vWy) / 3.6, 0., 1.), 2.) * .9;`,
          );
    };
    return m;
  }
  function typeGeo(face) {
    const g = new T.BoxGeometry(1, 1, 1),
      n = g.attributes.normal,
      a = new Float32Array(n.count);
    for (let i = 0; i < n.count; i++) a[i] = face && n.getY(i) > -0.5 ? 1 : 0;
    g.setAttribute('aAll', new T.BufferAttribute(a, 1));
    return g;
  }
  function crowd(geo, mat, n) {
    const g = geo.clone(),
      m = new T.InstancedMesh(g, mat, n);
    g.setAttribute('aCell', new T.InstancedBufferAttribute(new Float32Array(n * 2), 2));
    g.setAttribute('aHot', new T.InstancedBufferAttribute(new Float32Array(n), 1));
    m.frustumCulled = false;
    m.receiveShadow = true;
    m.put = (i, M, cell, hot) => {
      m.setMatrixAt(i, M);
      g.attributes.aCell.setXY(i, cell % COLS, ROWS - 1 - Math.floor(cell / COLS));
      g.attributes.aHot.setX(i, hot);
    };
    return m;
  }

  class Stage {
    constructor(gl, scene) {
      this.gl = gl;
      this.scene = scene;
      this.u = { uT: { value: 0 }, uPulse: { value: 0 }, uN: { value: noise() }, uCam: { value: new T.Vector3() } };
      this.D = new T.Object3D();
      this.pulse = 0;
      scene.background = null;
      scene.fog = new T.Fog(NIGHT, 24, 74);
      this.mirror();
      this.sky();
      this.lava();
      this.floor();
      this.forest();
      this.gate();
      this.air();
    }
    // What shiny things reflect: a cold sky with the moon, and fire from below.
    mirror() {
      const s = new T.Scene(),
        dome = new T.Mesh(
          new T.SphereGeometry(20, 24, 16),
          new T.ShaderMaterial({
            side: T.BackSide,
            vertexShader:
              'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
            fragmentShader:
              'varying vec3 d; void main(){ vec3 n = normalize(d); vec3 c = mix(vec3(.10,.09,.24), vec3(.03,.05,.16), clamp(n.y,0.,1.)); c += vec3(.55,.6,.95) * smoothstep(.86,.97,dot(n, normalize(vec3(-.45,.75,-.5)))) * 5.; c += vec3(1.,.9,.75) * smoothstep(.9,.95,dot(n, normalize(vec3(.55,.45,.7)))) * 2.6; c = mix(c, vec3(1.,.3,.07) * 1.5, smoothstep(.12,-.6,n.y)); gl_FragColor = vec4(c,1.); }',
          }),
        );
      s.add(dome);
      const p = new T.PMREMGenerator(this.gl);
      this.scene.environment = p.fromScene(s, 0.02).texture;
      p.dispose();
      dome.geometry.dispose();
      dome.material.dispose();
    }
    sky() {
      const m = new T.ShaderMaterial({
        side: T.BackSide,
        depthWrite: false,
        depthTest: false,
        fog: false,
        uniforms: this.u,
        vertexShader:
          'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
        fragmentShader: `
        varying vec3 d; uniform sampler2D uN; uniform float uT;
        float hash(vec3 p){ p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
        void main(){
          vec3 n = normalize(d); float y = n.y, az = atan(n.x, -n.z);
          vec3 c = mix(vec3(.30,.075,.07), vec3(.062,.026,.115), smoothstep(-.02,.24,y)); c = mix(c, vec3(.008,.013,.05), smoothstep(.12,.6,y));
          vec3 g = floor(n * 95.); float h = hash(g); vec3 q = fract(n * 95.) - .5; c += vec3(.8,.85,1.) * step(.988,h) * smoothstep(.28,.0,length(q)) * smoothstep(.1,.4,y) * (.6 + .4 * sin(uT * 2. + h * 900.));
          vec3 md = normalize(vec3(0.,.185,-1.)); float r = acos(clamp(dot(n, md), -1., 1.)) / .172; vec2 mp = vec2(dot(n, vec3(1.,0.,0.)), y) * 1.6;
          float mare = texture2D(uN, mp * .7 + .31).r * .65 + texture2D(uN, mp * 2.1).g * .35; vec3 moon = vec3(1.,.8,.5) * (1.5 - 1.0 * smoothstep(.42,.68,mare)) * (1. - .28 * r * r);
          c += vec3(1.,.36,.14) * (.42 * exp(-max(r - 1., 0.) * 2.4) + .1 * exp(-max(r - 1., 0.) * .7)); c = mix(c, moon, smoothstep(1.012,.985,r));
          float cl = texture2D(uN, vec2(az * .22 + uT * .0022, y * 1.1)).r * .6 + texture2D(uN, vec2(az * .55 - uT * .003, y * 3.2 + .4)).g * .4; float band = smoothstep(.5,.72,cl) * smoothstep(.02,.16,y) * smoothstep(.62,.22,y); c = mix(c, vec3(.085,.035,.09) + vec3(.45,.16,.06) * exp(-max(r - .6, 0.) * 1.3), band * .7);
          for (int i = 0; i < 3; i++) { float k = float(i); float hh = .085 - k * .032 + (texture2D(uN, vec2(az * (.16 + k * .07) + k * .37, .2 + k * .21)).a - .5) * .16 + (texture2D(uN, vec2(az * (.7 + k * .3) + k, .6)).g - .5) * .05; vec3 hill = mix(vec3(.16,.05,.09), vec3(.03,.014,.05), k * .5); hill = mix(hill, vec3(.42,.12,.06), smoothstep(hh, hh - .14, y) * .6); c = mix(c, hill, smoothstep(hh + .003, hh - .003, y)); }
          c = mix(c, vec3(.36,.085,.03), smoothstep(.02,-.05,y)); gl_FragColor = vec4(c, 1.);
        }`,
      });
      this.dome = new T.Mesh(new T.SphereGeometry(80, 40, 24), m);
      this.dome.renderOrder = -10;
      this.dome.frustumCulled = false;
      this.scene.add(this.dome);
    }
    lava() {
      const m = new T.ShaderMaterial({
        fog: false,
        uniforms: this.u,
        vertexShader:
          'varying vec3 w; void main(){ vec4 q = modelMatrix * vec4(position,1.); w = q.xyz; gl_Position = projectionMatrix * viewMatrix * q; }',
        fragmentShader: `
        varying vec3 w; uniform sampler2D uN; uniform float uT; uniform float uPulse;
        void main(){ vec2 p = w.xz * .035; float t = uT * .011; float a = texture2D(uN, p + vec2(t, -t * .7)).r; float b = texture2D(uN, p * 2.1 + vec2(-t * 1.7, t) + a * .3).g; float c = texture2D(uN, p * 5.3 + b * .25 + vec2(t, t)).b;
          float v = a * .5 + b * .34 + c * .16, k = 1. - abs(v * 2. - 1.); float heat = smoothstep(.68, .98, k); vec3 col = mix(vec3(.05,.014,.022), vec3(.95,.15,.02), heat) + vec3(1.,.5,.1) * pow(k, 26.) * (2. + uPulse * 2.); col += vec3(.5,.1,.02) * smoothstep(.45,.75,a) * .35;
          float r = length(w.xz); col *= .55 + .75 * smoothstep(34., 9., r); col = mix(col, vec3(.36,.085,.03), smoothstep(24., 72., r)); gl_FragColor = vec4(col, 1.); }`,
      });
      const g = new T.Mesh(new T.CircleGeometry(84, 48), m);
      g.rotation.x = -Math.PI / 2;
      g.position.y = -4.4;
      this.scene.add(g);
    }
    // The floor: hammered iron cut like manuscript paper. The rim carries the old iroha poem; the player's words glow in the squares.
    floor() {
      const S = 1536,
        r0 = R + 0.55,
        rnd = Sim.rng(31);
      this.glowC = document.createElement('canvas');
      this.glowC.width = this.glowC.height = 1024;
      this.glowT = tex(this.glowC);
      this.ironC = document.createElement('canvas');
      this.ironC.width = this.ironC.height = S;
      this.bumpC = document.createElement('canvas');
      this.bumpC.width = this.bumpC.height = 1024;
      this.ironT = tex(this.ironC);
      this.ironT.anisotropy = 8;
      this.bumpT = tex(this.bumpC, false);
      this.iron = std('#ffffff', {
        map: this.ironT,
        bumpMap: this.bumpT,
        bumpScale: 2.2,
        emissiveMap: this.glowT,
        emissive: '#ffffff',
        emissiveIntensity: 1.9,
        roughness: 0.5,
        metalness: 0.55,
      });
      this.paint();
      const top = new T.Mesh(new T.CircleGeometry(r0, 80), this.iron);
      top.rotation.x = -Math.PI / 2;
      top.receiveShadow = true;
      this.scene.add(top);
      const gold = std(GOLD, { metalness: 0.9, roughness: 0.3 }),
        rim = mesh(new T.TorusGeometry(r0, 0.09, 10, 96), gold, 0, 0, 0);
      rim.rotation.x = Math.PI / 2;
      this.scene.add(rim);
      const drum = mesh(
        lathe(
          [
            [r0 - 3.4, -5],
            [r0 - 1.2, -2.2],
            [r0 - 0.1, -1],
            [r0, -0.02],
          ],
          64,
        ),
        std('#39405a', { metalness: 0.7, roughness: 0.5 }),
      );
      drum.castShadow = false;
      this.scene.add(drum);
    }
    paint() {
      const S = this.ironC.width,
        g = this.ironC.getContext('2d'),
        b = this.bumpC.getContext('2d'),
        B = this.bumpC.width,
        rnd = Sim.rng(31),
        n = 9,
        s = S / n,
        k = B / S;
      g.fillStyle = '#2b3047';
      g.fillRect(0, 0, S, S);
      b.fillStyle = '#808080';
      b.fillRect(0, 0, B, B);
      for (let y = 0; y < n; y++)
        for (let x = 0; x < n; x++) {
          const v = rnd();
          g.fillStyle = v < 0.5 ? `rgba(22,24,44,${0.32 - v * 0.6})` : `rgba(150,165,205,${(v - 0.5) * 0.3})`;
          g.fillRect(x * s, y * s, s, s);
        }
      for (let i = 0; i < 900; i++) {
        const x = rnd() * S,
          y = rnd() * S,
          r = 14 + rnd() * 46,
          up = rnd() < 0.5,
          q = g.createRadialGradient(x, y, 0, x, y, r);
        q.addColorStop(0, up ? 'rgba(160,176,220,.10)' : 'rgba(10,12,28,.16)');
        q.addColorStop(1, 'rgba(0,0,0,0)');
        g.fillStyle = q;
        g.fillRect(x - r, y - r, r * 2, r * 2);
        const w = b.createRadialGradient(x * k, y * k, 0, x * k, y * k, r * k);
        w.addColorStop(0, up ? 'rgba(255,255,255,.22)' : 'rgba(0,0,0,.24)');
        w.addColorStop(1, 'rgba(128,128,128,0)');
        b.fillStyle = w;
        b.fillRect((x - r) * k, (y - r) * k, r * 2 * k, r * 2 * k);
      }
      for (let i = 0; i < 170; i++) {
        const x = rnd() * S,
          y = rnd() * S,
          a = rnd() * TAU,
          l = 30 + rnd() * 160;
        g.strokeStyle = rnd() < 0.6 ? 'rgba(190,205,240,.16)' : 'rgba(8,8,20,.3)';
        g.lineWidth = 1 + rnd() * 1.6;
        g.beginPath();
        g.moveTo(x, y);
        g.quadraticCurveTo(x + Math.cos(a) * l * 0.5 + 12, y + Math.sin(a) * l * 0.5, x + Math.cos(a) * l, y + Math.sin(a) * l);
        g.stroke();
      }
      const cut = (x0, y0, x1, y1, w) => {
        g.strokeStyle = 'rgba(9,10,22,.85)';
        g.lineWidth = w;
        g.beginPath();
        g.moveTo(x0, y0);
        g.lineTo(x1, y1);
        g.stroke();
        const o = w * 0.7;
        g.strokeStyle = 'rgba(176,192,235,.3)';
        g.lineWidth = 2;
        g.beginPath();
        g.moveTo(x0 + o, y0 + o);
        g.lineTo(x1 + o, y1 + o);
        g.stroke();
        b.strokeStyle = 'rgba(0,0,0,.8)';
        b.lineWidth = w * k * 1.2;
        b.beginPath();
        b.moveTo(x0 * k, y0 * k);
        b.lineTo(x1 * k, y1 * k);
        b.stroke();
      };
      for (let i = 0; i <= n; i++) {
        cut(0, i * s, S, i * s, 6);
        for (const o of [0.075, 0.925]) cut((i + o) * s, 0, (i + o) * s, S, 6);
      }
      for (let y = 0; y <= n; y++)
        for (let x = 0; x < n; x++) {
          const px = (x + 0.5) * s,
            py = y * s;
          const q = g.createRadialGradient(px - 3, py - 3, 1, px, py, 12);
          q.addColorStop(0, '#c9d2ee');
          q.addColorStop(0.6, '#6c7592');
          q.addColorStop(1, '#171a2c');
          g.fillStyle = q;
          g.beginPath();
          g.arc(px, py, 11, 0, TAU);
          g.fill();
          b.fillStyle = '#fff';
          b.beginPath();
          b.arc(px * k, py * k, 10 * k, 0, TAU);
          b.fill();
        }
      const c = S / 2,
        ring = (r, w, col) => {
          g.strokeStyle = col;
          g.lineWidth = w;
          g.beginPath();
          g.arc(c, c, r * c, 0, TAU);
          g.stroke();
        };
      ring(0.965, 0.07 * c, '#15172a');
      ring(0.928, 7, GOLD);
      ring(0.999, 8, GOLD);
      ring(0.91, 3, 'rgba(217,164,65,.6)');
      b.strokeStyle = '#3a3a3a';
      b.lineWidth = (0.07 * B) / 2;
      b.beginPath();
      b.arc(B / 2, B / 2, (0.965 * B) / 2, 0, TAU);
      b.stroke();
      const poem = [...'いろはにほへとちりぬるをわかよたれそつねならむうゐのおくやまけふこえてあさきゆめみしゑひもせす'];
      g.fillStyle = '#e8bd62';
      g.font = `800 ${S * 0.03}px ${TYPE}`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      poem.forEach((ch, i) => {
        const a = (i / poem.length) * TAU;
        g.save();
        g.translate(c + Math.sin(a) * c * 0.964, c - Math.cos(a) * c * 0.964);
        g.rotate(a);
        g.fillText(ch, 0, 2);
        g.restore();
      });
      const v = g.createRadialGradient(c, c, c * 0.3, c, c, c);
      v.addColorStop(0, 'rgba(120,140,200,.10)');
      v.addColorStop(1, 'rgba(6,6,20,.34)');
      g.fillStyle = v;
      g.fillRect(0, 0, S, S);
      this.ironT.needsUpdate = this.bumpT.needsUpdate = true;
    }
    // Writes the words as molten metal, right to left and top to bottom.
    write(words) {
      const S = 1024,
        g = this.glowC.getContext('2d'),
        n = 9,
        s = S / n,
        t = [...words].slice(0, 35),
        rows = 7,
        cols = Math.max(1, Math.ceil(t.length / rows)),
        c0 = Math.min(n - 2, Math.round(n / 2 + cols / 2 - 0.5));
      g.globalCompositeOperation = 'source-over';
      g.fillStyle = '#000';
      g.fillRect(0, 0, S, S);
      g.strokeStyle = '#a8380c';
      g.lineWidth = 3;
      g.beginPath();
      g.arc(S / 2, S / 2, (S / 2) * 0.91, 0, TAU);
      g.stroke();
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.font = `800 ${s * 0.74}px ${TYPE}`;
      for (const [blur, fill] of [
        [26, '#8c2404'],
        [9, '#d4540f'],
      ]) {
        g.shadowColor = '#ff5a12';
        g.shadowBlur = blur;
        g.fillStyle = fill;
        t.forEach((ch, i) => {
          const col = c0 - Math.floor(i / rows),
            row = 1 + (i % rows),
            x = (col + 0.5) * s,
            y = (row + 0.53) * s;
          if ('ー〜～…'.includes(ch)) {
            g.save();
            g.translate(x, y);
            g.rotate(Math.PI / 2);
            g.fillText(ch, 0, 0);
            g.restore();
          } else g.fillText(ch, x, y);
        });
      }
      g.shadowBlur = 0;
      this.glowT.needsUpdate = true;
    }
    // Pillars of type rise out of the sea, low in front so that they never hide the fight, high behind.
    forest() {
      this.atlasC = document.createElement('canvas');
      this.atlasC.width = COLS * CELL;
      this.atlasC.height = ROWS * CELL;
      letters(this.atlasC);
      this.atlas = tex(this.atlasC, false);
      const m = (this.typeM = typeMat(this.u, this.atlas)),
        rnd = Sim.rng(9),
        D = this.D,
        L = [];
      for (let i = 0; i < 64; i++) {
        const a = (i / 64) * TAU,
          w = 0.86;
        L.push([
          Math.sin(a) * (R + 1.08),
          Math.cos(a) * (R + 1.08),
          w,
          -0.42 + ((i * 7) % 5) * 0.13,
          a,
          i % 4 === 0 ? 0.8 : 0.12,
        ]);
      }
      for (let i = 0; i < 1500 && L.length < 330; i++) {
        const a = rnd() * TAU,
          r = 11.2 + Math.pow(rnd(), 0.8) * 25,
          w = 1.1 + rnd() * 1.5 + r * 0.03,
          x = Math.sin(a) * r,
          z = -Math.cos(a) * r,
          back = Math.max(0, -z / r),
          mid = Math.max(0, 1 - Math.abs(x) / 7.5);
        if (z < -10 && Math.abs(x) < 5.6 && r < 24) {
          if (rnd() < 0.6) continue;
        }
        if (L.some(q => Math.hypot(q[0] - x, q[1] - z) < (q[2] + w) * 0.56)) continue;
        const far = (r - 11) / 25,
          top =
            z > 1
              ? -3.4 + rnd() * 1.7
              : -2.2 + back * (2.2 + far * 8.5) * (0.45 + rnd() * 0.9) * (1 - mid * 0.85) + Math.abs(x) * 0.09;
        L.push([x, z, w, top, (rnd() - 0.5) * 0.7, rnd() < 0.3 ? 0.35 + rnd() * 0.65 : 0.03]);
      }
      const caps = (this.caps = crowd(typeGeo(true), m, L.length)),
        legs = crowd(typeGeo(false), m, L.length);
      L.forEach(([x, z, w, top, turn, hot], i) => {
        D.rotation.set(0, turn, 0);
        D.position.set(x, top - w / 2, z);
        D.scale.setScalar(w);
        D.updateMatrix();
        caps.put(i, D.matrix, 1 + ((i * 11) % (COLS * ROWS - 1)), hot);
        const h = Math.max(0.1, top - w + 5);
        D.position.y = top - w - h / 2;
        D.scale.set(w * 0.93, h, w * 0.93);
        D.updateMatrix();
        legs.put(i, D.matrix, 0, 0);
      });
      this.scene.add(caps, legs);
      this.fly = crowd(typeGeo(true), m, 26);
      this.flyers = Array.from({ length: 26 }, (_, i) => {
        const a = -2.1 + rnd() * 4.2,
          r = 11 + rnd() * 13;
        return {
          x: Math.sin(a) * r,
          z: -Math.cos(a) * r,
          y: 0.5 + rnd() * 8.5,
          s: 0.35 + rnd() * 0.75,
          p: rnd() * 9,
          w: 0.15 + rnd() * 0.35,
        };
      });
      this.flyers.forEach((_, i) => {
        D.updateMatrix();
        this.fly.put(i, D.matrix, 1 + ((i * 7) % (COLS * ROWS - 1)), 0.45 + rnd() * 0.55);
      });
      this.scene.add(this.fly);
    }
    gate() {
      const g = (this.torii = new T.Group()),
        red = std(VERMILION, { roughness: 0.34, metalness: 0.15 }),
        dark = std('#1b1a26', { roughness: 0.35, metalness: 0.6 }),
        gold = std(GOLD, { metalness: 0.9, roughness: 0.28 });
      g.position.set(0, -4.4, -27);
      g.scale.setScalar(1.5);
      for (const d of [-1, 1]) {
        const p = mesh(new T.CylinderGeometry(0.56, 0.72, 14.6, 24), red, d * 6.2, 7.3, 0);
        p.rotation.z = d * 0.035;
        g.add(
          p,
          mesh(new T.CylinderGeometry(0.86, 0.95, 1.9, 24), dark, d * 6.45, 4.6, 0),
          mesh(new T.TorusGeometry(0.76, 0.07, 8, 28).rotateX(Math.PI / 2), gold, d * 6.4, 5.6, 0),
          mesh(new T.CylinderGeometry(0.78, 0.78, 0.34, 24), gold, d * 5.98, 13.7, 0),
        );
      }
      const beam = (w, h, lift, t) => {
        const s = new T.Shape(),
          n = 14;
        for (let i = 0; i <= n; i++) {
          const q = (i / n) * 2 - 1;
          s[i ? 'lineTo' : 'moveTo'](q * w, Math.pow(Math.abs(q), 2.4) * lift);
        }
        for (let i = n; i >= 0; i--) {
          const q = (i / n) * 2 - 1;
          s.lineTo(q * (w + 0.35), h + Math.pow(Math.abs(q), 2.4) * lift);
        }
        const e = new T.ExtrudeGeometry(s, {
          depth: t,
          bevelEnabled: true,
          bevelSize: 0.05,
          bevelThickness: 0.05,
          bevelSegments: 1,
        });
        e.translate(0, 0, -t / 2);
        return e;
      };
      g.add(
        mesh(beam(9.6, 0.8, 1, 1.15), red, 0, 14, 0),
        mesh(beam(10.2, 0.42, 1.08, 1.6), dark, 0, 14.85, 0),
        mesh(new T.BoxGeometry(14.6, 0.9, 0.62), red, 0, 11.2, 0),
      );
      for (const d of [-1, 1]) g.add(mesh(new T.BoxGeometry(0.16, 1, 0.72), gold, d * 7.32, 11.2, 0));
      this.plaqueC = canvas(256, 384, () => {});
      this.plaqueT = tex(this.plaqueC);
      const board = std('#ffffff', {
        map: this.plaqueT,
        emissiveMap: this.plaqueT,
        emissive: '#ff8a30',
        emissiveIntensity: 0.5,
        roughness: 0.4,
      });
      g.add(
        mesh(new T.BoxGeometry(1.5, 2.2, 0.3), [dark, dark, dark, dark, board, dark], 0, 12.75, 0.35),
        mesh(new T.BoxGeometry(1.74, 2.44, 0.22), gold, 0, 12.75, 0.28),
      );
      this.plaque();
      const pts = [];
      for (let i = 0; i <= 12; i++) {
        const q = i / 6 - 1;
        pts.push(new T.Vector3(q * 5.6, 10.4 - (1 - q * q) * 0.75, 0.5));
      }
      const straw = std('#d6b777', { roughness: 0.85 }),
        cord = mesh(
          tube(new T.CatmullRomCurve3(pts), t => 0.16 + Math.sin(t * Math.PI) * 0.34, 110, 18, 6, 9),
          straw,
        );
      g.add(cord);
      const z = new T.Shape();
      [
        [0, 0],
        [0.5, -0.1],
        [0.5, -0.75],
        [0.95, -0.85],
        [0.95, -1.55],
        [1.4, -1.65],
        [1.4, -2.5],
        [0.85, -2.4],
        [0.85, -1.75],
        [0.42, -1.65],
        [0.42, -0.95],
        [0, -0.85],
      ].forEach((p, i) => z[i ? 'lineTo' : 'moveTo'](p[0] - 0.7, p[1]));
      const paper = std('#fff6e6', { roughness: 0.9, side: T.DoubleSide, emissive: '#ffb070', emissiveIntensity: 0.22 });
      this.shide = [-3.6, -1.25, 1.25, 3.6].map(x => {
        const m = mesh(new T.ShapeGeometry(z), paper, x, 9.55 + Math.pow(x / 5.6, 2) * 0.75, 0.72);
        m.scale.setScalar(0.8);
        g.add(m);
        return m;
      });
      this.shide.forEach(m => {
        m.userData.loose = true;
      });
      weld(g);
      this.scene.add(g);
      // paper lanterns hanging in the air
      const skin = lathe(
          Array.from({ length: 17 }, (_, i) => {
            const q = i / 16;
            return [0.12 + Math.sin(q * Math.PI) * 0.38 + (i % 2 ? 0.02 : 0), q * 1.1 - 0.55];
          }),
          18,
        ),
        n = 11,
        rnd = Sim.rng(21);
      this.lamps = new T.InstancedMesh(skin, std('#ffcf8a', { emissive: '#ff7a1c', emissiveIntensity: 0.85, roughness: 0.8 }), n);
      this.lamps.frustumCulled = false;
      const caps = (this.lampCaps = new T.InstancedMesh(new T.CylinderGeometry(0.15, 0.15, 1.24, 12), dark, n));
      caps.frustumCulled = false;
      this.lampAt = Array.from({ length: n }, (_, i) => {
        const a = -1.75 + (i / (n - 1)) * 3.5 + (rnd() - 0.5) * 0.2,
          r = 11.6 + rnd() * 7;
        return { x: Math.sin(a) * r, z: -Math.cos(a) * r, y: 2 + rnd() * 5, s: 0.9 + rnd() * 0.8, p: rnd() * 9 };
      });
      this.scene.add(this.lamps, caps);
      this.lampGlow = this.lampAt.map(l => {
        const s = new T.Sprite(
          new T.SpriteMaterial({
            map: PIC.glow(),
            color: '#ff8a35',
            transparent: true,
            opacity: 0.55,
            depthWrite: false,
            blending: T.AdditiveBlending,
            fog: false,
          }),
        );
        s.scale.setScalar(l.s * 4);
        this.scene.add(s);
        return s;
      });
    }
    plaque() {
      const g = this.plaqueC.getContext('2d');
      g.fillStyle = '#140d14';
      g.fillRect(0, 0, 256, 384);
      g.fillStyle = '#ffd486';
      g.font = `800 158px ${TYPE}`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText('言', 128, 108);
      g.fillText('霊', 128, 282);
      this.plaqueT.needsUpdate = true;
    }
    // Sparks and glowing letters drifting up from the sea, and warm haze at the water line.
    air() {
      const n = 170,
        rnd = Sim.rng(3),
        a = new Float32Array(n * 3),
        b = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) {
        const g = i < 26,
          an = rnd() * TAU,
          r = (g ? 10 : 3) + Math.sqrt(rnd()) * 20;
        a.set([Math.sin(an) * r, rnd() * 16, Math.cos(an) * r], i * 3);
        b.set([g ? 1 + Math.floor(rnd() * (COLS * ROWS - 1)) : 0, 0.5 + rnd(), rnd() * 9], i * 3);
      }
      const g = new T.BufferGeometry();
      g.setAttribute('position', new T.BufferAttribute(a, 3));
      g.setAttribute('aK', new T.BufferAttribute(b, 3));
      this.u.uA = { value: this.atlas };
      this.u.uPx = { value: 1 };
      const m = new T.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: T.AdditiveBlending,
        fog: false,
        uniforms: this.u,
        vertexShader:
          'attribute vec3 aK; uniform float uT; uniform float uPx; varying vec3 k; varying float f; void main(){ vec3 p = position; float h = mod(p.y + uT * (.5 + aK.y * .7), 16.); p.y = h - 4.; p.x += sin(uT * .5 + aK.z) * .8; p.z += cos(uT * .4 + aK.z * 2.) * .8; k = aK; f = smoothstep(0., 2., h) * smoothstep(16., 9., h) * (.6 + .4 * sin(uT * 5. * aK.y + aK.z)); vec4 q = viewMatrix * vec4(p,1.); gl_Position = projectionMatrix * q; gl_PointSize = uPx * (aK.x > .5 ? .62 : .09 * aK.y + .03) / -q.z; }',
        fragmentShader: `uniform sampler2D uA; varying vec3 k; varying float f; void main(){ vec2 p = gl_PointCoord; float a; if (k.x > .5) { vec2 c = vec2(mod(k.x, ${COLS}.), floor(k.x / ${COLS}.)); a = texture2D(uA, vec2((c.x + p.x) / ${COLS}., 1. - (c.y + p.y) / ${ROWS}.)).r * .8; } else a = smoothstep(.5, .1, length(p - .5)) * 2.4; gl_FragColor = vec4(vec3(1.,.42,.12) * a * f, 1.); }`,
      });
      this.embers = new T.Points(g, m);
      this.embers.frustumCulled = false;
      this.embers.renderOrder = 5;
      this.scene.add(this.embers);
      this.haze = Array.from({ length: 7 }, (_, i) => {
        const an = -1.5 + i * 0.5,
          s = new T.Sprite(
            new T.SpriteMaterial({
              map: PIC.glow(),
              color: '#ff5a1c',
              transparent: true,
              opacity: 0.2,
              depthWrite: false,
              blending: T.AdditiveBlending,
              fog: false,
            }),
          );
        s.position.set(Math.sin(an) * 16, -2.6, -Math.cos(an) * 16);
        s.scale.set(17, 9, 1);
        this.scene.add(s);
        return s;
      });
    }
    // The page's own letters arrive late: draw everything that has a letter on it again.
    fonts() {
      letters(this.atlasC);
      this.atlas.needsUpdate = true;
      this.paint();
      this.plaque();
    }
    tick(time, dt, cam) {
      const u = this.u,
        D = this.D;
      u.uT.value = time;
      this.pulse = Math.max(0, this.pulse - dt * 1.8);
      u.uPulse.value = this.pulse;
      this.dome.position.copy(cam.position);
      this.flyers.forEach((q, i) => {
        D.position.set(q.x, q.y + Math.sin(time * 0.6 + q.p) * 0.45, q.z);
        D.rotation.set(Math.sin(time * q.w + q.p) * 0.5, time * q.w + q.p, 0);
        D.scale.setScalar(q.s);
        D.updateMatrix();
        this.fly.setMatrixAt(i, D.matrix);
      });
      this.fly.instanceMatrix.needsUpdate = true;
      this.lampAt.forEach((q, i) => {
        D.position.set(q.x + Math.sin(time * 0.3 + q.p) * 0.3, q.y + Math.sin(time * 0.7 + q.p) * 0.3, q.z);
        D.rotation.set(0, q.p, Math.sin(time * 0.8 + q.p) * 0.08);
        D.scale.setScalar(q.s);
        D.updateMatrix();
        this.lamps.setMatrixAt(i, D.matrix);
        this.lampCaps.setMatrixAt(i, D.matrix);
        const s = this.lampGlow[i];
        s.position.copy(D.position);
        s.material.opacity = 0.42 + Math.sin(time * 3 + q.p * 5) * 0.06;
      });
      this.lamps.instanceMatrix.needsUpdate = this.lampCaps.instanceMatrix.needsUpdate = true;
      this.shide.forEach((m, i) => {
        m.rotation.set(Math.sin(time * 1.1 + i) * 0.12, Math.sin(time * 0.8 + i * 2) * 0.25, 0);
      });
    }
  }

  // ---- the lens: everything is drawn to a picture with room for bright light, then glow and colour are added.
  class Lens {
    constructor(gl) {
      this.gl = gl;
      this.on = true;
      const x = gl.extensions,
        half = x.has('EXT_color_buffer_half_float') || x.has('EXT_color_buffer_float'),
        o = { type: half ? T.HalfFloatType : T.UnsignedByteType, depthBuffer: false };
      this.main = new T.WebGLRenderTarget(4, 4, { type: o.type });
      this.lv = [0, 1, 2, 3].map(() => [new T.WebGLRenderTarget(4, 4, o), new T.WebGLRenderTarget(4, 4, o)]);
      this.cam = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
      this.quad = new T.Mesh(new T.PlaneGeometry(2, 2));
      this.quad.frustumCulled = false;
      this.scene = new T.Scene();
      this.scene.add(this.quad);
      const V = 'varying vec2 v; void main(){ v = uv; gl_Position = vec4(position.xy, 0., 1.); }',
        M = (u, f) =>
          new T.ShaderMaterial({
            uniforms: u,
            vertexShader: V,
            fragmentShader: f,
            depthTest: false,
            depthWrite: false,
            toneMapped: false,
          });
      this.down = M(
        { a: { value: null }, p: { value: new T.Vector2() }, cut: { value: 0 } },
        'uniform sampler2D a; uniform vec2 p; uniform float cut; varying vec2 v; void main(){ vec3 c = texture2D(a,v).rgb * 4.; c += texture2D(a,v+p).rgb + texture2D(a,v-p).rgb + texture2D(a,v+vec2(p.x,-p.y)).rgb + texture2D(a,v+vec2(-p.x,p.y)).rgb; c /= 8.; if (cut > 0.) { float l = max(c.r, max(c.g, c.b)); c *= smoothstep(cut, cut + .7, l); c = min(c, vec3(6.)); } gl_FragColor = vec4(c, 1.); }',
      );
      this.up = M(
        { a: { value: null }, b: { value: null }, p: { value: new T.Vector2() } },
        'uniform sampler2D a; uniform sampler2D b; uniform vec2 p; varying vec2 v; void main(){ vec3 c = texture2D(a,v+vec2(-p.x*2.,0.)).rgb + texture2D(a,v+vec2(p.x*2.,0.)).rgb + texture2D(a,v+vec2(0.,p.y*2.)).rgb + texture2D(a,v+vec2(0.,-p.y*2.)).rgb + 2. * (texture2D(a,v+p).rgb + texture2D(a,v-p).rgb + texture2D(a,v+vec2(p.x,-p.y)).rgb + texture2D(a,v+vec2(-p.x,p.y)).rgb); gl_FragColor = vec4(c / 12. * .85 + texture2D(b, v).rgb, 1.); }',
      );
      this.mix = M(
        {
          a: { value: null },
          b: { value: null },
          glow: { value: 0.62 },
          hurt: { value: 0 },
          dim: { value: 0 },
          flash: { value: 0 },
          tall: { value: 1 },
          ink: { value: 0 },
          px: { value: new T.Vector2() },
        },
        `uniform sampler2D a; uniform sampler2D b; uniform float glow, hurt, dim, flash, tall, ink; uniform vec2 px; varying vec2 v;
        vec3 film(vec3 x){ return clamp((x * (2.51 * x + .03)) / (x * (2.43 * x + .59) + .14), 0., 1.); }
        // Smooth edges (after Timothy Lottes' FXAA): find the direction of an edge, and blur along it. A quarter cheaper here than letting the graphics chip do it.
        vec3 at(vec2 o){ return min(texture2D(a, v + o).rgb, vec3(4.)); } float bright(vec3 c){ return dot(film(c * .74), vec3(.3,.59,.11)); }
        vec3 picture(){
          vec3 m = texture2D(a, v).rgb;
          float M = bright(m), A = bright(at(vec2(-px.x, px.y))), B = bright(at(px)), C = bright(at(-px)), D = bright(at(vec2(px.x, -px.y))), lo = min(M, min(min(A, B), min(C, D))), hi = max(M, max(max(A, B), max(C, D)));
          if (hi - lo < max(.03, hi * .1)) return m;
          vec2 d = vec2(C + D - A - B, A + C - B - D); d = clamp(d / (min(abs(d.x), abs(d.y)) + max((A + B + C + D) * .03, .008)), -8., 8.) * px;
          vec3 near = .5 * (at(d * -.1667) + at(d * .1667)), far = near * .5 + .25 * (at(d * -.5) + at(d * .5)); float l = bright(far); return l < lo || l > hi ? near : far;
        }
        void main(){ vec3 c = picture() + texture2D(b, v).rgb * glow; vec2 q = (v - .5) * vec2(1., tall); float r = length(q) * 1.35; c *= 1. - .5 * smoothstep(.45, 1.05, r); c = mix(c, vec3(.9,.02,.01), hurt * smoothstep(.3, .95, r) * .75); c *= 1. - dim; c += flash; c = film(c * .74); float l = dot(c, vec3(.3,.59,.11)); c = mix(vec3(l), c, 1.12); c = pow(clamp(c, 0., 1.), vec3(1. / 2.2));
          if (ink > 0.) { // the last blow, as a woodblock print: ink lines, paper, two greys and one red
            vec3 r = film(texture2D(a, v).rgb * .5); r = pow(r, vec3(1. / 2.2)); float shade = dot(r, vec3(.3,.59,.11)), line = 0.;
            for (int i = 0; i < 4; i++) { vec2 o = (i < 2 ? vec2(px.x, 0.) : vec2(0., px.y)) * (i == 0 || i == 2 ? 1.3 : -1.3); line = max(line, abs(bright(at(o)) - bright(at(-o)))); }
            float warm = smoothstep(.16, .3, r.r - max(r.g, r.b) * .9), step1 = smoothstep(.2, .24, shade), step2 = smoothstep(.42, .46, shade);
            vec3 print = mix(mix(vec3(.07,.05,.07), vec3(.36,.33,.38), step1), vec3(.97,.93,.84), step2); print = mix(print, mix(vec3(.45,.05,.05), vec3(.87,.14,.07), step1), warm); print = mix(print, vec3(.07,.05,.07), smoothstep(.1, .22, line)); c = mix(c, print, ink);
          }
          gl_FragColor = vec4(c, 1.); }`,
      );
      this.want = 0.62;
      this.ink = 0;
      this.hurt = 0;
      this.dim = 0;
      this.flash = 0;
    }
    size(w, h) {
      this.main.setSize(w, h);
      this.lv.forEach((l, i) => {
        const k = 2 << i;
        l.forEach(t => t.setSize(Math.max(2, w >> (i + 1)), Math.max(2, h >> (i + 1))));
      });
      this.mix.uniforms.tall.value = Math.min(1.25, Math.max(0.62, h / w));
    }
    pass(m, to) {
      this.quad.material = m;
      this.gl.setRenderTarget(to);
      this.gl.render(this.scene, this.cam);
    }
    draw(scene, cam) {
      const g = this.gl,
        D = this.down.uniforms,
        U = this.up.uniforms,
        X = this.mix.uniforms;
      g.setRenderTarget(this.main);
      g.render(scene, cam);
      const shadows = g.shadowMap.autoUpdate;
      g.shadowMap.autoUpdate = false;
      let from = this.main;
      this.lv.forEach((l, i) => {
        D.a.value = from.texture;
        D.p.value.set(0.75 / from.width, 0.75 / from.height);
        D.cut.value = i ? 0 : 0.95;
        this.pass(this.down, l[0]);
        from = l[0];
      });
      for (let i = this.lv.length - 2; i >= 0; i--) {
        U.a.value = from.texture;
        U.b.value = this.lv[i][0].texture;
        U.p.value.set(0.5 / from.width, 0.5 / from.height);
        this.pass(this.up, this.lv[i][1]);
        from = this.lv[i][1];
      }
      X.px.value.set(1 / this.main.width, 1 / this.main.height);
      X.a.value = this.main.texture;
      X.b.value = from.texture;
      X.glow.value = this.want * (this.ink === 1 ? 0.25 : 1);
      X.hurt.value = this.hurt;
      X.dim.value = this.dim;
      X.flash.value = this.flash;
      X.ink.value = this.ink;
      this.pass(this.mix, null);
      g.shadowMap.autoUpdate = shadows;
    }
  }
  Stage.prototype.ring = function (n, r, s) {
    const g = new T.Group(),
      D = new T.Object3D(),
      m = crowd(typeGeo(true), this.typeM, n);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU;
      D.position.set(Math.sin(a) * r, Math.cos(a) * r, 0);
      D.rotation.set(0, 0, -a);
      D.scale.set(s, s, s * 0.6);
      D.updateMatrix();
      m.put(i, D.matrix, 1 + ((i * 5) % 31), 1);
    }
    g.add(m);
    return g;
  };
  window.Stage = Stage;
  window.Lens = Lens;
  window.Kit = {
    std,
    mesh,
    lathe,
    plate,
    tube,
    canvas,
    tex,
    PIC,
    light,
    noise,
    weld,
    TYPE,
    HOT,
    GOLD,
    VERMILION,
    NIGHT,
    TAU,
    GLYPHS: LETTERS + 'いろはにほへとちりぬるをわかよたれそつねならむうゐのおくやまけふこえてあさきゆめみしゑひもせす霊鍛覚印',
  };
})();
