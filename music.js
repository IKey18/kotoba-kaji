// The music. Nothing is recorded: plucked strings, drums, a bamboo flute and a bell are computed here, and played by rules that listen to the game.
// Every tool has a melody of its own, made from its words. In a fight the strings play it. The boss remembers: from the second fight on, the flute answers with the melodies of the tools that beat it.
(() => {
  'use strict';
  const SCALE = [0, 1, 5, 7, 8]; // miyako-bushi: the five notes of old koto music
  const D4 = 293.66,
    note = (step, key = 0) => 12 * Math.floor(step / 5) + SCALE[((step % 5) + 5) % 5] + key,
    hz = semitones => D4 * 2 ** (semitones / 12);
  const seeded = seed => () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  // Words -> eight notes. Each letter decides how far the line moves; it stays within two octaves and comes home at the end.
  const MOVES = [1, -1, 2, 1, -2, 3, -1, -3],
    BEATS = [
      [0, 3, 6, 8, 10, 12, 14, 15],
      [0, 2, 3, 6, 8, 11, 12, 14],
      [0, 4, 6, 7, 8, 10, 12, 15],
      [0, 2, 4, 7, 8, 10, 11, 14],
    ];
  const known = new Map();
  function melody(words) {
    if (known.has(words)) return known.get(words);
    const codes = [...words].map(c => c.codePointAt(0)),
      sum = codes.reduce((a, c) => (a * 31 + c) >>> 0, 7);
    let at = sum % 5;
    const line = [at];
    for (let i = 1; i < 8; i++) {
      const c = codes[i % codes.length] + i * 3;
      let next = at + MOVES[(c ^ (c >>> 3)) & 7];
      if (next < -1) next = at + 2;
      if (next > 8) next = at - 2;
      line.push((at = next));
    }
    line[7] = line[6] > 3 ? 5 : 0;
    const made = { line, beats: BEATS[(sum >>> 4) & 3] };
    known.set(words, made);
    return made;
  }

  function make(ax, out) {
    const dry = ax.createGain(),
      hall = ax.createConvolver(),
      wet = ax.createGain(),
      rate = ax.sampleRate;
    wet.gain.value = 0.42;
    dry.connect(out);
    const mono = ax.createGain();
    mono.channelCount = 1;
    mono.channelCountMode = 'explicit';
    dry.connect(mono).connect(hall); // one channel of echo costs a third of two hall.connect(wet).connect(out);
    {
      const n = Math.floor(rate * 1.3),
        room = ax.createBuffer(1, n, rate),
        r = seeded(9),
        d = room.getChannelData(0);
      let low = 0;
      for (let i = 0; i < n; i++) {
        low += (r() * 2 - 1 - low) * 0.42;
        d[i] = low * (1 - i / n) ** 3.2 * (i < 400 ? i / 400 : 1);
      }
      hall.buffer = room;
    }
    const hiss = ax.createBuffer(1, rate, rate);
    {
      const d = hiss.getChannelData(0),
        r = seeded(4);
      for (let i = 0; i < d.length; i++) d[i] = r() * 2 - 1;
    }

    const wave = (type, f, t, length, to) => {
      const o = ax.createOscillator();
      o.type = type;
      o.frequency.setValueAtTime(f, t);
      o.connect(to);
      o.start(t);
      o.stop(t + length + 0.02);
      return o;
    };
    const filter = (type, f, q, to) => {
      const b = ax.createBiquadFilter();
      b.type = type;
      b.frequency.value = f;
      b.Q.value = q;
      b.connect(to);
      return b;
    };
    const breath = (t, length, to) => {
      const s = ax.createBufferSource();
      s.buffer = hiss;
      s.loop = true;
      s.connect(to);
      s.start(t, (t * 0.37) % 0.8);
      s.stop(t + length);
    };

    // A plucked string (Karplus and Strong, 1983): a burst of noise runs round a loop as long as one period, and loses a little brightness each time.
    const strings = new Map();
    function string(semitones) {
      if (strings.has(semitones)) return strings.get(semitones);
      const f = hz(semitones),
        period = rate / f - 0.5,
        L = Math.floor(period),
        part = period - L,
        n = Math.floor(rate * 1.8),
        b = ax.createBuffer(1, n, rate),
        y = b.getChannelData(0),
        r = seeded(semitones + 99),
        keep = 0.001 ** (1 / (f * (f < 200 ? 3.4 : 2.6))),
        pick = Math.max(2, Math.floor(L * 0.13));
      const first = Float32Array.from({ length: L + 3 }, () => r() * 2 - 1);
      let low = 0;
      for (let i = 0; i < first.length; i++) first[i] = low += (first[i] - low) * 0.62;
      const burst = first.map((v, i) => v - (i >= pick ? first[i - pick] : 0)),
        lean = burst.reduce((a, v) => a + v, 0) / burst.length; // a burst that leans to one side would leave a slow thump in the string
      for (let i = 0; i < n; i++) {
        const start = i < L + 3 ? burst[i] - lean : 0;
        y[i] =
          start +
          (i > L + 2 ? keep * ((1 - part) * 0.5 * (y[i - L] + y[i - L - 1]) + part * 0.5 * (y[i - L - 1] + y[i - L - 2])) : 0);
      }
      let top = 0,
        mean = 0;
      for (const v of y) mean += v / n;
      for (let i = 0; i < n; i++) {
        y[i] -= mean;
        top = Math.max(top, Math.abs(y[i]));
      }
      for (let i = 0; i < n; i++) y[i] *= (0.9 / top) * Math.min(1, (n - i) / 3000);
      strings.set(semitones, b);
      return b;
    }
    const koto = (t, step, vol = 0.4, key = 0, pan = 0.15, bend = 0) => {
      const s = ax.createBufferSource(),
        g = ax.createGain(),
        n = note(step, key);
      s.buffer = string(n);
      if (bend) {
        s.playbackRate.setValueAtTime(2 ** (-bend / 12), t);
        s.playbackRate.linearRampToValueAtTime(1, t + 0.09);
      }
      g.gain.value = vol;
      const p = ax.createStereoPanner ? ax.createStereoPanner() : null;
      if (p) {
        p.pan.value = pan;
        s.connect(g).connect(p).connect(dry);
      } else s.connect(g).connect(dry);
      s.start(t);
    };
    // Drums, bell and bass are computed once and then replayed, so a busy bar costs a phone almost nothing.
    const hits = new Map();
    function sample(name, seconds, make) {
      if (!hits.has(name)) {
        const n = Math.floor(rate * seconds),
          b = ax.createBuffer(1, n, rate),
          y = b.getChannelData(0),
          at = make();
        let top = 0;
        for (let i = 0; i < n; i++) {
          y[i] = at(i / rate) * Math.min(1, (n - i) / 400);
          top = Math.max(top, Math.abs(y[i]));
        }
        for (let i = 0; i < n; i++) y[i] /= top;
        hits.set(name, b);
      }
      return hits.get(name);
    }
    const strike = (t, b, vol, pan = 0, speed = 1) => {
      const s = ax.createBufferSource(),
        g = ax.createGain();
      s.buffer = b;
      s.playbackRate.value = speed;
      g.gain.value = vol;
      if (pan && ax.createStereoPanner) {
        const p = ax.createStereoPanner();
        p.pan.value = pan;
        s.connect(g).connect(p).connect(dry);
      } else s.connect(g).connect(dry);
      s.start(t);
    };
    const TAU = 2 * Math.PI,
      step1 = 1 / rate,
      softened = (r, k) => {
        let v = 0;
        return () => (v += (r() * 2 - 1 - v) * k);
      };
    const drum = () =>
      sample('taiko', 0.7, () => {
        const skin = softened(seeded(1), 0.13);
        let turn = 0;
        return t => {
          turn += (54 + 74 * Math.exp(-t / 0.045)) * step1;
          return Math.sin(TAU * turn) * Math.exp(-t / 0.15) + skin() * 2.2 * Math.exp(-t / 0.018);
        };
      });
    const small = () =>
      sample('shime', 0.12, () => {
        const low = softened(seeded(2), 0.34),
          r = seeded(2),
          slow = softened(r, 0.1);
        let turn = 0;
        return t => {
          turn += (385 + 80 * Math.exp(-t / 0.02)) * step1;
          return (low() - slow()) * Math.exp(-t / 0.019) + 0.5 * Math.sin(TAU * turn) * Math.exp(-t / 0.022);
        };
      });
    const bell = long =>
      sample(
        `kane${long}`,
        long * 1.2,
        () => t =>
          [1, 2.71, 5.18].reduce(
            (v, k, i) => v + (Math.sin(TAU * 1180 * k * t) / (i + 1)) * Math.exp((-t * (i + 1) * 5) / long),
            0,
          ) * Math.min(1, t * 900),
      );
    const low = n =>
      sample(`biwa${n}`, 0.34, () => {
        const f = hz(n) / 4;
        let turn = 0,
          a = 0,
          b = 0;
        return t => {
          turn = (turn + f * step1) % 1;
          const k = TAU * (240 + 1060 * Math.exp(-t / 0.09)) * step1;
          a += (turn * 2 - 1 - a) * k;
          b += (a - b) * k;
          return b * Math.min(1, t * 300) * Math.exp(-t / 0.13);
        };
      });
    const taiko = (t, vol = 1, deep = 1) => strike(t, drum(), 0.8 * vol, 0, deep);
    const shime = (t, vol = 1) => strike(t, small(), 0.42 * vol, 0.3);
    const kane = (t, vol = 1, long = 0.35) => strike(t, bell(long > 0.6 ? 1.1 : 0.3), 0.16 * vol, -0.35);
    const biwa = (t, step, vol = 0.5, key = 0) => {
      strike(t, low(note(step, key)), vol * 0.62);
      koto(t, step - 10, vol * 0.7, key, -0.1);
    };
    function flute(t, step, length, vol = 0.16, key = 0) {
      const f = hz(note(step, key)),
        g = ax.createGain(),
        tone = filter('lowpass', f * 3.2, 0.6, g),
        shake = ax.createOscillator(),
        depth = ax.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(vol, t + Math.min(0.16, length * 0.3));
      g.gain.setValueAtTime(vol, t + length * 0.65);
      g.gain.linearRampToValueAtTime(0.0001, t + length);
      g.connect(dry);
      const a = wave('triangle', f * 0.955, t, length, tone);
      a.frequency.linearRampToValueAtTime(f, t + 0.11);
      shake.frequency.value = 5.1;
      depth.gain.setValueAtTime(0, t);
      depth.gain.linearRampToValueAtTime(f * 0.011, t + Math.min(0.6, length));
      shake.connect(depth).connect(a.frequency);
      shake.start(t);
      shake.stop(t + length);
      const air = ax.createGain();
      air.gain.setValueAtTime(vol * 1.2, t);
      air.gain.exponentialRampToValueAtTime(vol * 0.28, t + 0.14);
      air.connect(g);
      breath(t, length, filter('bandpass', f * 2.02, 5, air));
    }
    const drone = (t, step, length, vol = 0.1, key = 0) => {
      const g = ax.createGain(),
        low = filter('lowpass', 420, 0.8, g),
        f = hz(note(step, key) - 24);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(vol, t + length * 0.4);
      g.gain.linearRampToValueAtTime(0.0001, t + length);
      g.connect(dry);
      wave('sawtooth', f * 0.997, t, length, low);
      wave('sawtooth', f * 1.003, t, length, low);
      wave('sine', f * 1.5, t, length, low);
    };

    // ---------------------------------------------------------------- the pieces. i: which sixteenth of the bar, bar: which bar, s: length of a sixteenth, m: what the game says
    const ROOT = [0, 0, -1, 1],
      hit = (pattern, i) => pattern.indexOf(i) >= 0,
      dice = seeded(20); // ROOT: the bass moves D, D, B flat, E flat
    function sing(tune, i, play) {
      const k = tune.beats.indexOf(i);
      if (k >= 0) play(tune.line[k], k);
    }
    const PIECES = {
      title: {
        bpm: 66,
        step(i, bar, t, s) {
          if (i === 0 && bar % 2 === 0) drone(t, 0, s * 34, 0.075);
          const run = [
            [0, 2, 3, 5],
            [5, 4, 3, 2],
            [1, 3, 5, 6],
            [3, 2, 1, 0],
          ][bar % 4];
          if (i % 4 === 0) koto(t + dice() * 0.012, run[i / 4], 0.34 - i * 0.008, 0, 0.2 - i * 0.03, i === 8 ? 1 : 0);
          if (i === 0) koto(t, -5, 0.3);
          if (i === 14 && bar % 4 === 3) [0, 1, 2, 3, 5].forEach((n, k) => koto(t + k * 0.055, n, 0.2));
          if (bar % 8 > 3 && i === 0) flute(t, [5, 4, 6, 3][bar % 4], s * 13, 0.085);
          if (bar % 4 === 2 && i === 8) kane(t, 0.5, 1.1);
        },
      },
      forge: {
        bpm: 97,
        step(i, bar, t, s, m) {
          if (i === 0) taiko(t, 0.55);
          if (hit([6, 10, 14], i)) shime(t, 0.3);
          if (hit([4, 12], i)) kane(t, 0.55, 0.25);
          if (i % 8 === 0) biwa(t, bar % 4 === 3 ? 1 : 0, 0.26);
          sing(m.tune, i, (n, k) => {
            if (m.done || k < 1 + (bar % 8)) koto(t, n, 0.3);
          });
        },
      },
      fight: {
        bpm: 112,
        step(i, bar, t, s, m) {
          const key = m.key,
            root = ROOT[bar % 4],
            late = bar % 8 > 3,
            old = m.past.length ? m.past[Math.floor(bar / 8) % m.past.length] : null,
            full = m.level > 1;
          if (hit(full ? [0, 6, 8, 11, 14] : [0, 8, 14], i)) taiko(t, i === 0 ? 0.95 : 0.6, i === 14 ? 1.25 : 1);
          if (i % 2 === 0 && i % 8 !== 0) shime(t, i % 4 === 0 ? 0.6 : 0.3);
          if (full && i % 2) shime(t, 0.16);
          if (i % 4 === 2 || (full && i % 4 === 0)) biwa(t, root, full ? 0.42 : 0.34, key);
          if (hit([4, 12], i)) kane(t, 0.35, 0.2);
          if (!late) sing(m.tune, i, n => koto(t, n + (bar % 2 ? 0 : 5), 0.42, key, 0.2));
          else if (hit([0, 3, 6, 9, 12], i)) koto(t, root + [0, 2, 3, 5, 7][i / 3], 0.3, key, 0.25);
          if (late && old)
            sing(old, i, (n, k) => {
              if (k % 2 === 0) flute(t, n + 5, s * 3.6, full ? 0.15 : 0.12, key);
            });
          else if (late && i === 0) flute(t, root + (bar % 2 ? 7 : 5), s * 12, 0.1, key);
          if (bar % 8 === 7 && i > 11) taiko(t, 0.4 + (i - 11) * 0.13, 1.35);
        },
      },
      practice: {
        bpm: 138,
        step(i, bar, t, s, m) {
          // wrong notes at first; the better the boss gets, the closer it comes to the player's own melody
          if (i % 4 === 0) kane(t, i ? 0.22 : 0.4, 0.12);
          if (i === 0) taiko(t, 0.35);
          if (hit([6, 14], i)) shime(t, 0.22);
          if (i % 8 === 0) biwa(t, 0, 0.2);
          sing(m.tune, i, n => {
            const right = dice() < 0.12 + m.progress;
            koto(t, right ? n : Math.floor(dice() * 11) - 1, right ? 0.36 : 0.24, 0, right ? 0 : dice() - 0.5);
            if (m.progress >= 1) koto(t, n + 5, 0.2);
          });
        },
      },
      lost: {
        bpm: 54,
        step(i, bar, t, s, m) {
          if (i === 0 && bar % 2 === 0) drone(t, 0, s * 32, 0.08);
          if (i === 0) taiko(t, 0.3, 0.8);
          sing(m.tune, i, (n, k) => {
            if (k % 2 === 0) koto(t, n - 5, 0.32, 0, 0, k === 4 ? 1 : 0);
          });
        },
      },
      ending: {
        bpm: 92,
        step(i, bar, t, s, m) {
          // the melodies of all three tools, one after the other, then together
          const all = m.past.length ? m.past : [m.tune],
            turn = Math.floor(bar / 2) % (all.length + 1),
            last = turn === all.length;
          if (hit([0, 8], i)) taiko(t, i ? 0.4 : 0.6);
          if (hit([4, 10, 12], i)) shime(t, 0.3);
          if (i % 8 === 0) biwa(t, ROOT[bar % 4], 0.3);
          (last ? all : [all[turn]]).forEach((tune, q) =>
            sing(tune, i, (n, k) => {
              koto(t, n + (q % 2) * 5, last ? 0.26 : 0.4, 0, q * 0.4 - 0.3);
              if (!last && k % 4 === 0) flute(t, n + 5, s * 6, 0.1);
            }),
          );
          if (last && i === 0) kane(t, 0.7, 1.2);
        },
      },
    };

    let piece = '',
      at = 0,
      next = 0;
    // Plays everything that falls before `until`. The live game calls this every frame; the test renders a whole minute at once.
    function ahead(from, until, m) {
      if (m.piece !== piece) {
        piece = m.piece;
        at = 0;
        next = Math.max(next, from) + (piece === 'fight' ? 0.05 : 0.25);
      }
      const now = PIECES[piece];
      if (!now) return;
      if (next < from) next = from + 0.03;
      const s = 60 / (now.bpm + (m.faster || 0)) / 4,
        tune = melody(m.words || '鍛冶'),
        past = (m.pastWords || []).map(melody),
        say = { tune, past, level: m.level || 0, key: m.key || 0, progress: m.progress || 0, done: !!m.done };
      while (next < until) {
        now.step(at % 16, Math.floor(at / 16), next, s, say);
        at++;
        next += s;
      }
    }
    return {
      ahead,
      solo: (t, step) => koto(t, step, 0.4),
      prepare() {
        drum();
        small();
        bell(0.3);
        bell(1.1);
        let n = -10;
        const some = () => {
          if (n > 14) return;
          string(note(n++));
          setTimeout(some, 30);
        };
        some();
      },
    };
  }
  window.Music = { make, melody, note, hz };
})();
