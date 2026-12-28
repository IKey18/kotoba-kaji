// Sound effects (made with earshot, in sfx/), volume, and the switch. The music is in music.js.
(function () {
  'use strict';
  const FILES = [
      'anvil',
      'whoosh',
      'clang',
      'pop',
      'boom',
      'stamp',
      'zap',
      'pickup',
      'punch',
      'crash',
      'fanfare',
      'whip',
      'spring',
      'splash',
      'wind',
      'bell',
      'ice',
      'flame',
      'chain',
      'click',
      'fall',
      'spray',
      'special',
    ],
    buf = {},
    raw = {};
  let ax,
    out,
    sfx,
    music,
    on = true,
    band = null,
    hushed = false;
  try {
    on = localStorage.getItem('kotoba-mute') !== '1';
  } catch {
    /* storage may be off */
  }
  const loading = Promise.all(
    FILES.map(f =>
      fetch(`sfx/${f}.mp3`)
        .then(r => (r.ok ? r.arrayBuffer() : null))
        .then(b => {
          raw[f] = b;
        })
        .catch(() => {}),
    ),
  );

  // Browsers only allow sound after a tap, so this runs from the start button.
  function wake() {
    if (ax) {
      ax.resume();
      return;
    }
    ax = new (window.AudioContext || window.webkitAudioContext)();
    out = ax.createGain();
    out.gain.value = on ? 1 : 0;
    const lim = ax.createDynamicsCompressor();
    out.connect(lim).connect(ax.destination);
    sfx = ax.createGain();
    sfx.gain.value = FULL.sfx * vol.sfx;
    sfx.connect(out);
    music = ax.createGain();
    music.gain.value = FULL.music * vol.music;
    music.connect(out);
    loading.then(() =>
      FILES.forEach(
        f =>
          raw[f] &&
          ax
            .decodeAudioData(raw[f])
            .then(b => {
              buf[f] = b;
            })
            .catch(() => {}),
      ),
    );
  }
  const vol = { music: 1, sfx: 1 },
    FULL = { music: 0.42, sfx: 0.9 };
  try {
    for (const k in vol) {
      const v = localStorage.getItem(`kotoba-vol-${k}`);
      if (v !== null) vol[k] = +v;
    }
  } catch {
    /* fine */
  }
  function volume(k, v) {
    if (v !== undefined) {
      vol[k] = v;
      const g = k === 'music' ? music : sfx;
      if (g) g.gain.setTargetAtTime(v * FULL[k], ax.currentTime, 0.03);
      try {
        localStorage.setItem(`kotoba-vol-${k}`, v);
      } catch {
        /* fine */
      }
    }
    return vol[k];
  }
  function play(f, vol = 1, rate = 1) {
    if (!ax || !buf[f]) return null;
    const s = ax.createBufferSource(),
      g = ax.createGain();
    s.buffer = buf[f];
    s.playbackRate.value = rate;
    g.gain.value = vol;
    s.connect(g).connect(sfx);
    s.start();
    return {
      stop(t = 0.4) {
        g.gain.setTargetAtTime(0, ax.currentTime, t / 3);
        s.stop(ax.currentTime + t * 2);
      },
    };
  }

  const players = () => {
    if (!band) {
      band = Music.make(ax, music);
      band.prepare();
    }
    return band;
  };
  // Call every frame with what the game is doing (see music.js). quiet: somebody is reading the pause menu.
  function tick(m) {
    if (!ax || ax.state !== 'running') return;
    if (!!m.quiet !== hushed) {
      hushed = !!m.quiet;
      music.gain.setTargetAtTime(vol.music * FULL.music * (hushed ? 0.3 : 1), ax.currentTime, 0.15);
    }
    players().ahead(ax.currentTime, ax.currentTime + 0.16, m);
  }
  window.Sound = {
    wake,
    play,
    tick,
    volume,
    get on() {
      return on;
    },
    toggle() {
      on = !on;
      if (out) out.gain.setTargetAtTime(on ? 1 : 0, ax.currentTime, 0.03);
      try {
        localStorage.setItem('kotoba-mute', on ? '0' : '1');
      } catch {
        /* fine */
      }
      return on;
    },
  };
})();
