// Notices how the player fights: which way they dodge, how far they stand, how quickly they react, what keeps hitting them.
// The boss's practice partner learns from the same fights, so this is a readable summary of what it is copying.
{
  const S = Sim,
    SIGN = ['', '打', '突', '弾', '跳', '払', '輪', '印'],
    CELLS = 15;
  const blank = () => ({
    dist: [],
    turn: [0, 0],
    dodge: { 前: 0, 後ろ: 0, 右: 0, 左: 0 },
    react: [],
    hurt: {},
    use: [0, 0, 0],
    heat: new Float32Array(CELLS * CELLS),
  });
  let log = blank(),
    told = null;

  const start = () => {
    log = blank();
    told = null;
  };

  // Ten times a second. way: the direction walked, seen from the player facing the boss (1 is forward, then every 45 degrees to the right).
  function look(f, way) {
    const P = f.P,
      B = f.B;
    log.dist.push(Math.hypot(P.x - B.x, P.y - B.y));
    if (way > 1 && way < 5) log.turn[0]++;
    else if (way > 5) log.turn[1]++;
    const cell = v => Math.max(0, Math.min(CELLS - 1, Math.floor(((v / S.R + 1) / 2) * CELLS)));
    log.heat[cell(P.y) * CELLS + cell(P.x)]++;
  }

  function hear(e, f) {
    const P = f.P;
    if (e.k === 'tell' && e.n <= S.ATK) told = { t: f.t, n: e.n };
    else if (e.k === 'ouch') log.hurt[e.n] = (log.hurt[e.n] || 0) + 1;
    else if (e.k === 'fire' && e.i < 3) log.use[e.i]++;
    else if (e.k === 'roll') {
      const ahead = P.rx * P.fx + P.ry * P.fy,
        side = P.fx * P.ry - P.fy * P.rx;
      log.dodge[Math.abs(ahead) > Math.abs(side) ? (ahead > 0 ? '前' : '後ろ') : side > 0 ? '右' : '左']++;
      if (told && f.t - told.t < 1.4) {
        log.react.push(f.t - told.t);
        told = null;
      }
    }
  }

  // Several fights into one.
  function add(logs) {
    const all = blank();
    for (const l of logs) {
      all.dist.push(...l.dist);
      all.react.push(...l.react);
      l.turn.forEach((v, i) => {
        all.turn[i] += v;
      });
      l.use.forEach((v, i) => {
        all.use[i] += v;
      });
      l.heat.forEach((v, i) => {
        all.heat[i] += v;
      });
      for (const k in l.dodge) all.dodge[k] += l.dodge[k];
      for (const k in l.hurt) all.hurt[k] = (all.hurt[k] || 0) + l.hurt[k];
    }
    return all;
  }
  const share = (n, all) => `${Math.round((n / all) * 100)}%`,
    best = o => Object.entries(o).sort((a, b) => b[1] - a[1])[0];

  // Up to four [what, how much] lines, only where there is enough to go on.
  function read(l, verbs) {
    const out = [],
      n = l.dist.length || 1;
    const near = l.dist.filter(d => d < 3.4).length,
      far = l.dist.filter(d => d > 6).length,
      mid = n - near - far;
    const [where, time] = [
      ['近くで戦う', near],
      ['少し離れて戦う', mid],
      ['遠くから戦う', far],
    ].sort((a, b) => b[1] - a[1])[0];
    out.push([where, `${share(time, n)}の時間`]);
    const rolls = Object.values(l.dodge).reduce((a, b) => a + b, 0),
      [to, times] = best(l.dodge);
    if (rolls > 3 && times * 2 >= rolls)
      out.push([to === '前' ? '前へ飛びこんでよける' : `${to}へよける`, `${rolls}回のうち${times}回`]);
    if (l.react.length > 1) {
      const r = [...l.react].sort((a, b) => a - b)[l.react.length >> 1];
      out.push(['赤い印を見てよけるまで', `${r.toFixed(2)}秒`]);
    }
    const walk = l.turn[0] + l.turn[1];
    if (walk > 30 && Math.max(...l.turn) / walk > 0.6)
      out.push([l.turn[0] > l.turn[1] ? '右へ回りこむ' : '左へ回りこむ', share(Math.max(...l.turn), walk)]);
    const worst = best(l.hurt);
    if (worst) out.push([`「${SIGN[worst[0]]}」をよくもらう`, `${worst[1]}回`]);
    const used = l.use[0] + l.use[1] + l.use[2];
    if (used > 5) {
      const i = l.use.indexOf(Math.max(...l.use));
      if (verbs[i]) out.push([`「${verbs[i]}」にたよる`, share(l.use[i], used)]);
    }
    return out.slice(0, 5);
  }

  // Where the player stood, as warm patches on the round floor.
  function paint(canvas, l) {
    const g = canvas.getContext('2d'),
      W = canvas.width,
      k = W / CELLS,
      top = Math.max(...l.heat, 1);
    g.fillStyle = '#17130f';
    g.fillRect(0, 0, W, W);
    g.save();
    g.beginPath();
    g.arc(W / 2, W / 2, W / 2 - 3, 0, 7);
    g.fillStyle = '#2a2550';
    g.fill();
    g.clip();
    g.globalCompositeOperation = 'lighter';
    l.heat.forEach((v, i) => {
      if (!v) return;
      const x = ((i % CELLS) + 0.5) * k,
        y = (Math.floor(i / CELLS) + 0.5) * k,
        a = Math.sqrt(v / top),
        s = g.createRadialGradient(x, y, 0, x, y, k * 1.7);
      s.addColorStop(0, `rgba(255,${Math.round(90 + 110 * a)},50,${0.75 * a})`);
      s.addColorStop(1, 'rgba(255,80,40,0)');
      g.fillStyle = s;
      g.fillRect(x - k * 2, y - k * 2, k * 4, k * 4);
    });
    g.restore();
    g.strokeStyle = '#e0a94a';
    g.lineWidth = 3;
    g.beginPath();
    g.arc(W / 2, W / 2, W / 2 - 3, 0, 7);
    g.stroke();
  }
  window.Habits = {
    start,
    look,
    hear,
    add,
    read,
    paint,
    take: () => log,
    worst: l => {
      const w = best(l.hurt);
      return w ? { n: +w[0], times: w[1] } : null;
    },
  };
}
