import { createPartyAudio, type AudioKit } from '../../shared/partyAudio';
import type { GiftTier } from '../server/config';

/*
 * Horon sound: the recorded kemençe tune (public domain, see public/sfx/README.txt) whose speed
 * follows the horon tempo, plus synthesized kemençe/tulum flourishes and crowd effects.
 */

const MUSIC_URL = '/sfx/horon-muzik.mp3';
const BPM = 132;
/** Dance tempo per level: ağır, horon, sıkı, deli. */
const TEMPO = [0.85, 1, 1.15, 1.3];
/** Karadeniz-ish scale on E (semitones). */
const SCALE = [0, 2, 3, 5, 7, 8, 10, 12, 14, 15];
const ROOT = 659.25;
const note = (d: number) => ROOT * 2 ** (SCALE[Math.max(0, Math.min(SCALE.length - 1, d))] / 12);

/** A bowed, nasal kemençe note. */
function kemence(k: AudioKit, t: number, freq: number, dur: number, vol = 0.14) {
  const g = k.ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.03);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.05);
  const bp = k.ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.value = 2200;
  bp.Q.value = 1.1;
  bp.connect(g).connect(k.sfx);
  const o = k.osc('sawtooth', freq, t, dur, bp);
  const lfo = k.ctx.createOscillator();
  lfo.frequency.value = 7;
  const depth = k.ctx.createGain();
  depth.gain.value = freq * 0.01;
  lfo.connect(depth).connect(o.frequency);
  lfo.start(t);
  lfo.stop(t + dur + 0.1);
}

/** Tulum (bagpipe): a drone with a quick tune on top. */
function tulum(k: AudioKit, t: number) {
  for (const f of [220, 330]) {
    const bp = k.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 900;
    bp.Q.value = 0.7;
    bp.connect(k.env(t, 0.09, 0.08, 1.6, k.sfx));
    k.osc('sawtooth', f, t, 1.7, bp);
  }
  [4, 5, 7, 5, 4, 2, 4, 7].forEach((d, i) => kemence(k, t + 0.1 + i * 0.12, note(d) / 2, 0.11, 0.1));
}

/** Fallback band (no recording): stomps and claps on the horon beat. */
function stompBand(k: AudioKit, t: number, step: number) {
  if (step % 2 === 0) k.roll(t, 1, 0);
  else k.clap(t, 0.22);
}

export interface HoronAudio {
  setPlaying(on: boolean): void;
  setTempo(level: number): void;
  gift(tier: GiftTier): void;
  hop(): void;
  join(): void;
  head(): void;
  tempoUp(): void;
  tempoDown(): void;
  move(kind: string): void;
  forward(): void;
  pollStart(): void;
  pollEnd(): void;
  finale(): void;
  tired(): void;
  share(): void;
  roundEnd(): void;
  beat(): number;
  blocked(): boolean;
  dispose(): void;
}

export function createHoronAudio(volume: number): HoronAudio {
  const audio = createPartyAudio({ volume, musicUrl: MUSIC_URL, bpm: BPM, musicFollow: 0.45, band: stompBand });
  const k = audio.kit;
  const run = (t: number, from: number, n: number, gap = 0.06) => {
    for (let i = 0; i < n; i++) kemence(k, t + i * gap, note(from + i), gap * 1.1);
  };
  let lastJoin = 0;
  return {
    setPlaying: audio.setPlaying,
    setTempo: (level) => audio.setTempo(TEMPO[Math.max(0, Math.min(TEMPO.length - 1, level))]),
    gift(tier) {
      const t = k.now();
      switch (tier) {
        case 'hamsi':
          k.burst(t, 0.12, 'lowpass', 1800, 0.8, k.env(t, 0.3, 0.005, 0.1, k.sfx));
          k.ding(t + 0.05, 1568, 0.22);
          k.hey(t + 0.12, 2, 0.18);
          break;
        case 'kemence':
          run(t, 0, 8);
          k.hey(t + 0.5, 3);
          break;
        case 'tulum':
          tulum(k, t);
          k.applause(t + 0.4, 1.8);
          break;
        case 'yayla':
          for (let i = 0; i < 3; i++) k.firework(t + i * 0.45);
          run(t + 0.2, 2, 8);
          k.applause(t + 1.2, 2.4);
          k.hey(t + 1, 5);
          break;
        case 'efsane':
          run(t, 0, 9, 0.05);
          run(t + 0.5, 2, 8, 0.05);
          tulum(k, t + 0.9);
          for (let i = 0; i < 5; i++) k.firework(t + 0.4 + i * 0.4);
          k.applause(t + 1, 3.5, 60);
          k.hey(t + 0.9, 6, 0.3);
          break;
      }
    },
    hop: () => k.hey(k.now(), 2, 0.18),
    join() {
      if (k.ctx.currentTime - lastJoin < 0.25) return;
      lastJoin = k.ctx.currentTime;
      k.clap(k.now(), 0.3);
    },
    head: () => run(k.now(), 4, 4, 0.08),
    tempoUp() {
      const t = k.now();
      k.roll(t, 8, 0.05);
      k.hey(t + 0.4, 4, 0.24);
    },
    tempoDown: () => k.whoosh(k.now(), true),
    move(kind) {
      const t = k.now();
      if (kind === 'kneel') {
        k.whoosh(t, true);
        k.roll(t + 0.3, 4, 0.08);
      } else {
        k.rustle(t);
        k.rustle(t + 0.4);
        k.hey(t + 0.2, 4);
      }
    },
    forward: () => k.ding(k.now(), 1319, 0.16),
    pollStart() {
      const t = k.now();
      k.ding(t, 1047, 0.24);
      k.ding(t + 0.15, 1568, 0.24);
    },
    pollEnd() {
      const t = k.now();
      [1047, 1319, 1568].forEach((f, i) => k.ding(t + i * 0.07, f, 0.2));
      k.applause(t + 0.2, 1.2);
    },
    finale() {
      const t = k.now();
      k.whoosh(t);
      k.roll(t + 0.4, 16, 0.045);
      k.hey(t + 1.1, 6, 0.3);
    },
    tired: () => k.aww(k.now()),
    share() {
      const t = k.now();
      k.ding(t, 1319, 0.2);
      k.ding(t + 0.1, 1760, 0.2);
    },
    roundEnd() {
      const t = k.now();
      run(t, 0, 8, 0.07);
      k.applause(t + 0.3, 3.5, 55);
      k.hey(t + 0.4, 6, 0.3);
    },
    beat: audio.beat,
    blocked: audio.blocked,
    dispose: audio.dispose,
  };
}
