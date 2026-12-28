// The play records. This file is loaded only after the player has said yes (tell.js).
// Sent: what happened in the fights, the names of the moves, the kind of device, errors, and a number drawn by lot. Never the words a player typed.
(function () {
  'use strict';
  const draw = n =>
    Array.from(crypto.getRandomValues(new Uint8Array(n)), v => 'abcdefghjkmnpqrstuvwxyz23456789'[v % 31]).join('');
  const visit = `v${draw(5)}`,
    WAIT = 12000, // records that come close together leave together
    PLACES = {
      start: '最初の画面',
      forge: '鍛えている間',
      tool: '道具の画面',
      book: '道具帳',
      zukan: '技図鑑',
      fight: '戦いの途中',
      won: '勝った直後',
      down: '負けた直後',
      lost: '負けた画面',
      train: '練習の画面',
      end: '結果の画面',
    };
  let who = '',
    on = false,
    box = [],
    n = 0,
    timer = 0,
    misses = 0,
    faults = 0;

  function add(kind, facts = {}, at = performance.now()) {
    const q = facts,
      num = v => (Number.isFinite(v) ? Math.round(v * 100) / 100 : '');
    box.push([
      Tell.place,
      who,
      visit,
      ++n,
      Math.round(at / 1000),
      kind,
      num(q.round),
      num(q.help),
      num(q.turn),
      num(q.secs),
      num(q.me),
      num(q.foe),
      q.moves || '',
      q.law || '',
      q.quirk || '',
      num(q.fps),
      Tell.screen(),
      Tell.version,
      String(q.memo || '').slice(0, 200),
    ]);
    if (box.length > 200) box.shift();
    if (on && !timer) timer = setTimeout(send, WAIT);
  }
  async function send() {
    clearTimeout(timer);
    timer = 0;
    if (!on || !box.length) return;
    const part = box.splice(0, 50);
    try {
      await Tell.post('記録', part);
      misses = 0;
    } catch {
      // Once more, later. If only the answer was lost, the sheet gets a row twice: same visit, same number.
      if (on) box.unshift(...part);
      misses++;
    }
    if (on && box.length && !timer && misses < 5) timer = setTimeout(send, WAIT * (1 + misses));
  }
  function fault(text) {
    if (!on || ++faults > 5) return;
    add('エラー', Object.assign(G.facts(), { memo: text }));
  }
  addEventListener('error', e => {
    if (e.message) fault(`${e.message} ${String(e.filename).split('/').pop()}:${e.lineno}`);
  });
  addEventListener('unhandledrejection', e => fault(String((e.reason && e.reason.message) || e.reason)));
  document.addEventListener('visibilitychange', () => {
    if (!on || !document.hidden) return;
    const s = G.s;
    add('離れた', Object.assign(G.facts(), { secs: s.mode === 'fight' ? s.f.t : NaN, memo: PLACES[s.mode] || s.mode }));
    send();
  });

  window.Log = {
    add,
    start() {
      if (on) return;
      on = true;
      who = Tell.store.get('kotoba-id') || `p${draw(9)}`; // a letter first, so that no spreadsheet takes it for a number
      Tell.store.set('kotoba-id', who);
      for (const r of box) r[1] = who;
      add('開いた', { memo: G.record ? `最高は第${G.record}戦` : 'はじめて' });
    },
    stop() {
      on = false;
      box = [];
      clearTimeout(timer);
      timer = 0;
    },
    get who() {
      return on ? who : '';
    },
  };
})();
