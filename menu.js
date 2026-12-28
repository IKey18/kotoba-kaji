// The pause menu and settings, and the page that explains the seven attacks. Everything the player chooses here is remembered.
{
  const $ = id => document.getElementById(id),
    run = G.run,
    coarse = matchMedia('(pointer:coarse)').matches;
  const store = {
    get(k) {
      try {
        return localStorage.getItem(`kotoba-${k}`);
      } catch {
        return null;
      }
    },
    set(k, v) {
      try {
        localStorage.setItem(`kotoba-${k}`, v);
      } catch {
        /* fine */
      }
    },
  };
  let open = false;

  // ---------------------------------------------------------------- settings
  const switches = [
    ['auto', '自動攻撃', () => G.auto, v => G.setAuto(v)],
    ['mindOn', '頭の中を見る', () => Mind.on, v => G.setMind(v)],
    [
      'shake',
      '画面の揺れ',
      () => !G.world.still,
      v => {
        G.world.still = !v;
        store.set('shake', v ? '1' : '0');
      },
    ],
    [
      'lefty',
      '左きき用',
      () => document.body.classList.contains('lefty'),
      v => {
        document.body.classList.toggle('lefty', v);
        store.set('lefty', v ? '1' : '0');
      },
    ],
  ];
  G.world.still = store.get('shake') === '0';
  document.body.classList.toggle('lefty', store.get('lefty') === '1');
  $('mnSwitches').replaceChildren(
    ...switches
      .filter(s => coarse || s[0] !== 'lefty')
      .map(([, name, get, set]) => {
        const b = document.createElement('button'),
          state = document.createElement('b');
        b.type = 'button';
        b.append(name, state);
        b.show = () => {
          b.setAttribute('aria-pressed', get());
          state.textContent = get() ? 'オン' : 'オフ';
        };
        b.onclick = () => {
          set(!get());
          b.show();
          Sound.play('click', 0.6);
        };
        return b;
      }),
  );
  for (const [id, which] of [
    ['volM', 'music'],
    ['volS', 'sfx'],
  ]) {
    const s = $(id);
    s.value = Math.round(Sound.volume(which) * 10);
    s.oninput = () => {
      Sound.volume(which, s.value / 10);
      if (!Sound.on) {
        Sound.toggle();
        G.icon();
      }
    };
    s.onchange = () => {
      if (which === 'sfx') Sound.play('stamp', 0.9);
    };
  }
  const LEVELS = [
    ['easy', 'やさしい', 'きみの体力が1.7倍。まずはここから。'],
    ['normal', 'ふつう', 'きみの体力は1倍。よけ方が大事になる。'],
  ];
  function levels() {
    $('mnLevel').replaceChildren(
      ...LEVELS.map(([k, name]) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.textContent = name;
        b.setAttribute('aria-pressed', k === G.level);
        b.onclick = () => {
          G.setLevel(k);
          Sound.play('click', 0.6);
          levels();
        };
        return b;
      }),
    );
    $('mnLevelNote').textContent = LEVELS.find(l => l[0] === G.level)[2] + (G.s.mode === 'fight' ? '次の戦いから変わる。' : '');
  }

  // ---------------------------------------------------------------- opening and closing
  function show(page = 'main') {
    const fighting = G.s.mode === 'fight';
    if (run.demo) return;
    open = true;
    run.paused = true;
    G.letGo();
    $('menu').hidden = false;
    $('mnMain').hidden = page !== 'main';
    $('mnHow').hidden = page !== 'how';
    $('mnTitle').textContent = page === 'how' ? '遊び方' : fighting ? 'ひと休み' : '設定';
    $('mnBack').textContent = page === 'how' ? 'もどる' : fighting ? 'つづける' : 'とじる';
    $('mnQuit').hidden = G.s.mode === 'start' && G.s.round === 0;
    $('mnQuit').textContent = 'やめて最初から';
    sure = false;
    levels();
    for (const b of $('mnSwitches').children) b.show();
    $('mnBack').focus({ preventScroll: true });
  }
  function close() {
    open = false;
    run.paused = false;
    $('menu').hidden = true;
    Sound.wake();
  }
  let sure = false;
  $('gear').onclick = () => {
    Sound.wake();
    if (open) close();
    else show();
    $('gear').blur();
  };
  $('mnBack').onclick = () => {
    if (!$('mnHow').hidden) show();
    else close();
  };
  $('mnGuide').onclick = () => show('how');
  $('mnLesson').onclick = () => {
    run.wantLesson = true;
    $('mnLesson').textContent = '次の戦いの前に、稽古をします';
  };
  $('mnQuit').onclick = () => {
    if (!sure) {
      sure = true;
      $('mnQuit').textContent = 'もう一度押すと、最初から';
      return;
    }
    close();
    G.restart();
  };
  addEventListener('keydown', e => {
    if (e.key !== 'Escape' && !(e.key.toLowerCase() === 'p' && G.s.mode === 'fight')) return;
    if (run.demo) {
      run.demo.stop();
      return;
    }
    if (open) $('mnBack').click();
    else if (G.s.mode !== 'zukan' && G.s.mode !== 'ranks') show();
    e.preventDefault();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && G.s.mode === 'fight' && !open) show();
  });

  // ---------------------------------------------------------------- how to play
  const ATTACKS = [
    ['打', 'まわり全部を叩く', '赤い円の外へ出る'],
    ['突', 'まっすぐ突っこむ', '横へよける'],
    ['弾', '3つ飛んでくる', '横へ歩いてかわす'],
    ['跳', '跳んで、落ちてくる', '赤い円から出る'],
    ['払', '前を広く払う', '後ろか、扇の外へ'],
    ['輪', '輪が広がる', '通る瞬間によける'],
    ['印', '足元に3回落ちる', '止まらずに歩く'],
    ['読', '第2戦から、きみが逃げる先へ金の印', '逆へ逃げて、裏をかく'],
  ];
  $('mnAttacks').replaceChildren(
    ...ATTACKS.map(([sign, what, how]) => {
      const e = document.createElement('li'),
        i = document.createElement('i'),
        b = document.createElement('b');
      i.textContent = sign;
      b.textContent = how;
      e.append(i, what, b);
      return e;
    }),
  );
  $('mnKeys').replaceChildren(
    ...(coarse
      ? [
          ['動く', '画面の左側をなぞる'],
          ['よける', '青いボタン。少しの間、当たらない'],
          ['攻撃', '近づくと自動。ボタンでも出せる'],
          ['奥義', '金色にたまったら押す'],
        ]
      : [
          ['動く', 'W A S D か矢印キー'],
          ['よける', 'スペース。少しの間、当たらない'],
          ['攻撃', '近づくと自動。左右のクリックか J・K でも'],
          ['奥義', '金色にたまったら E か L'],
          ['ほかに', 'B で頭の中、Esc でひと休み'],
        ]
    ).map(([k, v]) => {
      const e = document.createElement('li'),
        b = document.createElement('b');
      b.textContent = k;
      e.append(b, v);
      return e;
    }),
  );

  window.Menu = {
    show,
    close,
    get open() {
      return open;
    },
  };
}
