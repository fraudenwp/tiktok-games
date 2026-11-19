import {
  addContribution,
  hasWord,
  ranked,
  toUser,
  type Contributions,
  type GameContext,
  type GameInstance,
  type LeaderboardEntry,
  type LiveEvent,
  type LiveUser,
} from '@canli/core';
import { LINES, line } from './commentary';
import type { SimitConfig, ThrowTier } from './config';

export type Vec3 = [number, number, number];

/** Shared with the client: the airspace above the ferry (metres), gravity and the simitçi's hand. */
export const WORLD = {
  min: [-30, 4, -18] as Vec3,
  max: [30, 28, 14] as Vec3,
  waterY: 0,
  gravity: -6,
  catchRadius: 1.8,
  /** Thrown simits can't be caught for this long (they would be caught right at the hand). */
  graceMs: 400,
  throwOrigin: [-10, 7.5, 0] as Vec3,
  maxSimits: 60,
  spawnIntervalMs: 110,
};

export interface Gull {
  user: LiveUser;
  pos: Vec3;
  vel: Vec3;
  score: number;
  boostUntil: number;
  dashUntil: number;
  dashReadyAt: number;
  lastActive: number;
  joinedAt: number;
  /** Per-gull orbit phase and speed jitter, so the flock doesn't move as one. */
  phase: number;
  jitter: number;
}

export interface Simit {
  id: number;
  pos: Vec3;
  vel: Vec3;
  golden: boolean;
  bornAt: number;
}

export interface PendingThrow {
  thrower: LiveUser;
  left: number;
  golden: number;
  nextAt: number;
}

export interface RoundResult {
  round: number;
  startedAt: number;
  endedAt: number;
  winner: { user: LiveUser; score: number } | null;
  podium: { user: LiveUser; score: number }[];
  generous: { user: LiveUser; coins: number } | null;
  thrown: number;
  caught: number;
}

export interface SimitState {
  v: 1;
  round: number;
  phase: 'playing' | 'results';
  phaseMs: number;
  clockMs: number;
  paused: boolean;
  startedAt: number;
  gulls: Record<string, Gull>;
  simits: Simit[];
  throws: PendingThrow[];
  nextId: number;
  generous: Contributions;
  thrown: number;
  caught: number;
  joins: number;
  leaderId: string | null;
  lastLeadSayMs: number;
  result: RoundResult | null;
  board: { kings: LeaderboardEntry[]; generous: LeaderboardEntry[] };
}

export interface GullView {
  id: string;
  user: LiveUser;
  p: Vec3;
  v: Vec3;
  s: number;
  /** 1 while boosted (likes / own gift), 2 while dashing ("kap"). */
  m: 0 | 1 | 2;
}

export interface SimitView {
  id: number;
  p: Vec3;
  v: Vec3;
  g: boolean;
}

export interface SimitViewState {
  round: number;
  phase: 'playing' | 'results';
  remainingSec: number;
  /** Voyage progress 0..1 (from → to). */
  progress: number;
  paused: boolean;
  route: { from: string; to: string };
  maxGulls: number;
  gulls: GullView[];
  simits: SimitView[];
  standings: { user: LiveUser; score: number }[];
  leaderId: string | null;
  generous: { user: LiveUser; coins: number } | null;
  result: RoundResult | null;
  board: { kings: LeaderboardEntry[]; generous: LeaderboardEntry[] };
  rules: string[];
}

const TIERS: ThrowTier[] = ['small', 'medium', 'large', 'huge', 'tray'];

/** On-screen "how to play" lines, built from the config so they always match the real thresholds. */
export function rulesFor(c: SimitConfig): string[] {
  const t = c.throws;
  const dash = c.gulls.dashWords[0];
  const lines = [
    `💬 Yorum yaz → martı ol${dash ? ` · "${dash}" yaz → atıl` : ''}`,
    `🎁 ${t.small.minCoins}+ coin → ${t.small.simits} simit · ${t.medium.minCoins}+ coin → ${t.medium.simits} simit`,
    `🎁 ${t.large.minCoins}+ coin → ${t.large.simits} simit · ${t.huge.minCoins}+ coin → ${t.huge.simits} simit`,
    `🥯 ${t.tray.minCoins}+ coin → SİMİT TEPSİSİ (${t.tray.simits} simit)`,
    '❤️ Beğen → martın hızlanır · Hediye atanın martısı da hızlanır',
    `✨ Altın simit = ${c.scoring.goldenPoints} puan · En çok kapan SİMİT KRALI`,
  ];
  if (t.shareSimits > 0) lines.push(`↗️ Paylaş → ${t.shareSimits} simit atılır`);
  return lines;
}

/** Highest tier whose minCoins the gift reaches. */
export function tierFor(coins: number, cfg: SimitConfig): ThrowTier {
  const sorted = [...TIERS].sort((a, b) => cfg.throws[b].minCoins - cfg.throws[a].minCoins);
  return sorted.find((t) => coins >= cfg.throws[t].minCoins) ?? 'small';
}

const SIMITCI: LiveUser = { userId: 'npc:simitci', uniqueId: 'simitci', nickname: 'Simitçi Amca', avatarUrl: '' };

const r2 = (n: number) => Math.round(n * 100) / 100;
const v3 = (v: Vec3): Vec3 => [r2(v[0]), r2(v[1]), r2(v[2])];
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

export function freshState(now = Date.now()): SimitState {
  return {
    v: 1,
    round: 1,
    phase: 'playing',
    phaseMs: 0,
    clockMs: 0,
    paused: false,
    startedAt: now,
    gulls: {},
    simits: [],
    throws: [],
    nextId: 1,
    generous: {},
    thrown: 0,
    caught: 0,
    joins: 0,
    leaderId: null,
    lastLeadSayMs: -1e12,
    result: null,
    board: { kings: [], generous: [] },
  };
}

export function createSimit(ctx: GameContext<SimitConfig>, restored?: SimitState): GameInstance<SimitState, SimitViewState> {
  const s: SimitState = restored?.v === 1 ? restored : freshState();
  const cfg = () => ctx.config;
  const rng = ctx.rng;
  let disposed = false;
  let lastSplashSound = -1e12;
  let lastIdleCheck = 0;

  const vars = (user?: LiveUser | null, extra: Record<string, string | number> = {}) => ({
    isim: user?.nickname ?? '',
    kalkis: cfg().route.from,
    varis: cfg().route.to,
    ...extra,
  });
  const say = (list: readonly string[], user?: LiveUser | null, extra?: Record<string, string | number>) =>
    ctx.ticker(line(rng, list, vars(user, extra)));

  const randomIn = (lo: number, hi: number) => lo + rng.next() * (hi - lo);

  function standings(): Gull[] {
    return Object.values(s.gulls)
      .filter((g) => g.score > 0)
      .sort((a, b) => b.score - a.score || a.joinedAt - b.joinedAt);
  }

  /** Removes the least recently active gulls until at most `limit` remain. */
  function trimFlock(limit: number) {
    const ids = Object.keys(s.gulls);
    while (ids.length > limit) {
      let oldest = ids[0];
      for (const id of ids) if (s.gulls[id].lastActive < s.gulls[oldest].lastActive) oldest = id;
      ctx.emit('leave', { id: oldest });
      delete s.gulls[oldest];
      ids.splice(ids.indexOf(oldest), 1);
    }
  }

  /** Every interacting viewer becomes a gull (the least active one leaves when the flock is full). */
  function gullOf(user: LiveUser): Gull {
    const existing = s.gulls[user.userId];
    if (existing) {
      existing.user = user;
      existing.lastActive = s.clockMs;
      return existing;
    }
    trimFlock(cfg().gulls.max - 1);
    const g: Gull = {
      user,
      pos: [randomIn(WORLD.min[0], WORLD.max[0]), randomIn(14, WORLD.max[1]), randomIn(WORLD.min[2], WORLD.max[2])],
      vel: [0, 0, 0],
      score: 0,
      boostUntil: 0,
      dashUntil: 0,
      dashReadyAt: 0,
      lastActive: s.clockMs,
      joinedAt: s.clockMs,
      phase: rng.next() * Math.PI * 2,
      jitter: 0.88 + rng.next() * 0.24,
    };
    s.gulls[user.userId] = g;
    s.joins++;
    ctx.emit('join', { user });
    ctx.sound('gull');
    if (s.joins % 10 === 0) say(LINES.flock, null, { sayi: Object.keys(s.gulls).length });
    return g;
  }

  /** Extends the gull's speed boost; it never runs more than `cap` ms ahead of now. */
  function boost(g: Gull, ms: number, cap = cfg().gulls.maxBoostMs) {
    const base = Math.max(g.boostUntil, s.clockMs);
    g.boostUntil = Math.max(g.boostUntil, Math.min(base + ms, s.clockMs + cap));
  }

  function queueThrow(thrower: LiveUser, count: number, golden: number) {
    s.throws.push({ thrower, left: count, golden, nextAt: s.clockMs });
  }

  function spawn(t: PendingThrow) {
    const golden = t.golden > 0 ? (t.golden--, true) : rng.chance(cfg().throws.goldenChance);
    s.simits.push({
      id: s.nextId++,
      pos: [...WORLD.throwOrigin] as Vec3,
      vel: [randomIn(-4, 10), randomIn(9, 14), randomIn(-5, 4)],
      golden,
      bornAt: s.clockMs,
    });
    s.thrown++;
  }

  function stepThrows() {
    for (const t of s.throws) {
      while (t.left > 0 && t.nextAt <= s.clockMs && s.simits.length < WORLD.maxSimits) {
        spawn(t);
        t.left--;
        t.nextAt += WORLD.spawnIntervalMs;
      }
    }
    s.throws = s.throws.filter((t) => t.left > 0);
  }

  function stepSimits(dt: number) {
    const kept: Simit[] = [];
    for (const m of s.simits) {
      m.vel[1] += WORLD.gravity * dt;
      m.pos[0] += m.vel[0] * dt;
      m.pos[1] += m.vel[1] * dt;
      m.pos[2] += m.vel[2] * dt;
      if (m.pos[1] <= WORLD.waterY) {
        ctx.emit('splash', { id: m.id, p: v3([m.pos[0], 0, m.pos[2]]) });
        if (s.clockMs - lastSplashSound > 300) {
          ctx.sound('splash');
          lastSplashSound = s.clockMs;
        }
        continue;
      }
      kept.push(m);
    }
    s.simits = kept;
  }

  /** Stable per (gull, simit) preference in [0, 1), so gulls spread over several simits instead of one. */
  const preference = (gull: Gull, simitId: number) => {
    const x = Math.sin(simitId * 12.9898 + gull.phase * 78.233) * 43758.5453;
    return x - Math.floor(x);
  };

  function stepGulls(dt: number) {
    const g = cfg().gulls;
    const t = s.clockMs / 1000;
    const flock = Object.values(s.gulls);
    for (const gull of flock) {
      let speed = g.speed * gull.jitter;
      if (gull.boostUntil > s.clockMs) speed *= g.boostMultiplier;
      if (gull.dashUntil > s.clockMs) speed *= 2.4;

      // chase a nearby simit (aiming slightly ahead of it), otherwise circle the ferry
      let target: Vec3 | null = null;
      let best = Infinity;
      for (const m of s.simits) {
        const d = (m.pos[0] - gull.pos[0]) ** 2 + (m.pos[1] - gull.pos[1]) ** 2 + (m.pos[2] - gull.pos[2]) ** 2;
        const score = d * (1 + 1.5 * preference(gull, m.id));
        if (score < best) {
          best = score;
          target = [m.pos[0] + m.vel[0] * 0.25, m.pos[1] + m.vel[1] * 0.25, m.pos[2] + m.vel[2] * 0.25];
        }
      }
      if (!target) {
        const a = gull.phase + t * 0.35;
        target = [Math.cos(a) * 22, 16 + Math.sin(a * 2 + gull.phase) * 5, -3 + Math.sin(a) * 10];
        speed *= 0.55;
      }
      const dx = target[0] - gull.pos[0];
      const dy = target[1] - gull.pos[1];
      const dz = target[2] - gull.pos[2];
      const len = Math.hypot(dx, dy, dz) || 1;
      const want: Vec3 = [(dx / len) * speed, (dy / len) * speed, (dz / len) * speed];

      // separation: keep a little personal space so the flock doesn't collapse into one blob
      for (const other of flock) {
        if (other === gull) continue;
        const ox = gull.pos[0] - other.pos[0];
        const oy = gull.pos[1] - other.pos[1];
        const oz = gull.pos[2] - other.pos[2];
        const d2 = ox * ox + oy * oy + oz * oz;
        if (d2 > 16 || d2 < 1e-6) continue;
        const push = (speed * 0.9 * (16 - d2)) / 16 / Math.sqrt(d2);
        want[0] += ox * push;
        want[1] += oy * push;
        want[2] += oz * push;
      }

      const turn = Math.min(1, dt * 3.2);
      for (let i = 0; i < 3; i++) {
        gull.vel[i] += (want[i] - gull.vel[i]) * turn;
        gull.pos[i] = clamp(gull.pos[i] + gull.vel[i] * dt, WORLD.min[i], WORLD.max[i]);
      }
    }
  }

  /** Each catchable simit goes to the nearest gull within reach. */
  function stepCatches() {
    const gulls = Object.values(s.gulls);
    if (!gulls.length) return;
    const reach = WORLD.catchRadius ** 2;
    const kept: Simit[] = [];
    for (const m of s.simits) {
      if (s.clockMs - m.bornAt < WORLD.graceMs) {
        kept.push(m);
        continue;
      }
      let winner: Gull | null = null;
      let best = reach;
      for (const g of gulls) {
        const d = (m.pos[0] - g.pos[0]) ** 2 + (m.pos[1] - g.pos[1]) ** 2 + (m.pos[2] - g.pos[2]) ** 2;
        if (d <= best) {
          best = d;
          winner = g;
        }
      }
      if (!winner) {
        kept.push(m);
        continue;
      }
      const points = m.golden ? cfg().scoring.goldenPoints : 1;
      winner.score += points;
      s.caught++;
      ctx.emit('catch', { id: m.id, gull: winner.user.userId, golden: m.golden, points });
      ctx.sound(m.golden ? 'coin' : 'gull');
      if (m.golden) say(LINES.golden, winner.user, { puan: points });
    }
    s.simits = kept;

    const leader = standings()[0];
    if (leader && leader.user.userId !== s.leaderId) {
      s.leaderId = leader.user.userId;
      if (s.clockMs - s.lastLeadSayMs > 5000) {
        s.lastLeadSayMs = s.clockMs;
        say(LINES.lead, leader.user);
      }
    }
  }

  function kickIdle() {
    const limit = cfg().gulls.idleKickSeconds * 1000;
    for (const [id, g] of Object.entries(s.gulls)) {
      if (s.clockMs - g.lastActive > limit) {
        ctx.emit('leave', { id });
        delete s.gulls[id];
      }
    }
  }

  function refreshBoard() {
    void Promise.all([ctx.store.getLeaderboard('simit', 'daily', 5), ctx.store.getLeaderboard('comert', 'daily', 3)]).then(([kings, generous]) => {
      if (!disposed) s.board = { kings, generous };
    });
  }

  function endRound() {
    const top = standings();
    const generousTop = ranked(s.generous)[0];
    const result: RoundResult = {
      round: s.round,
      startedAt: s.startedAt,
      endedAt: Date.now(),
      winner: top[0] ? { user: top[0].user, score: top[0].score } : null,
      podium: top.slice(0, 3).map((g) => ({ user: g.user, score: g.score })),
      generous: generousTop ? { user: generousTop.user, coins: generousTop.total } : null,
      thrown: s.thrown,
      caught: s.caught,
    };
    s.result = result;
    s.phase = 'results';
    s.phaseMs = 0;
    s.simits = [];
    ctx.emit('round_end', result);
    ctx.sound('horn');
    if (result.winner) say(LINES.end, result.winner.user, { puan: result.winner.score });
    else say(LINES.endEmpty);
    // voyages nobody played in are not worth a history row
    if (result.thrown > 0 || result.winner) void ctx.store.saveMatchResult(result);
    const writes = top.map((g) => ctx.store.addLeaderboard('simit', g.user, g.score));
    if (result.winner) writes.push(ctx.store.addLeaderboard('round_wins', result.winner.user, 1));
    void Promise.all(writes).then(refreshBoard);
  }

  function newRound(reset = false) {
    s.round++;
    s.phase = 'playing';
    s.phaseMs = 0;
    s.startedAt = Date.now();
    s.simits = [];
    s.generous = {};
    s.thrown = 0;
    s.caught = 0;
    s.result = null;
    s.leaderId = null;
    if (reset) {
      s.gulls = {};
      s.throws = [];
    }
    for (const g of Object.values(s.gulls)) {
      g.score = 0;
      g.jitter = 0.88 + rng.next() * 0.24;
    }
    for (const t of s.throws) t.nextAt = s.clockMs;
    ctx.emit('round_start', { round: s.round });
    ctx.sound('horn');
    say(LINES.start);
  }

  function onGift(user: LiveUser, coins: number) {
    if (coins <= 0) return;
    const c = cfg().throws;
    const gull = gullOf(user);
    boost(gull, c.throwerBoostMs, Math.max(c.throwerBoostMs, cfg().gulls.maxBoostMs));
    addContribution(s.generous, user, coins, s.clockMs);
    void ctx.store.addLeaderboard('comert', user, coins);
    const tier = tierFor(coins, cfg());
    const count = c[tier].simits;
    queueThrow(user, count, tier === 'tray' ? Math.min(c.trayGolden, count) : 0);
    ctx.emit('throw', { user, tier, count });
    ctx.sound('throw');
    say(LINES.throw[tier], user, { sayi: count });
  }

  if (!restored) ctx.emit('round_start', { round: s.round });
  refreshBoard();

  return {
    onEvent(e: LiveEvent) {
      const user = toUser(e);
      const g = cfg().gulls;
      switch (e.type) {
        case 'chat': {
          const gull = gullOf(user);
          if (hasWord(e.comment, g.dashWords) && s.clockMs >= gull.dashReadyAt) {
            gull.dashUntil = s.clockMs + 800;
            gull.dashReadyAt = s.clockMs + g.dashCooldownSeconds * 1000;
            ctx.emit('dash', { id: user.userId });
          }
          break;
        }
        case 'gift':
          onGift(user, e.coins);
          break;
        case 'like':
          boost(gullOf(user), e.likeCount * g.likeBoostMs);
          break;
        case 'follow':
          boost(gullOf(user), 2000);
          break;
        case 'share': {
          const n = cfg().throws.shareSimits;
          gullOf(user);
          if (n > 0) {
            queueThrow(SIMITCI, n, 0);
            say(LINES.share, user, { sayi: n });
          }
          break;
        }
      }
    },

    tick(dtMs) {
      if (s.paused || dtMs <= 0) return;
      const dt = dtMs / 1000;
      s.clockMs += dtMs;
      s.phaseMs += dtMs;
      if (s.clockMs - lastIdleCheck > 1000) {
        lastIdleCheck = s.clockMs;
        kickIdle();
      }
      stepGulls(dt);
      if (s.phase === 'playing') {
        stepThrows();
        stepSimits(dt);
        stepCatches();
        if (s.phaseMs >= cfg().round.seconds * 1000) endRound();
      } else if (s.phaseMs >= cfg().round.resultSeconds * 1000) {
        newRound();
      }
    },

    getSnapshot(): SimitViewState {
      const c = cfg();
      const limit = (s.phase === 'playing' ? c.round.seconds : c.round.resultSeconds) * 1000;
      const generousTop = ranked(s.generous)[0];
      return {
        round: s.round,
        phase: s.phase,
        remainingSec: Math.ceil(Math.max(0, limit - s.phaseMs) / 1000),
        progress: s.phase === 'playing' ? Math.min(1, s.phaseMs / (c.round.seconds * 1000)) : 1,
        paused: s.paused,
        route: c.route,
        maxGulls: c.gulls.max,
        // ponytail: full gull list (with avatar URLs) at 10 Hz is ~10 KB/s per overlay; send user info separately if it ever matters
        gulls: Object.values(s.gulls).map((g) => ({
          id: g.user.userId,
          user: g.user,
          p: v3(g.pos),
          v: v3(g.vel),
          s: g.score,
          m: g.dashUntil > s.clockMs ? 2 : g.boostUntil > s.clockMs ? 1 : 0,
        })),
        simits: s.simits.map((m) => ({ id: m.id, p: v3(m.pos), v: v3(m.vel), g: m.golden })),
        standings: standings()
          .slice(0, 5)
          .map((g) => ({ user: g.user, score: g.score })),
        leaderId: s.leaderId,
        generous: generousTop ? { user: generousTop.user, coins: generousTop.total } : null,
        result: s.result,
        board: s.board,
        rules: rulesFor(c),
      };
    },

    serialize: () => s,

    isAtBreak: () => s.phase === 'results',

    getSummary() {
      const leader = standings()[0];
      const gulls = Object.keys(s.gulls).length;
      return `Sefer ${s.round} · ${gulls} martı${leader ? ` · lider ${leader.user.nickname} (${leader.score})` : ''}`;
    },

    onAdminCommand(cmd) {
      switch (cmd) {
        case 'start':
          s.paused = false;
          newRound();
          break;
        case 'pause':
          s.paused = true;
          break;
        case 'resume':
          s.paused = false;
          break;
        case 'reset':
          s.paused = false;
          newRound(true);
          break;
        case 'end_round':
          if (s.phase === 'playing') endRound();
          break;
        case 'rain':
          queueThrow(SIMITCI, 20, 2);
          say(LINES.throw.large, SIMITCI, { sayi: 20 });
          break;
      }
    },

    onConfigChange() {
      trimFlock(cfg().gulls.max);
    },

    dispose() {
      disposed = true;
    },
  };
}
