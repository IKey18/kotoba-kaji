// Shows what the boss is thinking while it fights: what it looks at, how the small network lights up, and how likely each next move is.
// Nothing here is staged. It runs the boss's own numbers a second time on the same input, so the bars are the real odds it draws from.
{
  const S = Sim,
    INPUTS = 38,
    HIDDEN = 16,
    MOVES = 5,
    SKILLS = 11,
    OUTPUTS = MOVES + SKILLS + 1;

  // The mean of every input over 11,480 decisions: "nothing special going on".
  const USUAL = [
    -0.15, 0.19, 0.5, -0.06, -0.02, 0.09, 0.03, 0.58, 0.39, 0.39, 0.09, -0.02, 0.25, 0.01, 0.17, 0.32, -0.1, 0.62, 0.67, 0.66,
    0.44, 0.16, 0.54, 0.42, 0.16, 0.56, 0.44, 0.49, 0.69, 0.61, 0, 0.06, 0.6, 0.16, -0.02, 0.04, 0.1, 0,
  ];

  // The 38 inputs, sorted into things a person would name. say() puts the present value into words.
  const LOOKS = [
    {
      name: '間合い',
      at: [0, 1, 2, 32],
      say: x => {
        const d = (x[0] + 1) * 6;
        return d < 3.2 ? 'きみが近い' : d < 6 ? 'きみが少し離れている' : 'きみが遠い';
      },
    },
    {
      name: 'きみの足',
      at: [3, 4, 34],
      say: x => {
        const side = Math.max(Math.abs(x[4]), Math.abs(x[34]));
        return Math.max(side, Math.abs(x[3])) < 0.2
          ? 'きみの足が止まっている'
          : side > Math.abs(x[3])
            ? 'きみが横へ回っている'
            : x[3] > 0
              ? 'きみが逃げている'
              : 'きみが寄ってきた';
      },
    },
    { name: 'きみの攻め', at: [5], say: x => (x[5] > 0.5 ? 'きみが攻撃の最中' : 'きみが攻撃していない') },
    { name: 'きみの守り', at: [6], say: x => (x[6] > 0.5 ? 'きみが守っている' : 'きみに守りがない') },
    { name: 'きみの技', at: [7, 8], say: x => (Math.max(x[7], x[8]) > 0.4 ? 'きみの技がまだ使えない' : 'きみの技がもう使える') },
    { name: 'きみの足さばき', at: [33], say: x => (x[33] > 0.2 ? 'きみがよけたばかり' : 'きみはまだよけられる') },
    {
      name: 'きみの出した物',
      at: [9, 10, 11, 12, 13, 14, 31],
      say: x => (x[9] < 0.5 ? '飛んでくる物がない' : x[12] > 0.45 ? 'きみの出した物が近い' : 'きみの出した物が遠い'),
    },
    { name: '場所', at: [15, 16, 17], say: x => (x[17] > 0.65 ? '自分が壁ぎわにいる' : '自分が真ん中にいる') },
    {
      name: '残り体力',
      at: [18, 19],
      say: x =>
        x[19] < 0.35
          ? 'きみの体力が残り少ない'
          : x[18] < 0.35
            ? '自分の体力が残り少ない'
            : x[18] - x[19] > 0.15
              ? '自分が勝っている'
              : x[18] - x[19] < -0.15
                ? '自分が負けている'
                : '体力が互角',
    },
    {
      name: '自分の技',
      quiet: true,
      at: [20, 21, 22, 23, 24, 25, 26, 27, 28, 29],
      say: x => {
        let n = 0;
        for (let i = 20; i < 27; i++) if (x[i] > 0.05) n++;
        return n > 3 ? 'ほかの技がまだ使えない' : '使える技が多い';
      },
    },
    { name: '奥義', at: [35], say: x => (x[35] > 0.5 ? 'きみの奥義がたまっている' : 'きみの奥義がまだ来ない') },
    {
      name: '体の具合',
      at: [30, 36, 37],
      say: x => (x[37] > 0.5 ? '体が痛む' : x[30] > 0.2 ? '体が重い' : x[36] > 0.5 ? 'きみの技につかまっている' : '体が軽い'),
    },
  ];
  const ACTS = [
    ['待', [0]],
    ['打', [1]],
    ['突', [2]],
    ['弾', [3]],
    ['跳', [4]],
    ['払', [5]],
    ['輪', [6]],
    ['印', [7]],
    ['守', [8]],
    ['横', [9, 10]],
  ];
  const SLOT = [];
  ACTS.forEach(([, ids], row) =>
    ids.forEach(i => {
      SLOT[i] = row;
    }),
  );

  // One pass through the network. genes: for each hidden cell a bias and 38 weights, then for each output a bias and 16 weights.
  function run(genes, x, hidden = new Float64Array(HIDDEN), out = new Float64Array(OUTPUTS)) {
    let k = 0;
    for (let j = 0; j < HIDDEN; j++) {
      let sum = genes[k++];
      for (let i = 0; i < INPUTS; i++) sum += genes[k++] * x[i];
      hidden[j] = Math.tanh(sum);
    }
    for (let j = 0; j < OUTPUTS; j++) {
      let sum = genes[k++];
      for (let i = 0; i < HIDDEN; i++) sum += genes[k++] * hidden[i];
      out[j] = sum;
    }
    return { hidden, out };
  }

  // The moves the rules let it start right now, and the odds the brain gives them.
  const allowed = f =>
    Array.from({ length: SKILLS }, (_, i) => !i || !(f.B.cds[i] > 0 || (i <= S.ATK && (f.B.gcd > 0 || f.B.recent.includes(i)))));
  function odds(out, open) {
    const p = new Float64Array(SKILLS);
    let top = -Infinity,
      sum = 0;
    for (let i = 0; i < SKILLS; i++) if (open[i]) top = Math.max(top, out[MOVES + i]);
    for (let i = 0; i < SKILLS; i++) if (open[i]) sum += p[i] = Math.exp((out[MOVES + i] - top) / S.HEAT);
    return p.map(v => v / sum);
  }

  // Why this move? Hide one thing at a time behind its usual value, and see how much less likely the move becomes.
  function reasons(genes, x, open, skill) {
    const full = odds(run(genes, x).out, open)[skill],
      blind = Float64Array.from(x);
    return LOOKS.map((look, i) => {
      for (const k of look.at) blind[k] = USUAL[k];
      const without = odds(run(genes, blind).out, open)[skill];
      for (const k of look.at) blind[k] = x[k];
      return { i, text: look.say(x), ratio: full / (without + 1e-6) };
    })
      .filter(r => r.ratio > 1.15 && !LOOKS[r.i].quiet)
      .sort((a, b) => b.ratio - a.ratio);
  }

  const NAME = ['', '叩きつけ', '突進', '弾', '跳びかかり', '払い', '輪', '印', '守り', '横とび', '横とび'];
  const $ = id => document.getElementById(id);
  const state = {
    on: false,
    x: new Float64Array(INPUTS),
    bars: new Float64Array(ACTS.length),
    base: new Float64Array(ACTS.length),
    hidden: new Float64Array(HIDDEN),
    genes: null,
    chosen: 0,
    glow: 0,
    why: [],
    learned: false,
    wait: 0,
  };
  const byRow = p => {
    const rows = new Float64Array(ACTS.length);
    p.forEach((v, i) => {
      rows[SLOT[i]] += v;
    });
    return rows;
  };

  // Called right after the boss decides. choice: what it drew. first: its brain before it ever practised with this player.
  function watch(f, genes, choice, first) {
    if (!state.on) return;
    const x = state.x;
    x.set(S.look(f));
    const now = run(genes, x),
      open = allowed(f),
      p = odds(now.out, open);
    state.genes = genes;
    state.hidden.set(now.hidden);
    state.goal = byRow(p);
    state.learned = genes !== first && genes.some((v, i) => v !== first[i]);
    const old = state.learned ? odds(run(first, x).out, open) : p;
    if (state.learned) state.base = byRow(old);
    if (choice.skill) {
      state.chosen = choice.skill;
      state.glow = 1;
      state.why = reasons(genes, x, open, choice.skill).slice(0, 2);
      write(p[choice.skill], old[choice.skill]);
    }
  }
  function write(chance, before) {
    const line = $('mindWhy'),
      move = document.createElement('b');
    move.textContent = NAME[state.chosen];
    const pct = v => `${Math.round(v * 100)}%`,
      new_ = chance > before * 1.6 && chance - before > 0.12,
      says = state.why
        .slice(0, new_ ? 1 : 2)
        .map(r => `${r.text}。`)
        .join('');
    line.replaceChildren(
      move,
      `　${says}${new_ ? `練習で覚えた手（${pct(before)}→${pct(chance)}）。` : says ? '' : 'いつもの手。'}`,
    );
  }

  // The boss drops that plan and goes where it thinks the player will run.
  function guess(way, sure) {
    if (!state.on) return;
    state.chosen = 7;
    state.glow = 1;
    state.why = [];
    const move = document.createElement('b');
    move.textContent = '先回り';
    $('mindWhy').replaceChildren(move, `　きみは${way}と読んだ（自信${Math.round(sure * 100)}%）。`);
  }

  // ---------------------------------------------------------------- the picture
  const GOLD = '#ffc85a',
    PAPER = '#fffdf7',
    RED = '#ff6a45',
    DIM = 'rgba(255,253,247,.62)';
  let g = null,
    W = 0,
    H = 0;
  function fit() {
    let c = $('mindMap');
    if (!c) {
      c = document.createElement('canvas'); // made here, so that the page itself holds one canvas: some sites take their thumbnail from it
      c.id = 'mindMap';
      c.setAttribute('aria-hidden', 'true');
      $('mindWhy').before(c);
    }
    const k = Math.min(2, devicePixelRatio || 1);
    W = c.clientWidth;
    H = c.clientHeight;
    if (!W) return;
    c.width = Math.round(W * k);
    c.height = Math.round(H * k);
    g = c.getContext('2d');
    g.setTransform(k, 0, 0, k, 0, 0);
    g.textBaseline = 'middle';
  }
  const spread = (n, i) => 10 + ((H - 20) * (i + 0.5)) / n;
  function net() {
    const left = 98,
      mid = W * 0.53,
      right = W - 84,
      genes = state.genes,
      x = state.x;
    const target = MOVES + state.chosen,
      outAt = (INPUTS + 1) * HIDDEN + (HIDDEN + 1) * target + 1;
    g.lineCap = 'round';
    for (let j = 0; j < HIDDEN; j++) {
      const y = spread(HIDDEN, j);
      LOOKS.forEach((look, i) => {
        let v = 0;
        for (const k of look.at) v += genes[(INPUTS + 1) * j + 1 + k] * (x[k] - USUAL[k]);
        const a = Math.min(1, Math.abs(v) * 0.55);
        if (a < 0.05) return;
        g.globalAlpha = a * 0.7;
        g.strokeStyle = v > 0 ? GOLD : '#7da4ff';
        g.lineWidth = 0.6 + a * 1.6;
        g.beginPath();
        g.moveTo(left, spread(LOOKS.length, i));
        g.lineTo(mid, y);
        g.stroke();
      });
      const push = genes[outAt + j] * state.hidden[j],
        a = Math.min(1, Math.abs(push) * 0.6);
      if (a > 0.05 && state.chosen) {
        g.globalAlpha = a * (0.25 + 0.75 * state.glow);
        g.strokeStyle = push > 0 ? GOLD : '#7da4ff';
        g.lineWidth = 0.8 + a * 2.2;
        g.beginPath();
        g.moveTo(mid, y);
        g.lineTo(right, spread(ACTS.length, SLOT[state.chosen]));
        g.stroke();
      }
    }
    g.globalAlpha = 1;
    g.font = '700 12px "Zen Kaku Gothic New",sans-serif';
    g.textAlign = 'right';
    LOOKS.forEach((look, i) => {
      const y = spread(LOOKS.length, i),
        hot = state.glow > 0.05 && state.why.some(r => r.i === i);
      g.fillStyle = hot ? GOLD : DIM;
      g.fillText(look.name, left - 9, y);
      g.beginPath();
      g.arc(left, y, hot ? 4.5 : 3, 0, 7);
      g.fill();
    });
    for (let j = 0; j < HIDDEN; j++) {
      const v = state.hidden[j];
      g.fillStyle = v > 0 ? GOLD : '#7da4ff';
      g.globalAlpha = 0.25 + 0.75 * Math.abs(v);
      g.beginPath();
      g.arc(mid, spread(HIDDEN, j), 3 + 2.4 * Math.abs(v), 0, 7);
      g.fill();
    }
    g.globalAlpha = 1;
  }
  function bars(x0) {
    const room = W - x0 - 26;
    g.textAlign = 'center';
    ACTS.forEach(([sign], i) => {
      const y = spread(ACTS.length, i),
        hot = SLOT[state.chosen] === i && state.chosen && state.glow > 0.02,
        v = state.bars[i];
      g.fillStyle = hot ? GOLD : PAPER;
      g.font = `800 ${hot ? 18 : 15}px "Shippori Mincho B1",serif`;
      g.fillText(sign, x0 + 11, y + 1);
      g.fillStyle = 'rgba(255,253,247,.16)';
      g.fillRect(x0 + 24, y - 4, room, 8);
      g.fillStyle = hot ? GOLD : RED;
      g.fillRect(x0 + 24, y - 4, room * Math.min(1, v), 8);
      if (state.learned) {
        g.fillStyle = PAPER;
        g.fillRect(x0 + 24 + room * Math.min(1, state.base[i]) - 1, y - 7, 2.5, 14);
      }
    });
  }
  function draw(dt) {
    if (!state.on || !state.genes || $('mind').hidden) return;
    state.glow = Math.max(0, state.glow - dt * 0.8);
    for (let i = 0; i < ACTS.length; i++) state.bars[i] += (state.goal[i] - state.bars[i]) * Math.min(1, dt * 9);
    if ((state.wait -= dt) > 0) return;
    state.wait = 1 / 30;
    if (!g) fit();
    if (!W) return;
    g.clearRect(0, 0, W, H);
    if (W > 200) {
      net();
      bars(W - 78);
    } else bars(0);
  }

  function start() {
    state.genes = null;
    state.chosen = 0;
    state.glow = 0;
    state.why = [];
    state.bars.fill(0);
    $('mindWhy').textContent = 'まだ様子を見ている。';
    $('mindKey').hidden = true;
    g = null;
  }
  function set(on) {
    state.on = on;
    $('mind').hidden = !on;
    document.body.classList.toggle('mind', on);
    g = null;
  }
  window.Mind = {
    watch,
    guess,
    draw,
    start,
    set,
    resize() {
      g = null;
    },
    get on() {
      return state.on;
    },
    get learned() {
      return state.learned;
    },
    run,
    odds,
    allowed,
    reasons,
    LOOKS,
    USUAL,
  };
}
