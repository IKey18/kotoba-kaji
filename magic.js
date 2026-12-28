// Elements and big moves: flames, water, ice, leaves, rock, lightning, wind, light and shadow, tears in the air, and characters as solid objects.
// Everything is drawn as if cut from a woodblock: flat shapes with an ink edge, not soft smoke.
(function () {
  'use strict';
  const T = THREE,
    R = Sim.R,
    TAU = Math.PI * 2,
    INK = '#17130f',
    PAPER = '#fffdf7',
    { canvas, tex, light, PIC, TYPE } = Kit;
  const rnd = (a = 1, b = 0) => b + Math.random() * (a - b),
    pick = a => a[Math.floor(Math.random() * a.length)];

  // ---- which effect belongs to which element
  const OF = {
    burn: 'fire',
    wet: 'water',
    freeze: 'ice',
    shock: 'bolt',
    leaf: 'grass',
    root: 'grass',
    earth: 'earth',
    crack: 'earth',
    wind: 'wind',
    push: 'wind',
    light: 'light',
    blind: 'light',
    heal: 'light',
    dark: 'dark',
    poison: 'dark',
    forget: 'dark',
    weak: 'dark',
  };
  // colours: two for the pieces, one for light. word: what is written in the air at a big blow.
  const EL = {
    fire: { c: ['#ff6a14', '#ffb52e', '#ff3d1a'], glow: '#ff7a1a', tile: [0, 12], word: ['ゴオッ', 'ボウッ'] },
    water: { c: ['#2f9bff', '#8fd0ff', '#1f6fe0'], glow: '#3aa0ff', tile: [1, 10], word: ['ザパァ', 'バシャ'] },
    ice: { c: ['#bfeaff', '#ffffff', '#7fc4f2'], glow: '#a9e2ff', tile: [2, 15], word: ['ピキィン', 'カキン'] },
    bolt: { c: ['#ffe14a', '#ffffff', '#ffc21a'], glow: '#ffd23e', tile: [5], word: ['バリバリ', 'ズガァン'] },
    grass: { c: ['#5fc26a', '#2f9a4f', '#b6e06a'], glow: '#6fd66a', tile: [3, 9], word: ['ザワッ', 'メキメキ'] },
    earth: { c: ['#b07a45', '#7d5a3a', '#d9b07a'], glow: '#d9954a', tile: [4], word: ['ゴゴゴ', 'ドゴォ'] },
    wind: { c: ['#d8fff0', '#ffffff', '#8fe6cf'], glow: '#a9f0dc', tile: [8], word: ['ビュオッ', 'ヒュゴォ'] },
    light: { c: ['#fff3b0', '#ffffff', '#ffd76a'], glow: '#ffe9a0', tile: [7], word: ['カッ', 'キラッ'] },
    dark: { c: ['#2a1240', '#7a35c8', '#140a22'], glow: '#8a3fd8', tile: [6], word: ['ズズズ', 'ドロッ'] },
  };
  const main = a => {
    if (!a) return null;
    if (a.el === undefined) {
      const k = Object.keys(a.eff || {}).find(q => OF[q]);
      a.el = k ? OF[k] : null;
    }
    return a.el;
  };

  // ---- sixteen small cut-outs on one sheet
  function sheet() {
    const S = 128;
    return tex(
      canvas(S * 4, S * 4, g => {
        const at = (i, draw) => {
          g.save();
          g.translate((i % 4) * S + S / 2, Math.floor(i / 4) * S + S / 2);
          g.scale(S / 128, S / 128);
          g.lineJoin = g.lineCap = 'round';
          draw();
          g.restore();
        };
        // white is the piece's own colour, grey a darker step of it; the shader keeps the difference
        const cut = (path, edge = 5) => {
          g.beginPath();
          path();
          g.closePath();
          g.fillStyle = '#fff';
          g.fill();
          g.strokeStyle = '#5a5a5a';
          g.lineWidth = edge;
          g.stroke();
        };
        const nick = (path, w = 5) => {
          g.beginPath();
          path();
          g.strokeStyle = '#7a7a7a';
          g.lineWidth = w;
          g.stroke();
        };
        at(0, () => {
          cut(() => {
            g.moveTo(0, -56);
            g.bezierCurveTo(8, -30, 40, -20, 34, 14);
            g.bezierCurveTo(32, 44, 14, 54, 0, 54);
            g.bezierCurveTo(-18, 54, -36, 42, -34, 12);
            g.bezierCurveTo(-33, -4, -20, -8, -20, -26);
            g.bezierCurveTo(-10, -20, -6, -36, 0, -56);
          });
          nick(() => {
            g.moveTo(-8, 40);
            g.bezierCurveTo(-20, 20, 4, 14, 2, -8);
            g.bezierCurveTo(16, 8, 18, 26, 8, 40);
          }, 6);
        }); // flame
        at(1, () => {
          cut(() => {
            g.moveTo(0, -54);
            g.bezierCurveTo(12, -20, 34, -2, 34, 20);
            g.bezierCurveTo(34, 42, 18, 52, 0, 52);
            g.bezierCurveTo(-18, 52, -34, 42, -34, 20);
            g.bezierCurveTo(-34, -2, -12, -20, 0, -54);
          });
          nick(() => {
            g.arc(0, 18, 20, 0.5, 1.9);
          }, 7);
        }); // drop
        at(2, () => {
          cut(() => {
            g.moveTo(0, -58);
            g.lineTo(18, -18);
            g.lineTo(12, 50);
            g.lineTo(-12, 56);
            g.lineTo(-20, -10);
          });
          nick(() => {
            g.moveTo(0, -56);
            g.lineTo(2, 52);
            g.moveTo(1, -8);
            g.lineTo(17, -18);
          }, 4);
        }); // splinter of ice
        at(3, () => {
          cut(() => {
            g.moveTo(0, -56);
            g.bezierCurveTo(34, -34, 34, 18, 0, 52);
            g.bezierCurveTo(-34, 18, -34, -34, 0, -56);
          });
          nick(() => {
            g.moveTo(0, -44);
            g.lineTo(0, 50);
            for (const y of [-20, 2, 22]) {
              g.moveTo(0, y + 8);
              g.lineTo(18, y - 6);
              g.moveTo(0, y + 8);
              g.lineTo(-18, y - 6);
            }
          }, 4);
        }); // leaf
        at(4, () => {
          cut(() => {
            g.moveTo(-14, -44);
            g.lineTo(26, -36);
            g.lineTo(46, 0);
            g.lineTo(28, 40);
            g.lineTo(-20, 44);
            g.lineTo(-46, 10);
          }, 7);
          nick(() => {
            g.moveTo(-14, -44);
            g.lineTo(4, -6);
            g.lineTo(46, 0);
            g.moveTo(4, -6);
            g.lineTo(-20, 44);
          }, 5);
        }); // rock
        at(5, () => {
          cut(() => {
            g.moveTo(14, -58);
            g.lineTo(-24, 6);
            g.lineTo(-2, 4);
            g.lineTo(-16, 58);
            g.lineTo(26, -14);
            g.lineTo(4, -10);
          }, 4);
        }); // zigzag
        at(6, () => {
          cut(() => {
            g.moveTo(-46, 16);
            g.bezierCurveTo(-54, -14, -22, -28, -16, -22);
            g.bezierCurveTo(-10, -52, 34, -50, 32, -18);
            g.bezierCurveTo(56, -16, 56, 22, 34, 26);
            g.bezierCurveTo(28, 50, -4, 50, -10, 34);
            g.bezierCurveTo(-26, 46, -46, 38, -46, 16);
          }, 6);
          nick(() => {
            g.arc(2, 0, 16, 0.4, 4.6);
            g.moveTo(-26, 18);
            g.arc(-20, 10, 10, 1.6, 4.4);
          }, 6);
        }); // curling shadow
        at(7, () => {
          cut(() => {
            for (let i = 0; i < 8; i++) {
              const a = (i / 8) * TAU - Math.PI / 2,
                r = i % 2 ? 11 : i % 4 ? 40 : 60;
              g.lineTo(Math.cos(a) * r, Math.sin(a) * r);
            }
          }, 2);
        }); // spark of light
        at(8, () => {
          g.strokeStyle = '#fff';
          for (const [w, y, l] of [
            [11, -20, 56],
            [9, 4, 44],
            [7, 26, 30],
          ]) {
            g.lineWidth = w;
            g.beginPath();
            g.moveTo(-l, y + 8);
            g.bezierCurveTo(-l * 0.3, y + 10, l * 0.5, y + 8, l * 0.75, y - 6);
            g.arc(l * 0.55, y - 9, 11, 0.4, 3.9, true);
            g.stroke();
          }
        }); // gust
        at(9, () => {
          cut(() => {
            g.moveTo(0, 44);
            g.bezierCurveTo(-44, 14, -36, -36, -10, -44);
            g.lineTo(0, -30);
            g.lineTo(10, -44);
            g.bezierCurveTo(36, -36, 44, 14, 0, 44);
          }, 4);
        }); // petal
        at(10, () => {
          g.strokeStyle = '#fff';
          g.lineWidth = 9;
          g.beginPath();
          g.arc(0, 0, 40, 0, TAU);
          g.stroke();
          g.lineWidth = 7;
          g.beginPath();
          g.arc(0, 0, 26, 3.5, 4.6);
          g.stroke();
        }); // bubble
        at(11, () => {
          g.fillStyle = '#fff';
          g.beginPath();
          for (let i = 0; i <= 22; i++) {
            const a = (i / 22) * TAU,
              r = 26 + ((i * 37) % 23);
            g.lineTo(Math.cos(a) * r, Math.sin(a) * r);
          }
          g.fill();
        }); // blot
        at(12, () => {
          cut(() => {
            g.moveTo(0, -30);
            g.lineTo(20, 0);
            g.lineTo(0, 30);
            g.lineTo(-20, 0);
          }, 2);
        }); // ember
        at(13, () => {
          cut(() => {
            g.moveTo(-40, -30);
            g.lineTo(-10, -38);
            g.lineTo(38, -26);
            g.lineTo(44, 14);
            g.lineTo(20, 38);
            g.lineTo(-34, 30);
          }, 3);
        }); // scrap of paper
        at(14, () => {
          g.fillStyle = '#fff';
          g.fillRect(-6, -60, 12, 120);
        }); // line
        at(15, () => {
          g.strokeStyle = '#fff';
          g.lineWidth = 8;
          g.beginPath();
          for (let i = 0; i < 6; i++) {
            const a = (i / 6) * TAU,
              c = Math.cos(a),
              s = Math.sin(a);
            g.moveTo(0, 0);
            g.lineTo(c * 52, s * 52);
            g.moveTo(c * 34, s * 34);
            g.lineTo(c * 34 + Math.cos(a + 0.9) * 16, s * 34 + Math.sin(a + 0.9) * 16);
            g.moveTo(c * 34, s * 34);
            g.lineTo(c * 34 + Math.cos(a - 0.9) * 16, s * 34 + Math.sin(a - 0.9) * 16);
          }
          g.stroke();
        }); // snowflake
      }),
      false,
    );
  }

  // The print letters arrive one by one. A letter drawn too early would keep the wrong shape for good, so what was drawn from
  // a stand-in is thrown away once the real one is here. Answers with a promise when there is something to wait for.
  const FACE = '800 40px "Shippori Mincho B1"',
    asked = new Set();
  function typeset(text) {
    const F = document.fonts,
      late = F ? [...new Set(text)].filter(c => !asked.has(c) && !F.check(FACE, c)) : [];
    if (!late.length) return null;
    late.forEach(c => asked.add(c));
    return F.load(FACE, late.join(''))
      .catch(() => {})
      .then(() => {
        for (const k of Object.keys(cutouts)) if (late.some(c => k.startsWith(c))) delete cutouts[k];
        for (const k of solids.keys()) if (late.some(c => k.startsWith(c))) solids.delete(k);
      });
  }

  // ---- one flat letter, to be coloured by whoever uses it
  const cutouts = {};
  function letter(ch, font = TYPE) {
    const k = ch + font;
    return (
      cutouts[k] ||
      (cutouts[k] = (() => {
        const t = tex(
          canvas(256, 256, g => {
            g.fillStyle = '#fff';
            g.textAlign = 'center';
            g.textBaseline = 'middle';
            g.font = `800 ${[...ch].length > 1 ? 128 : 224}px ${font}`;
            g.fillText(ch, 128, 138);
          }),
          false,
        );
        return t;
      })())
    );
  }
  // A character as a solid piece of type: its outline is followed on a grid (marching squares), then given a face, a back and sides.
  const solids = new Map(),
    inks = new Map(),
    TURNED = new T.Matrix4().makeScale(-1, 1, 1);
  function solid(ch, n) {
    const key = ch + n;
    if (solids.has(key)) return solids.get(key);
    const px = canvas(n, n, g => {
        g.fillStyle = '#fff';
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.font = `800 ${Math.round(n * 0.875)}px ${TYPE}`;
        g.fillText(ch, n / 2, n * 0.54);
      })
        .getContext('2d')
        .getImageData(0, 0, n, n).data,
      ink = (x, y) => (x < 1 || y < 1 || x > n - 2 || y > n - 2 ? 0 : px[((n - 1 - y) * n + x) * 4 + 3] / 255),
      LINE = 0.42,
      D = 0.11,
      face = { p: [], n: [] },
      side = { p: [], n: [] },
      at = v => (v + 0.5) / n - 0.5;
    const flat = poly => {
      for (let k = 1; k + 1 < poly.length; k++) {
        const [a, b, c] = [poly[0], poly[k], poly[k + 1]];
        face.p.push(...a, D, ...b, D, ...c, D, ...a, -D, ...c, -D, ...b, -D);
        face.n.push(0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, -1, 0, 0, -1, 0, 0, -1);
      }
    };
    for (let y = 0; y < n - 1; y++) {
      let from = -1; // whole squares in a row become one long one
      const stop = x => {
        if (from >= 0)
          flat([
            [at(from), at(y)],
            [at(x), at(y)],
            [at(x), at(y + 1)],
            [at(from), at(y + 1)],
          ]);
        from = -1;
      };
      for (let x = 0; x < n; x++) {
        const C = [
            [x, y],
            [x + 1, y],
            [x + 1, y + 1],
            [x, y + 1],
          ],
          V = C.map(q => ink(q[0], q[1])),
          inside = V.filter(v => v >= LINE).length;
        if (inside === 4) {
          if (from < 0) from = x;
          continue;
        }
        stop(x);
        if (!inside) continue;
        const poly = [],
          gone = [],
          back = [];
        for (let k = 0; k < 4; k++) {
          const a = V[k],
            b = V[(k + 1) % 4],
            q = C[k],
            r = C[(k + 1) % 4];
          if (a >= LINE) poly.push([at(q[0]), at(q[1])]);
          if (a >= LINE !== b >= LINE) {
            const t = (LINE - a) / (b - a),
              e = [at(q[0] + (r[0] - q[0]) * t), at(q[1] + (r[1] - q[1]) * t)];
            poly.push(e);
            (a >= LINE ? gone : back).push(e);
          }
        }
        flat(poly);
        gone.forEach((a, k) => {
          const b = back[(k + (V[0] >= LINE || back.length < 2 ? 0 : 1)) % back.length],
            dx = b[0] - a[0],
            dy = b[1] - a[1],
            l = Math.hypot(dx, dy) || 1;
          side.p.push(...a, D, ...a, -D, ...b, -D, ...a, D, ...b, -D, ...b, D);
          for (let i = 0; i < 6; i++) side.n.push(dy / l, -dx / l, 0);
        });
      }
      stop(n - 1);
    }
    const g = new T.BufferGeometry(),
      f = face.p.length / 3;
    g.setAttribute('position', new T.Float32BufferAttribute(face.p.concat(side.p), 3));
    g.setAttribute('normal', new T.Float32BufferAttribute(face.n.concat(side.n), 3));
    g.addGroup(0, f, 0);
    g.addGroup(f, side.p.length / 3, 1);
    solids.set(key, g);
    return g;
  }
  function glyph(ch, color, fine = false) {
    if (!inks.has(color)) {
      const paint = (c, glow) =>
        new T.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: glow, roughness: 0.4, side: T.DoubleSide });
      inks.set(color, [paint(color, 0.7), paint(new T.Color(color).multiplyScalar(0.42), 0.35)]);
    }
    const o = new T.Mesh(solid(ch, fine ? 96 : 48), inks.get(color));
    o.castShadow = true;
    // Seen from behind, a letter would be the wrong way round: turn it over sideways then, so that it can always be read.
    o.onBeforeRender = (r, s, camera) => {
      const m = o.matrixWorld.multiplyMatrices(o.parent ? o.parent.matrixWorld : o.matrixWorld.identity(), o.matrix),
        e = m.elements,
        k = camera.matrixWorld.elements;
      if (e[8] * (k[12] - e[12]) + e[9] * (k[13] - e[13]) + e[10] * (k[14] - e[14]) < 0) m.multiply(TURNED);
    };
    return o;
  }

  // ---- a tear in the air. The room is a print; behind the paper there is only ink.
  const tears = [];
  function tearPic(k) {
    if (tears[k]) return tears[k];
    const r = Sim.rng(70 + k * 7),
      edge = (g, n, x, y, w, h, rough) => {
        g.beginPath();
        for (let i = 0; i <= n; i++) {
          const a = (i / n) * TAU,
            q = 1 + (r() - 0.5) * rough;
          g.lineTo(x + Math.cos(a) * w * q, y + Math.sin(a) * h * q);
        }
        g.closePath();
      };
    return (tears[k] = tex(
      canvas(256, 384, g => {
        g.fillStyle = PAPER;
        edge(g, 46, 128, 192, 100, 168, 0.22);
        g.fill();
        g.fillStyle = '#d8ccb4';
        edge(g, 46, 130, 196, 88, 154, 0.2);
        g.fill();
        g.fillStyle = '#0b0714';
        edge(g, 40, 128, 192, 78, 142, 0.2);
        g.fill();
        g.globalCompositeOperation = 'source-atop';
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        for (let i = 0; i < 16; i++) {
          g.fillStyle = `rgba(${i % 3 ? '120,96,190' : '226,58,34'},${0.25 + r() * 0.5})`;
          g.font = `800 ${16 + r() * 26}px ${TYPE}`;
          g.save();
          g.translate(70 + r() * 116, 60 + r() * 264);
          g.rotate(r() * 6);
          g.fillText('空間裏門開剣字版墨紙間無'[Math.floor(r() * 12)], 0, 0);
          g.restore();
        }
      }),
    ));
  }
  function tear(w, h, k = 0) {
    const g = new T.Group(),
      m = new T.Mesh(
        new T.PlaneGeometry(w, h),
        new T.MeshBasicMaterial({ map: tearPic(k % 4), transparent: true, alphaTest: 0.02, side: T.DoubleSide, fog: false }),
      ),
      back = new T.Mesh(
        new T.PlaneGeometry(w * 1.7, h * 1.5),
        light(PIC.glow(), new T.Color('#8a5bff').multiplyScalar(1.3), { opacity: 0.55 }),
      );
    back.position.z = -0.05;
    g.add(back, m);
    for (let i = 0; i < 5; i++) {
      const a = rnd(TAU),
        s = new T.Mesh(
          new T.PlaneGeometry(w * 0.2, h * 0.16),
          new T.MeshBasicMaterial({ color: '#f4ead2', side: T.DoubleSide, fog: false }),
        );
      s.position.set(Math.cos(a) * w * 0.44, Math.sin(a) * h * 0.44, 0.08);
      s.rotation.set(rnd(1, -1), rnd(1.2, -1.2), a);
      g.add(s);
    } // torn flaps
    return g;
  }

  const MAX = 460,
    SOLID = 150;
  class Magic {
    constructor(world) {
      this.w = world;
      const s = world.scene;
      this.D = new T.Object3D();
      this.C = new T.Color();
      // flat pieces that always face the camera
      const q = new T.PlaneGeometry(1, 1),
        g = new T.InstancedBufferGeometry();
      g.index = q.index;
      g.setAttribute('position', q.attributes.position);
      g.setAttribute('uv', q.attributes.uv);
      const A = (n, k) => {
        const a = new T.InstancedBufferAttribute(new Float32Array(MAX * k), k);
        a.setUsage(T.DynamicDrawUsage);
        g.setAttribute(n, a);
        return a;
      };
      this.aP = A('aP', 4); // place, size
      this.aK = A('aK', 4); // turn, tile, opacity, how much it glows
      this.aC = A('aC', 3);
      g.instanceCount = 0;
      this.geo = g;
      const m = new T.ShaderMaterial({
        uniforms: { map: { value: sheet() } },
        vertexShader: `attribute vec4 aP, aK; attribute vec3 aC; varying vec2 v; varying vec3 c; varying vec2 k;
void main(){ float s = sin(aK.x), q = cos(aK.x); vec2 p = mat2(q, s, -s, q) * position.xy * aP.w; vec4 e = viewMatrix * vec4(aP.xyz, 1.); e.xy += p; gl_Position = projectionMatrix * e;
v = (vec2(mod(aK.y, 4.), 3. - floor(aK.y / 4.)) + uv) / 4.; c = aC; k = aK.zw; }`,
        fragmentShader: `uniform sampler2D map; varying vec2 v; varying vec3 c; varying vec2 k;
void main(){ vec4 t = texture2D(map, v); float a = t.a * k.x; if (a < .02) discard; float e = smoothstep(.35, 1., t.r / max(t.a, .01)); vec3 q = mix(c * .22, c, e) * (1. + k.y); gl_FragColor = vec4(q * a, a * (1. - k.y * .35)); }`,
        transparent: true,
        depthWrite: false,
        blending: T.CustomBlending,
        blendSrc: T.OneFactor,
        blendDst: T.OneMinusSrcAlphaFactor,
        fog: false,
      });
      const o = new T.Mesh(g, m);
      o.frustumCulled = false;
      o.renderOrder = 5;
      s.add(o);
      this.bits = [];
      // solid spikes: ice, rock, bamboo, thorns of ink
      const sg = new T.ConeGeometry(0.5, 1, 5, 1).translate(0, 0.5, 0).toNonIndexed();
      sg.computeVertexNormals();
      this.solid = new T.InstancedMesh(
        sg,
        new T.MeshStandardMaterial({
          color: '#ffffff',
          roughness: 0.35,
          metalness: 0.05,
          flatShading: true,
          emissive: '#ffffff',
          emissiveIntensity: 0.06,
        }),
        SOLID,
      );
      this.solid.castShadow = true;
      this.solid.frustumCulled = false;
      this.solid.setColorAt(0, new T.Color('#fff'));
      this.solid.count = 0;
      s.add(this.solid);
      this.rods = [];
      // lightning
      this.bolts = Array.from({ length: 9 }, () => {
        const b = new T.Mesh(
          new T.BufferGeometry(),
          new T.MeshBasicMaterial({
            color: '#ffffff',
            transparent: true,
            depthWrite: false,
            blending: T.AdditiveBlending,
            side: T.DoubleSide,
            fog: false,
          }),
        );
        b.visible = false;
        b.frustumCulled = false;
        b.renderOrder = 6;
        b.t = 9;
        s.add(b);
        return b;
      });
      // shafts of light, and long cuts
      this.shafts = Array.from({ length: 6 }, () => {
        const b = new T.Mesh(new T.CylinderGeometry(1, 1, 1, 20, 1, true).translate(0, 0.5, 0), light(PIC.veil(), '#ffffff'));
        b.visible = false;
        b.t = 9;
        s.add(b);
        return b;
      });
      this.cuts = Array.from({ length: 16 }, () => {
        const h = new T.Group(),
          a = new T.Mesh(
            new T.PlaneGeometry(1, 1),
            new T.MeshBasicMaterial({ color: INK, depthTest: false, depthWrite: false, transparent: true, fog: false }),
          ),
          b = new T.Mesh(
            new T.PlaneGeometry(1, 1),
            new T.MeshBasicMaterial({ color: '#ffffff', depthTest: false, depthWrite: false, transparent: true, fog: false }),
          );
        const tip = q => {
          const p = q.geometry.attributes.position;
          for (let i = 0; i < 4; i++) p.setY(i, p.getX(i) > 0 ? 0 : p.getY(i));
          p.setXYZ(1, 0.5, 0.02, 0);
        };
        tip(a);
        tip(b);
        a.scale.set(1.06, 1.9, 1);
        a.renderOrder = 7;
        b.renderOrder = 8;
        h.add(a, b);
        h.ink = b;
        h.visible = false;
        h.t = 9;
        s.add(h);
        return h;
      });
      // the floor of a painted-over room, and the letters that drift in it
      this.floor = new T.Mesh(
        new T.CircleGeometry(R + 0.4, 64),
        new T.MeshBasicMaterial({
          transparent: true,
          depthWrite: false,
          opacity: 0,
          polygonOffset: true,
          polygonOffsetFactor: -1,
        }),
      );
      this.halo = Array.from({ length: 8 }, () => {
        const b = new T.Sprite(new T.SpriteMaterial({ transparent: true, depthWrite: false }));
        b.visible = false;
        s.add(b);
        return b;
      });
      this.floor.rotation.x = -Math.PI / 2;
      this.floor.position.y = 0.022;
      this.floor.visible = false;
      s.add(this.floor);
      this.wall = new T.Mesh(
        new T.CylinderGeometry(R + 0.6, R + 0.6, 5, 64, 1, true).translate(0, 2.5, 0),
        light(PIC.veil(), '#ffffff', { opacity: 0 }),
      );
      this.wall.visible = false;
      s.add(this.wall);
      this.drift = Array.from({ length: 10 }, () => {
        const b = new T.Sprite(new T.SpriteMaterial({ transparent: true, depthWrite: false, opacity: 0, fog: false }));
        b.visible = false;
        s.add(b);
        return b;
      });
      this.room = 0;
      this.ghost = this.bare = null;
    }

    // ---- pieces
    bit(tile, x, y, z, color, o = {}) {
      if (this.bits.length >= MAX) return;
      this.bits.push({
        tile,
        x,
        y,
        z,
        vx: o.vx || 0,
        vy: o.vy || 0,
        vz: o.vz || 0,
        g: o.g === undefined ? 0 : o.g,
        drag: o.drag || 0,
        s: o.s || 0.3,
        s1: o.s1 === undefined ? 0.4 : o.s1, // size at the end, as a share
        r: o.r === undefined ? rnd(TAU) : o.r,
        w: o.w || 0,
        sway: o.sway || 0,
        life: o.life || 0.7,
        t: -(o.wait || 0),
        glow: o.glow === undefined ? 0.4 : o.glow,
        c: color,
        a: o.a || 1,
        up: !!o.up,
      });
    }
    // n pieces of an element, thrown from a point. o.v: how hard; o.up; o.size; o.dx, o.dz: a wind
    puff(el, x, y, z, n, o = {}) {
      const E = EL[el];
      if (!E) return;
      const v = o.v === undefined ? 3 : o.v,
        k = o.size || 1;
      for (let i = 0; i < n; i++) {
        const a = rnd(TAU),
          q = rnd(1, 0.3) * v,
          p = {
            vx: Math.cos(a) * q + (o.dx || 0),
            vz: Math.sin(a) * q + (o.dz || 0),
            vy: rnd(1, 0.2) * (o.up === undefined ? 3 : o.up),
            wait: o.late ? rnd(o.late) : 0,
          },
          c = pick(E.c),
          tile = pick(E.tile);
        switch (el) {
          case 'fire':
            Object.assign(p, {
              g: -5,
              drag: 2.5,
              s: rnd(0.75, 0.35) * k,
              s1: 0.1,
              r: rnd(0.4, -0.4),
              sway: 2,
              life: rnd(0.7, 0.35),
              glow: 0.75,
            });
            break;
          case 'water':
            Object.assign(p, { g: 13, s: rnd(0.4, 0.18) * k, s1: 0.7, up: true, life: rnd(0.8, 0.45), glow: 0.25 });
            break;
          case 'ice':
            Object.assign(p, {
              g: tile === 15 ? 1.5 : 10,
              drag: 1,
              s: rnd(0.45, 0.2) * k,
              w: rnd(5, -5),
              life: rnd(0.9, 0.5),
              glow: 0.5,
            });
            break;
          case 'bolt':
            Object.assign(p, { drag: 3, s: rnd(0.6, 0.25) * k, w: rnd(12, -12), life: rnd(0.32, 0.14), glow: 1 });
            break;
          case 'grass':
            Object.assign(p, {
              g: 3,
              drag: 2,
              s: rnd(0.38, 0.18) * k,
              s1: 0.8,
              w: rnd(6, -6),
              sway: 3,
              life: rnd(1.2, 0.7),
              glow: 0.1,
            });
            break;
          case 'earth':
            Object.assign(p, { g: 16, s: rnd(0.42, 0.16) * k, s1: 0.8, w: rnd(8, -8), life: rnd(0.9, 0.5), glow: 0 });
            break;
          case 'wind':
            Object.assign(p, {
              drag: 1.5,
              s: rnd(0.95, 0.45) * k,
              s1: 1.2,
              r: rnd(0.3, -0.3),
              life: rnd(0.55, 0.3),
              glow: 0.35,
              a: 0.8,
            });
            break;
          case 'light':
            Object.assign(p, { g: -1, drag: 2.5, s: rnd(0.6, 0.2) * k, s1: 0, w: rnd(2, -2), life: rnd(0.8, 0.35), glow: 1 });
            break;
          case 'dark':
            Object.assign(p, {
              g: -1.4,
              drag: 2.5,
              s: rnd(0.8, 0.35) * k,
              s1: 0.2,
              w: rnd(2.5, -2.5),
              sway: 1.5,
              life: rnd(0.95, 0.5),
              glow: 0,
              a: 0.92,
            });
        }
        if (o.life) p.life *= o.life;
        this.bit(
          tile,
          x + rnd(o.wide || 0, -(o.wide || 0)),
          y + rnd(o.tall || 0.1, 0),
          z + rnd(o.wide || 0, -(o.wide || 0)),
          c,
          p,
        );
      }
    }
    // ---- spikes that shoot out of the floor and sink again
    rod(x, z, h, w, color, o = {}) {
      if (this.rods.length >= SOLID || Math.hypot(x, z) > R + 0.3) return;
      this.rods.push({
        x,
        z,
        y: o.y || 0,
        h,
        w,
        c: color,
        tx: o.tx || 0,
        tz: o.tz || 0,
        r: rnd(TAU),
        t: -(o.wait || 0),
        life: o.life || 0.9,
      });
    }
    // One element coming out of the floor at a place, r wide.
    sprout(el, x, z, r, big = 1) {
      const n = Math.round(3 + r * 3);
      if (el === 'ice' || el === 'earth' || el === 'grass' || el === 'dark') {
        const col = {
          ice: ['#dff6ff', '#a9e2ff', '#7fc4f2'],
          earth: ['#8a6a48', '#a9825a', '#6b4f38'],
          grass: ['#4fae5a', '#7ac65a', '#2f8a4a'],
          dark: ['#1a0d2a', '#2c1446', '#0d0716'],
        }[el];
        for (let i = 0; i < n; i++) {
          const a = (i / n) * TAU + rnd(0.8),
            q = i ? r * rnd(0.85, 0.25) : 0,
            thin = el === 'grass' ? 0.4 : el === 'dark' ? 0.55 : 1;
          this.rod(
            x + Math.cos(a) * q,
            z + Math.sin(a) * q,
            (i ? rnd(1, 0.5) : 1.5) * big * (el === 'grass' ? 1.25 : 1),
            rnd(0.55, 0.3) * thin * (0.6 + r * 0.35),
            pick(col),
            {
              tx: Math.cos(a) * (i ? 0.45 : 0.05),
              tz: Math.sin(a) * (i ? 0.45 : 0.05),
              wait: rnd(0.07),
              life: el === 'grass' ? 1.1 : 0.85,
            },
          );
        }
        this.puff(el, x, 0.3, z, 4 + n, { v: 2.5, up: el === 'earth' ? 7 : 4, wide: r * 0.5 });
      } else if (el === 'fire') {
        this.puff('fire', x, 0.1, z, 6 + n * 2, { v: 1.2, up: 7 * big, wide: r * 0.5, size: 1.4, late: 0.12 });
      } else if (el === 'water') {
        this.puff('water', x, 0.2, z, 8 + n * 2, { v: 2, up: 9 * big, wide: r * 0.45, size: 1.2 });
        this.w.wave(x, z, r * 1.3, '#5fb4ff', 0.4);
      } else if (el === 'bolt') this.strike(x, z, 5.5);
      else if (el === 'light') this.shaft(x, z, r * 0.6, 6, '#fff0b0', 0.5);
      else if (el === 'wind') this.puff('wind', x, 0.4, z, 5 + n, { v: 3, up: 4, wide: r * 0.5 });
    }
    // ---- lightning from the sky to a point, or between two points
    strike(x, z, h = 7, color = '#fff2a0') {
      this.zap(x + rnd(1.2, -1.2), h, z + rnd(1.2, -1.2), x, 0.05, z, color, 0.17);
      this.w.flare(x, 1.5, z, '#ffe27a', 34);
      this.puff('bolt', x, 0.4, z, 6, { v: 6, up: 4 });
    }
    zap(x0, y0, z0, x1, y1, z1, color = '#fff2a0', wide = 0.12, forks = true) {
      const b = this.bolts.reduce((a, c) => (a.t > c.t ? a : c)),
        n = 9,
        p = [],
        ix = [],
        cam = this.w.cam.position,
        up = new T.Vector3(x1 - x0, y1 - y0, z1 - z0),
        side = new T.Vector3(cam.x - x0, cam.y - y0, cam.z - z0).cross(up).normalize(),
        len = up.length(),
        line = (ax, ay, az, bx, by, bz, w, k) => {
          for (let i = 0; i <= k; i++) {
            const g = i / k,
              j = i && i < k ? rnd(1, -1) * len * 0.055 : 0,
              x = ax + (bx - ax) * g + side.x * j,
              y = ay + (by - ay) * g + side.y * j,
              z = az + (bz - az) * g + side.z * j,
              q = w * (1 - g * 0.55),
              o = p.length / 3;
            p.push(x - side.x * q, y - side.y * q, z - side.z * q, x + side.x * q, y + side.y * q, z + side.z * q);
            if (i < k) ix.push(o, o + 1, o + 2, o + 2, o + 1, o + 3);
          }
        };
      line(x0, y0, z0, x1, y1, z1, wide, n);
      if (forks)
        for (let i = 0; i < 2; i++) {
          const g = rnd(0.7, 0.25),
            x = x0 + (x1 - x0) * g,
            y = y0 + (y1 - y0) * g,
            z = z0 + (z1 - z0) * g;
          line(x, y, z, x + rnd(1.6, -1.6), y - rnd(1.8, 0.5), z + rnd(1.6, -1.6), wide * 0.5, 4);
        }
      const g = new T.BufferGeometry();
      g.setAttribute('position', new T.Float32BufferAttribute(p, 3));
      g.setIndex(ix);
      b.geometry.dispose();
      b.geometry = g;
      b.material.color.set(color).multiplyScalar(2.6);
      b.t = 0;
      b.visible = true;
    }
    shaft(x, z, r, h, color, life = 0.5) {
      const b = this.shafts.reduce((a, c) => (a.t > c.t ? a : c));
      b.t = 0;
      b.life = life;
      b.r = r;
      b.position.set(x, 0, z);
      b.scale.set(r, h, r);
      b.material.color.set(color).multiplyScalar(2);
      b.visible = true;
    }
    // One long cut through the air at a point.
    cut(x, y, z, l, turn = rnd(TAU), life = 0.3, color = '#ffffff') {
      const b = this.cuts.reduce((a, c) => (a.t > c.t ? a : c));
      b.t = 0;
      b.life = life;
      b.l = l;
      b.turn = turn;
      b.ink.material.color.set(color);
      b.position.set(x, y, z);
      b.visible = true;
    }

    // ---- what happens at a blow, by element
    hit(el, x, z, p, tick) {
      if (tick) {
        if (Math.random() < 0.7) this.puff(el, x, 1.2, z, 2, { v: 2, up: 3, tall: 0.6 });
        if (el === 'bolt' && Math.random() < 0.4)
          this.zap(x + rnd(1, -1), 2.6, z + rnd(1, -1), x, 0.6, z, '#fff2a0', 0.05, false);
        return;
      }
      this.puff(el, x, 1, z, 11 + Math.round(p * 13), {
        v: 4.5 + p * 4,
        up: 4.5 + p * 3,
        tall: 0.7,
        wide: 0.5,
        size: 1.75 + p * 0.7,
        life: 1.25,
      });
      this.w.wave(x, z, 1.7 + p * 1.6, EL[el].glow, 0.35);
      this.w.flare(x, 1.6, z, EL[el].glow, 22);
      if (el === 'bolt') this.strike(x, z, 6);
      else if (el === 'light') this.shaft(x, z, 0.16 + p * 0.45, 5, '#ffdf8a', 0.3);
      else if (el === 'ice' || el === 'earth' || el === 'grass' || el === 'dark')
        this.sprout(el, x, z, 0.9 + p * 0.7, 0.7 + p * 0.5);
      else if (el === 'fire' || el === 'water') this.sprout(el, x, z, 0.7 + p * 0.6, 0.55 + p * 0.5);
    }
    boom(el, x, z, r) {
      const n = Math.round(3 + r * 2);
      if (el === 'fire' || el === 'water' || el === 'wind' || el === 'light')
        for (let i = 0; i < n; i++) {
          const a = (i / n) * TAU;
          this.puff(el, x + Math.cos(a) * r * 0.55, 0.2, z + Math.sin(a) * r * 0.55, 3, {
            v: 2.5,
            up: 6,
            dx: Math.cos(a) * 2.5,
            dz: Math.sin(a) * 2.5,
            size: 1.25,
          });
        }
      if (el === 'light') this.shaft(x, z, r * 0.7, 7, '#fff0b0', 0.55);
      if (el === 'bolt')
        for (let i = 0; i < 3; i++) {
          const a = rnd(TAU);
          this.strike(x + Math.cos(a) * r * 0.5 * (i ? 1 : 0), z + Math.sin(a) * r * 0.5 * (i ? 1 : 0), 7);
        }
      if (el === 'ice' || el === 'earth' || el === 'grass' || el === 'dark') this.sprout(el, x, z, r, 0.8 + r * 0.25);
    }
    // Along a swing: pieces of the element fly off the blade.
    sweep(el, x, z, dir, range, half) {
      const n = Math.round(9 + half * 8);
      for (let i = 0; i < n; i++) {
        const a = dir + ((i + rnd(0.6)) / n - 0.5) * 2 * half,
          q = range * rnd(1, 0.65),
          c = Math.cos(a),
          s = -Math.sin(a);
        this.puff(el, x + c * q, 0.7, z + s * q, 1, {
          v: 0.8,
          up: 2.2,
          dx: c * 2.5,
          dz: s * 2.5,
          tall: 0.6,
          late: 0.05,
          size: 1.7,
          life: 1.2,
        });
      }
    }
    // Behind anything that flies or stands. n: pieces a second
    trail(el, x, y, z, dt, n = 16, wide = 0.12) {
      if (Math.random() < dt * n * 1.6)
        this.puff(el, x, y - 0.1, z, 1, { v: 0.5, up: el === 'fire' ? 1.5 : 0.8, wide: wide * 1.3, life: 0.85, size: 1.2 });
      if (el === 'bolt' && Math.random() < dt * 5)
        this.zap(x, y, z, x + rnd(0.9, -0.9), y + rnd(0.9, -0.6), z + rnd(0.9, -0.9), '#fff2a0', 0.035, false);
    }

    // ---- the painted-over room
    paint(color, words, ch) {
      const c = canvas(1024, 1024, (g, s) => {
          g.translate(s / 2, s / 2);
          const q = g.createRadialGradient(0, 0, 60, 0, 0, s / 2);
          q.addColorStop(0, color);
          q.addColorStop(1, INK);
          g.fillStyle = q;
          g.fillRect(-s / 2, -s / 2, s, s);
          g.strokeStyle = 'rgba(255,253,247,.5)';
          for (let i = 0; i < 90; i++) {
            const a = (i / 90) * TAU;
            g.lineWidth = i % 3 ? 2 : 6;
            g.beginPath();
            g.moveTo(Math.cos(a) * 330, Math.sin(a) * 330);
            g.lineTo(Math.cos(a) * 500, Math.sin(a) * 500);
            g.stroke();
          }
          g.fillStyle = PAPER;
          g.textAlign = 'center';
          g.textBaseline = 'middle';
          g.font = `800 480px ${TYPE}`;
          g.fillText(ch, 0, 24);
          const L = [...words.replace(/\s/g, '')];
          if (L.length) {
            const n = Math.max(18, L.length);
            g.font = `800 54px ${TYPE}`;
            for (let i = 0; i < n; i++) {
              g.save();
              g.rotate((i / n) * TAU);
              g.fillText(L[i % L.length], 0, -292);
              g.restore();
            }
          }
        }),
        F = this.floor.material;
      if (F.map) F.map.dispose();
      F.map = tex(c);
      F.needsUpdate = true;
      this.wall.material.color.set(color).multiplyScalar(1.6);
      const L = [...words.replace(/\s/g, '')];
      this.drift.forEach((b, i) => {
        b.material.map = letter(L.length ? L[i % L.length] : ch);
        b.material.color.set(i % 3 ? PAPER : color);
        b.material.needsUpdate = true;
        b.p = rnd(TAU);
        b.q = rnd(R * 0.95, R * 0.35);
        b.scale.setScalar(rnd(0.9, 0.45));
      });
      this.room = 1;
    }
    // Copies of the smith in one colour, melted into a single shape.
    twin(color, armed = true) {
      const W = this.w,
        which = armed ? 'ghost' : 'bare';
      if (!this[which]) {
        const p = [],
          v = new T.Vector3(),
          M = new T.Matrix4(),
          root = W.hero.root,
          was = root.visible,
          grip = W.hero.grip,
          shown = grip.visible;
        if (!armed) grip.visible = false;
        root.visible = true;
        root.updateMatrixWorld(true);
        const inv = new T.Matrix4().copy(root.matrixWorld).invert();
        root.traverseVisible(o => {
          if (!o.isMesh || o.material.alphaTest || o.isInstancedMesh || !o.geometry.attributes.position || !o.visible) return;
          const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry,
            P = g.attributes.position;
          M.multiplyMatrices(inv, o.matrixWorld);
          for (let i = 0; i < P.count; i++) {
            v.fromBufferAttribute(P, i).applyMatrix4(M);
            p.push(v.x, v.y, v.z);
          }
        });
        root.visible = was;
        grip.visible = shown;
        const g = new T.BufferGeometry();
        g.setAttribute('position', new T.Float32BufferAttribute(p, 3));
        g.computeVertexNormals();
        this[which] = g;
      }
      return new T.Mesh(
        this[which],
        new T.MeshStandardMaterial({
          color,
          emissive: color,
          emissiveIntensity: 0.7,
          transparent: true,
          opacity: 0.72,
          roughness: 0.4,
        }),
      );
    }
    forget() {
      if (this.ghost) this.ghost.dispose();
      if (this.bare) this.bare.dispose();
      this.ghost = this.bare = null;
    }
    clear() {
      this.bits.length = 0;
      this.rods.length = 0;
      this.room = 0;
      for (const l of [this.bolts, this.shafts, this.cuts]) for (const b of l) b.t = 9;
    }

    // ---- once a frame
    tick(dt, time, s) {
      const D = this.D,
        cam = this.w.cam,
        P = this.aP.array,
        K = this.aK.array,
        Q = this.aC.array;
      let n = 0;
      for (let i = this.bits.length - 1; i >= 0; i--) {
        const b = this.bits[i];
        b.t += dt;
        if (b.t < 0) continue;
        if (b.t > b.life) {
          this.bits[i] = this.bits[this.bits.length - 1];
          this.bits.pop();
          continue;
        }
        const k = Math.max(0, 1 - b.drag * dt);
        b.vx *= k;
        b.vz *= k;
        b.vy = b.vy * k - b.g * dt;
        b.x += (b.vx + (b.sway ? Math.sin(b.t * 9 + b.r * 5) * b.sway * 0.3 : 0)) * dt;
        b.y += b.vy * dt;
        b.z += b.vz * dt;
        b.r += b.w * dt;
        if (b.y < 0.06 && b.g > 0) {
          b.y = 0.06;
          b.vy *= -0.3;
          b.vx *= 0.6;
          b.vz *= 0.6;
        }
        const g = b.t / b.life,
          o = n * 4;
        P[o] = b.x;
        P[o + 1] = b.y;
        P[o + 2] = b.z;
        P[o + 3] = b.s * (1 + (b.s1 - 1) * g) * Math.min(1, b.t * 14);
        K[o] = b.up ? Math.atan2(-b.vx, b.vy) : b.r;
        K[o + 1] = b.tile;
        K[o + 2] = b.a * Math.min(1, (1 - g) * 4);
        K[o + 3] = b.glow;
        this.C.set(b.c);
        Q[n * 3] = this.C.r;
        Q[n * 3 + 1] = this.C.g;
        Q[n * 3 + 2] = this.C.b;
        n++;
      }
      this.geo.instanceCount = n;
      this.aP.needsUpdate = this.aK.needsUpdate = this.aC.needsUpdate = true;
      let m = 0;
      for (let i = this.rods.length - 1; i >= 0; i--) {
        const b = this.rods[i];
        b.t += dt;
        if (b.t < 0) continue;
        if (b.t > b.life) {
          this.rods.splice(i, 1);
          continue;
        }
        const g = b.t / b.life,
          k = g < 0.12 ? (g / 0.12) * 1.15 : g < 0.2 ? 1.15 - ((g - 0.12) / 0.08) * 0.15 : g > 0.75 ? 1 - (g - 0.75) / 0.25 : 1;
        D.position.set(b.x, b.y - 0.05, b.z);
        D.rotation.set(b.tz, b.r, -b.tx, 'ZXY');
        D.scale.set(b.w * (0.4 + 0.6 * Math.min(1, k)), Math.max(0.01, b.h * k), b.w * (0.4 + 0.6 * Math.min(1, k)));
        D.updateMatrix();
        this.solid.setMatrixAt(m, D.matrix);
        this.solid.setColorAt(m, this.C.set(b.c));
        m++;
      }
      this.solid.count = m;
      this.solid.instanceMatrix.needsUpdate = true;
      this.solid.instanceColor.needsUpdate = true;
      for (const b of this.bolts) {
        b.t += dt / 0.2;
        b.visible = b.t < 1 && (b.t < 0.35 || Math.random() < 0.65);
        b.material.opacity = 1 - b.t * b.t;
      }
      for (const b of this.shafts) {
        b.t += dt / (b.life || 0.5);
        b.visible = b.t < 1;
        if (b.visible) {
          b.material.opacity = 1 - b.t;
          b.scale.x = b.scale.z = b.r * (1.15 - b.t * 0.6);
        }
      }
      for (const b of this.cuts) {
        b.t += dt / (b.life || 0.3);
        b.visible = b.t < 1;
        if (b.visible) {
          b.quaternion.copy(cam.quaternion);
          b.rotateZ(b.turn);
          const g = Math.min(1, b.t * 5);
          b.scale.set(b.l * g, 0.16 * (1 - b.t) + 0.01, 1);
        }
      }
      // while transformed, the letters of the player's words circle the smith
      const who = s && s.f && s.mode === 'fight' && s.f.P.morph ? s.f.P : null,
        c = who && ((s.look && s.look[who.morph.i]) || s).color;
      this.ring = (this.ring || 0) + ((who ? 1 : 0) - (this.ring || 0)) * Math.min(1, dt * 7);
      this.halo.forEach((b, i) => {
        b.visible = this.ring > 0.04;
        if (!b.visible) return;
        if (who) {
          b.at = [who.x, who.y];
          const L = [...(this.w.words || '変身').replace(/\s/g, '')],
            t = letter(L[i % L.length]);
          if (b.material.map !== t) {
            b.material.map = t;
            b.material.needsUpdate = true;
          }
          b.material.color.set(i % 2 ? PAPER : c || PAPER).multiplyScalar(i % 2 ? 1 : 1.8);
        }
        if (!b.at) return;
        const a = time * 2.4 + (i / this.halo.length) * TAU,
          q = 1.15 + (1 - this.ring) * 2.5;
        b.position.set(b.at[0] + Math.cos(a) * q, 1.35 + Math.sin(a * 2 + i) * 0.22, b.at[1] + Math.sin(a) * q);
        b.scale.setScalar(0.62 * this.ring);
        b.material.opacity = this.ring;
      });
      // the painted room: it spreads from the middle, and fades at the end
      const on = s && s.f && s.mode === 'fight' && s.f.realm ? 1 : 0;
      this.shown = this.shown || 0;
      this.shown += (on - this.shown) * Math.min(1, dt * (on ? 5 : 7));
      const v = this.room ? this.shown : 0;
      this.floor.visible = this.wall.visible = v > 0.02;
      if (v > 0.02) {
        this.floor.material.opacity = Math.min(1, v * 1.1) * 0.93;
        this.floor.scale.setScalar(Math.min(1, v * 1.08));
        this.floor.rotation.z = Math.sin(time * 0.6) * 0.05;
        this.wall.material.opacity = v * 0.75;
        this.wall.scale.y = 0.7 + Math.sin(time * 3) * 0.05;
      }
      this.drift.forEach((b, i) => {
        b.visible = v > 0.05 && !!b.material.map;
        if (!b.visible) return;
        const h = (time * 0.35 + i * 0.37) % 1,
          a = b.p + time * 0.12;
        b.position.set(Math.cos(a) * b.q, 0.3 + h * 4.6, Math.sin(a) * b.q);
        b.material.opacity = v * Math.sin(h * Math.PI) * 0.85;
        b.material.rotation = Math.sin(time + i) * 0.3;
      });
    }
  }
  window.Magic = Magic;
  Object.assign(Magic, { OF, EL, main, glyph, tear, letter, typeset });
})();
