// Two guided tours. The lesson teaches a first-time player to move, dodge and strike. The demo plays the whole idea by itself in about a minute and a half.
{
  const $ = id => document.getElementById(id),
    S = Sim,
    run = G.run,
    coarse = matchMedia('(pointer:coarse)').matches,
    wait = ms => new Promise(r => setTimeout(r, ms));
  function say(text, small = '', step = 0, of = 0) {
    const box = $('say');
    box.hidden = !text;
    if (!text) return;
    $('sayText').textContent = text;
    $('saySmall').textContent = small;
    $('saySmall').hidden = !small;
    $('sayDots').replaceChildren(
      ...Array.from({ length: of }, (_, i) => {
        const d = document.createElement('i');
        if (i < step) d.className = 'on';
        return d;
      }),
    );
    box.classList.remove('new');
    void box.offsetWidth;
    box.classList.add('new');
  }

  // ---------------------------------------------------------------- the lesson: four things, one at a time, against a boss that cannot hurt
  const STEPS = [
    {
      text: '動いてみよう',
      small: coarse ? '画面の左側をなぞる' : 'W A S D か矢印キー',
      boss: () => 0,
      done: (f, s) => s.walked > 2.5,
    },
    {
      text: '赤い印が出たら、よける',
      small: coarse ? '青い「よける」を押す' : 'スペースを押す',
      now: coarse ? 'いま！「よける」を押す' : 'いま！ スペースを押す',
      boss: (f, s) => (s.d < 2.9 ? 1 : 0),
      move: s => (s.d < 2.6 ? 0 : 1),
      freeze: true,
      done: (f, s) => s.rolled,
    },
    {
      text: '近づいて、当てる',
      small: coarse ? '近づくと、自動で攻撃する' : '近づくと、自動で攻撃する。左クリックでも出せる',
      boss: () => 0,
      done: (f, s) => s.hits > 2,
    },
    {
      text: '奥義を放つ',
      small: coarse ? '金色のボタンを押す' : 'E キーを押す',
      boss: () => 0,
      begin: f => {
        f.P.sp = 1;
      },
      done: (f, s) => s.special,
    },
  ];
  const Lesson = {
    needed: () => run.wantLesson && !run.demo,
    start() {
      run.wantLesson = false;
      let at = -1,
        rest = 0,
        froze = 0;
      const s = { walked: 0, rolled: false, hits: 0, special: false, d: 9, x: 0, y: 0 };
      const next = f => {
        at++;
        if (at >= STEPS.length) {
          Lesson.end(true);
          return;
        }
        Object.assign(s, { walked: 0, rolled: false, hits: 0, special: false });
        const q = STEPS[at];
        if (q.begin) q.begin(f);
        say(q.text, q.small, at + 1, STEPS.length);
      };
      document.body.classList.add('lesson');
      $('saySkip').textContent = '稽古をとばす';
      $('saySkip').onclick = () => Lesson.end(false);
      run.think = f => {
        const q = STEPS[at];
        return { move: q && q.move && rest <= 0 ? q.move(s) : 0, skill: q && rest <= 0 ? q.boss(f, s) : 0, lead: 0 };
      };
      run.hear = e => {
        if (e.k === 'roll') s.rolled = true;
        else if (e.k === 'hit' && !e.tick) s.hits++;
        else if (e.k === 'special') s.special = true;
      };
      // Time stands still at the moment to dodge, until the player does it. After eight seconds it goes on, and the boss tries again.
      run.hold = f => {
        const k = f.B.sk,
          q = STEPS[at],
          on = !!q && q.freeze && !s.rolled && !!k && k.ph === 0 && k.t > S.SK[1].wind * 0.62 && !G.press.d,
          now = performance.now();
        if (!on) froze = 0;
        else if (!froze) froze = now;
        else if (now - froze > 8000) return false;
        if (on && $('sayText').textContent !== q.now) say(q.now, '', at + 1, STEPS.length);
        return on;
      };
      run.each = f => {
        const P = f.P,
          B = f.B;
        s.d = Math.hypot(P.x - B.x, P.y - B.y);
        s.walked += Math.hypot(P.x - s.x, P.y - s.y);
        s.x = P.x;
        s.y = P.y;
        P.hp = P.max;
        B.hp = B.max;
        B.stun = Math.min(B.stun, 0.4);
        if (at < 0) {
          s.walked = 0;
          next(f);
          return;
        }
        if (rest > 0) {
          if ((rest -= S.DT) <= 0) next(f);
        } else if (STEPS[at].done(f, s)) {
          rest = 0.9;
          Sound.play('pickup', 0.8);
          say(['いいね！', 'うまい！', '当たった！', '決まった！'][at], '', at + 1, STEPS.length);
        }
      };
    },
    end(finished) {
      run.think = run.hear = run.hold = run.each = null;
      document.body.classList.remove('lesson');
      say('');
      G.remember('lesson', '1');
      if (G.s.mode === 'fight') G.begin(finished ? 'ready' : true);
    },
  };

  // ---------------------------------------------------------------- the demo: the same words, the same seeds, the same way of moving, before and after practice
  const SHOW = {
    words: '眠すぎる月曜日の目覚まし時計',
    seed: 3,
    learn: 1,
    style: { ...S.PLAIN, greed: 1, sub: 1, dodge: 0.8, lag: 0.24, near: 3.4 },
  };
  const Demo = {
    async start() {
      let live = true;
      const me = (run.demo = {
          stop() {
            if (!live) return;
            live = false;
            end();
          },
        }),
        until = async (ok, ms = 60000) => {
          const t = performance.now();
          while (live && !ok()) {
            if (performance.now() - t > ms) {
              me.stop();
              return;
            }
            await wait(60);
          }
        };
      const mind = Mind.on,
        still = () => live,
        hurt = [];
      G.restart();
      G.setMind(true, false);
      document.body.classList.add('demo');
      $('saySkip').textContent = '見るのをやめる';
      $('saySkip').onclick = me.stop;
      function end(over) {
        live = false;
        run.demo = run.pilot = run.after = run.seed = null;
        run.speed = 1;
        document.body.classList.remove('demo');
        G.setMind(mind, false);
        say('');
        G.restart();
        if (over && !coarse) $('words').focus({ preventScroll: true });
      }
      const fight = async () => {
        run.pilot = S.actor(SHOW.style);
        run.seed = SHOW.seed;
        let done = false;
        run.after = () => {
          done = true;
        };
        G.begin(true);
        const f = G.s.f;
        return { f, over: () => done || G.s.f !== f };
      };

      say('好きなことばを書くと、それが武器になる', '', 1, 5);
      await wait(900);
      for (const c of SHOW.words) {
        if (!still()) return;
        $('words').value += c;
        Sound.play('click', 0.25, 1.4);
        await wait(75);
      }
      await wait(500);
      if (!still()) return;
      G.strike(SHOW.words);
      await until(() => G.s.mode === 'tool');
      if (!still()) return;
      const got = G.s.tool.picked;
      say(
        got.length > 1 ? `「${got[0][0]}」だから${got[0][1]}。「${got[1][0]}」だから${got[1][1]}` : '意味が、形と技になる',
        'ことばの意味が、形と技になる',
        2,
        5,
      );
      await wait(5200);
      if (!still()) return;

      say('相手は、小さな脳で動く武者「オボエ」', '左の図が、いまの頭の中。何を見て、どの手を選ぶか', 3, 5);
      let q = await fight();
      await until(() => q.f.t > 8 || q.over());
      if (!still()) return;
      say('棒の長さは、次にその手を選ぶ確率', '光っているのが、その理由', 3, 5);
      await until(() => q.f.t > 14 || q.over());
      if (!still()) return;
      say('決着まで、早送り', '', 3, 5);
      run.speed = 8;
      await until(q.over);
      run.speed = 1;
      await wait(1600);
      if (!still()) return;
      hurt.push([1 - Math.max(0, q.f.P.hp) / q.f.P.max, q.f.over > 0]);

      run.seed = SHOW.learn;
      run.after = null;
      G.practise();
      say('負けたオボエが、学び始める', 'いまの戦いから「きみのまね」を作り、この端末の中で1万回戦う', 4, 5);
      await until(() => !$('after').hidden, 90000);
      if (!still()) return;
      say('体力も力も、変えていない。変わったのは、頭の中だけ', '', 4, 5);
      await wait(6500);
      if (!still()) return;

      say('同じ道具、同じ動きで、もう一度', '白い印は、練習する前の脳が選ぶ確率', 5, 5);
      q = await fight();
      await until(() => q.f.t > 11 || q.over());
      if (!still()) return;
      say('決着まで、早送り', '', 5, 5);
      run.speed = 8;
      await until(q.over);
      run.speed = 1;
      await wait(600);
      if (!still()) return;
      hurt.push([1 - Math.max(0, q.f.P.hp) / q.f.P.max, q.f.over > 0]);
      const pct = v => `${Math.round(v * 100)}%`,
        [a, b] = hurt;
      say(
        b[1] ? `受けた傷は、${pct(a[0])}から${pct(b[0])}に` : '同じ手は、もう通じない',
        b[0] > a[0] + 0.1 ? '今度は、きみのことばで挑んでみて' : '今度は、きみのことばで',
        5,
        5,
      );
      $('saySkip').textContent = '自分で打つ';
      $('saySkip').onclick = () => end(true);
      $('saySkip').focus({ preventScroll: true });
    },
    SHOW,
  };
  $('watch').onclick = () => {
    Sound.wake();
    Demo.start();
  };
  if (G.recall('lesson') !== '1' && !G.record) run.wantLesson = true;
  window.Guide = { Lesson, Demo, say };
  run.lesson = Lesson;
}
