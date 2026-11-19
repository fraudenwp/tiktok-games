/*
 * Shared audio engine for the dance games (Web Audio API): a looped music recording whose speed
 * follows the dance tempo, a beat clock the dancers step on, and synthesized sound effects
 * (no files needed). If the recording can't load, an optional synthesized band plays instead.
 */

export interface AudioKit {
  ctx: AudioContext;
  /** Bus for the music / band. */
  music: GainNode;
  /** Bus for sound effects. */
  sfx: GainNode;
  /** Current audio time plus a few ms (schedule "now"). */
  now(): number;
  env(t: number, peak: number, attack: number, decay: number, out: AudioNode): GainNode;
  osc(type: OscillatorType, freq: number, t: number, dur: number, into: AudioNode): OscillatorNode;
  burst(t: number, dur: number, filter: BiquadFilterType, freq: number, q: number, into: AudioNode): BiquadFilterNode;
  ding(t: number, freq: number, vol?: number): void;
  clap(t: number, vol?: number): void;
  applause(t: number, dur: number, density?: number): void;
  rustle(t: number): void;
  firework(t: number): void;
  /** A few voices shouting "hey!" / "hoppa!". */
  hey(t: number, voices?: number, vol?: number): void;
  /** Quick hand-drum / stomp roll. */
  roll(t: number, hits: number, gap: number): void;
  /** Descending "aww" (someone dropped out). */
  aww(t: number): void;
  /** Rising (or falling) whoosh. */
  whoosh(t: number, down?: boolean): void;
}

export interface PartyAudio {
  kit: AudioKit;
  /** Music plays while true. */
  setPlaying(on: boolean): void;
  /** Dance tempo multiplier (1 = base BPM); the recording follows part of it. */
  setTempo(rate: number): void;
  /** Music position in eighth notes (continuous); dancers step on it. */
  beat(): number;
  /** True while the browser blocks audio until a click. */
  blocked(): boolean;
  dispose(): void;
}

export interface PartyAudioOptions {
  volume: number;
  /** Looped recording (e.g. /sfx/halay-muzik.mp3). */
  musicUrl?: string;
  /** Base tempo of the dance animation. */
  bpm: number;
  /** How much of the tempo change the recording follows (playback rate also shifts pitch). */
  musicFollow?: number;
  /** Synthesized band, scheduled per eighth note while no recording is loaded. */
  band?: (kit: AudioKit, t: number, step: number, eighth: number) => void;
}

export function createPartyAudio(opts: PartyAudioOptions): PartyAudio {
  const ctx = new AudioContext();
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -14;
  comp.ratio.value = 4;
  const master = ctx.createGain();
  master.gain.value = Math.max(0, Math.min(1, opts.volume));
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

  const env: AudioKit['env'] = (t, peak, attack, decay, out) => {
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
    g.connect(out);
    return g;
  };
  const osc: AudioKit['osc'] = (type, freq, t, dur, into) => {
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    o.connect(into);
    o.start(t);
    o.stop(t + dur + 0.05);
    return o;
  };
  const burst: AudioKit['burst'] = (t, dur, filter, freq, q, into) => {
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
  };

  const kit: AudioKit = {
    ctx,
    music,
    sfx,
    now: () => ctx.currentTime + 0.01,
    env,
    osc,
    burst,
    ding(t, freq, vol = 0.32) {
      osc('sine', freq, t, 0.7, env(t, vol, 0.003, 0.65, sfx));
      osc('sine', freq * 1.5, t, 0.5, env(t, vol * 0.45, 0.003, 0.45, sfx));
      osc('sine', freq * 2.76, t, 0.3, env(t, vol * 0.2, 0.002, 0.25, sfx));
    },
    clap(t, vol = 0.5) {
      for (let i = 0; i < 3; i++) burst(t + i * 0.009, 0.03, 'bandpass', 1300 + Math.random() * 600, 1.2, env(t + i * 0.009, vol, 0.001, 0.025, sfx));
    },
    applause(t, dur, density = 45) {
      for (let i = 0; i < dur * density; i++) kit.clap(t + Math.random() * dur, 0.08 + Math.random() * 0.14);
    },
    rustle(t) {
      for (let i = 0; i < 9; i++) burst(t + i * 0.05 + Math.random() * 0.03, 0.05, 'highpass', 3500, 0.5, env(t + i * 0.05, 0.18, 0.003, 0.05, sfx));
    },
    firework(t) {
      const o = osc('sine', 700, t, 0.65, env(t, 0.12, 0.05, 0.6, sfx));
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
    },
    hey(t, voices = 3, vol = 0.22) {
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
    },
    roll(t, hits, gap) {
      for (let i = 0; i < hits; i++) {
        const ti = t + i * gap;
        const o = osc('sine', 160, ti, 0.12, env(ti, i % 4 === 0 ? 0.55 : 0.32, 0.002, 0.1, sfx));
        o.frequency.exponentialRampToValueAtTime(70, ti + 0.08);
        burst(ti, 0.03, 'bandpass', 2200, 0.8, env(ti, 0.12, 0.001, 0.03, sfx));
      }
    },
    aww(t) {
      const o = osc('triangle', 520, t, 0.55, env(t, 0.12, 0.03, 0.5, sfx));
      o.frequency.exponentialRampToValueAtTime(260, t + 0.5);
    },
    whoosh(t, down = false) {
      const f = burst(t, 0.6, 'bandpass', down ? 3000 : 400, 1.5, env(t, 0.3, 0.25, 0.35, sfx));
      f.frequency.exponentialRampToValueAtTime(down ? 300 : 3500, t + 0.55);
    },
  };

  // --- scheduler + beat clock -------------------------------------------------------
  let playing = false;
  let tempo = 1;
  let step = 0;
  let nextTime = ctx.currentTime + 0.1;
  let fbBeat = 0;
  let fbLast = performance.now();
  const bpm = () => opts.bpm * tempo;
  const eighth = () => 60 / bpm() / 2;

  // the recording: looped while playing
  let track: AudioBuffer | null = null;
  let trackSrc: AudioBufferSourceNode | null = null;
  const trackGain = ctx.createGain();
  trackGain.gain.value = 1.1;
  trackGain.connect(comp);
  const follow = opts.musicFollow ?? 0.5;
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
    trackSrc?.playbackRate.setTargetAtTime(1 + (tempo - 1) * follow, ctx.currentTime, 0.4);
  }
  if (opts.musicUrl) {
    void fetch(opts.musicUrl)
      .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status)))))
      .then((b) => ctx.decodeAudioData(b))
      .then((buf) => {
        track = buf;
        syncTrack();
      })
      .catch(() => {}); // no file: the synthesized band (if any) plays
  }

  const timer = setInterval(() => {
    if (ctx.state !== 'running') return;
    if (nextTime < ctx.currentTime - 0.2) nextTime = ctx.currentTime + 0.05; // tab was asleep: don't burst-play
    while (nextTime < ctx.currentTime + 0.15) {
      if (playing && !track && opts.band) opts.band(kit, nextTime, step, eighth());
      nextTime += eighth();
      step++;
    }
  }, 25);

  return {
    kit,
    setPlaying(on) {
      if (on === playing) return;
      playing = on;
      syncTrack();
    },
    setTempo(rate) {
      if (rate === tempo) return;
      tempo = rate;
      syncTrack();
    },
    beat() {
      const nowMs = performance.now();
      if (ctx.state === 'running') fbBeat = step - (nextTime - ctx.currentTime) / eighth();
      else fbBeat += ((nowMs - fbLast) / 1000) * (bpm() / 60) * 2;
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
