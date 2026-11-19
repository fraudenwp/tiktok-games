import { createPartyAudio, type AudioKit } from '../../shared/partyAudio';
import type { GiftTier } from '../server/config';

/*
 * Halay sound: the recorded davul-zurna wedding music (CC BY 4.0, see public/sfx/README.txt) or,
 * if it can't load, a synthesized davul-zurna band; plus the gift / crowd sound effects.
 */

const MUSIC_URL = '/sfx/halay-muzik.mp3';
const BPM = 116;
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
const SONG = [0, 0, 1, 1, 2, 3, 4, 1, 0, 0, 1, 1, 6, 3, 5, 7];
/** Davul pattern per bar: D = düm (big beat), t = tek (stick). */
const DRUM = ['D', '', 't', 't', 'D', '', 't', ''];

const note = (degree: number) => ROOT * 2 ** (HICAZ[Math.max(0, Math.min(HICAZ.length - 1, degree))] / 12);

function dum(k: AudioKit, t: number, accent: boolean, out: AudioNode = k.music) {
  const o = k.osc('sine', 120, t, 0.45, k.env(t, accent ? 1 : 0.7, 0.004, 0.42, out));
  o.frequency.exponentialRampToValueAtTime(46, t + 0.16);
  k.burst(t, 0.08, 'lowpass', 700, 0.7, k.env(t, 0.35, 0.002, 0.07, out));
}

function tek(k: AudioKit, t: number, accent: boolean, out: AudioNode = k.music) {
  k.burst(t, 0.06, 'bandpass', 3400, 0.9, k.env(t, accent ? 0.42 : 0.26, 0.001, 0.05, out));
  k.osc('triangle', 920, t, 0.04, k.env(t, 0.06, 0.001, 0.03, out));
}

function zurna(k: AudioKit, t: number, freq: number, dur: number, vol = 0.16, out: AudioNode = k.music) {
  const { ctx } = k;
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
    const o = k.osc(type, freq * mul * 0.97, t, dur, lv);
    o.frequency.linearRampToValueAtTime(freq * mul, t + 0.035);
    depth.connect(o.frequency);
  }
}

/** Synthesized davul-zurna band (only plays when the recording can't load). */
function halayBand() {
  let songPos = 0;
  let notes: [number, number][] = [];
  let noteLeft = 0;
  return (k: AudioKit, t: number, step: number, eighth: number) => {
    const i = step % 8;
    if (DRUM[i] === 'D') dum(k, t, i === 0);
    if (DRUM[i] === 't') tek(k, t, i === 2);
    if (noteLeft <= 0) {
      if (!notes.length) notes = [...PHRASES[SONG[songPos++ % SONG.length]]];
      const [degree, len] = notes.shift()!;
      noteLeft = len;
      if (degree >= 0) zurna(k, t, note(degree), len * eighth * 0.94);
    }
    noteLeft--;
  };
}

export interface HalayAudio {
  setPlaying(on: boolean): void;
  setFever(on: boolean): void;
  gift(tier: GiftTier): void;
  hop(): void;
  join(): void;
  head(): void;
  fever(): void;
  share(): void;
  roundEnd(): void;
  beat(): number;
  blocked(): boolean;
  dispose(): void;
}

export function createHalayAudio(volume: number): HalayAudio {
  const audio = createPartyAudio({ volume, musicUrl: MUSIC_URL, bpm: BPM, musicFollow: 0.27, band: halayBand() });
  const k = audio.kit;
  let lastJoin = 0;
  return {
    setPlaying: audio.setPlaying,
    setFever: (on) => audio.setTempo(on ? FEVER_TEMPO : 1),
    gift(tier) {
      const t = k.now();
      switch (tier) {
        case 'taki':
          k.ding(t, 1568);
          k.ding(t + 0.09, 2093, 0.24);
          break;
        case 'para':
          k.rustle(t);
          k.ding(t + 0.05, 1760, 0.2);
          k.hey(t + 0.1, 4);
          break;
        case 'bilezik':
          [1047, 1319, 1568, 2093].forEach((f, i) => k.ding(t + i * 0.08, f, 0.26));
          k.applause(t + 0.3, 1.8);
          k.hey(t + 0.25, 5);
          break;
        case 'fisek':
          k.firework(t);
          k.firework(t + 0.5);
          k.applause(t + 1.2, 2.2);
          break;
        case 'sahne':
          [0, 1, 2, 3, 4, 5, 6, 7].forEach((d, i) => zurna(k, t + i * 0.07, note(d), 0.12, 0.2, k.sfx));
          zurna(k, t + 0.6, note(7), 0.9, 0.22, k.sfx);
          for (let i = 0; i < 4; i++) k.firework(t + 0.4 + i * 0.45);
          k.applause(t + 0.8, 3.5, 60);
          k.hey(t + 0.7, 6, 0.3);
          break;
      }
    },
    hop: () => k.hey(k.now(), 2, 0.16),
    join() {
      // rate limited: a crowd of joins should sound like a few claps, not noise
      if (k.ctx.currentTime - lastJoin < 0.25) return;
      lastJoin = k.ctx.currentTime;
      k.clap(k.now(), 0.3);
    },
    head() {
      const t = k.now();
      zurna(k, t, note(4), 0.12, 0.18, k.sfx);
      zurna(k, t + 0.12, note(7), 0.4, 0.2, k.sfx);
    },
    fever() {
      const t = k.now();
      for (let i = 0; i < 12; i++) tek(k, t + i * 0.045, i % 4 === 0, k.sfx);
      dum(k, t + 0.55, true, k.sfx);
      k.hey(t + 0.55, 6, 0.3);
      k.applause(t + 0.6, 1.5);
    },
    share() {
      const t = k.now();
      k.ding(t, 1319, 0.2);
      k.ding(t + 0.1, 1760, 0.2);
    },
    roundEnd() {
      const t = k.now();
      dum(k, t, true, k.sfx);
      k.applause(t + 0.1, 3.5, 55);
      k.hey(t + 0.2, 6, 0.3);
    },
    beat: audio.beat,
    blocked: audio.blocked,
    dispose: audio.dispose,
  };
}
