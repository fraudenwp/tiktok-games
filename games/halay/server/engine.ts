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
import { GIFT_TIERS, type GiftTier, type HalayConfig } from './config';

export interface Dancer {
  user: LiveUser;
  joinedAt: number;
  lastActive: number;
  hopUntil: number;
  hopReadyAt: number;
}

export interface RoundResult {
  round: number;
  startedAt: number;
  endedAt: number;
  /** Biggest gifter of the wedding (null if nobody sent a gift). */
  head: { user: LiveUser; coins: number } | null;
  givers: { user: LiveUser; coins: number }[];
  /** New dancers that joined during this wedding. */
  joins: number;
  totalCoins: number;
}

export interface HalayState {
  v: 1;
  round: number;
  phase: 'playing' | 'results';
  phaseMs: number;
  clockMs: number;
  paused: boolean;
  startedAt: number;
  dancers: Record<string, Dancer>;
  /** Line order; order[0] is the halaybaşı (leads the line, waves the handkerchief). */
  order: string[];
  taki: Contributions;
  totalCoins: number;
  joins: number;
  /** Like-driven excitement 0..1; when full the band speeds up ("coşku"). */
  hype: number;
  feverUntil: number;
  headId: string | null;
  lastHeadSayMs: number;
  result: RoundResult | null;
  board: { heads: LeaderboardEntry[]; givers: LeaderboardEntry[] };
}

export interface DancerView {
  user: LiveUser;
  hop: boolean;
}

/** State sent to the overlay ~10 times per second. */
export interface HalayView {
  round: number;
  phase: 'playing' | 'results';
  remainingSec: number;
  paused: boolean;
  /** Line order; [0] is the halaybaşı. */
  dancers: DancerView[];
  /** True when the halaybaşı earned the handkerchief with gifts (not just by being first). */
  headIsGifter: boolean;
  /** Coşku bar in percent. */
  hype: number;
  fever: boolean;
  totalCoins: number;
  joins: number;
  givers: { user: LiveUser; coins: number }[];
  result: RoundResult | null;
  board: { heads: LeaderboardEntry[]; givers: LeaderboardEntry[] };
  rules: string[];
}

const TIER_LABEL: Record<GiftTier, string> = {
  taki: 'çeyrek altın takar',
  para: 'para saçar',
  bilezik: 'bilezik takar',
  fisek: 'HAVAİ FİŞEK, davul coşar',
  sahne: 'DÜĞÜN SAHİBİ olur',
};

/** Emoji shown next to each tier's TikTok gift. */
export const GIFT_EMOJI: Record<GiftTier, string> = { taki: '🌹', para: '💕', bilezik: '💞', fisek: '💸', sahne: '🌌' };

/** On-screen "how to play" lines, built from the config so they always match the real gifts. */
export function rulesFor(c: HalayConfig): string[] {
  const g = c.gifts;
  const gift = (t: GiftTier) => `${GIFT_EMOJI[t]} ${g[t].gift}`;
  const hop = c.dancers.hopWords[0];
  return [
    `💬 Yorum yaz → halaya katıl${hop ? ` · "${hop}" yaz → zıpla` : ''}`,
    `${gift('taki')} → ${TIER_LABEL.taki} · ${gift('para')} → ${TIER_LABEL.para}`,
    `${gift('bilezik')} → ${TIER_LABEL.bilezik}`,
    `${gift('fisek')} → ${TIER_LABEL.fisek}`,
    `${gift('sahne')} → ${TIER_LABEL.sahne}`,
    '🎁 Diğer hediyeler de değerine göre sayılır',
    '🧣 En çok hediye atan HALAYBAŞI olur, mendili sallar',
    '❤️ Beğen → coşku barı dolar, halay hızlanır',
  ];
}

/** Highest tier whose minCoins the gift reaches. */
export function tierFor(coins: number, cfg: HalayConfig): GiftTier {
  const sorted = [...GIFT_TIERS].sort((a, b) => cfg.gifts[b].minCoins - cfg.gifts[a].minCoins);
  return sorted.find((t) => coins >= cfg.gifts[t].minCoins) ?? 'taki';
}

export function freshState(now = Date.now()): HalayState {
  return {
    v: 1,
    round: 1,
    phase: 'playing',
    phaseMs: 0,
    clockMs: 0,
    paused: false,
    startedAt: now,
    dancers: {},
    order: [],
    taki: {},
    totalCoins: 0,
    joins: 0,
    hype: 0,
    feverUntil: 0,
    headId: null,
    lastHeadSayMs: -1e12,
    result: null,
    board: { heads: [], givers: [] },
  };
}

export function createHalay(ctx: GameContext<HalayConfig>, restored?: HalayState): GameInstance<HalayState, HalayView> {
  const s: HalayState = restored?.v === 1 ? restored : freshState();
  const cfg = () => ctx.config;
  const rng = ctx.rng;
  let disposed = false;
  let lastIdleCheck = 0;

  const say = (list: readonly string[], user?: LiveUser | null, extra: Record<string, string | number> = {}) =>
    ctx.ticker(line(rng, list, { isim: user?.nickname ?? '', ...extra }));

  function removeDancer(id: string) {
    delete s.dancers[id];
    s.order = s.order.filter((x) => x !== id);
    ctx.emit('leave', { id });
  }

  /** Keeps at most `limit` dancers, dropping the least recently active (never the halaybaşı). */
  function trim(limit: number) {
    while (s.order.length > limit) {
      let oldest: string | null = null;
      for (const id of s.order) {
        if (id === s.headId && s.order.length > 1) continue;
        if (!oldest || s.dancers[id].lastActive < s.dancers[oldest].lastActive) oldest = id;
      }
      if (!oldest) break;
      removeDancer(oldest);
    }
  }

  /** The biggest gifter on the floor leads the line; with no gifts the first dancer does. */
  function updateHead() {
    const gifter = ranked(s.taki, (id) => !!s.dancers[id])[0]?.user.userId ?? null;
    const want = gifter ?? s.order[0] ?? null;
    if (want && s.order[0] !== want) s.order = [want, ...s.order.filter((x) => x !== want)];
    if (want === s.headId) return;
    s.headId = want;
    if (!want) return;
    const user = s.dancers[want].user;
    ctx.emit('head', { user, gifter: !!gifter });
    if (gifter && s.clockMs - s.lastHeadSayMs > 4000) {
      s.lastHeadSayMs = s.clockMs;
      say(LINES.head, user);
    }
  }

  /** Every interacting viewer joins the line (at the tail). */
  function dancerOf(user: LiveUser): Dancer {
    const existing = s.dancers[user.userId];
    if (existing) {
      existing.user = user;
      existing.lastActive = s.clockMs;
      return existing;
    }
    trim(cfg().dancers.max - 1);
    const d: Dancer = { user, joinedAt: s.clockMs, lastActive: s.clockMs, hopUntil: 0, hopReadyAt: 0 };
    s.dancers[user.userId] = d;
    s.order.push(user.userId);
    s.joins++;
    ctx.emit('join', { user });
    if (s.joins % 10 === 0) say(LINES.crowd, null, { sayi: s.order.length });
    updateHead();
    return d;
  }

  function startFever(seconds: number) {
    s.feverUntil = Math.max(s.feverUntil, s.clockMs) + seconds * 1000;
    ctx.emit('fever', { seconds });
  }

  function addHype(likes: number) {
    s.hype += likes / cfg().hype.likesToFill;
    if (s.hype < 1) return;
    s.hype = 0;
    startFever(cfg().hype.feverSeconds);
    say(LINES.fever);
  }

  function onGift(user: LiveUser, coins: number) {
    if (coins <= 0) return;
    dancerOf(user);
    addContribution(s.taki, user, coins, s.clockMs);
    s.totalCoins += coins;
    void ctx.store.addLeaderboard('taki', user, coins);
    const tier = tierFor(coins, cfg());
    ctx.emit('gift', { user, tier, coins });
    say(LINES.gift[tier], user);
    if (tier === 'fisek') startFever(cfg().hype.feverSeconds);
    if (tier === 'sahne') startFever(cfg().hype.feverSeconds * 2);
    addHype(coins * cfg().hype.coinValue);
    updateHead();
  }

  function kickIdle() {
    const limit = cfg().dancers.idleKickSeconds * 1000;
    let changed = false;
    for (const id of [...s.order]) {
      if (s.clockMs - s.dancers[id].lastActive > limit) {
        removeDancer(id);
        changed = true;
      }
    }
    if (changed) updateHead();
  }

  function refreshBoard() {
    void Promise.all([ctx.store.getLeaderboard('halaybasi', 'daily', 3), ctx.store.getLeaderboard('taki', 'daily', 3)]).then(([heads, givers]) => {
      if (!disposed) s.board = { heads, givers };
    });
  }

  function endRound() {
    const givers = ranked(s.taki).slice(0, 3).map((r) => ({ user: r.user, coins: r.total }));
    const result: RoundResult = {
      round: s.round,
      startedAt: s.startedAt,
      endedAt: Date.now(),
      head: givers[0] ?? null,
      givers,
      joins: s.joins,
      totalCoins: s.totalCoins,
    };
    s.result = result;
    s.phase = 'results';
    s.phaseMs = 0;
    ctx.emit('round_end', result);
    if (result.head) say(LINES.end, result.head.user);
    else say(LINES.endEmpty);
    // weddings nobody joined are not worth a history row
    if (result.joins > 0 || result.totalCoins > 0) void ctx.store.saveMatchResult(result);
    if (result.head) void ctx.store.addLeaderboard('halaybasi', result.head.user, 1).then(refreshBoard);
    else refreshBoard();
  }

  function newRound(reset = false) {
    s.round++;
    s.phase = 'playing';
    s.phaseMs = 0;
    s.startedAt = Date.now();
    s.taki = {};
    s.totalCoins = 0;
    s.joins = 0;
    s.hype = 0;
    s.feverUntil = 0;
    s.result = null;
    if (reset) {
      s.dancers = {};
      s.order = [];
    }
    updateHead();
    ctx.emit('round_start', { round: s.round });
    say(LINES.start);
  }

  if (!restored) ctx.emit('round_start', { round: s.round });
  refreshBoard();

  return {
    onEvent(e: LiveEvent) {
      const user = toUser(e);
      switch (e.type) {
        case 'chat': {
          const d = dancerOf(user);
          const c = cfg().dancers;
          if (hasWord(e.comment, c.hopWords) && s.clockMs >= d.hopReadyAt) {
            d.hopUntil = s.clockMs + 700;
            d.hopReadyAt = s.clockMs + c.hopCooldownSeconds * 1000;
            ctx.emit('hop', { id: user.userId });
          }
          break;
        }
        case 'gift':
          onGift(user, e.coins);
          break;
        case 'like':
          dancerOf(user);
          addHype(e.likeCount);
          break;
        case 'follow':
          dancerOf(user);
          ctx.emit('follow', { user });
          say(LINES.follow, user);
          break;
        case 'share':
          dancerOf(user);
          ctx.emit('share', { user });
          say(LINES.share, user);
          break;
      }
    },

    tick(dtMs) {
      if (s.paused || dtMs <= 0) return;
      s.clockMs += dtMs;
      s.phaseMs += dtMs;
      s.hype = Math.max(0, s.hype - (dtMs / 1000) * 0.01);
      if (s.clockMs - lastIdleCheck > 1000) {
        lastIdleCheck = s.clockMs;
        kickIdle();
      }
      if (s.phase === 'playing') {
        if (s.phaseMs >= cfg().round.seconds * 1000) endRound();
      } else if (s.phaseMs >= cfg().round.resultSeconds * 1000) {
        newRound();
      }
    },

    getSnapshot(): HalayView {
      const c = cfg();
      const limit = (s.phase === 'playing' ? c.round.seconds : c.round.resultSeconds) * 1000;
      return {
        round: s.round,
        phase: s.phase,
        remainingSec: Math.ceil(Math.max(0, limit - s.phaseMs) / 1000),
        paused: s.paused,
        dancers: s.order.map((id) => ({ user: s.dancers[id].user, hop: s.dancers[id].hopUntil > s.clockMs })),
        headIsGifter: !!s.headId && !!s.taki[s.headId],
        hype: Math.round(s.hype * 100),
        fever: s.feverUntil > s.clockMs,
        totalCoins: s.totalCoins,
        joins: s.joins,
        givers: ranked(s.taki)
          .slice(0, 3)
          .map((r) => ({ user: r.user, coins: r.total })),
        result: s.result,
        board: s.board,
        rules: rulesFor(c),
      };
    },

    serialize: () => s,

    isAtBreak: () => s.phase === 'results',

    getSummary() {
      const head = s.headId ? s.dancers[s.headId]?.user.nickname : null;
      return `Düğün ${s.round} · ${s.order.length} kişi halayda${head ? ` · halaybaşı ${head}` : ''}`;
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
        case 'fever':
          startFever(cfg().hype.feverSeconds);
          say(LINES.fever);
          break;
      }
    },

    onConfigChange() {
      trim(cfg().dancers.max);
      updateHead();
    },

    dispose() {
      disposed = true;
    },
  };
}
