// Play records, and messages to the maker. Nothing is recorded before the player says yes: only then is log.js loaded, and until then note() does nothing.
// Both go to the maker's Google spreadsheet, whose receiving end is server/sheet.gs.
(function () {
  'use strict';
  const HOME = Object.assign(
    {
      // the address of that script. Empty: no question, no records and no message form
      url: 'https://script.google.com/macros/s/AKfycbzxBd_Inh8QHMypN7ExHPjGtrmFX2B8ujPXyl3Y02powJWDA298HMHhXu3bn1TdQ0Vx/exec',
      version: '7.6',
    },
    window.TELL_HOME,
  );
  const $ = id => document.getElementById(id),
    query = new URLSearchParams(location.search),
    local = /^(localhost|127\.0\.0\.1|\[::1\]|)$/.test(location.hostname) && !window.TELL_HOME, // trying it out at home is not play
    mail = !!HOME.url && !local && !window.claude && !/claude/.test(location.hostname), // a page on claude.ai cannot send anything
    can = mail && query.get('analytics') !== 'off', // for places that want the game without any records
    place = (query.get('from') || '').replace(/[^\w-]/g, '').slice(0, 20) || location.hostname;
  const store = {
    get(k) {
      try {
        return localStorage.getItem(k);
      } catch {
        return null;
      }
    },
    set(k, v) {
      try {
        if (v === null) localStorage.removeItem(k);
        else localStorage.setItem(k, v);
      } catch {
        /* then it lasts as long as the page */
      }
    },
  };
  let yes = can && store.get('kotoba-tell') === '1',
    loaded = false,
    early = [];

  // The sheet answers with the number of rows it has written. Anything else counts as not arrived.
  // No cookies go along: with several Google accounts in one browser they would lead to the wrong one.
  async function post(tab, rows) {
    const answer = await fetch(HOME.url, {
      method: 'POST',
      credentials: 'omit',
      keepalive: true, // also when the page is being closed
      signal: AbortSignal.timeout ? AbortSignal.timeout(30000) : undefined,
      body: JSON.stringify({ tab, rows }), // sent as plain text, which needs no permission in advance
    });
    if ((await answer.text()).trim() !== String(rows.length)) throw new Error('not written');
  }
  const screen = () => `${matchMedia('(pointer:coarse)').matches ? 'タッチ' : 'PC'} ${innerWidth}x${innerHeight}`;

  function load() {
    if (loaded) return;
    loaded = true;
    const s = document.createElement('script');
    s.src = 'log.js';
    s.onload = () => {
      if (yes) Log.start();
      for (const q of early) Log.add(...q);
      early = [];
    };
    // it asks the game about the fight, so the game comes first
    if (document.readyState === 'loading') addEventListener('DOMContentLoaded', () => document.head.append(s));
    else document.head.append(s);
  }
  function turn(on) {
    yes = can && on;
    store.set('kotoba-tell', yes ? '1' : '0');
    if (yes) {
      if (window.Log) Log.start();
      else load();
    } else {
      early = [];
      if (window.Log) Log.stop();
      store.set('kotoba-id', null);
    }
  }
  function note(kind, facts) {
    if (!yes) return;
    if (window.Log) Log.add(kind, facts);
    else early.push([kind, facts, performance.now()]);
  }

  // ---------------------------------------------------------------- the question
  let after = null;
  function ask(done) {
    if (!can) return;
    after = done || null;
    $('asking').hidden = false;
    $('start').inert = $('menu').inert = true;
    $('akT').focus({ preventScroll: true });
  }
  function answer(on) {
    $('asking').hidden = true;
    $('start').inert = $('menu').inert = false;
    turn(on);
    if (after) after();
  }
  $('akYes').onclick = () => answer(true);
  $('akNo').onclick = () => answer(false);

  window.Tell = {
    can,
    mail,
    place,
    version: HOME.version,
    post,
    screen,
    store,
    note,
    turn,
    ask,
    get on() {
      return yes;
    },
    get asking() {
      return !$('asking').hidden;
    },
  };
  if (yes) load();
  else if (can && store.get('kotoba-tell') === null) ask();
})();
