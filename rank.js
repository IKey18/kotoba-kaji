// The ranking everyone shares. Records live in a Firestore database and are read and written with plain requests; what may be written is decided by firestore.rules, not here.
// Nothing a player typed is ever sent: a name is two numbers (drawn by lot from the lists below), a tool is the names of its moves.
(function () {
  'use strict';
  // The two values name the database. They are no secret: they say where it is, the rules say who may do what.
  const HOME = Object.assign(
    {
      project: '',
      key: '',
      auth: 'https://identitytoolkit.googleapis.com/v1/accounts:signUp',
      token: 'https://securetoken.googleapis.com/v1/token',
      docs: 'https://firestore.googleapis.com/v1',
      gap: 15000, // the rules take one record per player in this time
    },
    window.RANK_HOME,
  );
  // Only ever add to the ends of these lists: a record holds the place in the list, not the word.
  const HOW =
      '寝起きの 腹ペコの 寒がりな 負けずぎらいな うっかりな のんびりした せっかちな 照れ屋な 食いしんぼうな 夜ふかしの 早起きの 迷子の 気まぐれな 泣き虫な 無口な おしゃべりな 自信満々の 猫舌の 三日坊主の 涙もろい ごきげんな 雨上がりの 旅する 居残りの 一番弟子の うわさの 伝説の 見習いの 風まかせの 昼寝中の 筋肉痛の 方向音痴の 忘れっぽい 物静かな 火の番の 月夜の 朝もやの 湯上がりの 意地っぱりな 笑い上戸の'.split(
        ' ',
      ),
    WHO =
      '親方 弟子 もぐら たぬき きつね ペンギン かえる ふくろう くじら 招き猫 かかし だるま 雪だるま 提灯 やかん 急須 金づち ふいご 風鈴 こけし 将棋の駒 うなぎ なまず かめ すずめ はりねずみ いのしし かに たこ くらげ 大根 たけのこ おにぎり まんじゅう 団子 豆大福 石像 花火師 灯台守 船乗り'.split(
        ' ',
      );
  const name = who => (who && HOW[who[0]] && WHO[who[1]] ? HOW[who[0]] + WHO[who[1]] : '名もなき鍛冶屋'),
    draw = () => [Math.floor(Math.random() * HOW.length), Math.floor(Math.random() * WHO.length)];

  // Further first; then fewer tries; then less time in the fights that were won.
  // When the tools change so much that old records are no longer fair, the next season starts a new, empty table.
  const SEASON = 1,
    table = level => level + SEASON;
  const score = r => r.n * 1e9 - r.turns * 1e5 - r.secs,
    LEVELS = ['easy', 'normal'];
  const here = /(^|\.)github\.io$|^localhost$|^127\.0\.0\.1$/.test(location.hostname);
  const on = !!(HOME.project && HOME.key && here);

  const load = () => {
      try {
        const q = JSON.parse(localStorage.getItem('kotoba-rank')) || {};
        if (q.season !== SEASON) Object.assign(q, { season: SEASON, best: {}, sent: {} });
        return q;
      } catch {
        return {};
      }
    },
    keep = () => {
      try {
        localStorage.setItem('kotoba-rank', JSON.stringify(me));
      } catch {
        /* then it lasts as long as the page */
      }
    };
  // joined: records go up by themselves; false once the player has asked to be left out. best: the best run on this device. sent: what the database has of it.
  const me = Object.assign({ joined: true, who: draw(), uid: '', pass: '', best: {}, sent: {}, season: SEASON }, load());
  let id = '',
    until = 0;

  async function ask(url, body, head) {
    const form = body instanceof URLSearchParams,
      stop = new AbortController(),
      t = setTimeout(() => stop.abort(), 12000);
    try {
      const r = await fetch(url, {
          method: body === undefined ? 'GET' : 'POST',
          headers: Object.assign({}, body === undefined || form ? {} : { 'Content-Type': 'application/json' }, head),
          body: body === undefined || form ? body : JSON.stringify(body),
          signal: stop.signal,
        }),
        j = await r.json().catch(() => null);
      if (!r.ok) throw Object.assign(new Error(`ranking ${r.status}`), { status: r.status, j });
      return j;
    } finally {
      clearTimeout(t);
    }
  }
  // Nobody signs in: the browser is given a number of its own, and only that number may change its records.
  async function pass() {
    if (id && Date.now() < until) return id;
    let j = null;
    if (me.pass)
      try {
        j = await ask(
          `${HOME.token}?key=${HOME.key}`,
          new URLSearchParams({ grant_type: 'refresh_token', refresh_token: me.pass }),
        );
        j = { idToken: j.id_token, refreshToken: j.refresh_token, expiresIn: j.expires_in, localId: j.user_id };
      } catch (e) {
        if (e.status !== 400 || /DISABLED/.test(JSON.stringify(e.j))) throw e; // 400: the number is no longer known, so it gets a new one
      }
    if (!j) {
      j = await ask(`${HOME.auth}?key=${HOME.key}`, { returnSecureToken: true });
      me.sent = {};
    }
    id = j.idToken;
    until = Date.now() + (Number(j.expiresIn) - 120) * 1000;
    me.pass = j.refreshToken;
    me.uid = j.localId;
    keep();
    return id;
  }

  // ---------------------------------------------------------------- the database's own way of writing values
  const root = `projects/${HOME.project}/databases/(default)/documents`,
    int = v => ({ integerValue: String(Math.round(v)) }),
    box = r => ({
      n: int(r.n),
      turns: int(r.turns),
      secs: int(r.secs),
      score: int(score(r)),
      who: { arrayValue: { values: me.who.map(int) } },
      tool: { stringValue: r.tool },
    }),
    open = d => {
      const q = d.fields || {},
        v = k => Number((q[k] || {}).integerValue) || 0;
      return {
        uid: d.name.split('/').pop(),
        n: v('n'),
        turns: v('turns'),
        secs: v('secs'),
        score: v('score'),
        who: ((((q.who || {}).arrayValue || {}).values || []).map(x => Number(x.integerValue)) || []).slice(0, 2),
        tool: String((q.tool || {}).stringValue || ''),
        at: Date.parse((q.at || {}).timestampValue) || 0,
      };
    };
  const find = async q => (await ask(`${HOME.docs}/${root}:runQuery`, { structuredQuery: q })).filter(x => x.document),
    order = (level, direction, limit, where) =>
      Object.assign(
        { from: [{ collectionId: table(level) }], orderBy: [{ field: { fieldPath: 'score' }, direction }], limit },
        where ? { where } : {},
      ),
    above = s => ({ fieldFilter: { field: { fieldPath: 'score' }, op: 'GREATER_THAN', value: { integerValue: String(s) } } }),
    count = async (level, where) => {
      const j = await ask(`${HOME.docs}/${root}:runAggregationQuery`, {
        structuredAggregationQuery: {
          aggregations: [{ alias: 'all', count: {} }],
          structuredQuery: Object.assign({ from: [{ collectionId: table(level) }] }, where ? { where } : {}),
        },
      });
      return Number(j[0].result.aggregateFields.all.integerValue) || 0;
    };

  // ---------------------------------------------------------------- sending
  // A record goes up one fight at a time, so a player who joins late climbs to their place in a few minutes.
  let busy = null,
    timer = 0,
    fails = 0;
  const due = level => me.best[level] && (!me.sent[level] || score(me.best[level]) > me.sent[level].score);
  async function put(level) {
    const best = me.best[level],
      had = me.sent[level],
      n = Math.min(best.n, (had ? had.n : 0) + 1),
      r = Object.assign({}, best, { n });
    const token = await pass();
    if (!had) {
      // This browser may have a record that it has forgotten.
      const j = await ask(`${HOME.docs}/${root}/${table(level)}/${me.uid}`).catch(e => {
        if (e.status === 404) return null;
        throw e;
      });
      if (j) {
        const q = open(j);
        me.sent[level] = { n: q.n, score: q.score, at: Date.now() };
        keep();
        return;
      }
    }
    await ask(
      `${HOME.docs}/${root}:commit`,
      {
        writes: [
          {
            update: { name: `${root}/${table(level)}/${me.uid}`, fields: box(r) },
            updateTransforms: [{ fieldPath: 'at', setToServerValue: 'REQUEST_TIME' }],
            currentDocument: { exists: !!had },
          },
        ],
      },
      { Authorization: `Bearer ${token}` },
    );
    me.sent[level] = { n, score: score(r), at: Date.now() };
    keep();
  }
  // Sends whatever is due, waiting as long as the rules ask between two records. Resolves when nothing more can go right now.
  function push() {
    if (!on || !me.joined) return Promise.resolve();
    if (busy) return busy;
    clearTimeout(timer);
    busy = (async () => {
      await null; // so that `busy` is set before this can end
      let next = 0;
      for (const level of LEVELS)
        while (me.joined && due(level)) {
          const had = me.sent[level],
            left = had ? had.at + HOME.gap + 500 - Date.now() : 0;
          if (left > 0) {
            next = next ? Math.min(next, left) : left;
            break;
          }
          try {
            await put(level);
            fails = 0;
          } catch (e) {
            if ([403, 404, 409].includes(e.status)) delete me.sent[level]; // the database knew something else: look again next time
            next = Math.min(600000, HOME.gap * 2 ** ++fails);
            break;
          }
        }
      busy = null;
      if (next) timer = setTimeout(push, next);
    })();
    return busy;
  }
  // r: { level, n, turns, secs, tool }. Kept also for a player who is left out, so that nothing is lost by coming back.
  function win(r) {
    if (!on) return;
    const q = { n: r.n, turns: Math.max(r.n, r.turns), secs: Math.max(r.n, Math.round(r.secs)), tool: r.tool },
      had = me.best[r.level];
    if (!had || score(q) > score(had)) {
      me.best[r.level] = q;
      keep();
    }
    push();
  }

  // ---------------------------------------------------------------- reading
  async function list(level, n = 30) {
    const [rows, all] = await Promise.all([find(order(level, 'DESCENDING', n)), count(level)]);
    return { rows: rows.map(x => open(x.document)), all };
  }
  // Where the player stands, and who is next above. For a record that is still on its way up it answers as if it had arrived.
  async function place(level) {
    const best = me.best[level];
    if (!best) return null;
    const s = Math.max(score(best), (me.sent[level] || {}).score || 0),
      mine = d => d.uid === me.uid,
      [over, all, up] = await Promise.all([count(level, above(s)), count(level), find(order(level, 'ASCENDING', 2, above(s)))]),
      next = up.map(x => open(x.document)).find(d => !mine(d));
    return { at: over + 1, all: all + (me.sent[level] ? 0 : 1), next: next || null };
  }

  function join() {
    me.joined = true;
    keep();
    return push();
  }
  function rename() {
    me.who = draw();
    keep();
  }
  // A new name goes up with the next record; this sends it at once when the rules allow.
  async function renew() {
    if (!me.joined) return;
    for (const level of LEVELS) if (me.sent[level]) me.sent[level].score -= 1;
    keep();
    await push();
  }
  async function leave() {
    me.joined = false;
    await busy;
    try {
      if (me.pass) {
        const token = await pass();
        await ask(
          `${HOME.docs}/${root}:commit`,
          { writes: LEVELS.map(l => ({ delete: `${root}/${table(l)}/${me.uid}` })) },
          { Authorization: `Bearer ${token}` },
        );
      }
      me.sent = {};
    } catch (e) {
      me.joined = true;
      throw e;
    } finally {
      keep();
    }
  }
  if (on && me.joined) setTimeout(push, 3000);

  window.Rank = {
    on,
    me,
    win,
    list,
    place,
    join,
    rename,
    renew,
    leave,
    push,
    name,
    score,
    due,
    LEVELS,
    sizes: [HOW.length, WHO.length],
  };
})();
