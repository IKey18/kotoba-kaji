// The ranking: on the first page, on a page of its own, and in one line after a fight. What it shows comes from rank.js; without a database none of this appears.
{
  const $ = id => document.getElementById(id),
    mk = (tag, text, cls) => {
      const e = document.createElement(tag);
      if (text !== undefined) e.textContent = text;
      if (cls) e.className = cls;
      return e;
    },
    NAMES = { easy: 'やさしい', normal: 'ふつう' },
    me = Rank.me;
  // The moves of a tool, from the names in a record. Unknown names are left out.
  function moves(s) {
    const [a, b, c, law, quirk] = s.split(','),
      of = (list, k) => (Object.prototype.hasOwnProperty.call(list, k) ? list[k][0] : ''),
      own = law ? `理は${of(Lex.LAWS, law)}` : quirk ? `くせは${of(Lex.QUIRKS, quirk)}` : '';
    return [...new Set([a, b, c].map(k => of(Lex.FORMS, k)).filter(Boolean)), own].filter(Boolean).join('・');
  }

  let level = 'easy',
    turn = 0;
  const kept = {}; // the last list of each level, good for a minute
  const fetchList = async (l, again) => {
    if (again || !kept[l] || Date.now() - kept[l].t > 60000)
      kept[l] = { t: Date.now(), list: await Rank.list(l), place: me.best[l] ? await Rank.place(l) : null };
    return kept[l];
  };
  function row(at, r, mine) {
    const e = mk('li', undefined, mine ? 'mine' : ''),
      who = mk('div'),
      far = mk('div');
    who.append(mk('b', Rank.name(r.who) + (mine ? '（きみ）' : '')), mk('small', moves(r.tool)));
    far.append(mk('b', `第${r.n}戦突破`), mk('small', `${r.turns}回挑んで`));
    e.append(mk('i', at), who, far);
    return e;
  }
  const say = text => {
    $('rkSay').textContent = text;
  };
  function mine(place) {
    const best = me.best[level],
      sent = me.sent[level],
      name = `「${Rank.name(me.who)}」`;
    $('rkJoin').hidden = me.joined || !best;
    $('rkName').hidden = !me.joined && !best;
    $('rkLeave').hidden = !me.joined || !best;
    $('rkWho').textContent = !best
      ? `${me.joined ? `きみは${name}。` : ''}「${NAMES[level]}」で最初から始めて、1戦勝つと、ここに載る。`
      : !me.joined
        ? `きみの記録は第${best.n}戦突破。${place ? `載せると${place.at}位。` : ''}名前はくじで${name}。`
        : Rank.due(level) && (!sent || sent.n < best.n)
          ? `きみは${name}。記録は1戦ずつ送る。いま第${sent ? sent.n : 0}戦まで届いた。`
          : `きみは${name}。${place ? `${place.all}人中${place.at}位。` : ''}`;
  }
  async function open(l = level, again) {
    const my = ++turn,
      other = l !== level || G.s.mode !== 'ranks';
    level = l;
    if (G.s.mode !== 'ranks') G.show('ranks');
    $('rkTabs').replaceChildren(
      ...Rank.LEVELS.map(k => {
        const b = mk('button', NAMES[k]);
        b.type = 'button';
        b.setAttribute('aria-pressed', k === level);
        b.onclick = () => open(k);
        return b;
      }),
    );
    if (other) {
      $('rkList').replaceChildren();
      say('順位を読んでいる…');
    }
    mine(kept[level] && kept[level].place);
    let q;
    try {
      q = await fetchList(level, again);
    } catch {
      if (my !== turn) return;
      say('いま、順位表につながらない。少し待って、開き直してほしい。');
      return;
    }
    if (my !== turn) return;
    const { rows, all } = q.list,
      up = me.joined && me.sent[level],
      list = rows.map((r, i) => row(i + 1, r, r.uid === me.uid));
    say(
      all ? 'どこまで勝ち進めたかで競う。同じ所なら、挑んだ回数が少ない人が上。' : 'まだだれも載っていない。最初の1人になれる。',
    );
    if (up && q.place && !rows.some(r => r.uid === me.uid)) {
      const e = row(q.place.at, Object.assign({ who: me.who }, me.best[level]), true);
      e.classList.add('gap');
      list.push(e);
    }
    $('rkList').replaceChildren(...list);
    if (other) $('rkList').scrollTop = 0;
    mine(q.place);
  }
  // The first page: the best five, and the player's own place. Small screens show only the very best one.
  let topTurn = 0;
  const was = {}, // the last place shown for each level
    tops = {};
  function line(at, who, n, cls) {
    const e = mk('span', undefined, cls);
    e.append(mk('i', at), mk('b', who), mk('em', n));
    return e;
  }
  async function top(l) {
    const my = ++topTurn,
      e = $('toRanks'),
      best = me.best[l],
      key = best ? Rank.score(best) : 0;
    e.hidden = !Rank.on;
    if (!Rank.on) return;
    e.onclick = () => {
      Sound.wake();
      open(l);
    };
    const draw = q => {
      $('topOf').textContent = `${NAMES[l]}${q && q.list.all ? `　${q.list.all}人` : ''}`;
      if (!q) {
        $('topRows').replaceChildren(mk('small', q === null ? 'いまは、つながらない。' : '順位を読んでいる…'));
        return;
      }
      const at = q.place && q.place.at,
        up = was[l] && at < was[l] ? `（${was[l] - at}つ上がった）` : '',
        rows = q.list.rows.map((r, i) => line(i + 1, Rank.name(r.who), `第${r.n}戦`, i ? 'more' : ''));
      if (at) {
        rows.push(line(at, `きみ${up}`, `第${best.n}戦`, 'own'));
        was[l] = at;
      } else rows.push(mk('small', me.joined ? '1戦勝つと、くじの名前で自動で載る。' : 'きみの記録は載せていない。'));
      $('topRows').replaceChildren(...rows);
    };
    const old = tops[l];
    if (old && old.key === key && Date.now() - old.t < 60000) {
      draw(old);
      return;
    }
    draw(old && old.key === key ? old : undefined);
    try {
      const [list, place] = await Promise.all([Rank.list(l, 5), best && me.joined ? Rank.place(l) : null]);
      tops[l] = { t: Date.now(), key, list, place };
      if (my === topTurn) draw(tops[l]);
    } catch {
      if (my === topTurn) draw(null);
    }
  }
  let from = null; // the page to go back to, when it was not the first one
  $('rkBack').onclick = () => {
    turn++;
    const back = from;
    from = null;
    if (back) G.show(back);
    else G.ask();
  };
  const stale = () => {
    for (const l of Rank.LEVELS) delete tops[l];
  };
  $('rkJoin').onclick = async () => {
    stale();
    Sound.play('stamp', 0.9);
    $('rkJoin').disabled = true;
    await Rank.join();
    $('rkJoin').disabled = false;
    if (G.s.mode === 'ranks') open(level, true);
  };
  $('rkName').onclick = async () => {
    Sound.play('click', 0.6);
    Rank.rename();
    mine(kept[level] && kept[level].place);
    await Rank.renew();
  };
  let sure = 0;
  $('rkLeave').onclick = async () => {
    if (Date.now() - sure > 5000) {
      sure = Date.now();
      $('rkLeave').textContent = 'もう一度押すと、順位表から消える';
      setTimeout(() => {
        $('rkLeave').textContent = '載せるのをやめる';
      }, 5000);
      return;
    }
    sure = 0;
    $('rkLeave').textContent = '載せるのをやめる';
    stale();
    try {
      await Rank.leave();
      open(level, true);
    } catch {
      say('いま、順位表につながらない。記録はまだ載っている。');
    }
  };

  // One line on the page after a fight: where the run stands, and whom the next win would pass.
  async function tell(id, tally) {
    const e = $(id),
      mode = G.s.mode;
    e.hidden = true;
    if (!Rank.on || !tally || !me.best[tally.level]) return;
    const l = tally.level,
      p = await Rank.place(l).catch(() => null);
    if (!p || G.s.mode !== mode) return;
    const go = mk('button', '順位表を見る', 'text');
    go.type = 'button';
    go.onclick = () => {
      from = mode;
      open(l, true);
    };
    e.replaceChildren(
      me.joined ? `順位は${p.all}人中${p.at}位。` : `いまの記録を順位表に載せると${p.at}位。`,
      p.next ? `第${p.next.n + 1}戦に勝てば、「${Rank.name(p.next.who)}」を抜ける。` : me.joined ? 'いちばん上だ。' : '',
      go,
    );
    e.hidden = false;
  }
  window.Board = { open, tell, top };
}
