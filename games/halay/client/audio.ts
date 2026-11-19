import type { GiftTier } from '../server/config';

/*
 * Wedding music and sound effects (Web Audio API). The music is a CC BY 4.0 field recording of a
 * real davul-zurna band (see public/sfx/README.txt); if it can't load, a synthesized band plays.
 * All effects are synthesized, so no copyrighted audio ever reaches the stream.
 */

/** Recorded wedding music (CC BY 4.0, credited on screen); without it the band is synthesized. */
const MUSIC_URL = '/sfx/halay-muzik.mp3';
const BASE_BPM = 116;
const FEVER_TEMPO = 1.3;
/** Zurna root (A4) and the hicaz scale it plays in (semitones above the root). */
const ROOT = 440;
const HICAZ = [0, 1, 4, 5, 7, 8, 10, 12, 13, 16];
/** Melody phrases: [scale degree (-1 = rest), length in eighths]; each phrase fills one bar (8 eighths). */
const PHRASES: [number, number][][] = [
  [[4, 1], [3, 1], [2, 1], [3, 1], [4, 2], [4, 2]],
  [[5, 1], [4, 1], [3, 1], [2, 1], [1, 2], [0, 2]],
  [[0, 1], [1, 1], [2, 1], [3, 1], [4, 1], [5, 1], [4, 2]],
  [[7, 2], [6, 1], [5, 1], [4, 2], [2, 2]],
  [[4, 1], [4, 1], [5, 1], [4, 1], [3, 1], [2, 1], [3, 2]],
  [[2, 1], [1, 1], [0, 2], [-1, 1], [2, 1], [4, 2]],
  [[7, 1], [8, 1], [7, 1], [6, 1], [5, 1], [4, 1], [5, 2]],
  [[3, 1], [2, 1], [1, 1], [2, 1], [0, 4]],
];
/** Phrase order of the tune (indices into PHRASES); loops forever. */
const SONG = [0, 0, 1, 1, 2, 3, 4, 1, 0, 0, 1, 1, 6, 3, 5, 7];
/** Davul pattern per bar: D = düm (big beat), t = tek (stick), '' = silent. */
const DRUM = ['D', '', 't', 't', 'D', '', 't', ''];
const DRUM_FEVER = ['D', 't', 't', 't', 'D', 't', 'D', 't'];

export interface HalayAudio {
  /** Music plays while true (the wedding is on and not paused). */
  setPlaying(on: boolean): void;
  setFever(on: boolean): void;
  gift(tier: GiftTier): void;
  hop(): void;
  join(): void;
  head(): void;
  fever(): void;
  share(): void;
  roundEnd(): void;
  /** Music position in eighth notes (continuous); dancers step on it. */
  beat(): number;
  /** True while the browser blocks audio until a click. */
  blocked(): boolean;
  dispose(): void;
}

export function createHalayAudio(volume: number): HalayAudio {
  const ctx = new AudioContext();
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -14;
  comp.ratio.value = 4;
  const master = ctx.createGain();
  master.gain.value = Math.max(0, Math.min(1, volume));
  comp.connect(master).connect(ctx.destination);
  const music = ctx.createGain();
  music.gain.value = 0.55;
  music.connect(comp);
  const sfx = ctx.createGain();
  sfx.gain.value = 0.9;
  sfx.connect(comp);

  // OBS / LIVE Studio allow autoplay; a normal browser tab needs one click first.
  const unlock = () => void ctx.resume();
  window.addEventListener('pointerdown', unlock);
  window.addEventListener('keydown', unlock);

  const noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const data = noise.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;

  // --- building blocks --------------------------------------------------------

  function env(t: number, peak: number, attack: number, decay: number, out: AudioNode): GainNode {
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
    g.connect(out);
    return g;
  }

  function osc(type: OscillatorType, freq: number, t: number, dur: number, into: AudioNode): OscillatorNode {
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    o.connect(into);
    o.start(t);
    o.stop(t + dur + 0.05);
    return o;
  }

  function burst(t: number, dur: number, filter: BiquadFilterType, freq: number, q: number, into: AudioNode) {
    const src = ctx.createBufferSource();
    src.buffer = noise;
    src.playbackRate.value = 0.8 + Math.random() * 0.4;
    const f = ctx.createBiquadFilter();
    f.type = filter;
    f.frequency.setValueAtTime(freq, t);
    f.Q.value = q;
    src.connect(f).connect(into);
    src.start(t, Math.random() * 0.5);
    src.stop(t + dur + 0.05);
    return f;
  }

  // --- the band ---------------------------------------------------------------

  function dum(t: number, accent: boolean) {
    const g = env(t, accent ? 1 : 0.7, 0.004, 0.42, music);
    const o = osc('sine', 120, t, 0.45, g);
    o.frequency.exponentialRampToValueAtTime(46, t + 0.16);
    burst(t, 0.08, 'lowpass', 700, 0.7, env(t, 0.35, 0.002, 0.07, music));
  }

  function tek(t: number, accent: boolean) {
    burst(t, 0.06, 'bandpass', 3400, 0.9, env(t, accent ? 0.42 : 0.26, 0.001, 0.05, music));
    osc('triangle', 920, t, 0.04, env(t, 0.06, 0.001, 0.03, music));
  }

  function zurna(t: number, freq: number, dur: number, vol = 0.16, out: AudioNode = music) {
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.018);
    g.gain.setValueAtTime(vol, t + dur * 0.6);
    g.gain.exponentialRampToValueAtTime(vol * 0.55, t + dur * 0.92);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.04);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1700;
    bp.Q.value = 0.8;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 380;
    bp.connect(hp).connect(g).connect(out);
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 6.2;
    const depth = ctx.createGain();
    depth.gain.value = freq * 0.007;
    lfo.connect(depth);
    lfo.start(t);
    lfo.stop(t + dur + 0.1);
    for (const [type, mul, level] of [
      ['sawtooth', 1, 1],
      ['square', 2.003, 0.35],
    ] as const) {
      const lv = ctx.createGain();
      lv.gain.value = level;
      lv.connect(bp);
      const o = osc(type, freq * mul * 0.97, t, dur, lv);
      o.frequency.linearRampToValueAtTime(freq * mul, t + 0.035);
      depth.connect(o.frequency);
    }
  }

  const note = (degree: number) => ROOT * 2 ** (HICAZ[Math.max(0, Math.min(HICAZ.length - 1, degree))] / 12);

  // --- sound effects ------------------------------------------------------------

  function ding(t: number, freq: number, vol = 0.32) {
    osc('sine', freq, t, 0.7, env(t, vol, 0.003, 0.65, sfx));
    osc('sine', freq * 1.5, t, 0.5, env(t, vol * 0.45, 0.003, 0.45, sfx));
    osc('sine', freq * 2.76, t, 0.3, env(t, vol * 0.2, 0.002, 0.25, sfx));
  }

  function clap(t: number, vol = 0.5) {
    for (let i = 0; i < 3; i++) burst(t + i * 0.009, 0.03, 'bandpass', 1300 + Math.random() * 600, 1.2, env(t + i * 0.009, vol, 0.001, 0.025, sfx));
  }

  function applause(t: number, dur: number, density = 45) {
    for (let i = 0; i < dur * density; i++) clap(t + Math.random() * dur, 0.08 + Math.random() * 0.14);
  }

  function rustle(t: number) {
    for (let i = 0; i < 9; i++) burst(t + i * 0.05 + Math.random() * 0.03, 0.05, 'highpass', 3500, 0.5, env(t + i * 0.05, 0.18, 0.003, 0.05, sfx));
  }

  function firework(t: number) {
    const w = env(t, 0.12, 0.05, 0.6, sfx);
    const o = osc('sine', 700, t, 0.65, w);
    o.frequency.exponentialRampToValueAtTime(2600, t + 0.6);
    const boom = t + 0.68;
    const f = burst(boom, 1.3, 'lowpass', 1400, 0.6, env(boom, 0.9, 0.005, 1.2, sfx));
    f.frequency.exponentialRampToValueAtTime(90, boom + 1.1);
    const thump = osc('sine', 80, boom, 0.5, env(boom, 0.7, 0.003, 0.45, sfx));
    thump.frequency.exponentialRampToValueAtTime(35, boom + 0.4);
    for (let i = 0; i < 22; i++) {
      const c = boom + 0.2 + Math.random() * 0.9;
      burst(c, 0.02, 'highpass', 4000, 0.7, env(c, 0.12, 0.001, 0.015, sfx));
    }
  }

  /** A few voices shouting "hey!" (formant-filtered saw waves). */
  function hey(t: number, voices = 3, vol = 0.22) {
    for (let i = 0; i < voices; i++) {
      const t0 = t + Math.random() * 0.03;
      const g = env(t0, vol / Math.sqrt(voices), 0.015, 0.2, sfx);
      const f1 = ctx.createBiquadFilter();
      f1.type = 'bandpass';
      f1.frequency.value = 750;
      f1.Q.value = 3;
      const f2 = ctx.createBiquadFilter();
      f2.type = 'bandpass';
      f2.frequency.value = 1800;
      f2.Q.value = 4;
      f1.connect(g);
      f2.connect(g);
      const o = osc('sawtooth', 160 + Math.random() * 120, t0, 0.24, f1);
      o.connect(f2);
      o.frequency.linearRampToValueAtTime(o.frequency.value * 0.85, t0 + 0.22);
    }
  }

  // --- scheduler -------------------------------------------------------------------

  let playing = false;
  let feverOn = false;
  let step = 0;
  let nextTime = ctx.currentTime + 0.1;
  let songPos = 0;
  let notes: [number, number][] = [];
  let noteLeft = 0;
  let fbBeat = 0;
  let fbLast = performance.now();
  const bpm = () => BASE_BPM * (feverOn ? FEVER_TEMPO : 1);
  const eighth = () => 60 / bpm() / 2;

  function schedule(t: number) {
    if (track) return; // the recording plays instead
    const i = step % 8;
    const pattern = feverOn ? DRUM_FEVER : DRUM;
    if (pattern[i] === 'D') dum(t, i === 0);
    if (pattern[i] === 't') tek(t, i === 2);
    if (noteLeft <= 0) {
      if (!notes.length) {
        notes = [...PHRASES[SONG[songPos % SONG.length]]];
        songPos++;
      }
      const [degree, len] = notes.shift()!;
      noteLeft = len;
      if (degree >= 0) zurna(t, note(degree), len * eighth() * 0.94);
    }
    noteLeft--;
  }

  const timer = setInterval(() => {
    if (ctx.state !== 'running') return;
    if (nextTime < ctx.currentTime - 0.2) nextTime = ctx.currentTime + 0.05; // tab was asleep: don't burst-play
    while (nextTime < ctx.currentTime + 0.15) {
      if (playing) schedule(nextTime);
      nextTime += eighth();
      step++;
    }
  }, 25);

  // the recorded music: looped while the wedding is on, slightly faster in coşku
  let track: AudioBuffer | null = null;
  let trackSrc: AudioBufferSourceNode | null = null;
  const trackGain = ctx.createGain();
  trackGain.gain.value = 1.1;
  trackGain.connect(comp);
  function syncTrack() {
    if (!track) return;
    if (playing && !trackSrc) {
      trackSrc = ctx.createBufferSource();
      trackSrc.buffer = track;
      trackSrc.loop = true;
      trackSrc.connect(trackGain);
      trackSrc.start();
    } else if (!playing && trackSrc) {
      trackSrc.stop();
      trackSrc.disconnect();
      trackSrc = null;
    }
    trackSrc?.playbackRate.setTargetAtTime(feverOn ? 1.08 : 1, ctx.currentTime, 0.4);
  }
  void fetch(MUSIC_URL)
    .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status)))))
    .then((b) => ctx.decodeAudioData(b))
    .then((buf) => {
      track = buf;
      syncTrack();
    })
    .catch(() => {}); // no file: keep the synthesized band

  const now = () => ctx.currentTime + 0.01;
  let lastJoin = 0;

  return {
    setPlaying(on) {
      if (on === playing) return;
      playing = on;
      notes = [];
      noteLeft = 0;
      syncTrack();
    },
    setFever(on) {
      if (on === feverOn) return;
      feverOn = on;
      syncTrack();
    },
    gift(tier) {
      const t = now();
      switch (tier) {
        case 'taki':
          ding(t, 1568);
          ding(t + 0.09, 2093, 0.24);
          break;
        case 'para':
          rustle(t);
          ding(t + 0.05, 1760, 0.2);
          hey(t + 0.1, 4);
          break;
        case 'bilezik':
          [1047, 1319, 1568, 2093].forEach((f, i) => ding(t + i * 0.08, f, 0.26));
          applause(t + 0.3, 1.8);
          hey(t + 0.25, 5);
          break;
        case 'fisek':
          firework(t);
          firework(t + 0.5);
          applause(t + 1.2, 2.2);
          break;
        case 'sahne':
          [0, 1, 2, 3, 4, 5, 6, 7].forEach((d, i) => zurna(t + i * 0.07, note(d), 0.12, 0.2, sfx));
          zurna(t + 0.6, note(7), 0.9, 0.22, sfx);
          for (let i = 0; i < 4; i++) firework(t + 0.4 + i * 0.45);
          applause(t + 0.8, 3.5, 60);
          hey(t + 0.7, 6, 0.3);
          break;
      }
    },
    hop() {
      hey(now(), 2, 0.16);
    },
    join() {
      // rate limited: a crowd of joins should sound like a few claps, not noise
      if (ctx.currentTime - lastJoin < 0.25) return;
      lastJoin = ctx.currentTime;
      clap(now(), 0.3);
    },
    head() {
      const t = now();
      zurna(t, note(4), 0.12, 0.18, sfx);
      zurna(t + 0.12, note(7), 0.4, 0.2, sfx);
    },
    fever() {
      const t = now();
      for (let i = 0; i < 12; i++) tek(t + i * 0.045, i % 4 === 0);
      dum(t + 0.55, true);
      hey(t + 0.55, 6, 0.3);
      applause(t + 0.6, 1.5);
    },
    share() {
      const t = now();
      ding(t, 1319, 0.2);
      ding(t + 0.1, 1760, 0.2);
    },
    roundEnd() {
      const t = now();
      dum(t, true);
      applause(t + 0.1, 3.5, 55);
      hey(t + 0.2, 6, 0.3);
    },
    beat() {
      const nowMs = performance.now();
      if (ctx.state === 'running') {
        fbBeat = step - (nextTime - ctx.currentTime) / eighth();
      } else {
        fbBeat += ((nowMs - fbLast) / 1000) * (bpm() / 60) * 2;
      }
      fbLast = nowMs;
      return fbBeat;
    },
    blocked: () => ctx.state !== 'running',
    dispose() {
      clearInterval(timer);
      trackSrc?.stop();
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
      void ctx.close();
    },
  };
}
