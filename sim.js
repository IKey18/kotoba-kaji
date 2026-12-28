// The rules of the fight. No drawing and no page here, so the game, the training workers and Node all run the same thing.
(function (root) {
  'use strict';
  const DT = 1 / 30,
    THINK = 3,
    DELAY = 6,
    R = 8.2,
    BOSS_HP = 260,
    HERO_HP = 100,
    LIMIT = 90,
    ATK = 7,
    GUARD = 8;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v)),
    hyp = (a, b) => Math.sqrt(a * a + b * b); // Math.hypot is many times slower
  function rng(s) {
    s >>>= 0;
    return () => {
      s = (s + 0x6d2b79f5) >>> 0;
      let t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // ---------------------------------------------------------------- tools
  // A tool has one or two actions, one special move and maybe a habit. Words decide the shape; the engine decides what it costs.
  const FORMS = [
    'swing',
    'thrust',
    'pulse',
    'spin',
    'combo',
    'whip',
    'shot',
    'charge',
    'split',
    'bounce',
    'boomerang',
    'lob',
    'drop',
    'rain',
    'beam',
    'wave',
    'ripple',
    'hook',
    'tether',
    'sticky',
    'trap',
    'grow',
    'zone',
    'wall',
    'trail',
    'turret',
    'helper',
    'orbit',
    'tornado',
    'roll',
    'dash',
    'leap',
    'warp',
    'ride',
    'guard',
    'decoy',
    'self',
    'mimic',
  ];
  const HAND = new Set([
    'swing',
    'thrust',
    'pulse',
    'spin',
    'combo',
    'whip',
    'shot',
    'charge',
    'split',
    'boomerang',
    'dash',
    'leap',
    'warp',
    'hook',
    'sticky',
  ]); // hits at once, so a long wait would feel bad; the rest are things you set up
  const CLOSE = new Set(['swing', 'thrust', 'pulse', 'spin', 'combo']); // needs to stand within the boss's reach, so the smith is tougher while attacking
  const FAR = new Set([
    'shot',
    'charge',
    'split',
    'bounce',
    'lob',
    'drop',
    'rain',
    'beam',
    'wave',
    'sticky',
    'zone',
    'turret',
    'helper',
    'tornado',
    'roll',
    'hook',
    'tether',
    'ripple',
    'whip',
    'decoy',
  ]); // the plain player keeps its distance with these
  const EFFECTS = [
    'push',
    'pull',
    'slow',
    'stun',
    'burn',
    'blind',
    'lure',
    'heal',
    'poison',
    'freeze',
    'wet',
    'shock',
    'weak',
    'mark',
    'confuse',
    'root',
    'crack',
    'forget',
  ];
  const TOUCH = {
    push: 2,
    pull: 2.5,
    slow: 3,
    stun: 8,
    burn: 5.5,
    blind: 5,
    lure: 0,
    heal: 5,
    poison: 5,
    freeze: 5,
    wet: 1.5,
    shock: 5,
    weak: 4,
    mark: 4,
    confuse: 4,
    root: 4.5,
    crack: 5,
    forget: 4,
  };
  // Habits: when a tool hits harder. The number is roughly how much stronger it is on average.
  const QUIRKS = {
    third: 1.35,
    low: 1.3,
    full: 1.15,
    still: 1.2,
    run: 1.2,
    dodge: 1.15,
    far: 1.15,
    near: 1.25,
    back: 1.1,
    grow: 1.35,
    tire: 1.15,
    moody: 1.3,
    echo: 1.45,
    blood: 1.6,
    late: 1.3,
    rest: 1.25,
    anger: 1.15,
    crit: 1.3,
    pair: 1.3,
  };
  const COMBOS = ['感電', '氷結', '蒸発', '砕氷', '引火', '的中'];
  const num = (v, a, b, d) => {
    v = Number(v);
    return Number.isFinite(v) ? clamp(v, a, b) : d;
  };

  function cleanAct(a) {
    a = a && typeof a === 'object' ? a : {};
    const e = {},
      src = a.effects && typeof a.effects === 'object' ? a.effects : {};
    let left = 5;
    for (const k of EFFECTS) {
      const v = Math.min(left, Math.round(num(src[k], 0, 3, 0)));
      if (v > 0) {
        e[k] = v;
        left -= v;
      }
    }
    return {
      form: FORMS.includes(a.form) ? a.form : 'swing',
      verb: String(a.verb || '使う').slice(0, 6),
      power: num(a.power, 0, 10, 4),
      reach: num(a.reach, 1, 10, 4),
      size: num(a.size, 1, 10, 4),
      speed: num(a.speed, 1, 10, 5),
      time: num(a.time, 1, 10, 4),
      count: Math.round(num(a.count, 1, 6, 1)),
      homing: Math.round(num(a.homing, 0, 3, 0)),
      effects: e,
    };
  }
  function clean(spec) {
    spec = spec && typeof spec === 'object' ? spec : {};
    const acts = (Array.isArray(spec.actions) ? spec.actions : []).slice(0, 2).map(cleanAct);
    if (!acts.length) acts.push(cleanAct({}));
    const sp =
      spec.special && typeof spec.special === 'object'
        ? cleanAct(spec.special)
        : cleanAct(Object.assign({}, acts[0], { verb: '奥義', power: Math.max(6, acts[0].power) }));
    return {
      weight: num(spec.weight, 1, 10, 4),
      quirk: Object.prototype.hasOwnProperty.call(QUIRKS, spec.quirk) ? spec.quirk : '',
      actions: acts,
      special: sp,
    };
  }

  // One entry for each form: turns the 1-10 numbers into metres and seconds. Returns [hits expected, how safe it is, worth beyond damage].
  const SHAPE = {
    swing(o, a) {
      o.range = 1.3 + 0.28 * a.reach;
      o.arc = 0.55 + 0.12 * a.size;
      return [0.95, 0.85 + o.range * 0.08];
    },
    thrust(o, a) {
      o.range = 1.7 + 0.42 * a.reach;
      o.wide = 0.22 + 0.06 * a.size;
      return [0.85, 0.8 + o.range * 0.08];
    },
    pulse(o, a) {
      o.range = 1.3 + 0.32 * a.size;
      o.wind += 0.08;
      return [0.95, 0.85 + o.range * 0.08];
    },
    spin(o, a) {
      o.dur = 0.5 + 0.15 * a.time;
      o.range = 1.15 + 0.2 * a.size;
      o.ticks = Math.max(3, Math.round(o.dur / 0.2));
      o.dmg *= 1.8 / o.ticks;
      return [o.ticks * 0.6, 0.95];
    },
    combo(o, a) {
      o.n = Math.max(3, a.count);
      o.gap = 0.17 - 0.007 * a.speed;
      o.dur = o.n * o.gap;
      o.range = 1.3 + 0.25 * a.reach;
      o.dmg *= 1.7 / (o.n + 1);
      return [(o.n + 1) * 0.72, 0.9];
    }, // the last blow counts twice
    whip(o, a) {
      o.range = 2.8 + 0.32 * a.reach;
      o.wide = 0.3 + 0.05 * a.size;
      o.wind += 0.05;
      o.want = o.range * 0.85 + 0.95;
      return [0.95, 1.05];
    },
    shot(o, a) {
      o.v = 6 + 1.4 * a.speed;
      o.r = 0.12 + 0.07 * a.size;
      o.range = 3.5 + 1.3 * a.reach;
      o.count = a.count;
      return [a.count * clamp(0.3 + o.v * 0.018 + o.r * 0.25 + a.homing * 0.12, 0.3, 0.95), 1.05 + o.range * 0.03];
    },
    charge(o, a) {
      o.v = 8 + 1.4 * a.speed;
      o.r = 0.16 + 0.07 * a.size;
      o.range = 5 + 1.2 * a.reach;
      o.dur = 1.1;
      return [1.05, 1.1];
    },
    split(o, a) {
      o.v = 6 + 1.2 * a.speed;
      o.r = 0.2 + 0.05 * a.size;
      o.range = 3.5 + 1.1 * a.reach;
      o.n = clamp(a.count + 2, 4, 8);
      o.dmg *= 2.2 / o.n;
      return [o.n * 0.45, 1.15];
    },
    bounce(o, a) {
      o.v = 6 + 0.9 * a.speed;
      o.r = 0.18 + 0.06 * a.size;
      o.range = 7;
      o.life = 2 + 0.35 * a.time;
      o.count = Math.min(a.count, 3);
      o.dmg *= 0.75;
      return [o.count * (0.5 + o.life * 0.28), 1.1];
    },
    boomerang(o, a) {
      o.v = 6 + a.speed;
      o.r = 0.25 + 0.08 * a.size;
      o.range = 2.5 + 0.7 * a.reach;
      o.count = Math.min(a.count, 3);
      return [1.3 * o.count, 1.1];
    },
    lob(o, a) {
      o.fly = 1.05 - 0.05 * a.speed;
      o.blast = 1 + 0.24 * a.size;
      o.range = 4 + a.reach;
      o.count = Math.min(a.count, 4);
      return [o.count * clamp(0.3 + o.blast * 0.16, 0, 0.85), 1.2];
    },
    drop(o, a) {
      o.fly = 1.15 - 0.05 * a.speed;
      o.blast = 1.2 + 0.24 * a.size;
      o.range = 5 + a.reach;
      return [clamp(0.35 + o.blast * 0.15, 0, 0.85), 1.2];
    },
    rain(o, a) {
      o.n = 4 + a.count * 2;
      o.dur = 1.4 + 0.25 * a.time;
      o.fly = 0.5;
      o.blast = 0.7 + 0.12 * a.size;
      o.range = 5 + a.reach;
      o.dmg *= 2.2 / o.n;
      return [o.n * 0.42, 1.15];
    },
    beam(o, a) {
      o.dur = 0.3 + 0.17 * a.time;
      o.range = 3 + 0.8 * a.reach;
      o.wide = 0.15 + 0.06 * a.size;
      o.ticks = Math.max(2, Math.round(o.dur / 0.15));
      o.dmg *= 1.5 / o.ticks;
      return [o.ticks * 0.75, 1.2];
    },
    wave(o, a) {
      o.v = 5 + 0.7 * a.speed;
      o.r = 0.35;
      o.wide = 0.8 + 0.2 * a.size;
      o.range = 4 + 0.9 * a.reach;
      o.count = Math.min(a.count, 3);
      return [o.count * 0.7, 1.1];
    },
    ripple(o, a) {
      o.v = 4 + 0.7 * a.speed;
      o.r = 0.3;
      o.range = 3 + 0.35 * a.reach + 0.25 * a.size;
      o.count = Math.min(a.count, 3);
      o.want = 3.4;
      return [o.count * 0.8, 1.15];
    },
    hook(o, a) {
      o.v = 12 + a.speed;
      o.r = 0.25 + 0.04 * a.size;
      o.range = 4 + 0.7 * a.reach;
      return [0.7, 1.1, 6];
    },
    tether(o, a) {
      o.dur = 1.6 + 0.35 * a.time;
      o.range = 3 + 0.5 * a.reach;
      o.ticks = Math.round(o.dur / 0.3);
      o.dmg *= 1.7 / o.ticks;
      return [o.ticks * 0.65, 1.1, 2];
    },
    sticky(o, a) {
      o.v = 7 + a.speed;
      o.r = 0.2 + 0.05 * a.size;
      o.range = 4 + a.reach;
      o.life = 0.9 + 0.14 * a.time;
      o.blast = 1;
      o.count = Math.min(a.count, 4);
      return [o.count * 0.65, 1.15];
    },
    trap(o, a) {
      o.r = 0.5 + 0.12 * a.size;
      o.life = 6 + 1.2 * a.time;
      o.range = 1.5;
      o.count = Math.min(a.count, 4);
      o.want = 4;
      o.use = 6;
      return [0.5 * o.count, 0.8];
    },
    grow(o, a) {
      o.r = 0.35 + 0.05 * a.size;
      o.life = 2.4 + 0.5 * a.time;
      o.blast = 1.4 + 0.32 * a.size;
      o.range = 2.5;
      o.count = Math.min(a.count, 3);
      o.want = 4;
      o.use = 6;
      return [0.75 * o.count, 0.9];
    },
    zone(o, a) {
      o.r = 1 + 0.25 * a.size;
      o.life = 1.5 + 0.4 * a.time;
      o.range = 2 + a.reach;
      o.ticks = Math.round(o.life / 0.5);
      o.dmg *= 1.6 / o.ticks;
      return [o.ticks * 0.45, 1.15];
    },
    wall(o, a) {
      o.r = 0.6 + 0.12 * a.size;
      o.life = 2 + 0.6 * a.time;
      o.range = 5;
      o.want = 4;
      o.use = 6;
      return [0.45, 0.9, 5 + o.life * 2];
    },
    trail(o, a) {
      o.dur = 1.5 + 0.35 * a.time;
      o.r = 0.5 + 0.07 * a.size;
      o.life = 2.4;
      o.range = 3;
      o.want = 2.6;
      o.use = 5;
      o.dmg *= 0.22;
      return [o.dur * 0.9, 0.9, 4];
    },
    turret(o, a) {
      o.life = 4 + 0.8 * a.time;
      o.gap = 1.25 - 0.07 * a.speed;
      o.v = 10;
      o.r = 0.18 + 0.03 * a.size;
      o.range = 9;
      o.count = Math.min(a.count, 2);
      o.want = 5.5;
      const n = Math.floor(o.life / o.gap);
      o.dmg *= Math.min(0.6, 2.4 / n);
      return [o.count * n * 0.5, 1.1];
    },
    helper(o, a) {
      o.v = 2.4 + 0.42 * a.speed;
      o.r = 0.25 + 0.05 * a.size;
      o.life = 3 + 0.7 * a.time;
      o.range = 9;
      o.count = Math.min(a.count, 4);
      const h = o.count * o.life * 0.8;
      o.dmg *= Math.min(0.45, 3 / h);
      return [h, 1.1];
    }, // many friends share one tool's strength
    orbit(o, a) {
      o.count = clamp(a.count, 2, 5);
      o.range = 1.4 + 0.1 * a.reach;
      o.v = 2.6 + 0.35 * a.speed;
      o.r = 0.24 + 0.04 * a.size;
      o.life = 3 + 0.5 * a.time;
      o.want = o.range + 0.9;
      const h = o.count * o.life * 0.35;
      o.dmg *= Math.min(0.5, 2.6 / h);
      return [h, 0.9, 4];
    },
    tornado(o, a) {
      o.v = 1.7 + 0.28 * a.speed;
      o.r = 0.7 + 0.13 * a.size;
      o.life = 2.5 + 0.45 * a.time;
      o.range = 7;
      o.ticks = Math.round(o.life / 0.4);
      o.dmg *= 1.9 / o.ticks;
      return [o.ticks * 0.6, 1.15];
    },
    roll(o, a) {
      o.v = 3.2 + 0.5 * a.speed;
      o.r = 0.5 + 0.09 * a.size;
      o.range = 5 + a.reach;
      o.dmg *= 0.6;
      return [1.7, 1.1, 2];
    },
    dash(o, a) {
      o.dur = 0.12 + 0.03 * a.reach;
      o.range = o.dur * 14 + 1.2;
      o.wide = 0.3 + 0.05 * a.size;
      return [0.9, 1.1, 7];
    },
    leap(o, a) {
      o.dur = 0.5;
      o.range = 3 + 0.55 * a.reach;
      o.blast = 1.2 + 0.18 * a.size;
      o.want = 4;
      return [0.8, 1.1, 8];
    },
    warp(o, a) {
      o.range = 14;
      o.reach = 1.4 + 0.12 * a.size;
      o.want = 4.5;
      o.use = 9;
      return [0.85, 1.2, 8];
    },
    ride(o, a) {
      o.dur = 0.9 + 0.22 * a.time;
      o.v = 8 + 0.5 * a.speed;
      o.range = 5;
      o.wide = 0.3 + 0.04 * a.size;
      o.want = 3;
      o.ticks = Math.max(2, Math.round(o.dur / 0.5));
      o.dmg *= 1.6 / o.ticks;
      return [o.ticks * 0.6, 1.1, 5];
    },
    guard(o, a) {
      o.dur = 0.45 + 0.12 * a.time;
      o.range = 4;
      o.want = 2.6;
      return [0.5, 0.8, 9 + o.dur * 9];
    },
    decoy(o, a) {
      o.life = 2 + 0.35 * a.time;
      o.r = 0.4 + 0.03 * a.size;
      o.blast = 1.5 + 0.2 * a.size;
      o.range = 7;
      o.want = 4.5;
      return [0.55, 0.9, 5 + o.life * 3];
    },
    self(o, a) {
      o.dur = 1 + 0.4 * a.time;
      o.range = 99;
      o.haste = clamp(a.speed * 0.05, 0, 0.45);
      o.dmg = 0;
      o.gain = 2.4 * a.power;
      o.want = 2.6;
      return [0, 1, o.gain * 1.7 + o.haste * o.dur * 9];
    },
    mimic(o) {
      o.range = 3.4;
      o.dur = 0.3;
      o.wide = 0.6;
      o.blast = 2.2;
      o.v = 10;
      o.r = 0.32;
      o.n = 5;
      o.fly = 0.5;
      o.arc = 1.1;
      o.want = 3.4;
      return [0.9, 1];
    },
  };
  // What a mimic turns into, by the boss's last attack.
  const AS = [
    null,
    { form: 'pulse', range: 3.2 },
    { form: 'dash', range: 5 },
    { form: 'shot', count: 3, range: 9, k: 0.5 },
    { form: 'leap', range: 8, dur: 0.5 },
    { form: 'swing', range: 4.4 },
    { form: 'ripple', v: 7, range: 7, r: 0.3 },
    { form: 'rain', dur: 1.3, blast: 1.3, range: 9, k: 0.4 },
  ];

  // mult: how much the trial fights stretched the waits.
  function build(spec, mult = 1) {
    const s = clean(spec),
      w = s.weight,
      soft = s.quirk ? QUIRKS[s.quirk] : 1;
    const make = a => {
      const f = a.form,
        o = {
          form: f,
          eff: a.effects,
          count: 1,
          homing: a.homing,
          dmg: a.power <= 0 ? 0 : 2 + 1.9 * a.power ** 1.5,
          wind: 0.07 + 0.018 * w,
        },
        [hits, far, more = 0] = SHAPE[f](o, a),
        e = a.effects;
      let touch = 0;
      for (const k in e) touch += e[k] * TOUCH[k];
      const worth = o.dmg * hits * far + touch * Math.min(1, hits) * Math.sqrt(clamp(hits, 1, 3)) + (e.lure || 0) * 7 + more;
      o.far = FAR.has(f);
      if (o.want === undefined) o.want = o.far ? Math.min(6.5, o.range * 0.7) : o.range + 0.65;
      if (o.use === undefined) o.use = o.range + 0.76;
      o.worth = worth;
      o.base = (worth / (7.5 * (1 + 0.045 * w))) * soft;
      return o;
    };
    const acts = s.actions.map(make);
    // Two actions share the smith's effort. Nobody likes waiting, so past a limit a tool hits lighter instead of slower.
    for (const a of acts) {
      const cap = a.form === 'helper' || a.form === 'turret' ? 4.5 + 0.2 * w : HAND.has(a.form) ? 0.7 + 0.18 * w : 2.6 + 0.2 * w,
        cd = a.base * mult * (acts.length > 1 ? 1.45 : 1),
        k = cap / cd,
        floor = HAND.has(a.form) ? 0.45 : 1.7;
      a.cd = clamp(cd, floor, cap);
      if (k < 1) lighten(a, k, k);
      else if (cd < floor) lighten(a, Math.min(4, floor / cd), 1);
    }
    // The special move is bigger, and always worth about the same, whatever its shape.
    const sp = make(
        Object.assign({}, s.special, {
          size: Math.min(13, s.special.size * 1.25 + 1),
          reach: Math.min(13, s.special.reach * 1.2 + 1),
          time: Math.min(12, s.special.time * 1.1 + 1),
          power: s.special.power,
        }),
      ),
      k = clamp(58 / (sp.worth * Math.sqrt(mult)), 0.2, 6);
    lighten(sp, k, clamp(k, 0.4, 1.3));
    sp.cd = 1;
    sp.special = true;
    return {
      acts: acts.length > 1 ? [...acts, sp] : [acts[0], null, sp],
      weight: w,
      quirk: s.quirk,
      speed: 5.3 * (1 - 0.034 * w),
      mult,
    };
  }
  function lighten(a, k, ke) {
    a.dmg *= k;
    if (a.gain) a.gain *= k;
    if (ke !== 1) {
      const e = {};
      for (const q in a.eff) e[q] = a.eff[q] * ke;
      a.eff = e;
    }
  }

  // ---------------------------------------------------------------- the boss's moves (never change between rounds)
  // It may not repeat an attack until it has used MEM other ones, so it always mixes at least four.
  const MEM = 3;
  const SK = [
      null,
      { k: 'slam', wind: 0.39, act: 0.08, rec: 0.25, cd: 2.4, range: 3.1, dmg: 25 },
      { k: 'charge', wind: 0.5, act: 0.5, rec: 0.4, cd: 4.4, v: 15, dmg: 24 },
      { k: 'orbs', wind: 0.5, act: 0.02, rec: 0.35, cd: 5, v: 7.2, dmg: 10 },
      { k: 'jump', wind: 0.35, act: 0.68, rec: 0.55, cd: 3.4, range: 2.5, dmg: 21 },
      { k: 'sweep', wind: 0.6, act: 0.1, rec: 0.55, cd: 3, range: 3.9, arc: 1.15, dmg: 19 },
      { k: 'ring', wind: 0.6, act: 0.04, rec: 0.45, cd: 6, range: 7.5, v: 6.2, dmg: 13 },
      { k: 'stamp', wind: 0.3, act: 0.6, rec: 0.2, cd: 4.6, range: 1.45, fall: 0.58, dmg: 17 },
      { k: 'guard', wind: 0.08, act: 1, rec: 0.08, cd: 2.2 },
      { k: 'stepL', wind: 0, act: 0.24, rec: 0.05, cd: 3, v: 11 },
      { k: 'stepR', wind: 0, act: 0.24, rec: 0.05, cd: 3, v: 11 },
    ],
    NSK = SK.length;
  const AHEAD = [0, 0, 0.55, 0.75, 1, 0, 0, 0.7, 0, 0, 0]; // seconds of the hero's path the boss may aim ahead by
  const PAST = 11;

  function fight(tool, seed, opt = {}) {
    const hp = HERO_HP * (opt.hero || 1);
    return {
      t: 0,
      n: 0,
      rand: rng(seed),
      tool,
      loud: !!opt.loud,
      ev: [],
      ents: [],
      over: 0,
      id: 0,
      decoy: null,
      found: new Set(),
      P: {
        x: 0,
        y: 4.5,
        vx: 0,
        vy: 0,
        kx: 0,
        ky: 0,
        hp,
        max: hp,
        r: 0.4,
        fx: 0,
        fy: -1,
        cd: [0.3, 0.6, 0],
        rollCd: 0,
        roll: 0,
        rx: 0,
        ry: 0,
        inv: 0,
        brace: 0,
        act: null,
        do: null,
        guard: 0,
        gi: 0,
        gm: 1,
        tie: null,
        trail: null,
        echo: null,
        haste: 0,
        hs: 0,
        ax: 0,
        ay: 0,
        air: 0,
        sp: 0,
        since: 9,
        still: 0,
        run: 0,
        jt: -9,
        uses: [0, 0, 0],
        last: [-9, -9, -9],
        prev: -1,
        tired: [0, 0, 0],
        angry: false,
      },
      B: {
        x: 0,
        y: -4,
        vx: 0,
        vy: 0,
        kx: 0,
        ky: 0,
        hp: BOSS_HP,
        max: BOSS_HP,
        r: 0.95,
        ux: 0,
        uy: 1,
        sk: null,
        cds: new Float64Array(NSK),
        recent: [],
        gcd: 1,
        stun: 0,
        imm: 0,
        slow: 0,
        slowT: 0,
        burn: 0,
        burnT: 0,
        bi: 0,
        psn: 0,
        psnT: 0,
        pi: 0,
        cold: 0,
        ice: 0,
        wet: 0,
        shock: 0,
        shockT: 0,
        jolt: 0,
        si: 0,
        weak: 0,
        weakT: 0,
        mark: 0,
        markT: 0,
        markI: -1,
        dizzy: 0,
        root: 0,
        crack: 0,
        crackT: 0,
        lastSk: 1,
        blind: 0,
        move: 0,
        tx: 0,
        ty: 5,
        lead: 0,
        wait: new Float64Array(6),
        uses: new Float64Array(NSK),
        land: new Float64Array(NSK),
      },
      in: { m: 0, mx: 0, my: 0, a: false, b: false, c: false, d: false },
      past: new Float64Array((DELAY + 1) * PAST),
      dist: 0,
      took: [0, 0, 0],
    };
  }
  const say = (f, k, o) => f.ev.push(Object.assign({ k }, o)); // only called when someone is watching
  const aloft = B => B.sk && B.sk.n === 4 && B.sk.ph === 1;

  // Damage that needs no aim: burning, poison, combos.
  function chip(f, v, i) {
    const B = f.B;
    B.hp -= v;
    f.took[i] += v;
    if (i < 2) f.P.sp = Math.min(1, f.P.sp + v / 105);
    if (B.hp <= 0 && !f.over) {
      B.hp = 0;
      f.over = 1;
    }
  }
  function daze(f, t, ice) {
    const B = f.B;
    if (B.imm > 0) return false;
    B.stun = t;
    B.ice = ice ? t : 0;
    B.imm = 3;
    if (B.sk) endSkill(B);
    f.loud && say(f, ice ? 'ice' : 'stun', { x: B.x, y: B.y });
    return true;
  }
  function combo(f, k, dmg, i) {
    const B = f.B;
    if (B.wait[k] > 0) return false;
    B.wait[k] = 2.5;
    f.found.add(COMBOS[k]);
    f.loud && say(f, 'combo', { name: COMBOS[k], n: k, x: B.x, y: B.y, v: dmg });
    if (dmg) chip(f, dmg, i);
    return true;
  }

  function hurtBoss(f, dmg, e, sx, sy, i, tick) {
    const B = f.B,
      P = f.P;
    if (f.over) return false;
    if (aloft(B)) return false; // up in the air
    let dx = sx - B.x,
      dy = sy - B.y;
    const d = hyp(dx, dy) || 1;
    dx /= d;
    dy /= d;
    if (B.sk && B.sk.n === GUARD && B.sk.ph === 1 && dx * B.ux + dy * B.uy > 0.25 && !e.crack) {
      chip(f, dmg * 0.12, i);
      f.loud && say(f, 'block', { x: B.x + dx, y: B.y + dy });
      return true;
    }
    if (B.crackT > 0) dmg *= 1 + 0.11 * B.crack;
    if (B.markT > 0 && B.markI !== i && dmg > 1.5) {
      const k = B.mark;
      B.markT = 0;
      if (combo(f, 5, 0, i)) dmg = dmg * (1 + 0.3 * k) + 3 * k;
    }
    if (B.ice > 0 && !tick && dmg > 5) {
      B.ice = B.stun = 0;
      if (combo(f, 3, 0, i)) dmg += 14;
    }
    const q = tick ? 0.4 : 1;
    if (e.push) {
      B.kx -= dx * e.push * 4;
      B.ky -= dy * e.push * 4;
    }
    if (e.pull) {
      const px = P.x - B.x,
        py = P.y - B.y,
        pd = hyp(px, py) || 1;
      B.kx += (px / pd) * e.pull * 4;
      B.ky += (py / pd) * e.pull * 4;
    }
    if (e.slow) {
      B.slow = Math.max(B.slow, 0.18 * e.slow);
      B.slowT = Math.max(B.slowT, 1.6);
    }
    if (e.stun) daze(f, 0.3 + 0.3 * e.stun);
    if (e.wet) {
      if (B.burnT > 0) {
        B.burnT = 0;
        if (combo(f, 2, 12, i)) B.blind = Math.max(B.blind, 1.3);
      }
      B.wet = Math.max(B.wet, 2 + e.wet * 1.5);
    }
    if (e.burn) {
      if (B.ice > 0) {
        B.ice = B.stun = 0;
        combo(f, 3, 14, i);
      }
      if (B.wet > 0) {
        B.wet = 0;
        if (combo(f, 2, 12, i)) B.blind = Math.max(B.blind, 1.3);
      } else {
        if (B.psn >= 1) {
          const n = B.psn;
          B.psn = 0;
          combo(f, 4, 4 + 5 * n, i);
        }
        B.burn = Math.max(B.burn, 1.9 * e.burn);
        B.burnT = 3;
        B.bi = i;
      }
    }
    if (e.poison) {
      if (B.burnT > 0 && B.wait[4] <= 0) combo(f, 4, 6 + 4 * e.poison * q, i);
      else {
        B.psn = Math.min(6, B.psn + e.poison * q * 0.75);
        B.psnT = 6;
        B.pi = i;
      }
    }
    if (e.freeze && B.imm <= 0) {
      if (B.wet > 0 && B.wait[1] <= 0) {
        B.wet = 0;
        combo(f, 1, 6, i);
        B.cold = 100;
      } else B.cold += e.freeze * 17 * q;
      if (B.cold >= 100) {
        B.cold = 0;
        daze(f, 1.5, true);
      }
    }
    if (e.shock) {
      if (B.wet > 0 && combo(f, 0, 8 + 5 * e.shock, i)) {
        B.wet = 0;
        daze(f, 0.5);
      }
      B.shock = Math.max(B.shock, e.shock);
      B.shockT = 3.2;
      B.si = i;
    }
    if (e.weak) {
      B.weak = Math.max(B.weak, e.weak);
      B.weakT = 4;
    }
    if (e.mark && B.markT <= 0) {
      B.mark = e.mark;
      B.markT = 5;
      B.markI = i;
    }
    if (e.confuse) B.dizzy = Math.max(B.dizzy, 0.8 + 0.7 * e.confuse);
    if (e.root) B.root = Math.max(B.root, 0.4 + 0.45 * e.root * (tick ? 0.6 : 1));
    if (e.crack) {
      B.crack = Math.max(B.crack, e.crack);
      B.crackT = 4;
    }
    if (e.forget) {
      const t = 4.5 + 1.8 * e.forget;
      if (B.cds[B.lastSk] < t) {
        B.cds[B.lastSk] = t;
        f.loud && say(f, 'forgot', { n: B.lastSk, x: B.x, y: B.y });
      }
    }
    if (e.blind) B.blind = Math.max(B.blind, 0.6 * e.blind);
    if (e.heal) {
      P.hp = Math.min(P.max, P.hp + 1.6 * e.heal * (tick ? 0.6 : 1));
      f.loud && say(f, 'heal', { v: 1.6 * e.heal });
    }
    f.loud && say(f, 'hit', { x: B.x + dx * 0.7, y: B.y + dy * 0.7, v: dmg, e, tick, i });
    chip(f, dmg, i);
    return true;
  }
  function hurtHero(f, dmg, n, sx, sy) {
    const P = f.P,
      B = f.B;
    if (f.over) return false;
    if (P.guard > 0) {
      const a = f.tool.acts[P.gi];
      f.loud && say(f, 'parry', { x: P.x + P.fx * 0.6, y: P.y + P.fy * 0.6 });
      P.inv = Math.max(P.inv, 0.25);
      P.sp = Math.min(1, P.sp + 0.08);
      if (a.dmg > 0 || Object.keys(a.eff).length) {
        const e = shoot(f, P.gi, a, P.gm, P.fx, P.fy, 15, 0.35, 10);
        e.homing = 2;
        e.back = true;
      }
      return true;
    }
    if (P.roll > 0 && f.t - P.jt > 0.7) {
      P.jt = f.t;
      P.sp = Math.min(1, P.sp + 0.12);
      f.loud && say(f, 'just', { x: P.x, y: P.y });
    }
    if (P.inv > 0 || P.roll > 0 || P.air > 0) {
      f.loud && say(f, 'evade', { x: P.x, y: P.y });
      return false;
    }
    const soft = P.brace > 0;
    if (soft) dmg *= 0.5;
    if (B.weakT > 0) dmg *= 1 - 0.13 * B.weak;
    P.hp -= dmg;
    P.inv = 0.55;
    P.angry = true;
    P.sp = Math.min(1, P.sp + dmg / 130);
    B.land[n]++;
    const dx = P.x - sx,
      dy = P.y - sy,
      d = hyp(dx, dy) || 1;
    const kick = soft ? 2.5 : 7;
    P.kx += (dx / d) * kick;
    P.ky += (dy / d) * kick;
    if (P.do && P.do.k !== 'dash' && !soft) P.do = null;
    f.loud && say(f, 'ouch', { x: P.x, y: P.y, v: dmg, n, soft });
    if (P.hp <= 0) {
      P.hp = 0;
      f.over = -1;
    }
    return true;
  }
  function endSkill(B) {
    const s = SK[B.sk.n],
      n = B.sk.n;
    B.cds[n] = s.cd;
    if (n > GUARD) B.cds[GUARD + 1] = B.cds[GUARD + 2] = s.cd;
    if (n <= ATK) {
      B.gcd = 0.8;
      B.lastSk = n;
      B.recent.push(n);
      if (B.recent.length > MEM) B.recent.shift();
    }
    B.sk = null;
  }

  // ---------------------------------------------------------------- how hard this use hits, by the tool's habit
  function boost(f, i, peek) {
    // peek: only for the glow on the button, so nothing random
    const q = f.tool.quirk;
    if (!q || i > 1) return 1;
    const P = f.P,
      B = f.B,
      hp = P.hp / P.max;
    switch (q) {
      case 'third':
        return P.uses[i] % 3 === 2 ? 2.3 : 0.85;
      case 'low':
        return 0.85 + 1.35 * (1 - hp);
      case 'full':
        return hp > 0.75 ? 1.6 : 0.85;
      case 'still':
        return P.still > 0.35 ? 1.7 : 0.9;
      case 'run':
        return P.run > 0.45 ? 1.55 : 0.85;
      case 'dodge':
        return P.since < 1.1 ? 2 : 0.85;
      case 'far':
        return 0.65 + clamp((hyp(P.x - B.x, P.y - B.y) - 2) / 6, 0, 1) * 1.15;
      case 'near':
        return hyp(P.x - B.x, P.y - B.y) < 2.7 ? 1.55 : 0.85;
      case 'back':
        return (P.x - B.x) * B.ux + (P.y - B.y) * B.uy < 0.2 ? 2 : 0.9;
      case 'grow':
        return Math.min(2.4, 0.7 + 0.09 * P.uses[i]);
      case 'tire':
        return Math.max(0.6, 1.9 - 0.4 * P.tired[i]);
      case 'late':
        return Math.min(2.3, 0.75 + f.t / 45);
      case 'rest':
        return f.t - P.last[i] > 3.6 ? 2.3 : 0.9;
      case 'anger':
        return P.angry ? 2.2 : 0.9;
      case 'pair':
        return P.prev >= 0 && P.prev !== i ? 1.7 : 0.8;
      case 'blood':
        return 1.6;
    }
    if (peek) return 1;
    if (q === 'moody') return [0.35, 0.8, 1.1, 1.6, 2.8][Math.floor(f.rand() * 5)];
    if (q === 'crit') return f.rand() < 0.16 ? 3.6 : 0.85;
    return 1;
  }
  function use(f, i) {
    // called when the wind-up ends
    const P = f.P,
      a = f.tool.acts[i],
      m = boost(f, i),
      q = f.tool.quirk;
    if (q === 'blood' && i < 2) P.hp = Math.max(1, P.hp - Math.min(4, 0.8 + a.cd * 1.1));
    if (q === 'anger' && i < 2) P.angry = false;
    if (q === 'echo' && i < 2) P.echo = { i, t: 0.5 };
    f.loud && m >= 1.3 && say(f, 'strong', { m, x: P.x, y: P.y });
    fire(f, i, a, m);
    P.uses[i]++;
    P.last[i] = f.t;
    P.prev = i;
    P.tired[i] = Math.min(4, P.tired[i] + 1);
  }

  // ---------------------------------------------------------------- things in the room
  function ent(f, k, i, a, m, x, y, vx, vy, r, life) {
    // every thing gets the same fields, which keeps training fast
    const e = {
      k,
      go: MOVE[k],
      i,
      a,
      m,
      x: +x,
      y: +y,
      vx: +vx,
      vy: +vy,
      r: +r,
      life: +life,
      homing: 0,
      back: false,
      ret: false,
      on: false,
      frail: false,
      broken: false,
      foe: false,
      set: false,
      sx: 0,
      sy: 0,
      tx: 0,
      ty: 0,
      w: 0,
      n: 0,
      id: ++f.id,
      age: 0,
      next: 0,
    };
    f.ents.push(e);
    return e;
  }
  function shoot(f, i, a, m, dx, dy, v = a.v, r = a.r, range = a.range, k = 'shot') {
    const P = f.P,
      e = ent(f, k, i, a, m, P.x + dx * 0.6, P.y + dy * 0.6, dx * v, dy * v, r, range / v);
    e.homing = a.homing;
    return e;
  }
  function steer(e, ux, uy, rate) {
    const v = hyp(e.vx, e.vy),
      a = Math.atan2(e.vy, e.vx);
    let g = Math.atan2(uy, ux) - a;
    g = Math.atan2(Math.sin(g), Math.cos(g));
    const n = a + clamp(g, -rate * DT, rate * DT);
    e.vx = Math.cos(n) * v;
    e.vy = Math.sin(n) * v;
  }
  function sweepOrbs(f, x, y, r) {
    for (const o of f.ents) if (o.k === 'orb' && hyp(o.x - x, o.y - y) < r + o.r) o.life = 0;
  }
  function smash(f, x, y, r, ux, uy) {
    for (const e of f.ents)
      if (e.frail) {
        const dx = e.x - x,
          dy = e.y - y,
          d = hyp(dx, dy);
        if (d < r + e.r && (ux === undefined || dx * ux + dy * uy > 0.35 * d)) e.broken = true;
      }
  } // the boss's blows break friends and machines
  function blast(f, e, x, y, r, m = e.m) {
    const B = f.B;
    f.loud && say(f, 'boom', { x, y, r, i: e.i, form: e.k });
    return hyp(B.x - x, B.y - y) < r + B.r * 0.7 && hurtBoss(f, e.a.dmg * m, e.a.eff, x, y, e.i);
  }
  const only = (f, k, max) => {
    let n = 0;
    for (let q = f.ents.length - 1; q >= 0; q--) if (f.ents[q].k === k && ++n > max) f.ents[q].life = 0;
  };

  // Each kind of thing: one tick. (dx, dy) points at the boss, d is how far. Returns false when it is used up.
  const MOVE = {
    orb(f, e) {
      const P = f.P;
      e.x += e.vx * DT;
      e.y += e.vy * DT;
      if (hyp(P.x - e.x, P.y - e.y) < e.r + P.r && hurtHero(f, SK[3].dmg, 3, e.x, e.y)) return false;
      return hyp(e.x, e.y) < R + 0.5;
    },
    ringB(f, e) {
      const P = f.P;
      e.r += e.w * DT;
      if (!e.on && Math.abs(hyp(P.x - e.x, P.y - e.y) - e.r) < 0.22 + P.r * 0.5) {
        e.on = true;
        hurtHero(f, SK[6].dmg, 6, e.x, e.y);
      }
      return e.r < SK[6].range;
    },
    stamp(f, e) {
      if (e.age < e.life - DT * 0.5) return true;
      f.loud && say(f, 'stamp', { x: e.x, y: e.y, r: e.r });
      smash(f, e.x, e.y, e.r);
      if (hyp(f.P.x - e.x, f.P.y - e.y) < e.r + f.P.r * 0.5) hurtHero(f, SK[7].dmg, 7, e.x, e.y);
      return false;
    },
    shot(f, e, dx, dy, d) {
      if (e.homing) steer(e, dx / d, dy / d, 1.5 * e.homing);
      e.x += e.vx * DT;
      e.y += e.vy * DT;
      if (d < e.r + f.B.r && e.age >= e.next && hurtBoss(f, e.a.dmg * e.m, e.a.eff, e.x, e.y, e.i)) {
        if (!e.on) return false;
        e.next = e.age + 0.45;
      }
      return true;
    },
    split(f, e, dx, dy, d) {
      if (e.homing) steer(e, dx / d, dy / d, 1.5 * e.homing);
      e.x += e.vx * DT;
      e.y += e.vy * DT;
      if (d > 2.6 && e.age < e.life - DT) return true;
      const a = e.a,
        n = a.n,
        b = Math.atan2(e.vy, e.vx);
      for (let k = 0; k < n; k++) {
        const an = b + ((k - (n - 1) / 2) * 1.9) / n + (f.rand() - 0.5) * 0.1,
          v = 9 + f.rand() * 2;
        ent(f, 'shot', e.i, a, e.m, e.x, e.y, Math.cos(an) * v, Math.sin(an) * v, Math.max(0.16, a.r * 0.62), 0.42).w = 1;
      }
      f.loud && say(f, 'burst', { x: e.x, y: e.y, i: e.i });
      return false;
    },
    bounce(f, e, dx, dy, d) {
      if (e.homing) steer(e, dx / d, dy / d, 0.7 * e.homing);
      e.x += e.vx * DT;
      e.y += e.vy * DT;
      const r = hyp(e.x, e.y),
        m = R - e.r;
      let hop = false;
      if (r > m) {
        const nx = e.x / r,
          ny = e.y / r,
          q = e.vx * nx + e.vy * ny;
        if (q > 0) {
          e.vx -= 2 * q * nx;
          e.vy -= 2 * q * ny;
          const c = Math.cos(0.35 * (f.rand() - 0.5)),
            s = Math.sin(0.35 * (f.rand() - 0.5)),
            vx = e.vx;
          e.vx = e.vx * c - e.vy * s;
          e.vy = vx * s + e.vy * c;
          hop = true;
        }
        e.x = nx * m;
        e.y = ny * m;
      }
      if (d < e.r + f.B.r && e.age >= e.next && hurtBoss(f, e.a.dmg * e.m, e.a.eff, e.x, e.y, e.i)) {
        e.next = e.age + 0.4;
        const nx = -dx / d,
          ny = -dy / d,
          q = e.vx * nx + e.vy * ny;
        if (q < 0) {
          e.vx -= 2 * q * nx;
          e.vy -= 2 * q * ny;
        }
        hop = true;
      }
      if (hop) {
        e.n++;
        if (e.n < 6) e.m *= 1.13;
        f.loud && say(f, 'hop', { x: e.x, y: e.y });
      }
      return true;
    },
    boomerang(f, e, dx, dy, d) {
      const P = f.P;
      if (e.age > e.life * 0.95 && !e.ret) {
        e.ret = true;
        e.life += 2.5;
      }
      if (e.ret) {
        const px = P.x - e.x,
          py = P.y - e.y,
          pd = hyp(px, py) || 1;
        e.vx = (px / pd) * e.a.v;
        e.vy = (py / pd) * e.a.v;
        if (pd < 0.6) return false;
      } else if (e.homing) steer(e, dx / d, dy / d, 1.5 * e.homing);
      e.x += e.vx * DT;
      e.y += e.vy * DT;
      if (e.age > e.next && d < e.r + f.B.r && hurtBoss(f, e.a.dmg * e.m, e.a.eff, e.x, e.y, e.i)) e.next = e.age + 0.5;
      return true;
    },
    lob(f, e) {
      const g = Math.min(1, e.age / e.life);
      e.x = e.sx + (e.tx - e.sx) * g;
      e.y = e.sy + (e.ty - e.sy) * g;
      if (e.age < e.life - DT * 0.5) return true;
      blast(f, e, e.tx, e.ty, e.a.blast);
      return false;
    },
    drop(f, e, dx, dy, d) {
      if (e.on && e.age < e.life * 0.6 && d > 0.05) {
        const v = Math.min(3.2, d / DT) * DT;
        e.x += (dx / d) * v;
        e.y += (dy / d) * v;
      }
      e.tx = e.x;
      e.ty = e.y;
      if (e.age < e.life - DT * 0.5) return true;
      blast(f, e, e.x, e.y, e.a.blast);
      return false;
    },
    cloud(f, e, dx, dy, d) {
      if (d > 0.1) {
        const v = Math.min(2.2, d / DT);
        e.vx = (dx / d) * v;
        e.vy = (dy / d) * v;
        e.x += e.vx * DT;
        e.y += e.vy * DT;
      }
      if (e.n < e.a.n && e.age >= (e.n * e.a.dur) / e.a.n) {
        e.n++;
        const an = f.rand() * 6.28,
          q = Math.sqrt(f.rand()) * 1.5;
        ent(f, 'drop', e.i, e.a, e.m, e.x + Math.cos(an) * q, e.y + Math.sin(an) * q, 0, 0, 0.25, e.a.fly).w = 1;
      }
      return true;
    },
    wave(f, e, dx, dy) {
      e.x += e.vx * DT;
      e.y += e.vy * DT;
      e.w += DT * 0.5;
      const al = dx * e.sx + dy * e.sy,
        ac = Math.abs(dx * -e.sy + dy * e.sx);
      if (
        !e.on &&
        Math.abs(al) < e.r + f.B.r * 0.6 &&
        ac < e.w + f.B.r * 0.6 &&
        hurtBoss(f, e.a.dmg * e.m, e.a.eff, e.x, e.y, e.i)
      )
        e.on = true;
      for (const o of f.ents)
        if (o.k === 'orb') {
          const ox = o.x - e.x,
            oy = o.y - e.y;
          if (Math.abs(ox * e.sx + oy * e.sy) < 0.6 && Math.abs(ox * -e.sy + oy * e.sx) < e.w) o.life = 0;
        }
      return hyp(e.x, e.y) < R + 1;
    },
    ripple(f, e, dx, dy, d) {
      if (e.age < e.next) return true;
      e.r += e.w * DT;
      if (!e.on && Math.abs(d - e.r) < f.B.r + 0.15 && hurtBoss(f, e.a.dmg * e.m, e.a.eff, e.x, e.y, e.i)) e.on = true;
      return e.r < e.a.range;
    },
    hook(f, e, dx, dy, d) {
      const P = f.P,
        B = f.B;
      e.x += e.vx * DT;
      e.y += e.vy * DT;
      if (e.on || d > e.r + B.r) return true;
      const px = P.x - B.x,
        py = P.y - B.y,
        pd = hyp(px, py) || 1,
        far = Math.max(0, pd - 1.9) * 4.7;
      if (!hurtBoss(f, e.a.dmg * e.m, e.a.eff, e.x, e.y, e.i)) return true;
      B.kx += (px / pd) * far;
      B.ky += (py / pd) * far;
      if (B.imm <= 1.2 && !f.over) {
        B.stun = Math.max(B.stun, 0.4);
        B.imm = Math.max(B.imm, 2);
        if (B.sk) endSkill(B);
      }
      f.loud && say(f, 'yank', { x: B.x, y: B.y });
      e.on = true;
      e.vx = (px / pd) * 14;
      e.vy = (py / pd) * 14;
      e.life = e.age + Math.max(0.05, (pd - 1) / 14);
      return true;
    },
    sticky(f, e, dx, dy, d) {
      const B = f.B;
      if (!e.on) {
        if (e.homing) steer(e, dx / d, dy / d, 1.5 * e.homing);
        e.x += e.vx * DT;
        e.y += e.vy * DT;
        if (d < e.r + B.r && !aloft(B)) {
          e.on = true;
          e.sx = -dx * 0.75;
          e.sy = -dy * 0.75;
          e.vx = e.vy = 0;
          e.life = e.age + e.a.life;
          f.loud && say(f, 'stick', { x: e.x, y: e.y });
        }
        return true;
      }
      e.x = B.x + e.sx;
      e.y = B.y + e.sy;
      if (e.age < e.life - DT * 0.5) return true;
      let n = 0;
      for (const o of f.ents) if (o.k === 'sticky' && o.on) n++;
      f.loud && say(f, 'boom', { x: e.x, y: e.y, r: 1.2, i: e.i, form: 'sticky' });
      hurtBoss(f, e.a.dmg * e.m * (1 + 0.12 * Math.min(5, n - 1)), e.a.eff, e.x, e.y, e.i);
      return false;
    },
    trap(f, e, dx, dy, d) {
      if (e.age > 0.4 && d < e.r + f.B.r * 0.75 && hurtBoss(f, e.a.dmg * e.m, e.a.eff, e.x, e.y, e.i)) {
        f.loud && say(f, 'boom', { x: e.x, y: e.y, r: e.r + 0.4, i: e.i, form: 'trap' });
        return false;
      }
      return true;
    },
    grow(f, e, dx, dy, d) {
      const g = (e.w = Math.min(1, e.age / e.life));
      if (e.age < e.life - DT * 0.5 && (g < 0.25 || d > e.r * (0.6 + g) + f.B.r * 0.7 || aloft(f.B))) return true;
      blast(f, e, e.x, e.y, e.a.blast * (0.45 + 0.55 * g), e.m * (0.3 + 1.3 * g));
      return false;
    },
    zone(f, e, dx, dy, d) {
      if (e.age > e.next) {
        e.next = e.age + 0.5;
        if (d < e.r + f.B.r * 0.5) hurtBoss(f, e.a.dmg * e.m, e.a.eff, e.x, e.y, e.i, true);
      }
      return true;
    },
    patch(f, e, dx, dy, d) {
      if (e.age > e.next && d < e.r + f.B.r * 0.55) {
        e.next = e.age + 0.5;
        if (hurtBoss(f, e.a.dmg * e.m, e.a.eff, e.x, e.y, e.i, true)) e.n++;
      }
      return e.n < 3;
    },
    wall(f, e, dx, dy, d) {
      const B = f.B,
        P = f.P,
        m = e.r + B.r;
      let alive = true;
      sweepOrbs(f, e.x, e.y, e.r);
      if (d < m && !aloft(B)) {
        if (B.sk && B.sk.n === 2 && B.sk.ph === 1) {
          endSkill(B);
          if (B.imm <= 0) {
            B.stun = 0.9;
            B.imm = 3;
          }
          f.loud && say(f, 'stun', { x: B.x, y: B.y });
          alive = false;
        }
        B.x = e.x + (dx / d) * m;
        B.y = e.y + (dy / d) * m;
        if (e.age > e.next) {
          e.next = e.age + 0.9;
          hurtBoss(f, e.a.dmg * e.m, e.a.eff, e.x, e.y, e.i);
        }
      }
      const pd = hyp(P.x - e.x, P.y - e.y) || 1;
      if (pd < e.r + P.r && !P.air) {
        P.x = e.x + ((P.x - e.x) / pd) * (e.r + P.r);
        P.y = e.y + ((P.y - e.y) / pd) * (e.r + P.r);
      }
      return alive;
    },
    turret(f, e, dx, dy, d) {
      if (e.broken) return false;
      e.sx = dx / d;
      e.sy = dy / d;
      if (e.age >= e.next + 0.35) {
        e.next = e.age - 0.35 + e.a.gap;
        const s = ent(f, 'shot', e.i, e.a, e.m, e.x + e.sx * 0.5, e.y + e.sy * 0.5, e.sx * e.a.v, e.sy * e.a.v, e.a.r, 1);
        s.w = 1;
        s.homing = e.homing;
        f.loud && say(f, 'pew', { x: e.x, y: e.y });
      }
      return true;
    },
    helper(f, e, dx, dy, d) {
      if (e.broken) return false;
      const gap = d - e.r - f.B.r;
      if (gap > 0.05) {
        e.vx = (dx / d) * e.a.v;
        e.vy = (dy / d) * e.a.v;
        e.x += e.vx * DT;
        e.y += e.vy * DT;
      }
      if (gap < 0.25 && e.age > e.next) {
        e.next = e.age + 0.9;
        hurtBoss(f, e.a.dmg * e.m, e.a.eff, e.x, e.y, e.i, true);
      }
      return true;
    },
    orbit(f, e) {
      const P = f.P,
        B = f.B,
        an = e.sx + e.age * e.a.v,
        q = Math.min(1, e.age * 4) * e.a.range,
        x = P.x + Math.cos(an) * q,
        y = P.y + Math.sin(an) * q;
      e.vx = (x - e.x) / DT;
      e.vy = (y - e.y) / DT;
      e.x = x;
      e.y = y;
      sweepOrbs(f, x, y, e.r);
      if (e.age >= e.next && hyp(B.x - x, B.y - y) < e.r + B.r + 0.1 && hurtBoss(f, e.a.dmg * e.m, e.a.eff, x, y, e.i, true))
        e.next = e.age + 0.55;
      return true;
    },
    tornado(f, e, dx, dy, d) {
      const an = Math.sin(e.age * 2.6 + e.id) * 0.9,
        c = Math.cos(an),
        s = Math.sin(an),
        v = d < 0.4 ? 0.3 : e.a.v;
      e.vx = ((dx / d) * c - (dy / d) * s) * v;
      e.vy = ((dx / d) * s + (dy / d) * c) * v;
      e.x += e.vx * DT;
      e.y += e.vy * DT;
      if (d < e.r + f.B.r) {
        if (!aloft(f.B)) {
          f.B.kx -= (dx / d) * 0.35;
          f.B.ky -= (dy / d) * 0.35;
        }
        if (e.age > e.next) {
          e.next = e.age + 0.4;
          hurtBoss(f, e.a.dmg * e.m, e.a.eff, e.x, e.y, e.i, true);
        }
      }
      return true;
    },
    roll(f, e, dx, dy, d) {
      const B = f.B,
        g = Math.min(1.5, 0.75 + e.age * 0.6);
      e.x += e.vx * g * DT;
      e.y += e.vy * g * DT;
      sweepOrbs(f, e.x, e.y, e.r);
      if (d < e.r + B.r && !aloft(B)) {
        const q = 1.5;
        B.kx += e.vx * 0.16 * q;
        B.ky += e.vy * 0.16 * q;
        if (e.age > e.next && hurtBoss(f, e.a.dmg * e.m * g, e.a.eff, e.x, e.y, e.i)) {
          e.next = e.age + 0.4;
          e.n++;
        }
      }
      return e.n < 3 && hyp(e.x, e.y) < R - e.r * 0.4;
    },
    decoy(f, e) {
      f.decoy = e;
      if (!e.broken) return true;
      f.decoy = null;
      blast(f, e, e.x, e.y, e.a.blast);
      return false;
    },
  };
  function stepEnts(f) {
    const B = f.B,
      L = f.ents;
    let w = 0;
    f.decoy = null;
    if (B.sk && B.sk.n === 2 && B.sk.ph === 1) smash(f, B.x, B.y, B.r + 0.3);
    for (let q = 0; q < L.length; q++) {
      const e = L[q];
      e.age += DT;
      const dx = B.x - e.x,
        dy = B.y - e.y,
        d = hyp(dx, dy) || 1;
      if ((e.age <= e.life + 1e-6 || e.k === 'boomerang') && e.life > 0 && e.go(f, e, dx, dy, d)) L[w++] = e;
      else f.loud && say(f, 'gone', { id: e.id, x: e.x, y: e.y, kind: e.k, i: e.i });
    }
    L.length = w;
  }

  // ---------------------------------------------------------------- what each form does when it is used. (fx, fy): towards the boss, d: how far
  const FIRE = {
    swing(f, i, a, m, fx, fy, d) {
      if (d < a.range + f.B.r) hurtBoss(f, a.dmg * m, a.eff, f.P.x, f.P.y, i);
    }, // the hero always faces the boss
    whip(f, i, a, m, fx, fy, d) {
      const q = (d - f.B.r) / a.range;
      if (q < 1) hurtBoss(f, a.dmg * m * (q > 0.55 ? 1.35 : q < 0.25 ? 0.55 : 0.9), a.eff, f.P.x, f.P.y, i);
    }, // the tip bites hardest
    spin(f, i, a, m) {
      f.P.do = { k: 'spin', i, a, m, t: 0, next: 0, n: 0 };
    },
    combo(f, i, a, m) {
      f.P.do = { k: 'combo', i, a, m, t: 0, next: 0, n: 0 };
    },
    beam(f, i, a, m) {
      f.P.do = { k: 'beam', i, a, m, t: 0, next: 0, n: 0 };
    },
    charge(f, i, a, m) {
      f.P.do = { k: 'charge', i, a, m, t: 0, next: 0, n: 0 };
    },
    shot(f, i, a, m, fx, fy) {
      fan(f, i, a, m, fx, fy, 'shot');
    },
    boomerang(f, i, a, m, fx, fy) {
      fan(f, i, a, m, fx, fy, 'boomerang');
    },
    sticky(f, i, a, m, fx, fy) {
      fan(f, i, a, m, fx, fy, 'sticky');
    },
    split(f, i, a, m, fx, fy) {
      shoot(f, i, a, m, fx, fy, a.v, a.r, a.range, 'split');
    },
    hook(f, i, a, m, fx, fy) {
      shoot(f, i, a, m, fx, fy, a.v, a.r, a.range, 'hook');
    },
    bounce(f, i, a, m, fx, fy) {
      for (let k = 0; k < a.count; k++) {
        const an = (k - (a.count - 1) / 2) * 0.4,
          c = Math.cos(an),
          s = Math.sin(an);
        shoot(f, i, a, m, fx * c - fy * s, fx * s + fy * c, a.v, a.r, a.range, 'bounce').life = a.life;
      }
      only(f, 'bounce', 6);
    },
    lob(f, i, a, m, fx, fy, d) {
      const P = f.P,
        q = Math.min(d, a.range);
      for (let k = 0; k < a.count; k++) {
        const an = f.rand() * 6.28,
          z = a.count > 1 ? 0.5 + f.rand() * 0.9 : 0,
          e = ent(f, 'lob', i, a, m, P.x, P.y, 0, 0, 0.3, a.fly + k * 0.12);
        e.sx = P.x;
        e.sy = P.y;
        e.tx = P.x + fx * q + Math.cos(an) * z;
        e.ty = P.y + fy * q + Math.sin(an) * z;
      }
    },
    drop(f, i, a, m, fx, fy, d) {
      const q = Math.min(d, a.range);
      ent(f, 'drop', i, a, m, f.P.x + fx * q, f.P.y + fy * q, 0, 0, 0.6, a.fly).on = true;
    },
    rain(f, i, a, m, fx, fy, d) {
      const q = Math.min(d, a.range);
      ent(f, 'cloud', i, a, m, f.P.x + fx * q, f.P.y + fy * q, 0, 0, 1, a.dur + 0.1);
      only(f, 'cloud', 2);
    },
    wave(f, i, a, m, fx, fy) {
      for (let k = 0; k < a.count; k++) {
        const an = (k - (a.count - 1) / 2) * 0.55,
          c = Math.cos(an),
          s = Math.sin(an),
          x = fx * c - fy * s,
          y = fx * s + fy * c,
          e = shoot(f, i, a, m, x, y, a.v, a.r, a.range, 'wave');
        e.sx = x;
        e.sy = y;
        e.w = a.wide;
      }
    },
    ripple(f, i, a, m) {
      for (let k = 0; k < (a.count || 1); k++) {
        const e = ent(f, 'ripple', i, a, m, f.P.x, f.P.y, 0, 0, 0.3, 4);
        e.w = a.v;
        e.next = k * 0.35;
      }
    },
    tether(f, i, a, m, fx, fy, d) {
      if (d < a.range + f.B.r) f.P.tie = { i, a, m, t: 0, next: 0 };
      else f.loud && say(f, 'miss', {});
    },
    trap(f, i, a, m) {
      for (let k = 0; k < a.count; k++) {
        const an = (k / a.count) * 6.28,
          z = a.count > 1 ? 1.1 : 0;
        ent(f, 'trap', i, a, m, f.P.x + Math.cos(an) * z, f.P.y + Math.sin(an) * z, 0, 0, a.r, a.life).set = true;
      }
      only(f, 'trap', 6);
    },
    grow(f, i, a, m, fx, fy) {
      for (let k = 0; k < a.count; k++) {
        const an = (k - (a.count - 1) / 2) * 1,
          c = Math.cos(an),
          s = Math.sin(an);
        ent(f, 'grow', i, a, m, f.P.x + (fx * c - fy * s) * 1.3, f.P.y + (fx * s + fy * c) * 1.3, 0, 0, a.r, a.life).set = true;
      }
      only(f, 'grow', 5);
    },
    zone(f, i, a, m, fx, fy, d) {
      const q = Math.min(d, a.range);
      ent(f, 'zone', i, a, m, f.P.x + fx * q, f.P.y + fy * q, 0, 0, a.r, a.life).set = true;
    },
    wall(f, i, a, m, fx, fy, d) {
      const q = clamp(d - 1.6, 0.9, 1.9);
      ent(f, 'wall', i, a, m, f.P.x + fx * q, f.P.y + fy * q, 0, 0, a.r, a.life).set = true;
      only(f, 'wall', 3);
    },
    trail(f, i, a, m) {
      f.P.trail = { i, a, m, t: 0, next: 0 };
    },
    turret(f, i, a, m, fx, fy) {
      for (let k = 0; k < a.count; k++) {
        const q = (k - (a.count - 1) / 2) * 1.6,
          e = ent(f, 'turret', i, a, m, f.P.x + fx * 0.8 - fy * q, f.P.y + fy * 0.8 + fx * q, 0, 0, 0.42, a.life);
        e.frail = e.set = true;
        e.homing = a.homing;
      }
      only(f, 'turret', 3);
    },
    helper(f, i, a, m, fx, fy) {
      for (let k = 0; k < a.count; k++) {
        const an = (k - (a.count - 1) / 2) * 0.8,
          c = Math.cos(an),
          s = Math.sin(an);
        ent(f, 'helper', i, a, m, f.P.x + (fx * c - fy * s) * 0.9, f.P.y + (fx * s + fy * c) * 0.9, 0, 0, a.r, a.life).frail =
          true;
      }
    },
    orbit(f, i, a, m) {
      for (const e of f.ents) if (e.k === 'orbit' && e.i === i) e.life = 0;
      for (let k = 0; k < a.count; k++) ent(f, 'orbit', i, a, m, f.P.x, f.P.y, 0, 0, a.r, a.life).sx = (k / a.count) * 6.283;
    },
    tornado(f, i, a, m, fx, fy) {
      ent(f, 'tornado', i, a, m, f.P.x + fx, f.P.y + fy, 0, 0, a.r, a.life);
      only(f, 'tornado', 2);
    },
    roll(f, i, a, m, fx, fy) {
      shoot(f, i, a, m, fx, fy, a.v, a.r, a.range * 1.6, 'roll');
    },
    dash(f, i, a, m, fx, fy) {
      const P = f.P;
      P.do = { k: 'dash', i, a, m, t: a.dur, x: fx, y: fy, hit: false, next: 0, n: 0 };
      P.inv = Math.max(P.inv, a.dur);
    },
    leap(f, i, a, m, fx, fy, d) {
      const P = f.P,
        q = clamp(d - 0.9, 0, a.range);
      P.do = { k: 'leap', i, a, m, t: 0, x: P.x, y: P.y, tx: P.x + fx * q, ty: P.y + fy * q, next: 0, n: 0 };
      P.air = a.dur;
    },
    warp(f, i, a, m) {
      const P = f.P,
        B = f.B;
      f.loud && say(f, 'warp', { x: P.x, y: P.y });
      P.x = B.x - B.ux * (B.r + 1);
      P.y = B.y - B.uy * (B.r + 1);
      const r = hyp(P.x, P.y),
        q = R - P.r;
      if (r > q) {
        P.x = B.x + B.uy * (B.r + 1);
        P.y = B.y - B.ux * (B.r + 1);
        if (hyp(P.x, P.y) > q) {
          P.x = B.x - B.uy * (B.r + 1);
          P.y = B.y + B.ux * (B.r + 1);
        }
      }
      P.inv = Math.max(P.inv, 0.35);
      P.do = { k: 'behind', i, a, m, t: 0, next: 0, n: 0 };
    },
    ride(f, i, a, m, fx, fy) {
      f.P.do = { k: 'ride', i, a, m, t: 0, an: Math.atan2(fy, fx), next: 0, n: 0 };
    },
    guard(f, i, a, m) {
      f.P.guard = a.dur;
      f.P.gi = i;
      f.P.gm = m;
    },
    decoy(f, i, a, m) {
      for (const e of f.ents) if (e.k === 'decoy' && e.i === i) e.life = 0;
      const e = ent(f, 'decoy', i, a, m, f.P.x, f.P.y, 0, 0, a.r, a.life);
      e.frail = e.set = true;
      f.decoy = e;
    },
    self(f, i, a, m) {
      const P = f.P;
      P.hp = Math.min(P.max, P.hp + a.gain * m);
      P.haste = a.dur;
      P.hs = a.haste;
      f.loud && say(f, 'heal', { v: a.gain * m });
    },
    mimic(f, i, a, m) {
      const s = AS[f.B.lastSk];
      f.loud && say(f, 'mimic', { n: f.B.lastSk });
      fire(f, i, Object.assign({}, a, s), m * (s.k || 1));
    },
  };
  FIRE.thrust = FIRE.pulse = FIRE.swing;
  function fan(f, i, a, m, fx, fy, k) {
    for (let q = 0; q < a.count; q++) {
      const an = (q - (a.count - 1) / 2) * 0.17,
        c = Math.cos(an),
        s = Math.sin(an);
      shoot(f, i, a, m, fx * c - fy * s, fx * s + fy * c, a.v, a.r, a.range, k);
    }
  }
  function fire(f, i, a, m) {
    const P = f.P,
      B = f.B,
      dx = B.x - P.x,
      dy = B.y - P.y,
      d = hyp(dx, dy) || 1;
    f.loud && say(f, 'fire', { i, form: a.form, x: P.x, y: P.y, fx: P.fx, fy: P.fy, a, m });
    FIRE[a.form](f, i, a, m, dx / d, dy / d, d);
  }

  // Moves that keep the smith busy. Each returns false when it is over.
  const DO = {
    beam(f, D, dx, dy, d) {
      const a = D.a,
        P = f.P;
      D.t += DT;
      if (D.t >= D.next) {
        D.next += a.dur / a.ticks;
        const da = Math.abs(dx * -P.fy + dy * P.fx);
        if (d < a.range + f.B.r && da < a.wide + f.B.r) hurtBoss(f, a.dmg * D.m, a.eff, P.x, P.y, D.i, true);
      }
      return D.t < a.dur;
    },
    spin(f, D, dx, dy, d) {
      const a = D.a,
        P = f.P;
      D.t += DT;
      sweepOrbs(f, P.x, P.y, a.range * 0.8);
      if (D.t >= D.next) {
        D.next += a.dur / a.ticks;
        f.loud && say(f, 'whirl', { x: P.x, y: P.y, r: a.range, i: D.i });
        if (d < a.range + f.B.r) hurtBoss(f, a.dmg * D.m, a.eff, P.x, P.y, D.i, true);
      }
      return D.t < a.dur;
    },
    combo(f, D, dx, dy, d) {
      const a = D.a,
        P = f.P;
      D.t += DT;
      if (D.t >= D.next) {
        D.next += a.gap;
        D.n++;
        const end = D.n >= a.n;
        f.loud && say(f, 'jab', { x: P.x, y: P.y, fx: P.fx, fy: P.fy, r: a.range, end, i: D.i, n: D.n });
        if (d < a.range + f.B.r) hurtBoss(f, a.dmg * D.m * (end ? 2 : 1), end || a.n < 4 ? a.eff : {}, P.x, P.y, D.i, !end);
        return !end;
      }
      return true;
    },
    charge(f, D) {
      const a = D.a,
        P = f.P,
        on = D.i === 2 ? D.t < 0.75 : D.t < 0.12 || ((D.i ? f.in.b : f.in.a) && D.t < 1.5);
      D.t += DT;
      if (on) return true;
      const g = Math.min(1, D.t / a.dur),
        e = shoot(f, D.i, a, D.m * (0.35 + 1.25 * g * g + 0.1 * g), P.fx, P.fy, a.v * (0.8 + 0.4 * g), a.r * (0.7 + 1.1 * g));
      e.on = g > 0.95;
      e.w = 2;
      if (D.i < 2) P.cd[D.i] = a.cd * (0.35 + 0.65 * g);
      f.loud && say(f, 'loose', { x: P.x, y: P.y, g });
      return false;
    },
    dash(f, D, dx, dy, d) {
      D.t -= DT;
      if (!D.hit && d < f.B.r + D.a.wide + 0.4) {
        D.hit = true;
        hurtBoss(f, D.a.dmg * D.m, D.a.eff, f.P.x, f.P.y, D.i);
      }
      return D.t > 0;
    },
    leap(f, D) {
      const P = f.P,
        B = f.B;
      D.t += DT;
      const g = Math.min(1, D.t / D.a.dur);
      P.x = D.x + (D.tx - D.x) * g;
      P.y = D.y + (D.ty - D.y) * g;
      if (g < 1) return true;
      P.air = 0;
      P.inv = Math.max(P.inv, 0.12);
      f.loud && say(f, 'boom', { x: P.x, y: P.y, r: D.a.blast, i: D.i, form: 'leap' });
      if (hyp(B.x - P.x, B.y - P.y) < D.a.blast + B.r * 0.7) hurtBoss(f, D.a.dmg * D.m, D.a.eff, P.x, P.y, D.i);
      return false;
    },
    behind(f, D, dx, dy, d) {
      D.t += DT;
      if (D.t < 0.13) return true;
      const a = D.a;
      f.loud && say(f, 'jab', { x: f.P.x, y: f.P.y, fx: f.P.fx, fy: f.P.fy, r: a.reach || 2, end: true, i: D.i, n: 1 });
      if (d < (a.reach || 2) + f.B.r) hurtBoss(f, a.dmg * D.m, a.eff, f.P.x, f.P.y, D.i);
      return false;
    },
    ride(f, D, dx, dy, d) {
      D.t += DT;
      sweepOrbs(f, f.P.x, f.P.y, 0.6);
      if (D.t >= D.next && d < f.B.r + f.P.r + D.a.wide) {
        D.next = D.t + 0.42;
        hurtBoss(f, D.a.dmg * D.m, D.a.eff, f.P.x, f.P.y, D.i);
      }
      return D.t < D.a.dur;
    },
  };
  const DRAG = { beam: 0.4, spin: 0.85, combo: 0.5, charge: 0.55, behind: 0 };

  function stepHero(f) {
    const P = f.P,
      B = f.B,
      I = f.in,
      T = f.tool;
    P.cd[0] = Math.max(0, P.cd[0] - DT);
    P.cd[1] = Math.max(0, P.cd[1] - DT);
    P.tired[0] = Math.max(0, P.tired[0] - DT * 0.45);
    P.tired[1] = Math.max(0, P.tired[1] - DT * 0.45);
    P.rollCd = Math.max(0, P.rollCd - DT);
    P.inv = Math.max(0, P.inv - DT);
    P.guard = Math.max(0, P.guard - DT);
    P.brace = Math.max(0, P.brace - DT);
    P.air = Math.max(0, P.air - DT);
    P.since += DT;
    if (P.haste > 0) P.haste -= DT;
    let dx = B.x - P.x,
      dy = B.y - P.y,
      d = hyp(dx, dy) || 1;
    P.fx = dx / d;
    P.fy = dy / d;
    let vx = 0,
      vy = 0;
    const m = hyp(I.mx, I.my),
      D = P.do;
    if (P.echo && (P.echo.t -= DT) <= 0) {
      const i = P.echo.i,
        a = T.acts[i];
      if (!P.do) {
        P.echo = null;
        f.loud && say(f, 'echo', { i });
        fire(f, i, a, 0.55);
      } else if (P.echo.t < -0.6) P.echo = null;
    }
    if (P.roll > 0) {
      P.roll -= DT;
      vx = P.rx * 11.5;
      vy = P.ry * 11.5;
      P.since = 0;
    } else if (D && D.k === 'dash') {
      vx = D.x * 14;
      vy = D.y * 14;
    } else if (D && D.k === 'leap') {
      /* moved by the leap itself */
    } else {
      if (D && D.k === 'ride') {
        if (m > 0.01) {
          let g = Math.atan2(I.my, I.mx) - D.an;
          g = Math.atan2(Math.sin(g), Math.cos(g));
          D.an += clamp(g, -5 * DT, 5 * DT);
        }
        vx = Math.cos(D.an) * D.a.v;
        vy = Math.sin(D.an) * D.a.v;
      } else {
        let v = T.speed * (P.haste > 0 ? 1 + P.hs : 1) * (P.trail ? 1.18 : 1);
        if (P.act) v *= 0.4;
        else if (D) v *= DRAG[D.k];
        if (P.guard > 0) v *= 0.45;
        if (m > 0.01) {
          vx = (I.mx / Math.max(1, m)) * v;
          vy = (I.my / Math.max(1, m)) * v;
        }
      }
      if (I.d && P.rollCd <= 0) {
        P.roll = 0.26;
        P.rollCd = 1.15;
        if (m > 0.01) {
          P.rx = I.mx / m;
          P.ry = I.my / m;
        } else {
          P.rx = -P.fx;
          P.ry = -P.fy;
        }
        P.act = null;
        P.do = null;
        P.guard = 0;
        P.brace = 0;
        f.loud && say(f, 'roll', { x: P.x, y: P.y });
      } else if (P.act) {
        P.act.t -= DT;
        if (P.act.t <= 0) {
          const i = P.act.i;
          P.act = null;
          use(f, i);
        }
      } else if (!D && P.guard <= 0) {
        const i = I.c && P.sp >= 1 ? 2 : I.a && P.cd[0] <= 0 ? 0 : I.b && T.acts[1] && P.cd[1] <= 0 ? 1 : -1;
        if (i >= 0) {
          const a = T.acts[i];
          P.act = { i, t: a.wind };
          if (CLOSE.has(a.form)) P.brace = a.wind + (a.dur || 0) + 0.4;
          if (i === 2) {
            P.sp = 0;
            P.inv = Math.max(P.inv, 0.4);
          } else P.cd[i] = T.acts[i].cd;
          f.used = i;
          f.loud && say(f, i === 2 ? 'special' : 'wind', { i, x: P.x, y: P.y });
        }
      }
    }
    if (m > 0.3 && !P.act) {
      P.run += DT;
      P.still = 0;
    } else {
      P.run = 0;
      P.still += DT;
    }
    P.vx = vx + P.kx;
    P.vy = vy + P.ky;
    P.x += P.vx * DT;
    P.y += P.vy * DT;
    P.kx *= 0.8;
    P.ky *= 0.8;
    dx = B.x - P.x;
    dy = B.y - P.y;
    d = hyp(dx, dy) || 1;
    if (P.do && !f.over && !DO[P.do.k](f, P.do, dx, dy, d)) P.do = null;
    if (P.tie) {
      const q = P.tie,
        a = q.a;
      q.t += DT;
      if (q.t >= a.dur || d > a.range * 1.35 + B.r) {
        P.tie = null;
        f.loud && say(f, 'snap', { x: (P.x + B.x) / 2, y: (P.y + B.y) / 2 });
      } else {
        if (!aloft(B)) {
          const s = Math.max(0, d - 3) * 0.5;
          B.kx -= (dx / d) * s;
          B.ky -= (dy / d) * s;
        }
        if (q.t >= q.next) {
          q.next += 0.3;
          hurtBoss(f, a.dmg * q.m, a.eff, P.x, P.y, q.i, true);
        }
      }
    }
    if (P.trail) {
      const q = P.trail;
      q.t += DT;
      if (q.t >= q.a.dur) P.trail = null;
      else if (q.t >= q.next) {
        q.next = q.t + 0.2;
        const e = ent(f, 'patch', q.i, q.a, q.m, P.x, P.y, 0, 0, q.a.r, q.a.life);
        e.next = 0.15;
        e.set = true;
      }
    }
    const r = hyp(P.x, P.y),
      e = R - P.r;
    if (r > e) {
      P.x *= e / r;
      P.y *= e / r;
      if (P.do && P.do.k === 'ride') P.do.an += 5 * DT * (P.x * Math.sin(P.do.an) - P.y * Math.cos(P.do.an) > 0 ? 1 : -1);
    }
    dx = P.x - B.x;
    dy = P.y - B.y;
    d = hyp(dx, dy) || 1;
    if (d < P.r + B.r && !aloft(B) && P.air <= 0) {
      P.x = B.x + (dx / d) * (P.r + B.r);
      P.y = B.y + (dy / d) * (P.r + B.r);
    }
  }

  // ---------------------------------------------------------------- the boss
  function stepBoss(f) {
    const B = f.B,
      P = f.P;
    for (let i = 1; i < NSK; i++) if (B.cds[i] > 0) B.cds[i] -= DT;
    for (let i = 0; i < 6; i++) if (B.wait[i] > 0) B.wait[i] -= DT;
    if (B.gcd > 0) B.gcd -= DT;
    if (B.imm > 0) B.imm -= DT;
    if (B.blind > 0) B.blind -= DT;
    if (B.wet > 0) B.wet -= DT;
    if (B.weakT > 0) B.weakT -= DT;
    else B.weak = 0;
    if (B.markT > 0) B.markT -= DT;
    if (B.crackT > 0) B.crackT -= DT;
    else B.crack = 0;
    if (B.dizzy > 0) B.dizzy -= DT;
    if (B.root > 0) B.root -= DT;
    if (B.cold > 0) B.cold -= 9 * DT;
    if (B.slowT > 0) {
      B.slowT -= DT;
      if (B.slowT <= 0) B.slow = 0;
    }
    if (B.burnT > 0) {
      B.burnT -= DT;
      chip(f, B.burn * DT, B.bi);
      if (B.burnT <= 0) B.burn = 0;
    }
    if (B.psn > 0) {
      chip(f, B.psn * 0.95 * DT, B.pi);
      B.psnT -= DT;
      if (B.psnT <= 0) B.psn = Math.max(0, B.psn - DT * 2);
    }
    if (B.shockT > 0) {
      B.shockT -= DT;
      B.jolt -= DT;
      if (B.jolt <= 0) {
        B.jolt = 0.8;
        chip(f, 1.7 * B.shock, B.si);
        f.loud && say(f, 'jolt', { x: B.x, y: B.y });
        if (B.sk && B.sk.ph === 0) B.sk.t -= 0.12;
      }
    }
    if (f.over) return;
    let vx = 0,
      vy = 0;
    const sp = 1 - B.slow,
      s = B.sk;
    if (B.stun > 0) {
      B.stun -= DT;
      if (B.ice > 0) B.ice -= DT;
    } else if (s) {
      const K = SK[s.n];
      s.t += DT * (s.ph === 0 ? sp : 1);
      if (s.ph === 0) {
        if ((s.n !== 2 && s.n !== 5) || s.t < K.wind * 0.6) face(B, B.tx - B.x, B.ty - B.y);
        if (s.t >= K.wind) {
          s.ph = 1;
          s.t = 0;
          begin(f, s);
        }
      } else if (s.ph === 1) {
        if (s.n === 2) {
          const v = K.v * sp * (B.root > 0 ? 0.3 : 1);
          vx = s.dx * v;
          vy = s.dy * v;
          if (!s.hit && hyp(P.x - B.x, P.y - B.y) < B.r + P.r + 0.15) {
            if (hurtHero(f, K.dmg, 2, B.x, B.y)) s.hit = true;
          }
          if (hyp(B.x, B.y) > R - B.r - 0.05 && s.t > 0.1) {
            s.ph = 2;
            s.t = 0;
            f.loud && say(f, 'thud', { x: B.x, y: B.y });
          }
        } else if (s.n === 4) {
          const g = Math.min(1, s.t / K.act);
          B.x = s.x0 + (s.tx - s.x0) * g;
          B.y = s.y0 + (s.ty - s.y0) * g;
        } else if (s.n === 7) {
          while (s.k < 3 && s.t >= s.k * 0.27) {
            s.k++;
            let x = B.tx,
              y = B.ty;
            const r = hyp(x, y),
              m = R - 0.6;
            if (r > m) {
              x *= m / r;
              y *= m / r;
            }
            ent(f, 'stamp', 0, null, 1, x, y, 0, 0, K.range, K.fall).foe = true;
          }
        } else if (s.n === GUARD) {
          face(B, B.tx - B.x, B.ty - B.y);
        } else if (s.n > GUARD && B.root <= 0) {
          vx = s.dx * K.v * sp;
          vy = s.dy * K.v * sp;
        }
        if (s.ph === 1 && s.t >= K.act) {
          if (s.n === 4) {
            f.loud && say(f, 'land', { x: B.x, y: B.y, r: K.range });
            smash(f, B.x, B.y, K.range);
            if (hyp(P.x - B.x, P.y - B.y) < K.range + P.r * 0.5) hurtHero(f, K.dmg, 4, B.x, B.y);
          }
          s.ph = 2;
          s.t = 0;
        }
      } else if (s.t >= K.rec) endSkill(B);
    } else {
      face(B, B.tx - B.x, B.ty - B.y);
      const v = B.root > 0 ? 0 : 4.1 * sp,
        m = B.move;
      if (m === 1) {
        vx = B.ux * v;
        vy = B.uy * v;
      } else if (m === 2) {
        vx = -B.ux * v * 0.85;
        vy = -B.uy * v * 0.85;
      } else if (m === 3) {
        vx = -B.uy * v;
        vy = B.ux * v;
      } else if (m === 4) {
        vx = B.uy * v;
        vy = -B.ux * v;
      }
      if (B.dizzy > 0) {
        const a = Math.sin(f.t * 3.1) * 2.4,
          c = Math.cos(a),
          q = Math.sin(a),
          x0 = vx;
        vx = vx * c - vy * q;
        vy = x0 * q + vy * c;
      }
    }
    B.vx = vx + B.kx;
    B.vy = vy + B.ky;
    B.x += B.vx * DT;
    B.y += B.vy * DT;
    B.kx *= 0.84;
    B.ky *= 0.84;
    const r = hyp(B.x, B.y),
      m = R - B.r;
    if (r > m) {
      B.x *= m / r;
      B.y *= m / r;
    }
  }
  function face(B, dx, dy) {
    const d = hyp(dx, dy);
    if (d > 0.05) {
      B.ux = dx / d;
      B.uy = dy / d;
      if (B.dizzy > 0) {
        const a = Math.sin(B.dizzy * 5) * 0.7,
          c = Math.cos(a),
          s = Math.sin(a),
          x = B.ux;
        B.ux = x * c - B.uy * s;
        B.uy = x * s + B.uy * c;
      }
    }
  }
  function begin(f, s) {
    const B = f.B,
      P = f.P,
      K = SK[s.n];
    if (s.n === 1) {
      f.loud && say(f, 'slam', { x: B.x, y: B.y, r: K.range });
      smash(f, B.x, B.y, K.range);
      if (hyp(P.x - B.x, P.y - B.y) < K.range + P.r * 0.5) hurtHero(f, K.dmg, 1, B.x, B.y);
    } else if (s.n === 2) {
      s.dx = B.ux;
      s.dy = B.uy;
      f.loud && say(f, 'rush', {});
    } else if (s.n === 3) {
      const a = Math.atan2(B.uy, B.ux);
      for (let i = -1; i < 2; i++)
        ent(
          f,
          'orb',
          0,
          null,
          1,
          B.x + Math.cos(a + i * 0.3) * 1.1,
          B.y + Math.sin(a + i * 0.3) * 1.1,
          Math.cos(a + i * 0.3) * K.v,
          Math.sin(a + i * 0.3) * K.v,
          0.3,
          2.4,
        ).foe = true;
      f.loud && say(f, 'spit', { x: B.x, y: B.y });
    } else if (s.n === 4) {
      s.x0 = B.x;
      s.y0 = B.y;
      s.tx = B.tx;
      s.ty = B.ty;
      if (B.root > 0) {
        s.tx = B.x + (s.tx - B.x) * 0.3;
        s.ty = B.y + (s.ty - B.y) * 0.3;
      }
      const r = hyp(s.tx, s.ty),
        m = R - B.r;
      if (r > m) {
        s.tx *= m / r;
        s.ty *= m / r;
      }
      f.loud && say(f, 'leap', { x: s.tx, y: s.ty, r: K.range, T: K.act });
    } else if (s.n === 5) {
      f.loud && say(f, 'sweep', { x: B.x, y: B.y, ux: B.ux, uy: B.uy, r: K.range });
      smash(f, B.x, B.y, K.range, B.ux, B.uy);
      const dx = P.x - B.x,
        dy = P.y - B.y,
        d = hyp(dx, dy) || 1;
      if (d < K.range + P.r * 0.5 && (dx * B.ux + dy * B.uy) / d > Math.cos(K.arc)) hurtHero(f, K.dmg, 5, B.x, B.y);
    } else if (s.n === 6) {
      const e = ent(f, 'ringB', 0, null, 1, B.x, B.y, 0, 0, 0.9, 3);
      e.w = K.v;
      e.foe = true;
      f.loud && say(f, 'gong', { x: B.x, y: B.y });
    } else if (s.n === 7) s.k = 0;
    else if (s.n === GUARD) f.loud && say(f, 'shield', {});
    else {
      const q = s.n === GUARD + 1 ? 1 : -1;
      s.dx = -B.uy * q;
      s.dy = B.ux * q;
      f.loud && say(f, 'step', { x: B.x, y: B.y });
    }
  }

  // Remembers where the hero was, so the boss reacts 0.2 s late like a person, and can be fooled or blinded.
  function remember(f) {
    const P = f.P,
      h = f.past,
      o = (f.n % (DELAY + 1)) * PAST;
    h[o] = P.x;
    h[o + 1] = P.y;
    h[o + 2] = P.vx;
    h[o + 3] = P.vy;
    h[o + 4] = P.act ? 1 : P.do ? 0.7 : 0;
    h[o + 5] = P.guard > 0 || P.air > 0 ? 1 : 0;
    h[o + 6] = P.cd[0];
    h[o + 7] = f.tool.acts[1] ? P.cd[1] : 9;
    P.ax += ((P.roll > 0 ? P.ax : P.vx - P.kx) - P.ax) * 0.12;
    P.ay += ((P.roll > 0 ? P.ay : P.vy - P.ky) - P.ay) * 0.12;
    h[o + 8] = P.rollCd;
    h[o + 9] = P.ax;
    h[o + 10] = P.ay;
    const B = f.B;
    if (B.blind > 0) return;
    let L = f.decoy;
    if (!L)
      for (const e of f.ents)
        if (e.a && e.a.eff.lure && e.age > 0.2 && e.age < 0.4 + e.a.eff.lure * 0.9) {
          L = e;
          break;
        }
    if (L) {
      B.tx = L.x;
      B.ty = L.y;
    } else {
      const q = f.n >= DELAY ? ((f.n + 1) % (DELAY + 1)) * PAST : 0;
      const a = B.sk && (B.sk.ph === 0 || B.sk.n === 7) ? B.lead * AHEAD[B.sk.n] : 0;
      B.tx = h[q] + h[q + 9] * a;
      B.ty = h[q + 1] + h[q + 10] * a;
    }
  }

  function step(f, hero, boss) {
    if (f.over) return;
    if (f.n % THINK === 0) {
      if (hero) hero(f);
      if (!f.B.sk && f.B.stun <= 0) {
        const o = boss(f);
        f.B.move = o.move;
        if (o.skill) {
          f.B.sk = { n: o.skill, ph: 0, t: 0, id: ++f.id, k: 0, dx: 0, dy: 0, x0: 0, y0: 0, tx: 0, ty: 0, hit: false };
          f.B.lead = o.lead;
          f.B.uses[o.skill]++;
          f.loud && say(f, 'tell', { n: o.skill, wind: SK[o.skill].wind });
        }
      }
    }
    stepHero(f);
    if (!f.over) stepBoss(f);
    if (!f.over) stepEnts(f);
    remember(f);
    f.n++;
    f.t = f.n * DT;
    f.dist += hyp(f.P.x - f.B.x, f.P.y - f.B.y);
    if (f.t >= LIMIT && !f.over) f.over = f.B.hp / f.B.max < f.P.hp / f.P.max ? 1 : -1;
  }

  // ---------------------------------------------------------------- the boss's brain: one small network
  const NI = 38,
    NH = 16,
    NM = 5,
    NS = NSK,
    NO = NM + NS + 1,
    GENES = (NI + 1) * NH + (NH + 1) * NO,
    x = new Float64Array(NI),
    hid = new Float64Array(NH),
    out = new Float64Array(NO);
  function look(f) {
    const B = f.B,
      P = f.P,
      h = f.past,
      q = f.n >= DELAY + 1 ? (f.n % (DELAY + 1)) * PAST : 0,
      ux = B.ux,
      uy = B.uy,
      tx = -uy,
      ty = ux;
    let dx = B.tx - B.x,
      dy = B.ty - B.y,
      d = hyp(dx, dy) || 1;
    dx /= d;
    dy /= d;
    x[0] = d / 6 - 1;
    x[1] = Math.exp(-((d - 2.2) ** 2) / 1.5);
    x[2] = Math.exp(-((d - 5) ** 2) / 3);
    x[3] = (h[q + 2] * ux + h[q + 3] * uy) / 6;
    x[4] = (h[q + 2] * tx + h[q + 3] * ty) / 6;
    x[5] = h[q + 4];
    x[6] = h[q + 5];
    x[7] = Math.min(1, h[q + 6] / 1.5);
    x[8] = Math.min(1, h[q + 7] / 1.5);
    let T = null,
      near = 1e9;
    for (const e of f.ents) {
      if (e.foe || e.age < 0.2 || e.k === 'orbit' || e.k === 'ripple' || (e.k === 'sticky' && e.on)) continue;
      const g = hyp(e.x - B.x, e.y - B.y) - e.r;
      if (g < near) {
        near = g;
        T = e;
      }
    }
    if (T) {
      const ex = (T.k === 'lob' ? T.tx : T.x) - B.x,
        ey = (T.k === 'lob' ? T.ty : T.y) - B.y;
      x[9] = 1;
      x[10] = clamp((ex * ux + ey * uy) / 5, -1, 1);
      x[11] = clamp((ex * tx + ey * ty) / 3, -1, 1);
      x[12] = Math.exp(-Math.max(0, near) / 2.5);
      x[13] = clamp(-(T.vx * ex + T.vy * ey) / ((hyp(ex, ey) || 1) * 10), -1, 1);
      x[14] = T.set ? 1 : 0;
      x[31] = T.frail ? 1 : 0;
    } else x[9] = x[10] = x[11] = x[12] = x[13] = x[14] = x[31] = 0;
    x[15] = -(B.x * ux + B.y * uy) / R;
    x[16] = -(B.x * tx + B.y * ty) / R;
    x[17] = hyp(B.x, B.y) / R;
    x[18] = B.hp / B.max;
    x[19] = P.hp / P.max;
    for (let i = 1; i < NSK - 1; i++) x[19 + i] = B.recent.includes(i) ? 1 : clamp(B.cds[i], 0, 1);
    x[29] = clamp(B.gcd * 3, 0, 1);
    x[30] = B.slow + (B.root > 0 ? 0.5 : 0);
    x[32] = hyp(B.tx, B.ty) / R;
    x[33] = Math.min(1, h[q + 8]);
    x[34] = (h[q + 9] * tx + h[q + 10] * ty) / 5;
    x[35] = P.sp >= 1 ? 1 : 0;
    x[36] = P.tie || (P.do && (P.do.k === 'spin' || P.do.k === 'ride')) ? 1 : 0;
    x[37] = B.burnT > 0 || B.psn > 1 || B.shockT > 0 ? 1 : 0;
    return x;
  }
  // heat: how often it picks its second choice.
  const HEAT = 1,
    LUCK = (() => {
      const r = rng(11);
      return Float64Array.from({ length: 4096 }, () => -Math.log(-Math.log(r() + 1e-9) + 1e-9));
    })();
  function brain(g, heat = HEAT, ahead = true) {
    return f => {
      look(f);
      let k = 0;
      for (let j = 0; j < NH; j++) {
        let s = g[k++];
        for (let i = 0; i < NI; i++) s += g[k++] * x[i];
        hid[j] = s > 4 ? 1 : s < -4 ? -1 : Math.tanh(s);
      }
      for (let j = 0; j < NO; j++) {
        let s = g[k++];
        for (let i = 0; i < NH; i++) s += g[k++] * hid[i];
        out[j] = s;
      }
      const B = f.B;
      let u = Math.floor(f.rand() * 4096),
        m = 0,
        bm = -1e9;
      for (let i = 0; i < NM; i++) {
        const v = out[i] + LUCK[u++ & 4095] * heat;
        if (v > bm) {
          bm = v;
          m = i;
        }
      }
      let s = 0,
        bs = -1e9;
      for (let i = 0; i < NS; i++) {
        if (i && (B.cds[i] > 0 || (i <= ATK && (B.gcd > 0 || B.recent.includes(i))))) continue;
        const v = out[NM + i] + LUCK[u++ & 4095] * heat;
        if (v > bs) {
          bs = v;
          s = i;
        }
      }
      return { move: m, skill: s, lead: ahead ? clamp(out[NO - 1], -0.3, 1.3) : 0 };
    };
  }

  // ---------------------------------------------------------------- the hero as numbers: what they saw, and what they pressed
  // Moves are written relative to the boss: 0 stay, 1 toward, then every 45 degrees round to 8. Then four buttons: a, b, special, dodge.
  const PF = 64,
    PO = 13,
    see = new Float64Array(PF);
  function dir(f, m) {
    if (!m) {
      f.in.mx = f.in.my = 0;
    } else {
      const a = ((m - 1) * Math.PI) / 4,
        c = Math.cos(a),
        s = Math.sin(a),
        P = f.P;
      f.in.mx = P.fx * c - P.fy * s;
      f.in.my = P.fx * s + P.fy * c;
    }
    f.in.m = m;
  }
  function dirOf(f, mx, my) {
    if (hyp(mx, my) < 0.3) return 0;
    const P = f.P,
      a = Math.atan2(P.fx * my - P.fy * mx, P.fx * mx + P.fy * my);
    return ((Math.round(a / (Math.PI / 4)) + 8) % 8) + 1;
  }
  function heroSees(f, prev) {
    const P = f.P,
      B = f.B,
      d = hyp(B.x - P.x, B.y - P.y),
      s = B.sk,
      T = f.tool.acts,
      roll = P.rollCd <= 0 ? 1 : 0;
    see.fill(0);
    see[0] = 1;
    see[1] = Math.exp(-((d - 1.7) ** 2) / 1.6);
    see[2] = Math.exp(-((d - 3) ** 2) / 1.6);
    see[3] = Math.exp(-((d - 4.5) ** 2) / 1.6);
    see[4] = Math.exp(-((d - 6.5) ** 2) / 1.6);
    see[5] = Math.exp(-((d - 9) ** 2) / 1.6);
    if (s) {
      const K = SK[s.n];
      if (s.ph === 0) {
        if (s.n <= ATK) see[5 + s.n] = 1;
        if (s.t > K.wind * 0.55) see[17] = 1;
        if (s.n === 1 && d < 3.4) {
          see[18] = 1;
          see[45] = s.t > 0.3 ? roll : 0;
          see[46] = s.t > 0.15 ? 1 : 0;
        }
        if (s.n === 2) see[47] = s.t > 0.45 ? roll : 0;
        if (s.n === 5 && d < SK[5].range + 0.4 && (P.x - B.x) * B.ux + (P.y - B.y) * B.uy > 0.3 * d) {
          see[19] = 1;
          see[59] = s.t > SK[5].wind - 0.1 ? roll : 0;
        }
      } else if (s.ph === 2) see[13] = 1;
      else if (s.n === 2) {
        see[15] = 1;
        see[47] = d < 3.6 ? roll : 0;
      } else if (s.n === 4) {
        see[16] = 1;
        const g = hyp(P.x - s.tx, P.y - s.ty) < 2.8;
        see[48] = g ? 1 : 0;
        see[49] = g && s.t > 0.4 ? roll : 0;
        if (s.t > 0.4) see[17] = 1;
      }
      if (s.n === GUARD) see[14] = 1;
    }
    const r0 = P.cd[0] <= 0,
      r1 = !!T[1] && P.cd[1] <= 0,
      sp = P.sp >= 1;
    see[20] = r0 && d < T[0].range + B.r ? 1 : 0;
    see[21] = r1 ? 1 : 0;
    see[22] = r1 && d < T[1].range + B.r ? 1 : 0;
    see[23] = roll;
    see[24] = sp ? 1 : 0;
    see[25] = sp && d < T[2].range + B.r ? 1 : 0;
    let near = 1e9,
      side = 0,
      st = 1e9,
      sx = 0,
      sy = 0,
      sl = 0,
      rg = 1e9;
    for (const e of f.ents)
      if (e.foe) {
        const ex = e.x - P.x,
          ey = e.y - P.y,
          g = hyp(ex, ey);
        if (e.k === 'orb') {
          if (g < near) {
            near = g;
            side = clamp((ex * -P.fy + ey * P.fx) / 2, -1, 1);
          }
        } else if (e.k === 'stamp') {
          if (g < st) {
            st = g;
            sx = (ex * P.fx + ey * P.fy) / (g || 1);
            sy = (ex * -P.fy + ey * P.fx) / (g || 1);
            sl = e.life - e.age;
          }
        } else if (g - e.r > -0.3 && g - e.r < rg) rg = g - e.r;
      }
    if (near < 1e9) {
      see[26] = Math.exp(-near / 2);
      see[27] = side;
      see[28] = 1;
      if (near < 1.5) see[50] = roll;
      if (near < 4) {
        see[51] = side;
        see[52] = 1;
      }
    }
    if (rg < 1e9) {
      see[53] = rg < 1.1 ? roll : 0;
      see[54] = 1;
    }
    if (st < 1.7) {
      see[55] = 1;
      see[56] = sl < 0.3 ? roll : 0;
      see[57] = sx;
      see[58] = sy;
    }
    see[29] = -(P.x * P.fx + P.y * P.fy) / R;
    see[30] = -(P.x * -P.fy + P.y * P.fx) / R;
    see[31] = hyp(P.x, P.y) > R * 0.78 ? 1 : 0;
    see[32 + prev] = 1;
    see[41] = P.hp / P.max;
    see[42] = B.hp / B.max;
    see[43] = B.stun > 0 ? 1 : 0;
    see[44] = r0 ? 1 : 0;
    see[60] = P.do && P.do.k === 'charge' ? 1 : 0;
    see[61] = see[60] && P.do.t > 1 ? 1 : 0;
    see[62] = f.tool.quirk && r0 && boost(f, 0, true) > 1.25 ? 1 : 0;
    see[63] = P.do && P.do.k === 'ride' ? 1 : 0;
    return see;
  }
  // A copy of a player, fitted to a recording. W: PO rows of PF weights.
  function fit(rows, start, rounds = 40, rate = 0.12) {
    const W = Float64Array.from(start || { length: PF * PO }, v => v || 0),
      base = Float64Array.from(W),
      N = rows.length,
      r = rng(5),
      p = new Float64Array(9),
      keep = 0.0006,
      KEY = ['a', 'b', 'c', 'd'];
    for (let k = 0; k < rounds; k++) {
      const lr = rate / (1 + k * 0.12);
      for (let q = 0; q < N; q++) {
        const row = rows[Math.floor(r() * N)],
          s = row.s,
          m = row.m;
        let mx = -1e9,
          z = 0;
        for (let j = 0; j < 9; j++) {
          let v = 0;
          for (let i = 0; i < PF; i++) v += W[j * PF + i] * s[i];
          p[j] = v;
          if (v > mx) mx = v;
        }
        for (let j = 0; j < 9; j++) z += p[j] = Math.exp(p[j] - mx);
        for (let j = 0; j < 9; j++) {
          const g = (j === m ? 1 : 0) - p[j] / z;
          for (let i = 0; i < PF; i++) if (s[i]) W[j * PF + i] += lr * g * s[i];
        }
        for (let j = 9; j < PO; j++) {
          let v = 0;
          for (let i = 0; i < PF; i++) v += W[j * PF + i] * s[i];
          const g = row[KEY[j - 9]] - 1 / (1 + Math.exp(-v));
          for (let i = 0; i < PF; i++) if (s[i]) W[j * PF + i] += lr * g * s[i];
        }
      }
      for (let i = 0; i < W.length; i++) W[i] += (base[i] - W[i]) * keep * N * lr;
    }
    return W;
  }
  function copy(W, sure = 1.8) {
    // sure: how firmly it sticks to its likeliest move
    let prev = 0;
    const p = new Float64Array(9),
      on = new Int32Array(PF);
    return f => {
      const s = heroSees(f, prev);
      let n = 0;
      for (let i = 0; i < PF; i++) if (s[i] !== 0) on[n++] = i;
      const sum = j => {
          let v = 0;
          const o = j * PF;
          for (let q = 0; q < n; q++) v += W[o + on[q]] * s[on[q]];
          return v;
        },
        yes = j => f.rand() < 1 / (1 + Math.exp(-sum(j)));
      let mx = -1e9,
        z = 0;
      for (let j = 0; j < 9; j++) {
        p[j] = sum(j) * sure;
        if (p[j] > mx) mx = p[j];
      }
      for (let j = 0; j < 9; j++) z += p[j] = Math.exp(p[j] - mx);
      let u = f.rand() * z,
        m = 0;
      while (m < 8 && (u -= p[m]) > 0) m++;
      f.in.a = yes(9);
      f.in.b = yes(10);
      f.in.c = yes(11);
      f.in.d = yes(12);
      prev = m;
      dir(f, m);
    };
  }

  // ---------------------------------------------------------------- hand-written players, for the boss's first lessons and for trial fights
  function style(r) {
    return {
      near: 0.55 + r() * 0.65,
      side: r() < 0.5 ? -1 : 1,
      flip: r() * 0.05,
      dodge: 0.25 + r() * 0.65,
      lag: 0.16 + r() * 0.16,
      greed: 0.25 + r() * 0.75,
      sub: 0.1 + r() * 0.8,
      spin: 0.2 + r() * 0.8,
    };
  }
  const PLAIN = { near: 0.8, side: 1, flip: 0.02, dodge: 0.62, lag: 0.2, greed: 0.6, sub: 0.5, spin: 0.6 };
  function actor(p) {
    let side = p.side,
      seen = 0,
      will = false;
    const pick = (x, y) => (hyp(x, y) < 0.25 ? 0 : ((Math.round(Math.atan2(y, x) / (Math.PI / 4)) + 8) % 8) + 1);
    return f => {
      const P = f.P,
        B = f.B,
        I = f.in,
        A = f.tool.acts,
        r = f.rand,
        d = hyp(B.x - P.x, B.y - P.y),
        s = B.sk,
        a0 = A[0],
        D = P.do;
      I.a = I.b = I.c = I.d = false;
      if (r() < p.flip) side = -side;
      const lead = a0.form === 'self' || a0.form === 'guard' ? A[1] || a0 : a0,
        want = clamp(lead.want * (lead.far ? p.near + 0.2 : 1), 1.5, 7.5);
      let u = clamp((d - want) * 0.9, -1, 1),
        t = side * p.spin;
      const cx = -(P.x * P.fx + P.y * P.fy) / R,
        ct = -(P.x * -P.fy + P.y * P.fx) / R;
      if (hyp(P.x, P.y) > R * 0.72) {
        u += cx * 1.6;
        t += ct * 1.8;
      }
      if (!lead.far && lead.form !== 'trap' && lead.form !== 'grow' && lead.form !== 'orbit' && P.cd[0] > 0.5) u -= 0.9 * p.dodge; // step out while the tool recovers
      if (D) {
        if (D.k === 'ride') {
          u = 1.2;
          t *= 0.4;
        } else if (D.k === 'spin') {
          u = 1;
          t *= 0.3;
        } else if (D.k === 'charge') {
          const key = D.i ? 'b' : 'a';
          I[key] = D.t < 1 && !(s && s.n && s.n <= ATK && s.ph < 2 && d < 4 && D.t > 0.4);
        }
      }
      if (P.act && A[P.act.i].form === 'charge') I[P.act.i ? 'b' : 'a'] = true;
      if (s && s.n && s.n <= ATK) {
        const late = (s.ph === 0 ? s.t : 9) > p.lag;
        if (s.id !== seen && late) {
          seen = s.id;
          will = r() < p.dodge;
        }
        if (will && s.id === seen) {
          if (s.n === 1 && s.ph === 0 && d < 3.2) {
            u = -1.5;
            t *= 0.3;
            if (s.t > 0.33) I.d = true;
          } else if (s.n === 2 && s.ph < 2) {
            t = side * 2;
            u = 0;
            if ((s.ph === 0 && s.t > 0.5) || (s.ph === 1 && d < 3.5)) I.d = true;
          } else if (s.n === 4 && s.ph === 1 && hyp(P.x - s.tx, P.y - s.ty) < 2.8) {
            u = -1.5;
            if (s.t > 0.45) I.d = true;
          } else if (s.n === 5 && s.ph === 0 && d < SK[5].range + 0.3) {
            if (d < 2.4) {
              t = side * 2;
              u = 0.3;
            } else u = -1.6;
            if (s.t > SK[5].wind - 0.08) I.d = true;
          }
        }
      }
      let near = 1e9,
        O = null,
        S = null,
        st = 1.75;
      for (const e of f.ents)
        if (e.foe) {
          const g = hyp(e.x - P.x, e.y - P.y);
          if (e.k === 'orb') {
            if (g < near) {
              near = g;
              O = e;
            }
          } else if (e.k === 'stamp') {
            if (g < st) {
              st = g;
              S = e;
            }
          } else if (g - e.r < 1.05 && g - e.r > -0.2 && r() < p.dodge) {
            I.d = true;
            u = 1.5;
            t *= 0.4;
          }
        }
      if (O && near < 4 && r() < p.dodge + 0.25) {
        const e = (O.x - P.x) * -P.fy + (O.y - P.y) * P.fx;
        t = e > 0 ? -1.6 : 1.6;
        if (near < 1.3 && r() < 0.4) I.d = true;
      }
      if (S && r() < p.dodge + 0.3) {
        const ex = S.x - P.x,
          ey = S.y - P.y,
          al = ex * P.fx + ey * P.fy,
          ac = ex * -P.fy + ey * P.fx;
        u = al > 0 ? -1.4 : 1.2;
        t = Math.abs(ac) < 0.15 ? side * 1.4 : ac > 0 ? -1.6 : 1.6;
        if (S.life - S.age < 0.25 && r() < p.dodge * 0.5) I.d = true;
      }
      const risk = !!s && s.n && s.n <= ATK && s.ph < 2,
        ok = a =>
          a.form === 'guard'
            ? risk && d < 5
            : a.form === 'self'
              ? P.hp < P.max * 0.8 || r() < 0.1
              : a.form === 'leap' || a.form === 'warp'
                ? d < a.use && (risk || r() < 0.35)
                : a.form === 'whip'
                  ? d < a.use && (d > a.range * 0.5 + B.r || r() < 0.25)
                  : d < a.use;
      if (P.sp >= 1 && ok(A[2]) && r() < 0.35) I.c = true;
      if (!D) {
        if (P.cd[0] <= 0 && ok(a0) && r() < p.greed) I.a = true;
        if (A[1] && P.cd[1] <= 0 && ok(A[1]) && r() < p.sub) I.b = true;
      }
      dir(f, pick(u, t));
    };
  }

  // Runs one whole fight. keep(f): called ten times a second, for recordings and pictures.
  // hp: how many times the usual strength the hero has.
  function play(tool, seed, hero, boss, keep, cap = 60, hp = 1) {
    const f = fight(tool, seed, { hero: hp });
    while (!f.over && f.t < cap) {
      if (keep && f.n % THINK === 0) keep(f);
      step(f, hero, boss);
    }
    return f;
  }
  // What the boss is trying to raise: hurt the hero, stay alive, finish early.
  const score = f =>
    (f.P.max - f.P.hp) / f.P.max - (0.75 * (f.B.max - f.B.hp)) / f.B.max + (f.over < 0 ? 0.5 : f.over > 0 ? -0.35 : 0);

  // Tools for the first lessons: random numbers, no words needed.
  const MAIN = FORMS.filter(k => !['guard', 'self', 'decoy', 'wall', 'trail'].includes(k)),
    HABITS = Object.keys(QUIRKS);
  function randomSpec(r) {
    const act = main => {
      const L = main ? MAIN : FORMS,
        e = {};
      if (r() < 0.6) e[EFFECTS[Math.floor(r() * EFFECTS.length)]] = 1 + Math.floor(r() * 3);
      const v = () => 1 + r() * 9;
      return {
        form: L[Math.floor(r() * L.length)],
        power: 1 + r() * 8,
        reach: v(),
        size: v(),
        speed: v(),
        time: v(),
        count: r() < 0.6 ? 1 : 1 + Math.floor(r() * 5),
        homing: r() < 0.7 ? 0 : 1 + Math.floor(r() * 2),
        effects: e,
      };
    };
    return {
      weight: 1 + r() * 9,
      quirk: r() < 0.5 ? '' : HABITS[Math.floor(r() * HABITS.length)],
      actions: r() < 0.7 ? [act(true), act(false)] : [act(true)],
      special: act(true),
    };
  }

  // Trial fights: a plain player tries the new tool, and the waits are stretched or shortened until it is neither hopeless nor unfair.
  // Close range is the riskier way to fight, so it may win a little more often.
  const GOAL = 0.62,
    BONUS = 0.09;
  function trial(spec, genes, { goal, fights = 36, seed = 77 } = {}) {
    if (goal === undefined) {
      const A = build(spec).acts.slice(0, 2).filter(Boolean);
      goal = GOAL + (BONUS * A.filter(a => CLOSE.has(a.form)).length) / A.length;
    }
    const boss = brain(genes, HEAT, false);
    let lo = 0.2,
      hi = 8,
      m = 1,
      first = 0,
      n = 0;
    const rate = q => {
      const t = build(spec, q);
      let w = 0;
      for (let i = 0; i < fights; i++) {
        const f = play(t, seed + i * 13, actor(PLAIN), boss, null, 60);
        w += f.over > 0 ? 1 : f.over < 0 ? 0.25 * (1 - f.B.hp / f.B.max) : 0.5 * (1 - f.B.hp / f.B.max);
        n++;
      }
      return w / fights;
    };
    first = rate(1);
    let got = first,
      best = [m, got];
    for (let k = 0; k < 6 && Math.abs(got - goal) > 0.06; k++) {
      if (got > goal) lo = m;
      else hi = m;
      m = Math.sqrt(lo * hi);
      got = rate(m);
      if (Math.abs(got - goal) < Math.abs(best[1] - goal)) best = [m, got];
    }
    return { mult: best[0], first, got: best[1], fights: n };
  }

  root.Sim = {
    DT,
    THINK,
    HEAT,
    R,
    LIMIT,
    SK,
    ATK,
    GUARD,
    CLOSE,
    FORMS,
    EFFECTS,
    QUIRKS,
    COMBOS,
    GENES,
    PF,
    PO,
    PLAIN,
    rng,
    clean,
    build,
    boost,
    fight,
    step,
    play,
    score,
    brain,
    look,
    heroSees,
    dir,
    dirOf,
    fit,
    copy,
    style,
    actor,
    randomSpec,
    trial,
  };
})(typeof self !== 'undefined' ? self : globalThis);
