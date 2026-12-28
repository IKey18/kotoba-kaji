// Runs the game: writing, forging, fighting, and the boss's practice between rounds.
{
  const $ = id => document.getElementById(id),
    S = Sim,
    store = {
      get(k) {
        try {
          return localStorage.getItem(k);
        } catch {
          return null;
        }
      },
      set(k, v) {
        try {
          localStorage.setItem(k, v);
        } catch {
          /* fine */
        }
      },
    };
  const world = new World($('view')),
    calm = matchMedia('(prefers-reduced-motion:reduce)').matches,
    FACES = ['無', '学', '覚', '悟', '極'],
    pct = v => `${Math.round(v * 100)}%`,
    about = v => (v < 0.025 ? 'ほぼ0%' : v > 0.975 ? 'ほぼ100%' : `約${Math.round(v * 20) * 5}%`); // about: counted in a few hundred fights, so only to the nearest 5
  let mode = 'start',
    round = 0,
    genes = Float64Array.from(BRAIN.theta),
    grew = S.GROW.map(() => 0), // how the boss's body has grown, see Sim.GROW
    lately = -1, // what it raised last
    tool = null,
    f = null,
    prev = null,
    left = 0,
    last = 0,
    clock = 0,
    rows = [],
    heard = 0,
    past = [],
    cast = [],
    done = [],
    help = 1,
    spin = 0.5,
    ending = 0,
    hits = 0,
    busy = null,
    endless = false,
    line = Voice.FIRST, // what the boss says as it walks in
    trusted = false, // Claude has answered here before, so asking again brings up no question
    tries = [], // tries: the fights with this tool in this round, lost ones too
    kept = null, // the run in the store, if it could be read
    own = false, // the run being played is the one in the store
    known = null, // how often the player ran each way, as far as the boss has seen (see hunch in sim.js)
    fooled = 0, // how often they outwitted it
    tally = { level: '', turns: 0, secs: 0 }; // what the ranking counts of this run; null once it no longer counts

  // What the menu and the two tours may take over. paused: the clock stops. pilot: plays in the player's place. seed: fixes the dice. speed: fast-forward. think, hear, each, hold, after: stand in for the boss's brain, listen, run every tick, freeze time, and follow the fight.
  const run = {
    paused: false,
    pilot: null,
    seed: null,
    think: null,
    hear: null,
    each: null,
    hold: null,
    after: null,
    demo: null,
    lesson: null,
    wantLesson: false,
    speed: 1,
  };
  const LEVEL = { easy: 1.7, normal: 1 };
  let level = store.get('kotoba-level') || (store.get('kotoba-best') ? 'normal' : 'easy');
  help = LEVEL[level] || 1; // the player's health, times this
  // Every fight that starts is a try, also one that is left halfway. More health than the easy level gives does not count.
  function countTry() {
    if (!tally) return;
    if (help > LEVEL.easy) tally = null;
    else {
      if (!tally.turns) tally.level = 'normal';
      if (help > LEVEL.normal) tally.level = 'easy';
      tally.turns++;
    }
  }
  // What the play records may say about the fight. Never the words.
  const facts = () => {
    const s = tool && tool.spec;
    return {
      round: round + 1,
      help,
      moves: s ? [...s.actions, s.special].map(a => Lex.FORMS[a.form][0]).join('・') : '',
      law: s && s.law ? Lex.LAWS[s.law][0] : '',
      quirk: s && s.quirk ? Lex.QUIRKS[s.quirk][0] : '',
    };
  };
  const jot = (kind, more) => {
    if (Tell.on && !run.demo) Tell.note(kind, Object.assign(facts(), more));
  };
  let frames = 0,
    spent = 0; // pictures drawn in this fight, and the seconds they took
  function restart() {
    round = 0;
    endless = false;
    tries = [];
    genes = Float64Array.from(BRAIN.theta);
    known = null;
    fooled = 0;
    tally = { level: '', turns: 0, secs: 0 };
    grew = S.GROW.map(() => 0);
    lately = -1;
    past = [];
    cast = [];
    done = [];
    rows = [];
    own = false;
    line = Voice.FIRST;
    tool = null;
    busy = null;
    help = run.demo ? 1 : LEVEL[level];
    world.learned([]);
    world.grow(0);
    ask(true);
  }

  // ---------------------------------------------------------------- workers
  const pool = (() => {
    const size = Math.max(2, Math.min(6, (navigator.hardwareConcurrency || 4) - 2)),
      ws = [],
      idle = [],
      wait = new Map();
    let id = 0,
      q = [];
    const here = m =>
      setTimeout(() => {
        const w = wait.get(m.id);
        wait.delete(m.id);
        w(Coach[m.kind](m.job));
        next();
      }, 0); // no workers allowed: do it on the page
    const next = () => {
      while (q.length && (idle.length || !ws.length)) {
        const m = q.shift();
        if (!ws.length) {
          here(m);
          return;
        }
        const w = idle.pop();
        w.cur = m;
        w.postMessage(m);
      }
    };
    const drop = w => {
      const i = ws.indexOf(w);
      if (i >= 0) ws.splice(i, 1);
      const j = idle.indexOf(w);
      if (j >= 0) idle.splice(j, 1);
      if (w.cur) {
        q.unshift(w.cur);
        w.cur = null;
      }
      w.terminate();
      next();
    };
    try {
      for (let i = 0; i < size; i++) {
        const w = new Worker('trainer.js');
        w.onmessage = e => {
          const r = wait.get(e.data.id);
          wait.delete(e.data.id);
          w.cur = null;
          idle.push(w);
          if (r) r(e.data.out);
          next();
        };
        w.onerror = e => {
          e.preventDefault();
          drop(w);
        };
        ws.push(w);
        idle.push(w);
      }
    } catch {
      /* page only */
    }
    return {
      get size() {
        return Math.max(1, ws.length);
      },
      run: (kind, jobs) =>
        Promise.all(
          jobs.map(
            job =>
              new Promise(r => {
                wait.set(++id, r);
                q.push({ id, kind, job });
                next();
              }),
          ),
        ),
    };
  })();

  // ---------------------------------------------------------------- screens
  const PAGES = {
    start: 'start',
    book: 'book',
    look: 'tool',
    zukan: 'zukan',
    ranks: 'ranks',
    forge: 'tool',
    tool: 'tool',
    fight: 'hud',
    won: 'hud',
    down: 'hud',
    train: 'train',
    lost: 'lost',
    end: 'end',
  };
  let stirred = performance.now(); // the last time anything happened
  function show(m) {
    mode = m;
    stirred = performance.now();
    document.body.dataset.mode = m;
    document.body.classList.remove('fin');
    $('fin').textContent = '';
    for (const id of new Set(Object.values(PAGES))) $(id).hidden = PAGES[m] !== id;
    $('tool').classList.toggle('look', m === 'look');
    if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur();
  }
  function cue(big, small, at = '', more = '') {
    const q = $('cue');
    q.className = '';
    q.textContent = big;
    if (small) {
      const s = document.createElement('small');
      s.textContent = small;
      if (more) s.prepend(mk('b', more));
      q.append(s);
    }
    void q.offsetWidth;
    q.className = `on ${at}`;
  }
  const mk = (tag, text, cls) => {
    const e = document.createElement(tag);
    if (text !== undefined) e.textContent = text;
    if (cls) e.className = cls;
    return e;
  };
  const li = cells => {
    const e = document.createElement('li');
    for (const [t, x] of cells) {
      const c = document.createElement(t);
      c.textContent = x;
      e.append(c);
    }
    return e;
  };

  // ---------------------------------------------------------------- what is kept between visits: forged tools, moves met so far, the longest run
  const load = (k, d) => {
    try {
      return JSON.parse(store.get(k)) || d;
    } catch {
      return d;
    }
  };
  const RULES = 6;
  // A boss as it is kept: its brain, its body, what it knows of the player, and whose tools it wears. n: the fight it stands for.
  const short = a => Array.from(a, v => +v.toFixed(3)),
    boss = () => ({
      n: round + 1,
      genes: short(genes),
      grew,
      lately,
      known,
      line,
      past: past.slice(-3).map(t => ({ name: t.name, words: t.words, parts: t.parts })),
    }),
    whole = b =>
      b &&
      b.n > 1 &&
      Array.isArray(b.past) &&
      [
        [b.genes, BRAIN.theta],
        [b.grew, S.GROW],
      ].every(([a, like]) => Array.isArray(a) && a.length === like.length && a.every(Number.isFinite))
        ? b
        : null;
  function become(b) {
    busy = null;
    round = b.n - 1;
    genes = Float64Array.from(b.genes);
    grew = b.grew;
    lately = b.lately;
    known = b.known || null;
    line = b.line || Voice.FIRST;
    past = b.past;
    tries = [];
    rows = [];
    world.learned(
      past.slice(-3).map(p => p.name),
      past.slice(-3).map(p => p.parts || []),
    );
    world.grow(round);
  }
  let book = load('kotoba-book', []);
  book = (Array.isArray(book) ? book : [])
    .slice(0, 40)
    .map(t => {
      try {
        return Object.assign(Forge.restore(t), { rules: t.rules, by: t.by, made: t.made, lost: t.lost, far: whole(t.far) });
      } catch {
        return null;
      }
    })
    .filter(Boolean);
  const seen = Object.assign({ forms: {}, effects: {}, quirks: {}, combos: {}, laws: {} }, load('kotoba-seen', {}));
  // What the player has starred in the picture book, with the time of the star.
  const liked = Object.assign({ forms: {}, effects: {}, quirks: {}, combos: {}, laws: {} }, load('kotoba-liked', {})),
    like = (kind, k) => {
      if (liked[kind][k]) delete liked[kind][k];
      else liked[kind][k] = Date.now();
      store.set('kotoba-liked', JSON.stringify(liked));
      return !!liked[kind][k];
    };
  let record = Number(store.get('kotoba-best')) || 0;
  const pack = t => ({
      words: t.words,
      name: t.name,
      line: t.line,
      color: t.color,
      parts: t.parts,
      spec: t.spec,
      looks: t.looks,
      notes: t.notes,
      picked: t.picked,
      mult: +t.mult.toFixed(3),
      rules: t.rules,
      by: t.by,
      fights: t.trial.fights,
      wins: t.wins || 0,
      best: t.best || 0,
      made: t.made, // tools forged before these two were kept have neither
      lost: t.lost,
      far: t.far,
    }),
    keep = () => store.set('kotoba-book', JSON.stringify(book.map(pack)));
  // The furthest fight a tool has been taken into. Tools from before bosses were kept only know their furthest win; the one that won just before the record also stood in the record fight.
  const peak = t => (t.far ? t.far.n : record > 3 && t.best === record - 1 ? record : t.best || 0);
  // The run itself, so that a page that is loaded again can go on.
  const sign = t => t && [t.name, t.words],
    find = s => (s && book.find(t => t.name === s[0] && t.words === s[1])) || null;
  function saveRun() {
    if (run.demo || !round) return;
    own = true;
    kept = Object.assign(boss(), {
      endless,
      fooled,
      help,
      tally,
      tool: sign(tool),
      cast: cast.map(c => Object.assign({}, c, { W: short(c.W) })),
      done: done.map(d => Object.assign({}, d, { tool: sign(d.tool) })),
    });
    store.set('kotoba-run', JSON.stringify(kept));
  }
  kept = whole(load('kotoba-run', null));
  if (
    kept &&
    !(Array.isArray(kept.cast) && Array.isArray(kept.done) && kept.cast.every(c => c.W && c.W.length === BRAIN.prior.length))
  )
    kept = null;
  function goOn() {
    become(kept);
    own = true;
    endless = !!kept.endless;
    fooled = kept.fooled || 0;
    help = kept.help || LEVEL[level];
    tally = kept.tally && kept.tally.turns > 0 && LEVEL[kept.tally.level] ? Object.assign({}, kept.tally) : null;
    cast = kept.cast.map(c => Object.assign({}, c, { W: Float64Array.from(c.W) }));
    done = kept.done.map(d => Object.assign({}, d, { tool: find(d.tool) }));
    tool = find(kept.tool);
    ask(true);
  }
  // Tools forged under older rules get new trial fights, so none of them is left too strong or too weak.
  for (const t of book)
    if (t.rules !== RULES)
      pool.run('trial', [{ spec: t.spec, theta: BRAIN.theta }]).then(([r]) => {
        t.trial = r;
        t.mult = r.mult;
        t.built = S.build(t.spec, r.mult);
        t.rules = RULES;
        keep();
      });
  const meet = (kind, k) => {
      if (run.demo || !k || seen[kind][k]) return false;
      seen[kind][k] = 1;
      store.set('kotoba-seen', JSON.stringify(seen));
      return true;
    },
    count = kind => Object.keys(seen[kind]).length,
    rise = (i, up = grew) => `+${Math.round(S.MORE[i] * 100 * up[i])}%`,
    grown = (sep, short, up = grew) =>
      up
        .map((n, i) => n && Lex.GROW[S.GROW[i]][short ? 1 : 0] + rise(i, up))
        .filter(Boolean)
        .join(sep);
  function reach(n) {
    if (n > record && !run.demo) {
      record = n;
      store.set('kotoba-best', String(n));
    }
  }

  function ask(first) {
    show('start');
    world.hold(null);
    world.wash();
    world.clearThings();
    world.write('');
    f = S.fight(S.build({}), 1);
    const tall = innerWidth < innerHeight;
    f.P.y = tall ? 0.6 : 3.4;
    f.P.x = tall ? -1.5 : 0;
    f.B.y = tall ? -3 : -1.6;
    f.B.x = tall ? 0.35 : 1.9;
    $('big').textContent = round ? `第${round + 1}戦` : 'ことば鍛冶';
    $('lead').textContent = round
      ? `オボエは強くなった。${grown('、')}。`
      : `ことばで道具を打ち、\nきみの戦い方を覚える敵に挑む3回戦。${record > 3 ? `\n最高記録は第${record}戦。` : ''}`;
    offer();
    $('watch').hidden = round > 0;
    $('toBook').hidden = !book.length;
    $('toBook').textContent = `道具帳（${book.length}）`;
    $('toZukan').textContent = `技図鑑（${count('forms')}/${S.FORMS.length}）`;
    Board.top(round && tally ? tally.level : level);
    // One way back in: the run that was left, or else the furthest fight of all.
    const top = !round && !kept && book.reduce((a, t) => (peak(t) > (a ? peak(a) : 3) ? t : a), null);
    $('cont').hidden = !(kept && !own) && !top;
    if (kept && !own) {
      $('cont').textContent = `第${kept.n}戦から続ける`;
      if (kept.tool) $('cont').append(mk('small', `前は「${kept.tool[0]}」で戦った`));
      $('cont').onclick = () => {
        Sound.wake();
        goOn();
      };
    } else if (top) {
      $('cont').textContent = `最高記録の第${peak(top)}戦に挑む`;
      $('cont').append(mk('small', `「${top.name}」で戦う`));
      $('cont').onclick = () => {
        Sound.wake();
        rematch(top);
      };
    }
    $('hint').hidden = !round;
    if (round) {
      const way = expects();
      $('hint').textContent =
        `オボエは「${(past[past.length - 1] || tool).name}」との戦い方を覚えた。${way < 0 ? '' : `きみは${Habits.RUN[way]}、と読んでいる。`}`;
    }
    $('same').hidden = !tool || !round;
    if (tool) $('same').textContent = `「${tool.name}」のまま戦う`;
    $('err').hidden = true;
    if (first) $('words').value = '';
    ready();
  }
  // Two smiths. Claude writes the tool when this page may ask it; otherwise the one in smith.js reads the words on this device. Nobody is ever kept from writing.
  let sample = null,
    refused = false;
  const tried = {},
    ready = () => {
      $('whoReads').textContent =
        sample && !refused ? 'Claudeが読んで、道具を設計します。' : 'この端末の職人が読んで、道具を設計します。';
    };
  if (window.claude && claude.use)
    claude
      .use('sample')
      .then(s => {
        sample = s;
        ready();
      })
      .catch(() => {}); // it may arrive late, and then Claude takes over

  let deck = [];
  function offer() {
    const out = [];
    while (out.length < 4) {
      if (!deck.length) {
        deck = Forge.SAMPLES.map((_, k) => k);
        for (let k = deck.length - 1; k > 0; k--) {
          const q = Math.floor(Math.random() * (k + 1));
          [deck[k], deck[q]] = [deck[q], deck[k]];
        }
        deck = deck.filter(k => !out.includes(k));
      }
      out.push(deck.pop());
    }
    $('ideas').replaceChildren(
      ...out.map(k => {
        const t = Forge.SAMPLES[k],
          b = mk('button', t.words);
        b.type = 'button';
        b.onclick = () => {
          Sound.wake();
          strike(t.words, t);
        };
        return b;
      }),
    );
  }
  $('more').onclick = () => offer();
  $('draw').onclick = () => {
    Sound.wake();
    $('words').value = Lex.draw();
    $('err').hidden = true;
    Sound.play('pop', 0.5, 1.2);
  };
  $('form').addEventListener('submit', e => {
    e.preventDefault();
    Sound.wake();
    const w = $('words').value.trim();
    if (!w) {
      $('err').textContent = '道具のことばを書いてね。';
      $('err').hidden = false;
      $('words').focus();
      return;
    }
    strike(w);
  });
  $('words').addEventListener('keydown', e => {
    if (e.key === 'Enter' && !e.isComposing && !e.shiftKey) {
      e.preventDefault();
      $('form').requestSubmit();
    }
  });

  // ---------------------------------------------------------------- forging
  async function strike(words, made, mix) {
    const me = (busy = {}),
      stop = new AbortController();
    me.stop = stop;
    show('forge');
    $('tName').textContent = '鍛えています…';
    $('tLine').textContent = `「${words}」`;
    $('tActs').replaceChildren();
    $('tFrom').replaceChildren();
    $('tTrial').textContent = '';
    $('fight').hidden = $('quick').hidden = true;
    $('tWho').textContent = '';
    $('redo').textContent = 'やめる';
    f = S.fight(S.build({}), 1);
    f.P.y = 3.4;
    world.hold([
      { shape: 'rod', at: [0, 0.2, 0], size: [0.06, 0.7, 0.06], color: '#8a5a34', turn: [0, 0, 0] },
      { shape: 'box', at: [0, 0.55, 0.02], size: [0.2, 0.2, 0.4], color: '#5a6070', turn: [0, 0, 0] },
    ]);
    lettersReady(words);
    try {
      let t = null,
        by = made ? 'sample' : 'here',
        why = '';
      if (made) t = Forge.tidy(JSON.parse(JSON.stringify(made)), words);
      else if (sample && !refused && !run.demo) {
        const look = p => {
          if (busy !== me || mode !== 'forge') return;
          if (p.name) $('tName').textContent = p.name;
          $('tTrial').textContent = p.verbs.length
            ? `技を決めています：${p.verbs.join('、')}`
            : p.parts
              ? `形を組んでいます：部品${p.parts}個`
              : '';
        };
        $('tFrom').replaceChildren(
          ...Smith.glance(words).map(q =>
            li([
              ['b', q[0]],
              ['span', q[1]],
            ]),
          ),
        );
        $('tWho').textContent = 'Claudeが読んでいます';
        const hurry = new Promise((_, no) => {
          $('quick').onclick = () => {
            stop.abort();
            no({ code: 'hurry' });
          };
        });
        setTimeout(() => {
          if (busy === me && mode === 'forge' && !t) $('quick').hidden = false;
        }, 4000);
        try {
          t = await Promise.race([Forge.forge(words, sample, stop.signal, look, mix), hurry]);
          by = 'claude';
          trusted = true;
        } catch (e) {
          if (busy !== me) return;
          const c = e && e.code;
          if (c === 'not_granted') refused = true;
          why =
            c === 'hurry'
              ? ''
              : c === 'not_granted'
                ? 'Claudeを使わない設定なので、'
                : c === 'rate_limited'
                  ? 'Claudeが混みあっているので、'
                  : 'Claudeの答えが道具にならなかったので、';
        }
        $('quick').hidden = true;
      }
      if (busy !== me) return;
      if (!t) {
        t = Forge.tidy(mix ? Forge.blend(...mix) : Smith.forge(words, tried[words] || 0), words);
        tried[words] = (tried[words] || 0) + 1;
      } // the second try with the same words comes out differently
      t.by = by;
      t.why = why;
      if (by === 'claude') $('tTrial').textContent = '試し打ちをしています…';
      else await new Promise(r => setTimeout(r, 1300));
      const [r] = await pool.run('trial', [{ spec: t.spec, theta: BRAIN.theta }]);
      if (busy !== me) return;
      t.trial = r;
      t.mult = r.mult;
      t.rules = RULES;
      t.built = S.build(t.spec, r.mult);
      tool = t;
      t.wins = t.best = t.lost = 0;
      t.made = Date.now();
      if (run.demo) {
        reveal();
        return;
      }
      const old = book.findIndex(b => b.name === t.name && b.words === t.words);
      if (old >= 0) {
        for (const k of ['wins', 'best', 'lost', 'made', 'far']) t[k] = book[old][k];
        book.splice(old, 1);
      }
      const shape = by === 'here' ? t.picked.filter(q => /^字の姿/.test(q[1])).length : 0;
      jot('打った', {
        memo: `${made ? '見本' : mix ? '混ぜた' : 'ことば'}、${[...words].length}文字、読めた${t.picked.length - shape}、読めない${shape}`,
      });
      book.unshift(t);
      if (book.length > 40) {
        const top = book.reduce((a, b) => (peak(b) > peak(a) ? b : a)); // the oldest makes room, but never the one with the record
        book.splice(book[40] === top ? 39 : 40, 1);
      }
      keep();
      reveal();
    } catch (e) {
      if (busy !== me) return;
      busy = null;
      ask();
      $('words').value = words;
      $('err').textContent = 'うまく形になりませんでした。もう一度打つか、ことばを変えてみて。';
      $('err').hidden = false;
    }
  }
  const lettersReady = w =>
    (document.fonts ? document.fonts.load('800 40px "Shippori Mincho B1"', w).catch(() => {}) : Promise.resolve()).then(() => {
      if (mode === 'forge' || mode === 'tool' || mode === 'fight') world.write(w);
    });
  // The moves of a tool as rows. fresh: also notes what is new, for the picture book. facts: a line about each move, by its place.
  function card(t, fresh, facts = []) {
    const rows = [0, 1, 2]
      .filter(i => t.built.acts[i])
      .map(i => {
        const a = i === 2 ? t.spec.special : t.spec.actions[i],
          F = Lex.FORMS[a.form],
          e = document.createElement('li'),
          b = mk('b', a.verb),
          s = mk('span', i === 2 ? `奥義／${F[0]}` : `${F[0]}／${t.built.acts[i].cd.toFixed(1)}秒`);
        if (i === 2) e.className = 'best';
        if (fresh && meet('forms', a.form)) b.append(mk('em', '新しい技'));
        for (const k of Object.keys(a.effects)) {
          if (fresh) meet('effects', k);
          const c = mk('i', Lex.EFFECTS[k][0], 'chip');
          c.title = Lex.EFFECTS[k][1];
          s.append(c);
        }
        e.append(
          b,
          s,
          ...(facts[i] ? [mk('p', facts[i], 'fact')] : []),
          mk(
            'small',
            [
              t.notes[i],
              i < 2 && S.CLOSE.has(a.form) && '攻撃中はもらうダメージが半分',
              ...Object.keys(a.effects).map(k => Lex.EFFECTS[k][1]),
            ]
              .filter(Boolean)
              .join('。'),
          ),
        );
        return e;
      });
    const q = Lex.QUIRKS[t.spec.quirk];
    if (q) {
      const e = document.createElement('li'),
        b = mk('b', q[0]);
      if (fresh && meet('quirks', t.spec.quirk)) b.append(mk('em', '新しいくせ'));
      e.append(b, mk('span', 'くせ'), mk('small', q[1]));
      rows.push(e);
    }
    const w = Lex.LAWS[t.spec.law];
    if (w) {
      const e = document.createElement('li'),
        b = mk('b', w[0]);
      e.className = 'law';
      if (fresh && meet('laws', t.spec.law)) b.append(mk('em', '新しい理'));
      e.append(b, mk('span', '理（ことわり）'), mk('small', w[1]));
      rows.unshift(e);
    }
    return rows;
  }
  const BY = { claude: 'Claudeが設計', here: 'この端末の職人が設計', sample: '見本の道具' };
  const balance = t => {
    const r = t.trial,
      how =
        r.mult > 1.12
          ? `強すぎたので、力を${Math.round(100 / r.mult)}%に抑えた`
          : r.mult < 0.89
            ? `弱かったので、力を${(1 / r.mult).toFixed(1)}倍に上げた`
            : 'ちょうどいい強さだった';
    return `試し打ち${r.fights}回。${how}。足の速さは${Math.round((t.built.speed / 5.3) * 100)}%。`;
  };
  const from = t =>
    t.picked.map(q =>
      li([
        ['b', q[0]],
        ['span', q[1]],
      ]),
    );
  function reveal() {
    const t = tool;
    show('tool');
    beat = 0;
    world.hold(t.parts);
    Sound.play('stamp', 1);
    world.burst(0.35, 1, f.P.y + 0.3, 26, [t.color, '#ffffff', '#ffc21a'], { v: 4, up: 5 });
    $('tName').textContent = t.name;
    $('tLine').textContent = t.line;
    $('tWho').textContent = t.why ? `${t.why}この端末の職人が打ちました` : BY[t.by] || '';
    $('tFrom').replaceChildren(...from(t));
    $('tActs').replaceChildren(...card(t, true));
    $('tTrial').textContent = balance(t);
    document.querySelector('#tool .roll').scrollTop = 0;
    $('fight').hidden = false;
    $('redo').textContent = '打ち直す';
    $('fight').focus({ preventScroll: true });
  }
  $('redo').onclick = () => {
    if (mode === 'look') {
      closeLook();
      return;
    }
    if (busy && busy.stop) busy.stop.abort();
    busy = null;
    const w = tool && mode === 'tool' ? tool.words : '';
    ask();
    if (w) $('words').value = w;
  };
  $('same').onclick = () => {
    Sound.wake();
    world.hold(tool.parts);
    lettersReady(tool.words);
    begin();
  };
  $('fight').onclick = () => {
    if (mode === 'look') take(looking.t);
    else begin();
  };

  // ---------------------------------------------------------------- the player's own tools, and the picture book of moves
  let chosen = null,
    first2 = null,
    sureDrop = false;
  function openBook(t) {
    show('book');
    chosen = t && book.includes(t) ? t : book[0];
    sureDrop = false;
    f.P.y = 3.4;
    beat = 0;
    $('bSay').textContent = first2 ? `「${first2.name}」と混ぜる道具を選んでね。` : '打った道具は、また使える。混ぜてもいい。';
    $('bMix').textContent = first2 ? 'これと混ぜる' : '混ぜる';
    $('bMix').disabled = book.length < 2 || chosen === first2;
    $('bUse').hidden = !!first2;
    $('bTop').hidden = !!first2 || !chosen || peak(chosen) < 2;
    if (chosen) $('bTop').textContent = `第${peak(chosen)}戦に挑む`;
    $('bDrop').hidden = !!first2;
    $('bDrop').textContent = 'この道具を捨てる';
    if (chosen) world.hold(chosen.parts);
    $('shelf').replaceChildren(
      ...book.map(b => {
        const e = document.createElement('li'),
          q = document.createElement('button'),
          c = document.createElement('i'),
          d = document.createElement('div');
        q.type = 'button';
        c.style.background = b.color;
        d.append(
          mk('b', b.name),
          mk(
            'small',
            [
              ...b.built.acts.map((a, i) => a && (i === 2 ? b.spec.special : b.spec.actions[i]).verb).filter(Boolean),
              b.spec.quirk && Lex.QUIRKS[b.spec.quirk][0],
              b.spec.law && `理「${Lex.LAWS[b.spec.law][0]}」`,
            ]
              .filter(Boolean)
              .join('・'),
          ),
        );
        q.append(c, d, mk('span', b.wins ? `${b.wins}勝` : ''));
        q.setAttribute('aria-pressed', b === chosen);
        q.onclick = () => {
          const y = document.querySelector('#book .roll').scrollTop;
          openBook(b);
          document.querySelector('#book .roll').scrollTop = y;
        };
        e.append(q);
        return e;
      }),
    );
  }
  $('toBook').onclick = () => {
    Sound.wake();
    first2 = null;
    openBook();
  };
  $('bBack').onclick = () => {
    if (first2) {
      const t = first2;
      first2 = null;
      openBook(t);
    } else ask();
  };
  // Straight into the fight with a tool from the notebook.
  function take(t) {
    looking = null;
    tool = t;
    world.hold(t.parts);
    lettersReady(t.words);
    begin();
  }
  $('bUse').onclick = () => {
    if (chosen) take(chosen);
  };

  // Back to the furthest boss a tool has met. The run that is in the store stays there until this one is won.
  function rematch(t) {
    if (!t.far) {
      raise(t);
      return;
    }
    become(t.far);
    own = false;
    endless = true;
    tally = null;
    fooled = 0;
    help = LEVEL[level];
    cast = [];
    done = [];
    take(t);
  }
  // Older versions did not keep the boss. So it is raised again: as many practices as it had, against the same tool.
  async function raise(t) {
    const me = (busy = {}),
      n = peak(t),
      from = mode,
      up0 = S.GROW.map(() => 0);
    show('train');
    world.clearThings();
    $('trTitle').textContent = `第${n}戦のオボエを育て直している`;
    $('trLead').textContent =
      `前の版は、オボエを保存していなかった。「${t.name}」を相手に、${n - 1}回分の練習をやり直す。1分くらいかかる。`;
    $('raised').hidden = false;
    document.querySelector('#train .pair').hidden = true;
    $('raGo').hidden = true;
    $('raStop').textContent = 'やめる';
    learnt = 0;
    const tell = (k, up) => {
      $('raBar').style.transform = `scaleX(${k / (n - 1)})`;
      $('raHow').textContent = k
        ? `${k}回分が終わった。${grown('、', false, up).replace(/\+/g, '\u2060+')}`
        : 'まだ何も覚えていない。';
    };
    tell(0, up0);
    $('raStop').onclick = () => {
      busy = null;
      if (from === 'start') ask();
      else openBook(t);
    };
    startFilms();
    let k = 0;
    const b = await Coach.raise(
      Float64Array.from(BRAIN.theta),
      { id: `r${Date.now()}`, W: Float64Array.from(BRAIN.prior), spec: t.spec, mult: t.mult },
      n - 1,
      pool,
      {
        fights: RAISE,
        seed: 1 + Math.floor(Math.random() * 1e5),
        stop: () => busy !== me,
        time: 90000,
        onGen: (_, film) => busy === me && showFilm(k++, film),
        onStep: (i, up) => {
          if (busy !== me) return;
          learnt = i / (n - 1);
          tell(i, up);
        },
      },
    );
    if (busy !== me) return;
    busy = null;
    t.far = {
      n,
      genes: short(b.theta),
      grew: b.up,
      lately: b.lately,
      known: null,
      line: '',
      past: [{ name: t.name, words: t.words, parts: t.parts }],
    };
    keep();
    $('trTitle').textContent = `第${n}戦のオボエを育て直した`;
    $('trLead').textContent =
      `${b.fights.toLocaleString()}回戦って、体も前と同じ${n - 1}回伸ばした。戦い方は、前とは少しちがう。`;
    $('raGo').textContent = `第${n}戦に挑む`;
    $('raGo').hidden = false;
    $('raGo').onclick = () => {
      Sound.wake();
      rematch(t);
    };
    $('raStop').textContent = 'もどる';
    Sound.play('stamp', 1);
    $('raGo').focus({ preventScroll: true });
  }

  // One tool in full: the player's own words, what each word became, every move with measured numbers, and how it has done. back: returns to the page it was opened from. use: it may be taken into the next fight from here.
  let looking = null;
  const REACH = r => (r < 2.6 ? '近い' : r < 5.2 ? '中くらい' : '遠い');
  function openLook(t, back, use) {
    looking = { t, back, use, f, tool, rows };
    showLook();
    document.querySelector('#tool .roll').scrollTop = 0;
  }
  function showLook() {
    const { t, use } = looking,
      day = t.made && new Date(t.made),
      hurt = Guide.Show.measure(t);
    show('look');
    f.P.y = 3.4;
    beat = 0;
    world.hold(t.parts);
    $('tWho').textContent = [BY[t.by], day && `${day.getMonth() + 1}月${day.getDate()}日に打った`].filter(Boolean).join('・');
    $('tName').textContent = t.name;
    $('tLine').textContent = t.line;
    $('tWords').replaceChildren(mk('span', 'きみのことば'), mk('b', quote(t.words || t.name)));
    $('tPast').textContent =
      (t.lost === undefined
        ? t.wins
          ? `これまで${t.wins}勝`
          : '勝ちはまだない'
        : t.wins || t.lost
          ? `これまで${t.wins}勝${t.lost}敗`
          : 'まだ戦っていない') + (t.best ? `。いちばん先で勝ったのは第${t.best}戦。` : '。');
    $('tFrom').replaceChildren(...from(t));
    $('tActs').replaceChildren(
      ...card(
        t,
        false,
        t.built.acts.map((a, i) =>
          a
            ? [
                hurt[i] >= 1 && `${i === 2 ? '1回' : '10秒'}で${Math.round(hurt[i])}ダメージ`,
                hurt[i] >= 1 && a.form !== 'self' && a.form !== 'guard' && `届く距離は${REACH(a.use - 0.76)}`,
              ]
                .filter(Boolean)
                .join('、')
            : '',
        ),
      ),
    );
    $('tTrial').textContent = `${balance(t)}ダメージは、動かない相手に使い続けたときの数。第1戦のオボエの体力は260。`;
    $('fight').hidden = !use;
    $('tTop').hidden = !use || peak(t) < 2;
    $('tTop').textContent = `第${peak(t)}戦に挑む`;
    $('quick').hidden = true;
    $('redo').textContent = 'もどる';
  }
  function closeLook() {
    const q = looking;
    looking = null;
    ({ f, tool, rows } = q);
    q.back();
  }
  // The smith performs every move in turn, and the page comes back.
  $('tShow').onclick = () => {
    const roll = document.querySelector('#tool .roll'),
      y = roll.scrollTop;
    Sound.wake();
    Guide.Show.start(looking.t, () => {
      ({ f, tool, rows } = looking);
      world.clearThings();
      world.wash();
      world.write('');
      showLook();
      roll.scrollTop = y;
    });
  };
  $('tTop').onclick = () => {
    const { t } = looking;
    Sound.wake();
    looking = null;
    rematch(t);
  };
  $('bTop').onclick = () => {
    Sound.wake();
    if (chosen) rematch(chosen);
  };
  $('bLook').onclick = () => {
    if (!chosen) return;
    const t = chosen,
      roll = document.querySelector('#book .roll'),
      y = roll.scrollTop;
    openLook(
      t,
      () => {
        openBook(t);
        roll.scrollTop = y;
      },
      !first2,
    );
  };
  $('bDrop').onclick = () => {
    if (!sureDrop) {
      sureDrop = true;
      $('bDrop').textContent = 'もう一度押すと捨てる';
      return;
    }
    book = book.filter(b => b !== chosen);
    keep();
    if (book.length) openBook();
    else ask();
  };
  $('bMix').onclick = () => {
    if (!first2) {
      first2 = chosen;
      openBook(book.find(b => b !== first2));
      return;
    }
    const a = first2,
      b = chosen,
      w = `${a.name}と${b.name}を混ぜた道具`;
    first2 = null;
    strike(w, null, [a, b]);
  };
  const TABS = [
    ['forms', '技', () => S.FORMS.map(k => [k, ...Lex.FORMS[k]])],
    ['effects', '効果', () => S.EFFECTS.map(k => [k, ...Lex.EFFECTS[k]])],
    ['quirks', 'くせ', () => Object.keys(S.QUIRKS).map(k => [k, ...Lex.QUIRKS[k]])],
    ['combos', '連携', () => S.COMBOS.map(k => [k, k, Lex.COMBOS[k], ''])],
    ['laws', '理', () => Object.keys(S.LAWS).map(k => [k, ...Lex.LAWS[k]])],
  ];
  // The tools in the notebook that have this feature.
  const having = (kind, k) =>
    book.filter(({ spec: s }) => {
      const A = [...s.actions, s.special];
      if (kind === 'forms') return A.some(a => a.form === k);
      if (kind === 'effects') return A.some(a => a.effects[k]);
      return kind === 'quirks' ? s.quirk === k : kind === 'laws' && s.law === k;
    });
  const STAR =
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.2l2.7 5.6 6.1.8-4.5 4.3 1.1 6.1L12 17l-5.4 3 1.1-6.1L3.2 9.6l6.1-.8z"/></svg>';
  function entry(kind, type, [k, name, how, words], mine) {
    const got = seen[kind][k] || mine,
      what = how.replace(/（[^）]*[a-z]{3}[^）]*）/g, ''), // the brackets with English names are notes for Claude
      e = mk('li', undefined, got ? '' : 'no'),
      title = got ? (kind === 'effects' ? `${name}　${what}` : name) : '？？？';
    e.append(mk('b', title));
    if (got) {
      const b = mk('button', undefined, 'star');
      b.type = 'button';
      b.innerHTML = STAR;
      b.setAttribute('aria-label', `「${title}」をお気に入りに入れる`);
      b.setAttribute('aria-pressed', !!liked[kind][k]);
      b.onclick = () => {
        const on = like(kind, k);
        b.setAttribute('aria-pressed', on);
        $('likes').textContent = likes();
        if (on) Sound.play('stamp', 0.5, 1.5);
      };
      e.append(b);
    }
    if (mine) e.prepend(mk('i', type, 'chip'));
    if (got && kind !== 'effects') e.append(mk('span', what));
    if (words) e.append(mk('small', got ? `出やすいことば：${words}` : `ヒント：${words.split('、')[0]}`));
    else if (!got) e.append(mk('small', `ヒント：${what}`));
    if (mine) {
      const own = having(kind, k);
      if (own.length) {
        const s = mk('small', '持っている道具：', 'own');
        for (const t of own.slice(0, 3)) {
          const b = mk('button', t.name, 'to');
          b.type = 'button';
          b.onclick = () => {
            const y = $('cards').scrollTop;
            openLook(
              t,
              () => {
                openZukan(TABS.length);
                $('cards').scrollTop = y;
              },
              true,
            );
          };
          s.append(b);
        }
        if (own.length > 3) s.append(`ほか${own.length - 3}つ`);
        e.append(s);
      }
    }
    return e;
  }
  const likes = () => `お気に入り ${TABS.reduce((n, [k]) => n + Object.keys(liked[k]).length, 0)}`;
  // The last tab holds everything starred, newest first within its kind. An entry stays on the page after its star is taken away, so a slip can be undone.
  function openZukan(tab = 0) {
    show('zukan');
    const all = TABS.map(([k, n, l], i) => {
        const b = mk('button', `${n} ${count(k)}/${l().length}`);
        b.onclick = () => openZukan(i);
        return b;
      }),
      own = mk('button', likes());
    own.id = 'likes';
    own.onclick = () => openZukan(TABS.length);
    all.push(own);
    all.forEach((b, i) => {
      b.type = 'button';
      b.setAttribute('aria-pressed', i === tab);
    });
    $('tabs').replaceChildren(...all);
    const rows = TABS[tab]
      ? TABS[tab][2]().map(x => entry(TABS[tab][0], '', x))
      : TABS.flatMap(([kind, n, l]) =>
          l()
            .filter(([k]) => liked[kind][k])
            .sort((a, b) => liked[kind][b[0]] - liked[kind][a[0]])
            .map(x => entry(kind, n, x, true)),
        );
    if (!rows.length) rows.push(mk('li', '気に入った技や効果の星を押すと、ここに集まる。', 'none'));
    $('cards').replaceChildren(...rows);
    $('cards').scrollTop = 0;
  }
  $('toZukan').onclick = () => {
    Sound.wake();
    openZukan();
  };
  $('zBack').onclick = () => ask();

  // ---------------------------------------------------------------- numbers and words that pop up over the fight
  const pops = Array.from({ length: 26 }, () => {
      const e = document.createElement('b');
      $('pops').append(e);
      return { e, t: 9, life: 1 };
    }),
    sum = { v: 0, t: 0, x: 0, y: 0 };
  function pop(text, x, y, z, cls = '', life = 0.75, color = '') {
    const p = pops.reduce((a, b) => (a.t / a.life > b.t / b.life ? a : b));
    p.e.textContent = text;
    p.e.className = cls;
    p.e.style.color = color;
    p.tilt = cls === 'sfx' ? (Math.random() < 0.5 ? -1 : 1) * (7 + Math.random() * 9) : 0;
    p.t = 0;
    p.life = life;
    p.x = x + (Math.random() - 0.5) * (cls === 'word' ? 0 : 0.9);
    p.y = y;
    p.z = z;
    p.slow = false;
    const word = cls === 'word',
      live = pops.filter(q => q.slow && q.t < q.life),
      size = word ? Math.min(76, Math.max(44, innerWidth * 0.07)) : 26;
    p.slow = word || cls === 'note';
    p.up = p.slow && live.length ? Math.max(...live.map(q => q.up + q.h)) : 0;
    p.h = size + 12;
    p.half = p.slow ? ([...text].length * size) / 2 + 10 : 0;
  }
  function drawPops(dt) {
    for (const p of pops) {
      if (p.t > p.life) {
        if (p.on) {
          p.on = false;
          p.e.style.opacity = 0;
        }
        continue;
      }
      p.t += dt;
      p.on = true;
      const g = p.t / p.life,
        q = world.at(p.x, p.y + g * (p.slow ? 0.5 : 1.1), p.z),
        k = g < 0.12 ? 0.6 + (g / 0.12) * 0.65 : Math.max(1, 1.25 - (g - 0.12) * 2);
      p.e.style.transform = `translate(${(p.slow && p.half * 2 < innerWidth ? Math.min(innerWidth - p.half, Math.max(p.half, q.x)) : q.x).toFixed(1)}px,${(q.y - p.up).toFixed(1)}px) translate(-50%,-50%) scale(${k.toFixed(2)})${p.tilt ? ` rotate(${p.tilt.toFixed(1)}deg)` : ''}`;
      p.e.style.opacity = Math.min(1, (1 - g) * 3);
    }
  }
  const STATE = [
    ['burn', B => B.burnT > 0],
    ['poison', B => B.psn > 0],
    ['wet', B => B.wet > 0],
    ['freeze', B => B.cold > 15 || B.ice > 0],
    ['shock', B => B.shockT > 0],
    ['slow', B => B.slow > 0],
    ['stun', B => B.stun > 0 && B.ice <= 0],
    ['blind', B => B.blind > 0],
    ['weak', B => B.weakT > 0],
    ['mark', B => B.markT > 0],
    ['confuse', B => B.dizzy > 0],
    ['root', B => B.root > 0],
    ['crack', B => B.crackT > 0],
    ['leaf', B => B.leafT > 0],
    ['earth', B => B.dustT > 0],
    ['light', B => B.glow > 0],
    ['dark', B => B.darkT > 0],
  ].map(([k, on]) => {
    const e = mk('li', Lex.EFFECTS[k][0]);
    e.hidden = true;
    $('states').append(e);
    return { e, on, was: false };
  });
  // How to deal with each attack, shown the first two times it comes.
  const TIPS = [
      '',
      '打：まわり全部。はなれる',
      '突：まっすぐ来る。横へよける',
      '弾：3つ飛んでくる。横へ',
      '跳：赤い円から出る',
      '払：前の広い扇形。後ろか、扇の外へ',
      '輪：輪が通る瞬間によける',
      '印：足元に3回落ちる。歩き続ける',
    ],
    told = Array(9).fill(0);
  let tipT = 0,
    firstSp = true;
  // The boss's words in brackets; brackets inside them become double ones.
  const quote = t => `「${t.replace(/「/g, '『').replace(/」/g, '』')}」`;
  function tip(t, s = 1.7) {
    $('tip').textContent = t;
    $('tip').className = 'on';
    tipT = s;
  }

  // ---------------------------------------------------------------- fighting
  const held = new Set(),
    press = { a: false, b: false, c: false, d: false },
    stick = { id: null, x: 0, y: 0, mx: 0, my: 0 };
  const think = () => {
    if (run.think) return run.think(f);
    const o = brain(f);
    Mind.watch(f, genes, o, BRAIN.theta);
    return o;
  };
  let brain = S.brain(genes, S.HEAT, false);
  const touch = matchMedia('(pointer:coarse)').matches;
  let auto = store.get('kotoba-auto') !== '0';
  const autoText = () => {
    $('auto').textContent = `自動攻撃 ${auto ? 'オン' : 'オフ'}`;
    $('auto').setAttribute('aria-pressed', auto);
  };
  autoText();
  $('auto').onclick = () => {
    auto = !auto;
    store.set('kotoba-auto', auto ? '1' : '0');
    autoText();
    $('auto').blur();
  };
  // With automatic attacks the player only moves, dodges and picks the moment for the special move.
  const AWAY = new Set(['dash', 'leap', 'warp', 'ride', 'iai', 'latch', 'hops', 'swap']);
  function wants(i) {
    const a = f.tool.acts[i];
    if (!a || f.P.cd[i] > 0) return false;
    const B = f.B,
      P = f.P,
      d = Math.hypot(B.x - P.x, B.y - P.y),
      k = B.sk,
      risk = !!k && k.n <= S.ATK && k.ph < 2;
    if (a.form === 'guard') return risk && d < 5;
    if (a.form === 'self') return P.hp < P.max * 0.85;
    if (AWAY.has(a.form) && risk) return false;
    if (P.hide && P.hide.t < 0.8 && d > 2.4) return false; // stay hidden until close
    if (a.form === 'whip') return d < a.use && d > a.range * 0.45;
    return d < a.use;
  }
  const HINT = touch ? '左をなぞって動く。赤い印からよける' : 'WASDか矢印で動く。赤い印からよける';
  let opening = false;
  function begin(retry) {
    unpick();
    lift();
    busy = null;
    rows = [];
    const lesson = !!run.lesson && run.lesson.needed();
    f = S.fight(tool.built, run.seed || 1 + Math.floor(Math.random() * 1e9), { loud: true, hero: help, up: grew, mem: known });
    f.help = help;
    world.grow(round);
    brain = S.brain(genes, S.HEAT);
    prev = null;
    left = 0;
    heard = 0;
    hits = 0;
    ending = 0;
    Mind.start();
    Habits.start();
    held.clear();
    press.a = press.b = press.c = press.d = false;
    stick.id = null;
    sum.v = 0;
    slowT = lazy = 0;
    for (const p of pops) p.t = 9;
    reach(round + 1);
    if (!run.demo && !lesson) countTry();
    frames = spent = 0;
    if (lesson) jot('稽古');
    else jot('戦い始め', { turn: tries.filter(q => q.round === round).length + 1 });
    if (!run.demo && round) {
      if (round + 1 >= peak(tool)) {
        tool.far = boss();
        keep();
      }
      if (own) saveRun();
    }
    stick.mx = stick.my = 0;
    world.wash();
    world.clearThings();
    world.hold(tool.parts);
    world.write(tool.words);
    show('fight');
    $('stick').hidden = true;
    $('round').textContent = `第${round + 1}戦`;
    const many = grew.filter(Boolean).length;
    $('foeUp').textContent =
      many > 2 && innerWidth < 700 ? `${Lex.GROW[S.GROW[lately]][1]}${rise(lately)} ほか${many - 1}つ` : grown(' ', true);
    const trait = tool.spec.law
      ? `理：${Lex.LAWS[tool.spec.law][0]}`
      : tool.spec.quirk && !touch
        ? Lex.QUIRKS[tool.spec.quirk][0]
        : '';
    $('meName').textContent = trait ? `${tool.name}（${trait}）` : tool.name;
    const B = tool.spec.actions;
    const label = (id, t) => {
      const b = $(id).querySelector('b');
      b.textContent = t;
      b.style.fontSize = '';
      const room = ($(id).offsetWidth - 14) / [...t].length;
      if (room < parseFloat(getComputedStyle(b).fontSize)) b.style.fontSize = `${Math.max(12, Math.floor(room))}px`;
    };
    $('kB').hidden = !B[1];
    label('kA', B[0].verb);
    if (B[1]) label('kB', B[1].verb);
    label('kC', '奥義');
    for (const id of ['foeLag', 'meLag']) $(id).style.transform = '';
    hud();
    $('cue').classList.remove('low');
    opening = !calm && retry !== true && !lesson;
    document.body.classList.toggle('intro', opening);
    if (opening) {
      world.enter(2.8);
      cue(`第${round + 1}戦`, quote(line), 'low', lately < 0 ? '' : Lex.GROW[S.GROW[lately]][0] + rise(lately));
      if (done.length && done[done.length - 1].lesson) done[done.length - 1].said = line;
      Sound.play('bell', 0.9, 0.5);
    } else {
      world.intro = 0;
      if (lesson) cue('稽古', '');
      else if (run.demo && run.demo.title) cue(run.demo.title, '');
      else cue(`第${round + 1}戦`, run.demo ? '' : HINT);
    }
    Sound.play('stamp', 0.9);
    if (lesson) run.lesson.start();
  }
  // The view into the boss's head: closed until the player asks for it.
  function setMind(on, save = true) {
    Mind.set(on);
    if (on && mode === 'fight') Mind.watch(f, genes, {}, BRAIN.theta); // show the odds at once, not at the boss's next decision
    $('peek').setAttribute('aria-pressed', on);
    world.slide = on && innerWidth > 1000 ? 0.09 : 0;
    if (save) store.set('kotoba-mind', on ? '1' : '0');
  }
  $('peek').onclick = () => {
    setMind(!Mind.on);
    $('peek').blur();
  };
  setMind(store.get('kotoba-mind') === '1', false);
  const KEY = { w: 'u', ArrowUp: 'u', s: 'd', ArrowDown: 'd', a: 'l', ArrowLeft: 'l', d: 'r', ArrowRight: 'r' };
  const skip = () => {
    if (opening && world.intro > 0.45) world.intro = 0.45;
  };
  addEventListener('keydown', e => {
    if (mode !== 'fight' || run.paused || run.pilot) return;
    skip();
    const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    if (KEY[k]) held.add(KEY[k]);
    else if (k === 'j') press.a = true;
    else if (k === 'k') press.b = true;
    else if (k === 'l' || k === 'e') press.c = true;
    else if (k === 'b') {
      if (!e.repeat) setMind(!Mind.on);
    } else if (k === ' ' || k === 'Shift') {
      if (!e.repeat) press.d = true;
    } else return;
    e.preventDefault();
  });
  addEventListener('keyup', e => {
    const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    if (KEY[k]) held.delete(KEY[k]);
    else if (k === 'j') press.a = false;
    else if (k === 'k') press.b = false;
    else if (k === 'l' || k === 'e') press.c = false;
  });
  addEventListener('blur', () => {
    held.clear();
    press.a = press.b = press.c = false;
  });
  // A thumb resting on the screen must never start the phone's own long press (select, copy, translate, zoom). Text can only be picked in the writing box.
  const typing = e => e.target instanceof Element && !!e.target.closest('textarea'),
    tapped = e => e.target instanceof Element && !!e.target.closest('.corner,#auto,#peek,#say,#menu');
  for (const t of ['touchstart', 'touchmove'])
    document.addEventListener(
      t,
      e => {
        if (mode === 'fight' && !tapped(e) && e.cancelable) e.preventDefault();
      },
      { passive: false },
    );
  for (const t of ['selectstart', 'contextmenu', 'dragstart', 'gesturestart'])
    document.addEventListener(t, e => {
      if (!typing(e)) e.preventDefault();
    });
  const letGo = () => {
    stick.id = null;
    stick.mx = stick.my = 0;
    $('stick').hidden = true;
    press.a = press.b = press.c = false;
  };
  addEventListener('blur', letGo);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) letGo();
  });
  const unpick = () => {
    if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur();
    const s = getSelection();
    if (s) s.removeAllRanges();
  };
  const V = $('view');
  V.addEventListener('pointerdown', e => {
    if (mode !== 'fight' || run.pilot) return;
    skip();
    e.preventDefault();
    if (e.pointerType === 'mouse') {
      if (e.button === 2) press.b = true;
      else if (e.button === 1) press.c = true;
      else press.a = true;
      return;
    }
    if (stick.id === null) {
      stick.id = e.pointerId;
      stick.x = e.clientX;
      stick.y = e.clientY;
      stick.mx = stick.my = 0;
      const s = $('stick');
      s.hidden = false;
      s.style.left = `${e.clientX}px`;
      s.style.top = `${e.clientY}px`;
      s.firstChild.style.transform = '';
      try {
        V.setPointerCapture(e.pointerId);
      } catch {
        /* fine */
      }
    }
  });
  V.addEventListener('pointermove', e => {
    if (e.pointerId !== stick.id) return;
    let x = e.clientX - stick.x,
      y = e.clientY - stick.y;
    const d = Math.hypot(x, y);
    if (d > 46) {
      x *= 46 / d;
      y *= 46 / d;
    }
    $('stick').firstChild.style.transform = `translate(${x}px,${y}px)`;
    const q = d < 9 ? 0 : 1;
    stick.mx = (q * x) / 46;
    stick.my = (q * y) / 46;
    if (q) {
      const m = Math.hypot(stick.mx, stick.my);
      if (m < 0.7) {
        stick.mx *= 0.7 / m;
        stick.my *= 0.7 / m;
      }
    }
  });
  const up = e => {
    if (e.pointerType === 'mouse') {
      if (e.button === 2) press.b = false;
      else if (e.button === 1) press.c = false;
      else press.a = false;
    }
    if (e.pointerId === stick.id) {
      stick.id = null;
      stick.mx = stick.my = 0;
      $('stick').hidden = true;
    }
  };
  addEventListener('pointerup', up);
  addEventListener('pointercancel', up);
  for (const [id, k] of [
    ['kA', 'a'],
    ['kB', 'b'],
    ['kC', 'c'],
    ['kD', 'd'],
  ]) {
    const b = $(id);
    b.addEventListener('pointerdown', e => {
      e.preventDefault();
      press[k] = true;
      b.classList.add('on');
      try {
        b.setPointerCapture(e.pointerId);
      } catch {
        /* fine */
      }
    });
    const off = () => {
      if (k !== 'd') press[k] = false;
      b.classList.remove('on');
    };
    b.addEventListener('pointerup', off);
    b.addEventListener('pointercancel', off);
    b.addEventListener('contextmenu', e => e.preventDefault());
  }

  function tick() {
    const I = f.in,
      P = f.P;
    let x, y;
    if (run.pilot) {
      if (f.n % S.THINK === 0) run.pilot(f);
      x = I.mx;
      y = I.my;
    } else {
      x = (held.has('r') ? 1 : 0) - (held.has('l') ? 1 : 0) + stick.mx;
      y = (held.has('d') ? 1 : 0) - (held.has('u') ? 1 : 0) + stick.my;
      I.mx = x;
      I.my = y;
      I.a = press.a || (auto && wants(0));
      I.b = press.b || (auto && !I.a && wants(1));
      I.c = press.c;
      if (press.d) {
        I.d = true;
        press.d = false;
        heard = 4;
      } else if (heard > 0) heard--;
      else I.d = false;
    }
    if (f.n % S.THINK === 0) {
      const m = S.dirOf(f, x, y);
      rows.push({
        s: Float64Array.from(S.heroSees(f, rows.last || 0)),
        m,
        a: I.a ? 1 : 0,
        b: I.b ? 1 : 0,
        c: I.c ? 1 : 0,
        d: I.d ? 1 : 0,
      });
      rows.last = m;
      Habits.look(f, m);
    } // what the boss will study
    prev = { px: P.x, py: P.y, bx: f.B.x, by: f.B.y };
    S.step(f, null, think);
    if (P.roll > 0) I.d = false;
    for (const e of f.ev) {
      const act = e.i !== undefined && tool.looks[e.i];
      world.show(e, f, act || tool.looks[0]);
      hear(e);
      tellMe(e);
      Habits.hear(e, f);
      if (run.hear) run.hear(e);
    }
    f.ev.length = 0;
    if (run.each) run.each(f);
    if (mode !== 'fight') return; // a tour has just ended, and the page behind it is back
    if (f.over) {
      ending = 0;
      tries.push({ tool, round, rows, log: Habits.take(), gap: Coach.gap(f), hp: f.help, won: f.over > 0 });
      if (!run.demo) {
        if (f.over > 0) {
          tool.wins = (tool.wins || 0) + 1;
          tool.best = Math.max(tool.best || 0, round + 1);
          if (tally) {
            const s = tool.spec;
            tally.secs += f.t;
            Rank.win(
              Object.assign({ n: round + 1 }, tally, {
                tool: [s.actions[0].form, (s.actions[1] || {}).form, s.special.form, s.law, s.quirk].map(k => k || '').join(),
              }),
            );
          }
        } else if (tool.lost !== undefined) tool.lost++;
        keep();
        jot(f.over > 0 ? '勝ち' : '負け', {
          turn: tries.filter(q => q.round === round).length,
          secs: f.t,
          me: Math.max(0, f.P.hp / f.P.max),
          foe: Math.max(0, f.B.hp / f.B.max),
          fps: Math.round(frames / spent),
        });
      }
      mode = f.over > 0 ? 'won' : 'down';
      theEnd();
      Sound.play(f.over > 0 ? 'fanfare' : 'crash', 0.8);
      if (navigator.vibrate) navigator.vibrate(f.over > 0 ? [40, 40, 120] : 200);
    }
  }
  // The last picture of a fight: everything else leaves the screen.
  function theEnd() {
    const won = f.over > 0;
    for (const p of pops) p.t = 9;
    document.body.classList.add('fin');
    if (!won || calm) {
      cue(won ? '勝ち！' : '負け…', '');
      return;
    }
    $('fin').replaceChildren(
      ...[
        ['b', '勝ち'],
        ['strong', tool.name],
        ['span', `第${round + 1}戦　${Math.round(f.t)}秒`],
      ].map(([k, t]) => {
        const e = document.createElement(k);
        e.textContent = t;
        return e;
      }),
    );
  }
  const FIRE = {
    swing: ['whoosh', 0.7, 1],
    thrust: ['whoosh', 0.7, 1.4],
    pulse: ['whoosh', 0.9, 0.7],
    spin: ['whoosh', 0.7, 0.9],
    whip: ['whip', 0.8, 1],
    shot: ['pop', 0.7, 1.2],
    split: ['pop', 0.7, 0.9],
    bounce: ['spring', 0.6, 1.2],
    boomerang: ['whoosh', 0.6, 1.2],
    lob: ['pop', 0.6, 0.8],
    drop: ['fall', 0.5, 1],
    rain: ['wind', 0.5, 1.2],
    beam: ['spray', 0.6, 1],
    wave: ['splash', 0.7, 0.8],
    ripple: ['bell', 0.7, 1],
    hook: ['whip', 0.6, 1.3],
    tether: ['chain', 0.7, 1],
    sticky: ['pop', 0.7, 0.7],
    trap: ['stamp', 0.4, 1.5],
    grow: ['pop', 0.6, 0.55],
    zone: ['pop', 0.7, 0.6],
    wall: ['stamp', 0.7, 1],
    trail: ['wind', 0.5, 1.4],
    turret: ['click', 0.8, 0.8],
    helper: ['pop', 0.6, 1.5],
    orbit: ['bell', 0.4, 1.6],
    tornado: ['wind', 0.8, 1],
    roll: ['boom', 0.5, 1.5],
    dash: ['whoosh', 0.9, 1.1],
    leap: ['spring', 0.8, 0.9],
    ride: ['whoosh', 0.8, 0.8],
    guard: ['clang', 0.35, 1.5],
    decoy: ['pop', 0.6, 0.7],
    self: ['pickup', 0.5, 1],
    volley: ['wind', 0.6, 0.7],
    siege: ['chain', 0.7, 1.3],
    portal: ['wind', 0.8, 0.6],
    laser: ['wind', 0.7, 0.45],
    rush: ['whoosh', 0.7, 1.5],
    iai: ['whip', 0.7, 0.8],
    giant: ['boom', 0.6, 0.45],
    erupt: ['stamp', 0.7, 0.7],
    hole: ['wind', 0.9, 0.4],
    realm: ['bell', 0.9, 0.35],
    morph: ['special', 0.7, 1.35],
    stop: ['bell', 0.9, 0.28],
    scatter: ['spray', 0.7, 1.5],
    snipe: ['whip', 0.8, 1.7],
    streak: ['pop', 0.7, 1.3],
    reclaim: ['whoosh', 0.7, 1.25],
    converge: ['whoosh', 0.7, 1.1],
    cross: ['whoosh', 0.6, 0.8],
    latch: ['spring', 0.7, 1.2],
    knock: ['whoosh', 1, 0.6],
    swell: ['wind', 0.6, 0.9],
    swap: ['pop', 0.6, 1.6],
    hops: ['spring', 0.8, 1.1],
    pinball: ['spring', 0.8, 0.7],
    cocoon: ['chain', 0.6, 1.1],
    train: ['bell', 0.7, 0.45],
    pillar: ['special', 0.5, 1.7],
    windmill: ['wind', 0.7, 0.8],
  };
  const TOUCH = {
    burn: ['flame', 0.5, 1],
    freeze: ['ice', 0.4, 1.5],
    wet: ['splash', 0.4, 1.3],
    shock: ['zap', 0.45, 1.2],
    poison: ['splash', 0.3, 0.7],
    root: ['splash', 0.35, 0.6],
    leaf: ['whip', 0.25, 0.6],
    earth: ['stamp', 0.45, 0.7],
    wind: ['wind', 0.35, 1.7],
    light: ['bell', 0.35, 2.2],
    dark: ['fall', 0.35, 0.5],
  };
  let lastTouch = 0;
  function hear(e) {
    if (run.speed > 1 && Math.random() * run.speed > 1) return; // fast-forward: only some of the sounds
    const r = 0.94 + Math.random() * 0.12,
      P = (n, v, k = 1) => Sound.play(n, v, r * k);
    switch (e.k) {
      case 'fire': {
        const q = FIRE[e.form];
        if (q) P(...q);
        break;
      }
      case 'hit':
        hits++;
        P('punch', (e.tick ? 0.6 : 1) * Math.min(1, 0.3 + e.v / 28), e.v > 25 ? 0.8 : 1.12);
        if (e.v > 14 && !e.tick && !calm && run.speed === 1) slowT = 0.05;
        if (clock - lastTouch > 0.22) {
          const k = Object.keys(e.e || {}).find(k => TOUCH[k]);
          if (k) {
            lastTouch = clock;
            P(...TOUCH[k]);
          }
        }
        break;
      case 'slam':
      case 'land':
        P('boom', 0.9);
        break;
      case 'stamp':
        P('stamp', 0.9, 0.8);
        break;
      case 'sweep':
        P('whoosh', 1, 0.55);
        break;
      case 'gong':
        P('bell', 0.9, 0.5);
        break;
      case 'boom':
        P('boom', Math.min(0.85, 0.35 + e.r * 0.13), 1.5 - Math.min(0.5, e.r * 0.12));
        break;
      case 'ouch':
        P('crash', 0.9);
        if (navigator.vibrate) navigator.vibrate(50);
        break;
      case 'parry':
      case 'block':
        P('clang', 0.7);
        break;
      case 'tell':
        if (e.n <= S.ATK) P('stamp', 0.35, 0.8 + e.n * 0.14);
        break;
      case 'spit':
        P('pop', 0.6, 0.6);
        break;
      case 'rush':
      case 'leap':
        P('whoosh', 0.7, 0.6);
        break;
      case 'roll':
        P('whoosh', 0.35, 1.7);
        break;
      case 'jab':
        P('whoosh', e.end ? 0.6 : 0.35, e.end ? 1 : 1.8);
        break;
      case 'whirl':
        P('whoosh', 0.35, 1.4);
        break;
      case 'loose':
        P('pop', 0.6 + e.g * 0.4, 1.3 - e.g * 0.6);
        if (e.g > 0.95) P('zap', 0.4, 0.7);
        break;
      case 'warp':
        P('wind', 0.6, 1.8);
        break;
      case 'burst':
        P('pop', 0.8, 1.5);
        break;
      case 'hop':
        P('spring', 0.3, 1.5);
        break;
      case 'pew':
        P('pop', 0.35, 1.7);
        break;
      case 'yank':
        P('chain', 0.8, 1.2);
        break;
      case 'snap':
        P('whip', 0.4, 1.5);
        break;
      case 'stick':
        P('pop', 0.4, 0.5);
        break;
      case 'special':
        P('special', 1);
        break;
      case 'combo':
        P('bell', 0.8, 1.4);
        P('zap', 0.5, 0.8);
        break;
      case 'ice':
        P('ice', 0.9);
        break;
      case 'jolt':
        P('zap', 0.25, 1.6);
        break;
      case 'strong':
        P('clang', 0.3, 1.9);
        break;
      case 'just':
        P('bell', 0.5, 2);
        break;
      case 'cover':
        P('bell', 0.7, 1.25);
        break;
      case 'fooled':
        P('special', 0.6, 1.5);
        P('zap', 0.5, 1.2);
        break;
      case 'stun':
        P('zap', 0.6, 1.4);
        break;
      case 'heal':
        if (e.v >= 2) P('pickup', 0.3, 1.2);
        break;
      case 'thud':
        P('boom', 0.5, 1.2);
        break;
      case 'rift':
        P('whoosh', 0.45, 1.9);
        break;
      case 'stab':
        P('clang', 0.6, 1.1);
        break;
      case 'door':
        P('wind', 0.35, 1.6);
        break;
      case 'punch':
        P('whoosh', 0.7, 0.8);
        break;
      case 'swallow':
        P('wind', 0.5, 2);
        break;
      case 'slice':
        P('whip', 0.35, 1.9);
        break;
      case 'draw':
        P('whip', 0.6, 1.5);
        break;
      case 'cut':
        P('clang', 0.3, 1.9);
        break;
      case 'quake':
        P('boom', 1, 0.55);
        break;
      case 'spike':
        P('stamp', 0.4, 1.4);
        break;
      case 'crush':
        P('boom', 1, 0.7);
        P('wind', 0.4, 2);
        break;
      case 'blaze':
        P('special', 0.6, 0.7);
        P('spray', 0.6, 0.7);
        break;
      case 'resume':
        P('crash', 0.8, 1.1);
        P('bell', 0.6, 1.4);
        break;
      case 'haunt':
        P('fall', 0.5, 0.4);
        break;
      case 'lead':
        P('bell', 0.35, 1 + e.n * 0.28);
        break;
      case 'pick':
        P('pickup', 0.45, 1.3);
        break;
      case 'cross':
        P('boom', 0.7, 1.1);
        P('whip', 0.4, 0.8);
        break;
      case 'flip':
        P(e.near ? 'whoosh' : 'pop', 0.75, e.near ? 1 : 1.2);
        if (e.up) P('bell', 0.4, 1.8);
        break;
      case 'cling':
        P('stamp', 0.5, 1.5);
        break;
      case 'signal':
        P('click', 0.9, 1.2);
        break;
      case 'fling':
        P('punch', 1, 0.7);
        P('whoosh', 0.8, 0.7);
        break;
      case 'crash':
        P('crash', 0.9, 0.8);
        P('boom', 0.8, 0.8);
        break;
      case 'dig':
        P('stamp', 0.7, 0.6);
        break;
      case 'swap':
        P('wind', 0.7, 1.9);
        P('pop', 0.6, 0.8);
        break;
      case 'reckon':
        P('whip', 0.8, 1);
        break;
      case 'wrap':
        P('chain', 0.9, 0.9);
        break;
      case 'train':
        P('boom', 0.6, 0.5);
        P('whoosh', 1, 0.5);
        break;
      case 'mark':
        P('click', 0.7, 0.7);
        P('bell', 0.4, 1.3);
        break;
      case 'recall':
        P('wind', 0.7, 1.6);
        P('bell', 0.6, 0.9);
        break;
      case 'hide':
        P('wind', 0.6, 2);
        break;
      case 'reveal':
        if (e.hit) P('clang', 0.7, 1.4);
        break;
      case 'sky':
        P('spray', 0.6, 0.6);
        break;
      case 'law':
        if (!e.small) P('bell', 0.5, 1.7);
    }
  }
  let slowT = 0,
    lazy = 0; // slowT: a stop at a heavy hit. lazy: slow motion
  // Big blows are written in the air as sounds, the way a comic does it.
  let lastRoar = -9;
  function roar(text, x, y, z, color) {
    if (clock - lastRoar < 0.7 || run.speed > 1) return;
    lastRoar = clock;
    pop(text, x, y, z, 'sfx', 0.62, color);
  }
  // The special move: its name across the screen, with speed lines. The fight holds its breath meanwhile.
  function cutIn() {
    if (calm || run.speed > 1) return false;
    const c = $('cut'),
      v = tool.spec.special.verb;
    c.style.setProperty('--c', (tool.looks[2] && tool.looks[2].color) || tool.color);
    c.querySelector('b').textContent = v;
    c.querySelector('b').style.fontSize =
      `min(${Math.round(Math.min(118, innerHeight * 0.15))}px, ${(84 / [...v].length).toFixed(1)}vw)`;
    c.querySelector('small').textContent = tool.name;
    c.classList.remove('on');
    void c.offsetWidth;
    c.classList.add('on');
    clearTimeout(cutIn.off);
    cutIn.off = setTimeout(() => c.classList.remove('on'), 860);
    return true;
  }
  // speed lines: thin wedges from the rim toward the middle
  {
    const c = document.createElement('canvas'),
      g = c.getContext('2d'),
      n = 150,
      r = S.rng(5);
    c.width = c.height = 640;
    g.fillStyle = '#fffdf7';
    for (let i = 0; i < n; i++) {
      const a = ((i + r()) / n) * 6.2832,
        w = 0.004 + r() * 0.013,
        q = 190 + r() * 90,
        x = 320 + Math.cos(a) * q,
        y = 320 + Math.sin(a) * q;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(320 + Math.cos(a - w) * 470, 320 + Math.sin(a - w) * 470);
      g.lineTo(320 + Math.cos(a + w) * 470, 320 + Math.sin(a + w) * 470);
      g.fill();
    }
    $('cut').style.setProperty('--rays', `url(${c.toDataURL()})`);
  }
  function tellLaw(e) {
    const say = (t, cls = 'note', life = 0.9) => pop(t, e.x, 2.9, e.y, cls, life);
    switch (e.law) {
      case 'chance':
        if (e.v === 0) say('はずれ');
        else if (e.v >= 2) say(e.v === 3 ? '大当たり 3倍' : `${e.v}倍`);
        break;
      case 'karma':
        say(`因果 ${Math.max(1, Math.round(e.v))}`);
        break;
      case 'interest':
        say('利子が半分に');
        break;
      case 'rewind':
        say('巻き戻し', 'word', 1);
        break;
      case 'void':
        say(e.small ? '無' : '無かったことに');
        break;
      case 'vote':
        say(`賛成${e.v} 反対${5 - e.v}${e.v > 2 ? ' 可決' : ' 否決'}`);
        break;
      case 'oblivion':
        say('忘却', 'word', 1);
        break;
      case 'fate':
        say(`「${KANJI[e.n]}」は無かった`);
        break;
      case 'doom':
        say('終わり', 'word', 1);
    }
  }
  function tellMe(e) {
    const B = f.B,
      P = f.P;
    switch (e.k) {
      case 'hit':
        if (e.tick || e.v < 3) {
          sum.v += e.v;
          sum.x = e.x;
          sum.y = e.y;
        } else {
          pop(Math.round(e.v), e.x, 2.1, e.y, e.v >= 24 ? 'big' : '');
          const el = Magic.main({ eff: e.e });
          if (el && e.v >= 13) roar(Magic.EL[el].word[hits % 2], e.x + (hits % 2 ? 1.5 : -1.5), 1.7, e.y, Magic.EL[el].glow);
        }
        break;
      case 'combo':
        meet('combos', e.name);
        pop(e.name, B.x, 3.4, B.y, 'word', 1.1);
        if (!calm) lazy = Math.max(lazy, 0.25);
        break;
      case 'special':
        if (cutIn()) slowT = 0.42;
        else pop(tool.spec.special.verb, P.x, 2.6, P.y, 'word', 1.2);
        if (!calm) lazy = Math.max(lazy, 0.3);
        break;
      case 'law':
        tellLaw(e);
        break;
      case 'realm':
        if (e.i !== 2) pop('領域', P.x, 2.6, P.y, 'word', 1);
        break;
      case 'halt':
        if (e.i !== 2) pop('時止め', P.x, 2.6, P.y, 'word', 1);
        break;
      case 'resume':
        if (e.v >= 1) pop(Math.round(e.v), B.x, 2.8, B.y, 'big', 1);
        if (!calm) lazy = Math.max(lazy, 0.2);
        break;
      case 'quake':
        roar('ドゴォン', e.x, 1.2, e.y, '#ffd23e');
        break;
      case 'crush':
        roar('グシャッ', e.x, 1.6, e.y, '#c9a8ff');
        break;
      case 'blaze':
        roar('ゴオオォ', P.x + e.ux * 2, 2.2, P.y + e.uy * 2, '#ffffff');
        break;
      case 'lead':
        if (e.n === 3) pop('次は特大', P.x, 2.1, P.y, 'note', 0.8);
        break;
      case 'crash':
        roar('ドガァッ', e.x * 0.85, 1.8, e.y * 0.85, '#ffd23e');
        break;
      case 'train':
        roar('ズドドド', e.x * 0.4, 2.2, e.y * 0.4, '#ffffff');
        break;
      case 'reckon':
        pop(`${e.n}連`, B.x, 3.2, B.y, 'word', 1);
        break;
      case 'signal':
        pop('起爆', P.x, 2.2, P.y, 'note', 0.6);
        break;
      case 'swap':
        pop('入れかわり', e.x, 2.6, e.y, 'note', 0.8);
        break;
      case 'hide':
        pop('見失った', B.x, 3, B.y, 'note', 0.9);
        break;
      case 'reveal':
        if (e.hit) pop('不意打ち', P.x, 2.3, P.y, 'word', 0.8);
        break;
      case 'ouch':
        if (e.soft) pop('こらえた', e.x, 2.1, e.y, 'note', 0.7);
        break;
      case 'just':
        pop('見切り', e.x, 1.9, e.y, 'note', 0.8);
        if (!calm) lazy = Math.max(lazy, 0.3);
        break;
      case 'heal':
        if (e.v >= 2) pop(`+${Math.round(e.v)}`, P.x, 1.8, P.y, 'good');
        break;
      case 'forgot':
        pop(`「${KANJI[e.n]}」を忘れた`, B.x, 3, B.y, 'note', 1.1);
        break;
      case 'mimic':
        pop(`まね「${KANJI[e.n]}」`, P.x, 2, P.y, 'note', 0.9);
        break;
      case 'miss':
        pop('とどかない', P.x, 1.9, P.y, '', 0.6);
        break;
      case 'cover':
        Mind.guess(Habits.RUN[e.d], e.sure);
        if (told[0] < 2) {
          told[0]++;
          tip('金の印は、きみの逃げる先。逆へ！', 2.4);
        }
        if (!calm) lazy = Math.max(lazy, told[0] < 3 ? 0.5 : 0.2);
        break;
      case 'caught':
        pop('読まれた', P.x, 2.3, P.y, 'note', 1);
        break;
      case 'fooled':
        fooled++;
        pop('裏をかいた！', B.x, 3.2, B.y, 'word', 1.2, '#ffd23e');
        if (!calm) lazy = Math.max(lazy, 0.4);
        break;
      case 'tell':
        if (!e.read && TIPS[e.n] && told[e.n] < 2) {
          told[e.n]++;
          tip(TIPS[e.n]);
        }
    }
  }
  const KANJI = ['', '打', '突', '弾', '跳', '払', '輪', '印'];
  function hud() {
    const P = f.P,
      B = f.B,
      a = `scaleX(${Math.max(0, B.hp / B.max)})`,
      b = `scaleX(${Math.max(0, P.hp / P.max)})`;
    $('foeHp').style.transform = $('foeLag').style.transform = a;
    $('meHp').style.transform = $('meLag').style.transform = b;
    const cd = (id, v) => {
      $(id).firstChild.style.transform = `scaleY(${Math.max(0, Math.min(1, v))})`;
    };
    cd('kA', P.cd[0] / f.tool.acts[0].cd);
    if (f.tool.acts[1]) cd('kB', P.cd[1] / f.tool.acts[1].cd);
    cd('kD', P.rollCd / 1.15);
    cd('kC', P.sp);
    $('kC').classList.toggle('full', P.sp >= 1);
    const hot = [0, 1].map(i => !!f.tool.acts[i] && P.cd[i] <= 0 && S.boost(f, i, true) >= 1.25);
    $('kA').classList.toggle('hot', hot[0]);
    $('kB').classList.toggle('hot', hot[1]);
    isHot = hot[0] || hot[1];
    for (const q of STATE) {
      const on = q.on(B);
      if (on !== q.was) {
        q.was = on;
        q.e.hidden = !on;
      }
    }
    guessing();
    if (P.sp >= 1 && firstSp && mode === 'fight') {
      firstSp = false;
      tip(matchMedia('(pointer:coarse)').matches ? '奥義がたまった。「奥義」を押す' : '奥義がたまった。EかLを押す', 3);
    }
  }
  let isHot = false;
  // Which way the boss will expect the player to run in the next fight. -1: it cannot tell yet.
  function expects(runs = known) {
    const m = S.hunch(runs);
    return m.ready && m.sure >= S.HUNCH.least ? m.d : -1;
  }
  // Its guess during the fight, by its health bar. The arrow points where that way lies on the screen right now.
  function guessing() {
    const M = f.mem,
      e = $('read');
    e.hidden = !M.ready;
    if (!M.ready) return;
    const P = f.P,
      sure = M.on ? M.on.sure : M.sure,
      d = M.on ? M.on.d : M.d,
      [x, y] = [
        [P.fx, P.fy],
        [-P.fx, -P.fy],
        [-P.fy, P.fx],
        [P.fy, -P.fx],
      ][d];
    e.className = M.on ? 'on' : sure >= S.HUNCH.least ? 'sure' : '';
    $('readWay').style.transform = `rotate(${Math.round((Math.atan2(y, x) * 180) / Math.PI)}deg)`;
    $('readPct').textContent = `${Math.round(sure * 100)}%`;
  }

  function lose() {
    show('lost');
    const l = f.B.hp / f.B.max;
    $('lostP').textContent =
      f.t >= S.LIMIT - 0.1
        ? '90秒たって、残り体力で負け。もっと攻めてみよう。'
        : l < 0.25
          ? `あと少しだった。オボエの残りは${pct(l)}。`
          : `オボエの残りは${pct(l)}。赤い印が出たら、${matchMedia('(pointer:coarse)').matches ? '「よける」' : 'スペース'}で横へ。`;
    const worst = Habits.worst(Habits.take());
    if (worst && worst.times > 1 && l >= 0.25)
      $('lostP').textContent += ` いちばん効いたのは「${KANJI[worst.n]}」。${TIPS[worst.n].slice(2)}。`;
    const lost = tries.filter(q => q.round === round && !q.won).length;
    $('goOn').hidden = lost < 2 || endless;
    $('goOn').textContent = round > 1 ? 'ここまでの結果を見る' : '負けたまま練習を見る';
    if (Rank.on && tally && round < 2) $('goOn').append(mk('small', '順位表には載らなくなる'));
    $('help').hidden = help >= 2.4;
    $('help').textContent = `体力を${more()}倍にしてもう一度`;
    if (Rank.on && tally && more() > LEVEL.easy) $('help').append(mk('small', '順位表には載らなくなる'));
    else if (Rank.on && tally && tally.level === 'normal') $('help').append(mk('small', '順位表では「やさしい」の記録になる'));
    Board.tell('lostRank', tally);
    if (round > 2) $('lostP').textContent += ` 記録は第${record}戦。`;
    $('again').focus({ preventScroll: true });
  }
  for (const id of ['lostTell', 'endTell']) {
    $(id).hidden = !Tell.mail;
    $(id).onclick = () => Menu.show('mail');
  }
  $('again').onclick = () => begin(true);
  $('other').onclick = () => ask();
  const more = () => (help < 1.5 ? 1.5 : help < 2 ? 2 : 2.4);
  $('help').onclick = () => {
    help = more();
    begin(true);
  };
  $('goOn').onclick = () => {
    tally = null;
    practise();
  };

  // ---------------------------------------------------------------- the boss practises against a copy of the player
  const TESTS = BRAIN.tests,
    RAISE = 64000; // fights to raise a lost boss again, see rematch
  let films = [],
    curve = [],
    learnt = 0; // learnt: how far the practice has come, 0 to 1
  const rough = (id, v) => {
    const s = about(v),
      k = s.startsWith('約') ? 1 : 2;
    $(id).replaceChildren(mk('i', s.slice(0, k)), s.slice(k));
  };
  // body: the last step is what the stronger body added, drawn in black.
  function drawCurve(all = 2, body = false) {
    const e = $('curve'),
      w = e.clientWidth || 300,
      h = 120,
      n = Math.max(all, curve.length),
      X = i => (i / (n - 1)) * (w - 4) + 2,
      Y = v => 8 + (1 - v) * (h - 14),
      sm = curve;
    e.innerHTML = `<line x1="0" x2="${w}" y1="${Y(0)}" y2="${Y(0)}" stroke="#17130f" stroke-width="2"/><line x1="0" x2="${w}" y1="${Y(0.5)}" y2="${Y(0.5)}" stroke="#f3b3a5" stroke-width="2"/><text x="0" y="${Y(0.5) - 5}" font-size="13" font-weight="700" fill="#17130f">50%</text>${sm.length > 1 ? `<polyline points="${sm.map((v, i) => `${X(i).toFixed(1)},${Y(v).toFixed(1)}`).join(' ')}" fill="none" stroke="#e23a22" stroke-width="4" stroke-linejoin="round" stroke-linecap="round"/>` : ''}${
      body
        ? `<polyline points="${sm
            .slice(-2)
            .map((v, i) => `${X(n - 2 + i).toFixed(1)},${Y(v).toFixed(1)}`)
            .join(
              ' ',
            )}" fill="none" stroke="#17130f" stroke-width="4" stroke-linecap="round"/><circle cx="${X(n - 1)}" cy="${Y(sm[n - 1])}" r="5" fill="#17130f"/>`
        : ''
    }`;
  }
  function startFilms() {
    $('films').replaceChildren(
      ...Array.from({ length: 6 }, () => {
        const c = document.createElement('canvas');
        c.width = c.height = 120;
        return c;
      }),
    );
    films = [...$('films').children].map(c => ({ g: c.getContext('2d'), film: null, next: null, t: 0 }));
  }
  function showFilm(k, film) {
    const c = films[k % 6];
    if (!c.film) {
      c.film = film;
      c.t = 0;
    } else c.next = film;
  }
  function drawFilms(dt) {
    films.forEach(c => {
      if (!c.film) return;
      c.t += dt * 26;
      const F = c.film,
        n = F.length / 6,
        i = Math.min(n - 1, Math.floor(c.t)) * 6,
        g = c.g,
        k = 120 / (S.R * 2 + 1),
        p = q => 60 + (F[q] / 10) * k;
      g.fillStyle = '#fffdf7';
      g.fillRect(0, 0, 120, 120);
      g.strokeStyle = '#f3b3a5';
      g.lineWidth = 2;
      g.beginPath();
      g.arc(60, 60, S.R * k, 0, 7);
      g.stroke();
      g.globalAlpha = 0.35;
      for (const [o, col] of [
        [0, '#1f5fd6'],
        [2, '#17130f'],
      ]) {
        g.strokeStyle = col;
        g.lineWidth = 3;
        g.beginPath();
        for (let q = Math.max(0, i - 48); q <= i; q += 6) g.lineTo(p(q + o), p(q + o + 1));
        g.stroke();
      }
      g.globalAlpha = 1;
      g.fillStyle = '#1f5fd6';
      g.beginPath();
      g.arc(p(i), p(i + 1), 5, 0, 7);
      g.fill();
      g.fillStyle = '#17130f';
      g.fillRect(p(i + 2) - 7, p(i + 3) - 7, 14, 14);
      g.fillStyle = '#17130f';
      g.fillRect(0, 0, (120 * Math.max(0, F[i + 5])) / 100, 4);
      g.fillStyle = '#1f5fd6';
      g.fillRect(0, 116, (120 * Math.max(0, F[i + 4])) / 100, 4);
      if (c.t > n + 6 && c.next) {
        c.film = c.next;
        c.next = null;
        c.t = 0;
      }
    });
  }
  function showWays(logs, t) {
    const all = Habits.add(logs),
      verbs = [...t.spec.actions.map(a => a.verb), null, null].slice(0, 2).concat(t.spec.special.verb),
      ways = Habits.read(all, verbs).slice(0, 4);
    if (!$('heat')) {
      const c = mk('canvas');
      c.id = 'heat';
      c.width = c.height = 180;
      c.setAttribute('role', 'img');
      c.setAttribute('aria-label', 'きみがよくいた場所');
      $('ways').before(c);
    }
    Habits.paint($('heat'), all);
    $('ways').replaceChildren(
      ...ways.map(([what, much]) => {
        const e = mk('li', what);
        e.append(mk('b', much));
        return e;
      }),
    );
    return ways;
  }
  // The boss gets its line ready while the next tool is being forged. Claude's answer is used if it comes in time; nobody waits for it.
  function speak(record) {
    const mine = (line = Voice.own(record));
    if (!sample || refused || !trusted || run.demo) return;
    Voice.claude(record, sample, new AbortController().signal)
      .then(said => {
        if (said && line === mine && mode !== 'fight') line = said;
      })
      .catch(() => {}); // its own line is there already
  }
  const raised = i => `${Lex.GROW[S.GROW[i]][0]}+${Math.round(S.MORE[i] * 100)}%`;
  // Which part of its body the boss raised, and how much each of the others would have helped it.
  function showGrowth(tried, not) {
    $('grown').hidden = $('howBody').hidden = !tried.length;
    if (!tried.length) return;
    const top = tried[0],
      low = Math.min(...tried.map(t => t.score)),
      span = top.score - low || 1;
    $('grownWhat').textContent = Lex.GROW[S.GROW[top.i]][0];
    $('grownMuch').textContent = `+${Math.round(S.MORE[top.i] * 100)}%`;
    $('grownHow').textContent = Lex.GROW[S.GROW[top.i]][2];
    $('grownBars').replaceChildren(
      ...S.GROW.map((k, i) => {
        const t = tried.find(q => q.i === i),
          e = mk('li', Lex.GROW[k][1]),
          bar = mk('i', '');
        bar.style.height = t ? `${Math.round(25 + (75 * (t.score - low)) / span)}%` : '0';
        e.className = t === top ? 'on' : t ? '' : 'off';
        e.prepend(bar);
        return e;
      }),
    );
    $('grownNote').textContent =
      grew.reduce((a, n) => a + n, 0) > S.TOP * grew.length
        ? '棒は、きみへの効き目。ここからは、攻撃力と体力だけが伸び続ける。'
        : not >= 0 && tried.length < 5
          ? '棒は、きみへの効き目。同じ所は続けて伸ばせない。'
          : '棒は、きみへの効き目。1つずつ240戦試した。';
  }
  // What the boss made of the way the player runs from its attacks: four arms, one for each way, as long as that way was common.
  function showHunch() {
    const all = known ? known.reduce((a, v) => a + v, 0) : 0,
      way = expects();
    $('hunch').hidden = !all;
    if (!all) return;
    const NS = 'http://www.w3.org/2000/svg',
      top = known.indexOf(Math.max(...known));
    $('hunchMap').replaceChildren(
      ...known.map((v, i) => {
        const p = document.createElementNS(NS, 'path'),
          l = 9 + (19 * v) / Math.max(...known);
        p.setAttribute('d', `M-4 -7V${-l}H-9L0 ${-l - 9}L9 ${-l}H4V-7Z`);
        p.setAttribute('transform', `rotate(${[0, 180, 90, -90][i]})`);
        if (i === top && way >= 0) p.setAttribute('class', 'on');
        return p;
      }),
    );
    $('hunchWhat').textContent = way < 0 ? 'きみの逃げ方は、まだ読めない' : `きみは${Habits.RUN[way]}`;
    $('hunchHow').textContent =
      way < 0
        ? `赤い印が出た${all}回で、行き先がばらばらだった。`
        : `赤い印が出た${all}回のうち${known[way]}回。次は先回りしてくる。逆へ逃げれば、裏をかける。`;
  }
  async function practise() {
    let mine = tries.filter(q => q.tool === tool && q.round === round).slice(-4);
    if (!mine.length) mine = [{ rows, log: Habits.take(), gap: Coach.gap(f), hp: help }];
    const runs = Habits.add(mine.map(q => q.log)).runs,
      enough = runs.reduce((a, v) => a + v, 0) > 4,
      seenRuns = enough ? runs : known && known.map((v, i) => v + runs[i]); // after too few attacks it keeps what it knew
    const seen = mine.flatMap(q => q.rows),
      W = S.fit(seen, BRAIN.prior, Math.max(12, Math.min(40, 16000 / seen.length))),
      t = tool,
      from =
        mine.length > 1
          ? `この道具での${mine.length}戦、${Math.round(seen.length / 10)}秒`
          : `いまの戦いの${Math.round(seen.length / 10)}秒`,
      me = (busy = {}),
      easy = help <= 1 && f.over > 0 && f.P.hp / f.P.max >= 0.5,
      whom = easy ? '「きみのまね」と、もっとうまい人たち' : '「きみのまね」';
    past.push(t);
    cast.push({ id: `c${Date.now()}`, W, spec: t.spec, mult: t.mult, hp: 1.3 * help });
    if (cast.length > 2) cast.shift();
    done.push({ name: t.name, verb: t.spec.actions[0].verb, words: t.words || t.name, t: f.t, won: f.over > 0, tool: t });
    if (round >= 2 && !endless) {
      finish();
      jot('結果', { memo: `${done.filter(d => d.won).length}勝` });
      return;
    }
    show('train');
    $('trTitle').textContent = 'オボエが、きみと練習している';
    $('trLead').textContent = easy
      ? '余裕で勝たれたのがくやしくて、いつもより多く練習しています。'
      : `${from}から「きみのまね」を作り、それを相手に戦い続けています。`;
    $('after').hidden = $('howBody').hidden = $('hunch').hidden = true;
    $('habits').hidden = false;
    const ways = showWays(
      mine.map(q => q.log),
      t,
    );
    $('r0').textContent = '…';
    $('r1').textContent = '';
    $('raised').hidden = true;
    document.querySelector('#train .pair').hidden = false;
    startFilms();
    curve = [];
    drawCurve();
    world.clearThings();
    const latest = [cast[cast.length - 1]];
    latest[0].hp = await Coach.match(genes, latest[0], mine, pool, grew, known);
    if (busy !== me) return;
    // Every number on this screen comes from the same fights against the same copy, so only the boss differs between them.
    const ask = (g, n, body = grew, mem = seenRuns) => Coach.check(g, latest, pool, n, 5e6 + round * 1e5, undefined, body, mem),
      rate = m => m.win / m.n,
      harm = m => Math.min(1, m.hurt / m.n / (100 * latest[0].hp)),
      before = await ask(genes, 240, grew, known);
    if (busy !== me) return;
    rough('r0', rate(before));
    curve = [rate(before)];
    const pain = [harm(before)];
    $('rateOf').textContent = 'きみに勝てる見込み';
    learnt = 0;
    const goal = easy ? 24000 : round ? 14000 : 10000,
      t0 = performance.now(),
      STEPS = 8;
    let k = 0;
    const L = await Coach.learn(genes, Coach.partners(cast, easy), pool, {
      fights: goal,
      seed: run.seed || 1 + Math.floor(Math.random() * 1e5),
      pairs: 20,
      each: 5,
      sigma: 0.25,
      rate: 0.08,
      up: grew,
      mem: seenRuns,
      stop: () => busy !== me || performance.now() - t0 > 18000,
      onStep: async (g, n) => {
        if (busy !== me || n < (goal * curve.length) / STEPS || n >= goal) return;
        const m = await ask(g, 120),
          v = rate(m);
        if (busy !== me) return;
        curve.push(v);
        pain.push(harm(m));
        drawCurve(STEPS + 1);
        rough('r1', v);
      },
      onGen: (r, film) => {
        if (busy !== me) return;
        learnt = Math.min(0.88, r.done / goal);
        $('trLead').textContent = easy
          ? `${r.done.toLocaleString()}戦目。余裕で勝たれたのがくやしくて、いつもより多く練習しています。`
          : `${r.done.toLocaleString()}戦目。${from}から作った「きみのまね」と戦い続けています。`;
        showFilm(k++, film);
      },
    });
    if (busy !== me) return;
    let best = L.theta,
      after = await ask(best, 240);
    const hopeless = rate(before) < 0.03 && rate(after) < 0.03, // then the health it can take tells more than the odds
      worse = hopeless ? harm(after) < harm(before) : after.win < before.win;
    if (worse) {
      best = genes;
      after = before;
    }
    if (busy !== me) return;
    // Then the body: every way to grow is tried against the copy, and the one that works best is kept.
    $('trLead').textContent = '次は体。どこを伸ばせばきみに勝てるか、試しています。';
    const ways5 = await Coach.grow(best, latest[0], pool, grew, lately, seenRuns);
    if (busy !== me) return;
    const body = ways5.length ? ways5[0].up : grew,
      end = await ask(best, 240, body),
      tests = TESTS.map(q => ({ id: `t${q.name}`, style: S.PLAIN, spec: q.spec, mult: q.mult })),
      weak = await Promise.all(tests.map(c => Coach.check(best, [c], pool, 60, 6e6, undefined, body, seenRuns)));
    if (busy !== me) return;
    busy = null;
    curve.push(rate(after), rate(end));
    pain.push(harm(after), harm(end));
    const crushed = rate(before) < 0.03 && rate(end) < 0.03;
    if (crushed) curve = pain;
    drawCurve(2, true); // after a crushing defeat the odds stay near zero, but what it can take from the player still shows what it learned
    done[done.length - 1].lesson =
      `オボエは${L.fights.toLocaleString()}回練習。${crushed ? `きみから奪える体力 ${about(harm(before))}→${about(harm(end))}` : `勝つ見込み ${about(rate(before))}→${about(rate(end))}`}${ways5.length ? `。${raised(ways5[0].i)}` : ''}`
        .replace(/約/g, '約\u2060')
        .replace('→', '\u2060→\u2060'); // the joiners keep a number in one piece at the end of a line
    genes = Float64Array.from(best);
    grew = body;
    known = seenRuns;
    showGrowth(ways5, lately);
    showHunch();
    if (ways5.length) lately = ways5[0].i;
    const last = round++;
    tries = [];
    const w = weak.map((m, i) => [m.win / m.n, TESTS[i].name]).sort((a, b) => a[0] - b[0] || Math.random() - 0.5)[0],
      found = worse
        ? []
        : Coach.changes(before, after, [
            t.spec.actions[0].verb,
            t.spec.actions[1] && t.spec.actions[1].verb,
            t.spec.special.verb,
          ]);
    if (!worse && before.win / before.n > 0.96 && before.t / before.n - after.t / after.n > 2)
      found.unshift(`倒すまでの時間を縮めた（平均${Math.round(before.t / before.n)}秒→${Math.round(after.t / after.n)}秒）`);
    speak({
      name: t.name,
      words: t.words || t.name,
      verbs: [...t.spec.actions, t.spec.special].map(a => a.verb),
      time: done[done.length - 1].t,
      round: last,
      found,
      ways,
      raised: ways5.length ? Lex.GROW[S.GROW[lately]][0] : '',
      way: expects(),
    });
    $('trTitle').textContent = 'オボエが覚えたこと';
    $('trLead').textContent = `${L.fights.toLocaleString()}回、${whom}と戦った。戦い方を覚え、体も1か所だけ伸ばした。`;
    if (crushed) {
      $('rateOf').textContent = 'きみから奪える体力';
      rough('r0', harm(before));
    }
    rough('r1', crushed ? harm(end) : rate(end));
    $('found').replaceChildren(
      ...(found.length ? found : ['今回は、きみの攻略法を見つけられなかった']).map(x => li([['span', x]])),
    );
    $('weak').textContent =
      w[0] > 0.45
        ? `いちばん苦手なのは「${w[1]}」。それでも${about(w[0])}は勝てる。`
        : `いま苦手なのは「${w[1]}」。勝てるのは${about(w[0])}。`;
    $('next').textContent = `第${round + 1}戦の道具を打つ`;
    $('habits').hidden = true;
    $('after').hidden = false;
    world.learned(
      past.slice(-3).map(p => p.name),
      past.slice(-3).map(p => p.parts),
    );
    world.grow(round);
    Sound.play('stamp', 1);
    rows = [];
    saveRun();
    jot('練習を見た', {
      round: last + 1,
      memo: `勝てる見込み${pct(rate(before))}から${pct(rate(end))}${ways5.length ? `、${Lex.GROW[S.GROW[lately]][0]}が伸びた` : ''}`,
    });
    $('next').focus({ preventScroll: true });
  }
  $('next').onclick = () => {
    ask(true);
    if (matchMedia('(pointer:fine)').matches) $('words').focus({ preventScroll: true });
  };
  // The last page: the three tools, and between them how much the boss learned from each fight.
  function finish() {
    busy = null;
    show('end');
    const won = done.filter(d => d.won).length,
      all = won > 2;
    $('endT').textContent = all ? '3回戦、勝ち抜き！' : '3回戦、戦い抜いた！';
    $('endP').textContent = all
      ? 'オボエは2度の練習で、頭も体も強くなった。それを上回ったのは、きみのことばだ。'
      : `勝ったのは${won}戦。別のことばなら、もっと勝てるかもしれない。`;
    if (fooled) $('endP').textContent += `オボエの裏をかいたのは${fooled}回。`;
    $('deeper').hidden = !all;
    $('endL').replaceChildren(
      ...done.flatMap((d, i) => {
        const row = li([
          ['b', d.name],
          ['span', d.won ? `${Math.round(d.t)}秒で勝ち` : '負け'],
          ['small', d.words],
        ]);
        const more = mk('button', 'くわしく', 'to');
        more.type = 'button';
        more.setAttribute('aria-label', `「${d.name}」をくわしく見る`);
        more.onclick = () => {
          const page = document.querySelector('#end .sheet'),
            y = page.scrollTop;
          openLook(
            d.tool,
            () => {
              finish();
              page.scrollTop = y;
            },
            false,
          );
        };
        if (d.tool) row.lastChild.append(more);
        if (!d.lesson) return [row];
        const learned = li([...(d.said ? [['b', quote(d.said)]] : []), ['small', d.lesson]]);
        learned.className = 'learned';
        return [row, learned];
      }),
    );
    $('copy').textContent = '結果をコピー';
    Board.tell('endRank', tally);
    Object.assign(f.B, { x: 0.6, y: -0.5 });
    Object.assign(f.P, innerWidth < innerHeight ? { x: 3.3, y: 0.9 } : { x: 2.9, y: 4.2 });
    f.ents.length = 0;
    world.hero.act = 1;
    $('fresh').focus({ preventScroll: true });
  }
  const story = () =>
    [
      `【ことば鍛冶】${$('endT').textContent}`,
      ...done.flatMap((d, i) => [
        `第${i + 1}戦「${d.words}」→ ${d.name}（${d.won ? `${Math.round(d.t)}秒で勝ち` : '負け'}）`,
        ...(d.lesson ? [`　${d.lesson}`] : []),
        ...(d.said ? [`　オボエ${quote(d.said)}`] : []),
      ]),
    ].join('\n');
  $('copy').onclick = async () => {
    const text = story();
    let ok = false;
    try {
      await navigator.clipboard.writeText(text);
      ok = true;
    } catch {
      /* some pages may not use the clipboard */
    }
    if (!ok) {
      const t = document.createElement('textarea');
      t.value = text;
      document.body.append(t);
      t.select();
      try {
        ok = document.execCommand('copy');
      } catch {
        /* fine */
      }
      t.remove();
    }
    $('copy').textContent = ok ? 'コピーした' : 'コピーできなかった';
  };
  $('deeper').onclick = () => {
    endless = true;
    past.pop();
    cast.pop();
    done.pop();
    practise();
  };
  $('fresh').onclick = restart;

  // ---------------------------------------------------------------- sound switch, frame loop
  const icon = () => {
    $('mute').setAttribute('aria-label', Sound.on ? '音を消す' : '音を出す');
    $('wave').setAttribute('d', Sound.on ? 'M15.5 9a4 4 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11' : 'M16 9.5l5 5M21 9.5l-5 5');
  };
  $('mute').onclick = () => {
    Sound.wake();
    Sound.toggle();
    icon();
    $('mute').blur();
  };
  icon();
  addEventListener('resize', () => {
    world.resize();
    if (mode === 'train') drawCurve();
  });
  let beat = 0,
    rest = false,
    owed = 0;
  for (const e of ['pointermove', 'pointerdown', 'keydown', 'wheel', 'touchstart'])
    addEventListener(
      e,
      () => {
        stirred = performance.now();
      },
      { passive: true, capture: true },
    );
  // What the music should know: which piece, whose words, how close the fight is.
  const PIECE = {
    start: 'title',
    book: 'title',
    look: 'title',
    zukan: 'title',
    ranks: 'title',
    forge: 'forge',
    tool: 'forge',
    fight: 'fight',
    train: 'practice',
    lost: 'lost',
    end: 'ending',
  };
  function song() {
    const close = mode === 'fight' && Math.min(f.B.hp / f.B.max, f.P.hp / f.P.max) < 0.35;
    return {
      piece: PIECE[mode] || '',
      words: tool ? tool.words || tool.name : '',
      pastWords: past.map(t => t.words || t.name),
      level: close ? 2 : 1,
      key: Math.min(4, round * 2),
      faster: Math.min(3, round) * 5 + (close ? 8 : 0),
      progress: mode === 'train' ? (busy ? learnt : 1) : 0,
      done: mode === 'tool',
      quiet: run.paused,
    };
  }
  const STILL = new Set(['tool', 'book', 'look']); // the smith shows a tool
  const HALF = new Set(['start', 'train', 'zukan', 'ranks', 'lost', 'end']); // behind a sheet, or hardly moving: half the pictures are enough
  // Nobody has touched anything for a minute and nothing is going on: stop drawing, so an open page does not empty a battery.
  const asleep = now => now - stirred > 60000 && !run.demo && (run.paused || STILL.has(mode) || (HALF.has(mode) && !busy));

  // Keeps the game near 60 pictures a second by drawing less finely when the device is slow.
  const pace = { sum: 0, n: 0, slow: 0, steady: 0, good: 0, lifts: 0, test: false, done: false };
  // As a fight begins: if the last one ran smoothly for ten seconds, try one step finer again. A device that cannot hold it steps back down, and after three tries it is left alone.
  function lift() {
    if (world.level > 0 && pace.good >= 20 && pace.lifts < 3) {
      pace.lifts++;
      world.quality(world.level - 1);
    }
    pace.good = 0;
  }
  function keepPace(gap) {
    if (pace.done || gap <= 0 || gap > 0.2) return;
    pace.sum += gap;
    if (Math.abs(gap - 1 / 30) < 0.002) pace.steady++;
    if (++pace.n < 30) return;
    const mean = pace.sum / pace.n,
      capped = pace.steady > 26;
    pace.sum = pace.n = pace.steady = 0;
    if (pace.test) {
      pace.done = true;
      if (mean > 0.036) world.quality(3);
      return;
    }
    if (mean < 0.0215) {
      pace.slow = 0;
      pace.good++;
      return;
    }
    if (++pace.slow < 2) return;
    pace.slow = pace.good = 0;
    if (world.level < 3) world.quality(world.level + 1);
    else if (capped) {
      pace.test = true;
      world.quality(0);
    } else pace.done = true; // some screens never go beyond 30: then the fine picture costs nothing
  }
  function frame(now) {
    requestAnimationFrame(frame);
    const gap = (now - last) / 1000 || 0;
    let dt = run.paused ? 0 : Math.min(0.1, gap);
    last = now;
    clock += dt;
    if (mode === 'fight' && !run.paused && gap < 1) {
      frames++;
      spent += gap;
    }
    if (mode === 'fight' && opening) {
      if (world.intro <= 0) {
        opening = false;
        document.body.classList.remove('intro');
        left = 0;
        cue('はじめ！', HINT);
        Sound.play('stamp', 1, 1.2);
      }
    } else if (mode === 'fight') {
      if (tipT > 0 && (tipT -= dt) <= 0) $('tip').className = '';
      if (slowT > 0) slowT -= dt;
      else {
        left += (lazy > 0 ? dt * 0.3 : dt) * run.speed;
        lazy -= dt;
      }
      if ((sum.t += dt) > 0.32) {
        sum.t = 0;
        if (sum.v >= 1) {
          pop(Math.round(sum.v), sum.x, 2, sum.y);
          sum.v = 0;
        }
      }
      while (left >= S.DT && mode === 'fight') {
        if (run.hold && run.hold(f)) {
          left = 0;
          break;
        }
        left -= S.DT;
        tick();
      }
      hud();
      Mind.draw(dt);
      $('mindKey').hidden = !Mind.learned;
    } else if (mode === 'won' || mode === 'down') {
      ending += dt;
      if (ending > (mode === 'won' && !calm ? 3.3 : 2.2)) {
        if (run.after) run.after();
        else if (mode === 'won') {
          world.clearThings();
          practise();
        } else lose();
      }
    } else if (mode === 'forge') {
      spin = 0.75;
      beat += dt;
      if (beat > 0.62) {
        beat = 0;
        world.hero.act = 1;
        Sound.play('anvil', 0.8, 0.95 + Math.random() * 0.1);
        world.burst(0.5, 0.75, f.P.y + 0.75, 9, ['#ffc21a', '#ffffff', '#ff8a3c'], { v: 3.5, up: 4, size: 0.09, life: 0.6 });
      }
    } else if (STILL.has(mode)) {
      beat += dt;
      spin = 0.25 + Math.sin(beat * 0.9) * 0.75;
    } else if (mode === 'train') drawFilms(dt);
    Sound.tick(asleep(now) ? { piece: '' } : song());
    owed += dt;
    if (asleep(now)) return;
    if (HALF.has(mode) && (rest = !rest)) return;
    dt = owed;
    owed = 0;
    const m =
      mode === 'fight' || mode === 'won' || mode === 'down' || mode === 'lost'
        ? 'fight'
        : mode === 'forge' || STILL.has(mode)
          ? 'forge'
          : 'title';
    if (mode === 'won' && ending < 0.6 && !calm) dt *= 0.05;
    keepPace(gap); // before drawing: a change of size empties the canvas
    world.draw({
      f,
      prev,
      end: mode === 'won' || mode === 'down' ? ending : mode === 'lost' ? 9 : -1,
      won: mode === 'won',
      last: mode === 'end',
      mix: mode === 'fight' ? Math.min(1, left / S.DT) : 1,
      mode: m,
      time: clock,
      dt,
      look: tool && tool.looks,
      face: mode === 'down' || mode === 'lost' ? '覚' : FACES[Math.min(4, round)],
      hot: isHot && mode === 'fight',
      dead: f.over > 0,
      calm,
      spin,
      show: STILL.has(mode) ? 1 : 0,
      noBoss: m === 'forge',
    });
    if (m === 'fight') drawPops(dt);
  }
  window.G = {
    get s() {
      return { mode, round, f, tool, rows, genes, up: grew, lately, book, seen };
    },
    get auto() {
      return auto;
    },
    get level() {
      return level;
    },
    get record() {
      return record;
    },
    facts,
    get tally() {
      return tally;
    },
    run,
    strike,
    begin,
    press,
    held,
    world,
    pool,
    practise,
    restart,
    show,
    ask,
    setMind,
    letGo,
    icon,
    use(t) {
      tool = t;
    },
    setAuto(v) {
      if (v !== auto) $('auto').onclick();
    },
    setLevel(k) {
      level = k;
      help = LEVEL[k];
      store.set('kotoba-level', k);
    },
    remember: (k, v) => store.set(`kotoba-${k}`, v),
    recall: k => store.get(`kotoba-${k}`),
  };
  Promise.race([
    document.fonts
      ? document.fonts.load('800 40px "Shippori Mincho B1"', '無学覚悟極打突弾跳払輪印読守凍亡？左右ことば鍛冶' + Kit.GLYPHS)
      : 0,
    new Promise(r => setTimeout(r, 2500)),
  ])
    .catch(() => {})
    .then(() => {
      world.fonts();
      ask(true);
      world.faceOf('無');
      requestAnimationFrame(frame);
    });
}
