// How the boss learns. Many slightly different copies of its brain each fight a copy of the player; the changes that worked are added up.
(function (root) {
  'use strict';
  const S = root.Sim;
  function noise(seed, n) {
    const r = S.rng(seed),
      o = new Float64Array(n);
    for (let i = 0; i < n; i += 2) {
      const m = Math.sqrt(-2 * Math.log(1 - r())),
        a = 2 * Math.PI * r();
      o[i] = m * Math.cos(a);
      if (i + 1 < n) o[i + 1] = m * Math.sin(a);
    }
    return o;
  }

  // One opponent. cast: [{ W, spec, mult }] = copies of a player; empty = made-up players with made-up tools.
  const built = new Map();
  function skilled(seed) {
    const r = S.rng(seed ^ 0x3c6ef35),
      p = S.style(r);
    p.dodge = 0.6 + 0.35 * r();
    p.lag = 0.13 + 0.1 * r();
    p.greed = 0.55 + 0.45 * r();
    return p;
  }
  function foe(cast, seed) {
    if (!cast.length) {
      const r = S.rng(seed ^ 0x5bd1e995),
        spec = S.randomSpec(r);
      return { tool: S.build(spec, 1.25), hero: S.actor(S.style(r)) };
    }
    const c = cast[seed % cast.length],
      key = c.id;
    if (c.style)
      return {
        tool: S.build(c.spec, c.mult),
        hero: S.actor(c.style === 'any' ? S.style(S.rng(seed ^ 0x2f6e2b1)) : c.style === 'good' ? skilled(seed) : c.style),
      };
    if (!built.has(key)) built.set(key, S.build(c.spec, c.mult));
    return { tool: built.get(key), hero: S.copy(c.W), hp: c.hp };
  }
  function bout(genes, cast, seed, keep, cap = 50, ahead = cast.length > 0, up, mem) {
    const o = foe(cast, seed);
    return S.play(o.tool, seed, o.hero, S.brain(genes, S.HEAT, ahead), keep, cap, o.hp, up, mem);
  }

  // Did the boss win? Out of time counts the way the game counts it: whoever has more of their strength left.
  const beat = f => +(f.over < 0 || (!f.over && f.P.hp / f.P.max < f.B.hp / f.B.max));

  // A copy made from one short fight steers more clumsily than the person. So it gets as much strength as it needs for its fights to end like the person's did.
  // tries: [{ gap, hp }], every fight the person had with this tool against this boss. gap: share of strength left minus the boss's. hp: the help they had.
  const GRID = [0.35, 0.5, 0.7, 1, 1.4, 2, 2.8, 4, 5.6],
    SHOTS = 40,
    TYPICAL = 0.15,
    gap = f => Math.max(0, f.P.hp) / f.P.max - Math.max(0, f.B.hp) / f.B.max;
  function gaps(job) {
    const c = job.copy;
    return job.shots.map(([k, seed, hp]) => [
      k,
      gap(bout(job.theta, [Object.assign({}, c, { hp })], seed, null, 90, true, job.up, job.mem)),
    ]);
  }
  async function match(theta, copy, tries, pool, up, mem, trust = 0.5) {
    // trust: how much one usual result weighs against the fights that were seen
    const aim = (tries.reduce((a, t) => a + t.gap, 0) + TYPICAL * trust) / (tries.length + trust),
      shots = GRID.flatMap((h, k) => Array.from({ length: SHOTS }, (_, i) => [k, 31e5 + i * 77, h * tries[i % tries.length].hp])),
      n = pool.size;
    const got = (
        await pool.run(
          'gaps',
          Array.from({ length: n }, (_, j) => ({ theta, copy, up, mem, shots: shots.filter((_, i) => i % n === j) })),
        )
      ).flat(),
      m = GRID.map((_, k) => got.reduce((a, g) => (g[0] === k ? a + g[1] / SHOTS : a), 0));
    for (let k = 1; k < m.length; k++) m[k] = Math.max(m[k], m[k - 1] + 1e-6);
    let k = 0;
    while (k < m.length - 2 && m[k + 1] < aim) k++;
    const q = Math.min(1, Math.max(0, (aim - m[k]) / (m[k + 1] - m[k])));
    return GRID[k] * (GRID[k + 1] / GRID[k]) ** q * tries[tries.length - 1].hp;
  }

  // Practice partners: three times the copy, twice somebody else with the same tool, so the boss does not learn quirks that only the copy has.
  // Dealt in turn (copy 1, copy 2, copy 1...), so every handful of fights is a fair mix of all copies.
  // hard: the player won easily, so the copy (always clumsier than the person) gives way to skilled players with the same tool.
  const partners = (copies, hard) =>
    (hard ? ['', 'good', 'any', 'good', ''] : ['', '', 'any', '', 'any']).flatMap((style, i) =>
      copies.map(c => (style ? { id: c.id + i, style, spec: c.spec, mult: c.mult } : c)),
    );

  // Runs in a worker: tries theta + noise and theta - noise on the same fights.
  function work(job) {
    const T = job.theta,
      n = T.length,
      got = [],
      C = job.cast,
      last = C.reduce((a, c) => (c.style ? a : c.id), null),
      own = q => !C.length || last === null || C[q % C.length].id === last;
    let wins = 0,
      count = 0,
      fights = 0; // wins: only against the newest copy of the player
    const a = new Float64Array(n),
      b = new Float64Array(n);
    for (const s of job.seeds) {
      const e = noise(s, n);
      for (let i = 0; i < n; i++) {
        a[i] = T[i] + job.sigma * e[i];
        b[i] = T[i] - job.sigma * e[i];
      }
      let p = 0,
        m = 0;
      for (const q of job.fights) {
        const f = bout(a, job.cast, q, null, 50, undefined, job.up, job.mem),
          g = bout(b, job.cast, q, null, 50, undefined, job.up, job.mem);
        p += S.score(f);
        m += S.score(g);
        if (own(q)) {
          wins += beat(f) + beat(g);
          count += 2;
        }
        fights += 2;
      }
      got.push([p / job.fights.length, m / job.fights.length]);
    }
    let film = null;
    if (job.film) {
      film = [];
      bout(
        T,
        job.cast,
        job.fights[0],
        f => {
          if (f.n % 6 === 0)
            film.push(
              Math.round(f.P.x * 10),
              Math.round(f.P.y * 10),
              Math.round(f.B.x * 10),
              Math.round(f.B.y * 10),
              Math.round((f.P.hp / f.P.max) * 100),
              Math.round((f.B.hp / f.B.max) * 100),
            );
        },
        30,
        undefined,
        job.up,
        job.mem,
      );
    }
    return { got, wins, count, fights, film };
  }

  // Numbers that describe how a brain fights, used to say in words what changed.
  function measure(job) {
    const o = {
      n: 0,
      win: 0,
      score: 0,
      t: 0,
      dist: 0,
      hurt: 0,
      took: [0, 0, 0],
      uses: Array(S.SK.length).fill(0),
      land: Array(S.SK.length).fill(0),
      dodge: 0,
      moves: 0,
      lead: 0,
      leads: 0,
    };
    for (const q of job.fights) {
      let last = 0;
      const f = bout(
        job.theta,
        job.cast,
        q,
        g => {
          const k = g.B.sk;
          if (k && k.n > S.ATK && k.ph < 2) o.dodge++;
          o.moves++;
          if (k && k.id !== last && ((k.n > 1 && k.n < 5) || k.n === 7)) {
            last = k.id;
            o.lead += g.B.lead;
            o.leads++;
          }
        },
        60,
        job.ahead,
        job.up,
        job.mem,
      );
      o.n++;
      o.win += beat(f);
      o.score += S.score(f);
      o.t += f.t;
      o.dist += f.dist / f.n;
      o.hurt += f.P.max - Math.max(0, f.P.hp);
      o.took[0] += f.took[0];
      o.took[1] += f.took[1];
      o.took[2] += f.took[2];
      for (let i = 1; i < S.SK.length; i++) {
        o.uses[i] += f.B.uses[i];
        o.land[i] += f.B.land[i];
      }
    }
    return o;
  }
  const add = list => {
    const o = JSON.parse(JSON.stringify(list[0]));
    for (const p of list.slice(1))
      for (const k in o)
        if (Array.isArray(o[k])) o[k] = o[k].map((v, i) => v + p[k][i]);
        else o[k] += p[k];
    return o;
  };

  // pool.run(kind, jobs) -> answers, in order. Stops when it has done `fights` fights.
  async function learn(
    theta,
    cast,
    pool,
    { fights = 6000, pairs = 24, each = 3, sigma = 0.1, rate = 0.05, seed = 1, up, mem, onGen, onStep, stop } = {},
  ) {
    const n = theta.length,
      T = Float64Array.from(theta),
      M = new Float64Array(n),
      V = new Float64Array(n);
    let done = 0,
      gen = 0;
    const log = [],
      split = Math.min(pairs, pool.size * 2);
    while (done < fights && !(stop && stop())) {
      gen++;
      const fs = Array.from({ length: each }, (_, i) => seed * 100003 + gen * 97 + i * 7919),
        seeds = Array.from({ length: pairs }, (_, i) => seed * 7001 + gen * 1009 + i * 31 + 1),
        jobs = Array.from({ length: split }, (_, j) => ({
          theta: T,
          sigma,
          cast,
          up,
          mem,
          fights: fs,
          seeds: seeds.filter((_, i) => i % split === j),
          film: j === 0 && !!onGen,
        }));
      const ans = await pool.run('work', jobs),
        flat = [];
      let wins = 0,
        sum = 0;
      ans.forEach((a, j) => {
        a.got.forEach((p, q) => {
          flat.push([p[0], jobs[j].seeds[q], 1], [p[1], jobs[j].seeds[q], -1]);
          sum += p[0] + p[1];
        });
        wins += a.wins;
        done += a.fights;
      });
      flat.sort((a, b) => a[0] - b[0]);
      const w = new Map();
      flat.forEach((p, i) => w.set(p[1], (w.get(p[1]) || 0) + p[2] * (i / (flat.length - 1) - 0.5)));
      const G = new Float64Array(n);
      for (const [s, v] of w) {
        const e = noise(s, n);
        for (let i = 0; i < n; i++) G[i] += v * e[i];
      }
      const lr = rate * (done < fights * 0.6 ? 1 : 0.5),
        b1 = 1 - 0.9 ** gen,
        b2 = 1 - 0.99 ** gen;
      for (let i = 0; i < n; i++) {
        const g = G[i] / pairs;
        M[i] = 0.9 * M[i] + 0.1 * g;
        V[i] = 0.99 * V[i] + 0.01 * g * g;
        T[i] += (lr * (M[i] / b1)) / (Math.sqrt(V[i] / b2) + 1e-8);
      }
      const met = ans.reduce((a, p) => a + p.count, 0),
        row = {
          gen,
          done,
          win: met ? wins / met : null, // null: the newest copy was not among this handful
          score: sum / flat.length,
        };
      log.push(row);
      if (onGen) onGen(row, ans[0].film);
      if (onStep) await onStep(T, done);
    }
    return { theta: T, log, fights: done };
  }
  async function check(theta, cast, pool, n = 200, seed = 5e6, ahead, up, mem) {
    const k = pool.size,
      jobs = Array.from({ length: k }, (_, j) => ({
        theta,
        cast,
        ahead,
        up,
        mem,
        fights: Array.from({ length: n }, (_, i) => seed + i * 101).filter((_, i) => i % k === j),
      }));
    return add(await pool.run('measure', jobs));
  }

  // Which way should the body grow? Each way is tried in the same fights against the newest copy, with the brain that has just practised.
  // Never the same one twice in a row, unless nothing else is left. Best first.
  async function grow(theta, copy, pool, up, lately = -1, mem, n = 240, seed = 7e6) {
    const left = S.GROW.map((_, i) => i).filter(i => up[i] < S.TOP),
      can = !left.length ? S.ON : left.length < 2 ? left : left.filter(i => i !== lately),
      raise = i => up.map((v, k) => v + (k === i ? 1 : 0)),
      got = await Promise.all(can.map(i => check(theta, [copy], pool, n, seed, undefined, raise(i), mem)));
    return can
      .map((i, k) => ({ i, up: raise(i), win: got[k].win / got[k].n, score: got[k].score / got[k].n }))
      .sort((a, b) => b.score - a.score);
  }

  // Raises a boss that was never saved: as many practices in a row as it had, all against one tool, the body growing once after each.
  // copy: { id, W, spec, mult }. As in a run, the copy gets as much strength as it needs to win narrowly.
  // time: a slow device stops each practice early, so that all of them together take no longer than this many milliseconds.
  async function raise(
    theta,
    copy,
    times,
    pool,
    { fights = 64000, seed = 1, up = S.GROW.map(() => 0), time = 1e9, onGen, onStep, stop } = {},
  ) {
    let T = theta,
      lately = -1,
      done = 0;
    const t0 = performance.now();
    for (let k = 0; k < times; k++) {
      if (stop && stop()) return null;
      const c = Object.assign({}, copy, { id: `${copy.id}-${k}` });
      c.hp = await match(T, c, [{ gap: 0.15, hp: 1 }], pool, up);
      const L = await learn(T, partners([c], true), pool, {
        fights: fights / times,
        seed: seed * 100 + k,
        pairs: 20,
        each: 5,
        sigma: 0.25,
        rate: 0.08,
        up,
        stop: () => (stop && stop()) || performance.now() - t0 > (time * (k + 1)) / times,
        onGen,
      });
      T = L.theta;
      done += L.fights;
      if (stop && stop()) return null;
      const best = (await grow(T, c, pool, up, lately, undefined, 120))[0];
      if (best) {
        up = best.up;
        lately = best.i;
      }
      if (onStep) onStep(k + 1, up, done);
    }
    return { theta: T, up, lately, fights: done };
  }

  // Trial fights for a new tool, on a page or in a worker.
  const trial = job => S.trial(job.spec, job.theta, job);

  // What changed, in words. a: before, b: after, acts: names of the tool's actions. Every number comes from the fights themselves.
  const NAME = ['', '打', '突', '弾', '跳', '払', '輪', '印', '守'];
  function changes(a, b, acts) {
    const o = [],
      per = (m, v) => (v / m.t) * 60,
      f1 = v => v.toFixed(1),
      da = a.dist / a.n,
      db = b.dist / b.n,
      put = (w, t) => o.push([w, t]);
    if (Math.abs(da - db) > 0.25)
      put(
        Math.abs(da - db) * 1.6,
        db < da ? `間合いを詰めてくる（平均${f1(da)}m→${f1(db)}m）` : `距離をとって戦う（平均${f1(da)}m→${f1(db)}m）`,
      );
    for (let i = 1; i <= S.ATK; i++) {
      const u = per(a, a.uses[i]),
        v = per(b, b.uses[i]);
      if (v - u > 1.2 && v > u * 1.25) put((v - u) / 2.2, `「${NAME[i]}」が増えた（1分に${f1(u)}回→${f1(v)}回）`);
      else if (u - v > 1.6 && v < u * 0.7) put((u - v) / 3.4, `「${NAME[i]}」を減らした（1分に${f1(u)}回→${f1(v)}回）`);
      const p = a.uses[i] ? Math.min(1, a.land[i] / a.uses[i]) : 0,
        q = b.uses[i] ? Math.min(1, b.land[i] / b.uses[i]) : 0;
      if (b.uses[i] / b.n > 0.8 && q - p > 0.07)
        put((q - p) * 9, `「${NAME[i]}」がよく当たる（命中${Math.round(p * 100)}%→${Math.round(q * 100)}%）`);
    }
    const la = a.leads ? a.lead / a.leads : 0,
      lb = b.leads ? b.lead / b.leads : 0;
    if (lb - la > 0.25) put(1 + (lb - la) * 2, 'きみが動く先をねらってくる');
    const ga = a.dodge / a.moves,
      gb = b.dodge / b.moves;
    if (gb - ga > 0.03) put((gb - ga) * 14, `守りと横跳びが増えた（戦いの${Math.round(ga * 100)}%→${Math.round(gb * 100)}%）`);
    acts.forEach((n, i) => {
      if (!n) return;
      const u = per(a, a.took[i]),
        v = per(b, b.took[i]);
      if (u > 25 && v < u * 0.88)
        put((1 - v / u) * 6, `「${n}」をくらいにくくなった（1分のダメージ${Math.round(u)}→${Math.round(v)}）`);
    });
    return o
      .sort((x, y) => y[0] - x[0])
      .slice(0, 3)
      .map(x => x[1]);
  }

  root.Coach = { partners, gap, gaps, match, work, measure, trial, learn, check, grow, raise, changes, bout, beat, noise };
})(typeof self !== 'undefined' ? self : globalThis);
