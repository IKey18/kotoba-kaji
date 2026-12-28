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
    // turned on, it first says again what is sent
    ['tell', '記録を送る', () => Tell.on, v => (v ? Tell.ask(() => show()) : Tell.turn(false))],
  ];
  G.world.still = store.get('shake') === '0';
  document.body.classList.toggle('lefty', store.get('lefty') === '1');
  $('mnSwitches').replaceChildren(
    ...switches
      .filter(s => (coarse || s[0] !== 'lefty') && (Tell.can || s[0] !== 'tell'))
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
  let straight = false; // the form was opened from a page of the game, not from the settings
  function show(page = 'main', inside = false) {
    const fighting = G.s.mode === 'fight';
    if (run.demo) return;
    open = true;
    run.paused = true;
    G.letGo();
    $('menu').hidden = false;
    $('mnMain').hidden = page !== 'main';
    $('mnHow').hidden = page !== 'how';
    $('mnMail').hidden = page !== 'mail';
    straight = page === 'mail' && !inside;
    $('mnTitle').textContent = page === 'how' ? '遊び方' : page === 'mail' ? '感想・不具合' : fighting ? 'ひと休み' : '設定';
    $('mnBack').textContent = page !== 'main' ? 'もどる' : fighting ? 'つづける' : 'とじる';
    $('mnBack').classList.toggle('soft', page === 'mail');
    if (page === 'mail') mail();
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
    if ($('mnMain').hidden && !straight) show();
    else close();
  };
  $('mnTell').hidden = !Tell.mail;
  $('mnTell').onclick = () => show('mail', true);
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
    if (Tell.asking || e.isComposing) return;
    const typing = e.target instanceof Element && e.target.closest('textarea');
    if (e.key !== 'Escape' && !(e.key.toLowerCase() === 'p' && G.s.mode === 'fight' && !typing)) return;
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

  // ---------------------------------------------------------------- a message to the maker
  const KINDS = { 感想: '例：2戦目から急に強くなって、くやしい', 不具合: '例：奥義を押しても、何も起きないことがある' },
    FEELS = ['おもしろい', 'ふつう', 'つまらない'];
  let kind = '感想',
    feel = '',
    sent = 0;
  const picks = (id, names, on, pick) =>
    $(id).replaceChildren(
      ...names.map(name => {
        const b = document.createElement('button');
        b.type = 'button';
        b.textContent = name;
        b.setAttribute('aria-pressed', name === on);
        b.onclick = () => {
          pick(name);
          Sound.play('click', 0.6);
          mail();
        };
        return b;
      }),
    );
  function mail() {
    const { round, moves } = G.facts(),
      words = moves && G.s.tool.words;
    $('mlForm').hidden = false;
    $('mlDone').hidden = $('mlErr').hidden = true;
    picks('mlKind', Object.keys(KINDS), kind, k => {
      kind = k;
    });
    $('mlFeel').hidden = kind !== '感想';
    picks('mlFeel', FEELS, feel, k => {
      feel = feel === k ? '' : k;
    });
    $('mlText').placeholder = KINDS[kind];
    $('mlWords').parentNode.hidden = !words;
    $('mlWordsOf').textContent = `打ったことば「${words}」も送る`;
    $('mlWhat').textContent =
      `いっしょに、端末の種類、画面の大きさ、遊んでいるページ、第何戦か${moves ? '、道具の技' : ''}${Tell.on ? '、記録の番号' : ''}を送る。返事はできないので、名前や連絡先は書かないで。`;
    $('mlSend').disabled = false;
    $('mlSend').textContent = '送る';
    $('mlSend').onclick = async () => {
      const text = $('mlText').value.trim(),
        stop = why => {
          $('mlErr').textContent = why;
          $('mlErr').hidden = false;
        };
      if (!text && !(kind === '感想' && feel)) {
        stop(kind === '感想' ? 'どれかを選ぶか、ひとこと書いてね。' : '何が起きたかを、ひとこと書いてね。');
        return;
      }
      if (sent >= 10) {
        stop('たくさんありがとう。続きは、また今度送ってね。');
        return;
      }
      $('mlErr').hidden = true;
      $('mlSend').disabled = true;
      $('mlSend').textContent = '送っています…';
      try {
        await Tell.post('感想', [
          [
            Tell.place,
            kind,
            kind === '感想' ? feel : '',
            text,
            words && $('mlWords').checked ? words : '',
            round,
            moves,
            Tell.screen(),
            Tell.version,
            window.Log ? Log.who : '',
          ],
        ]);
        sent++;
        $('mlText').value = feel = '';
        $('mlWords').checked = false;
        $('mlForm').hidden = true;
        $('mlDone').hidden = false;
      } catch {
        $('mlSend').disabled = false;
        $('mlSend').textContent = '送る';
        stop('届かなかった。少し待って、もう一度押してね。');
      }
    };
  }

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
