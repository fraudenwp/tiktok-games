import {
  addContribution,
  hasWord,
  ranked,
  teamFromComment,
  toUser,
  type Contributions,
  type GameContext,
  type GameInstance,
  type LeaderboardEntry,
  type LiveEvent,
  type LiveUser,
} from '@canli/core';
import { LINES, line, POLLS } from './commentary';
import { GIFT_TIERS, type GiftTier, type HoronConfig } from './config';

export type Phase = 'playing' | 'finale' | 'results';
export type CrowdMove = 'speed' | 'kneel' | 'shimmy';
export const MAX_TEMPO = 3;
export const TEMPO_LABEL = ['AĞIR HORON', 'HORON', 'SIKIŞTIR!', 'DELİ HORON!'];
/** Late joiners in the Son Horon start tired, so they can't just walk in and win. */
const LATE_STAMINA = 55;

export interface Dancer {
  user: LiveUser;
  joinedAt: number;
  lastActive: number;
  hopUntil: number;
  hopReadyAt: number;
  shimmyUntil: number;
  forwardReadyAt: number;
  stamina: number;
  out: boolean;
  outAt: number;
  refillAt: number;
  shieldUntil: number;
}

export interface Poll {
  index: number;
  endsAt: number;
  votes: Record<string, 'a' | 'b'>;
}

export interface RoundResult {
  round: number;
  startedAt: number;
  endedAt: number;
  /** Biggest gifter of the round. */
  head: { user: LiveUser; coins: number } | null;
  givers: { user: LiveUser; coins: number }[];
  /** Last ones standing in the Son Horon (best first). */
  ustalar: LiveUser[];
  joins: number;
  totalCoins: number;
  maxTempo: number;
}

export interface HoronState {
  v: 1;
  round: number;
  phase: Phase;
  phaseMs: number;
  clockMs: number;
  paused: boolean;
  startedAt: number;
  dancers: Record<string, Dancer>;
  /** Line order; order[0] is the horonbaşı. */
  order: string[];
  gifts: Contributions;
  totalCoins: number;
  joins: number;
  hype: number;
  tempo: number;
  tempoAt: number;
  maxTempo: number;
  /** Recent crowd-command votes: userId -> time. */
  votes: Record<CrowdMove, Record<string, number>>;
  voteReadyAt: Record<CrowdMove, number>;
  move: { kind: 'kneel' | 'shimmy'; until: number } | null;
  poll: Poll | null;
  pollNo: number;
  nextPollAt: number;
  lastPoll: { no: number; key: string; label: string; pct: number } | null;
  headId: string | null;
  lastHeadSayMs: number;
  lastTiredSayMs: number;
  result: RoundResult | null;
  board: { heads: LeaderboardEntry[]; ustalar: LeaderboardEntry[] };
}

export interface DancerView {
  user: LiveUser;
  hop: boolean;
  shimmy: boolean;
  out: boolean;
  stamina: number;
}

export interface PollView {
  q: string;
  a: { label: string; count: number };
  b: { label: string; count: number };
  remainingSec: number;
}

/** State sent to the overlay ~10 times per second. */
export interface HoronView {
  round: number;
  phase: Phase;
  remainingSec: number;
  paused: boolean;
  dancers: DancerView[];
  headIsGifter: boolean;
  hype: number;
  tempo: number;
  move: 'kneel' | 'shimmy' | null;
  votes: Record<CrowdMove, number> & { need: number };
  poll: PollView | null;
  lastPoll: HoronState['lastPoll'];
  standing: number;
  totalCoins: number;
  joins: number;
  givers: { user: LiveUser; coins: number }[];
  result: RoundResult | null;
  board: HoronState['board'];
  rules: string[];
}

export const GIFT_EMOJI: Record<GiftTier, string> = { hamsi: '🌹', kemence: '💕', tulum: '💞', yayla: '💸', efsane: '🌌' };
const TIER_LABEL: Record<GiftTier, string> = {
  hamsi: 'hamsi yağdırır',
  kemence: 'kemençe coşar',
  tulum: 'tulum girer, herkes titrer',
  yayla: 'YAYLA ŞENLİĞİ, deli horon',
  efsane: 'HORON EFSANESİ',
};

/** On-screen "how to play" lines, built from the config so they always match. */
export function rulesFor(c: HoronConfig): string[] {
  const g = c.gifts;
  const w = (list: string[]) => `"${list[0] ?? ''}"`;
  const gift = (t: GiftTier) => `${GIFT_EMOJI[t]} ${g[t].gift} → ${TIER_LABEL[t]}`;
  return [
    '💬 Yorum yaz → horona katıl',
    `${w(c.words.hop)} → zıpla · ${w(c.words.shimmy)} → omuz titret`,
    `⚡ Herkes ${w(c.words.speed)} yazarsa horon HIZLANIR`,
    `🔻 Herkes ${w(c.words.kneel)} yazarsa halka DİZ ÇÖKER`,
    `${w(c.words.forward)} yaz → sırada bir öne geç`,
    '❓ Anket çıkınca cevabını yaz, kazanan seçenek gerçekleşir',
    `${gift('hamsi')} · ${gift('kemence')}`,
    `${gift('tulum')}`,
    `${gift('yayla')}`,
    `${gift('efsane')}`,
    '🏆 SON HORON: yorum yazmayan yorulur, en son kalan USTA olur',
    '❤️ Beğen → horon hızlanır',
  ];
}

export function tierFor(coins: number, cfg: HoronConfig): GiftTier {
  const sorted = [...GIFT_TIERS].sort((a, b) => cfg.gifts[b].minCoins - cfg.gifts[a].minCoins);
  return sorted.find((t) => coins >= cfg.gifts[t].minCoins) ?? 'hamsi';
}

const emptyVotes = (): Record<CrowdMove, Record<string, number>> => ({ speed: {}, kneel: {}, shimmy: {} });

export function freshState(now = Date.now()): HoronState {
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
    gifts: {},
    totalCoins: 0,
    joins: 0,
    hype: 0,
    tempo: 1,
    tempoAt: 0,
    maxTempo: 1,
    votes: emptyVotes(),
    voteReadyAt: { speed: 0, kneel: 0, shimmy: 0 },
    move: null,
    poll: null,
    pollNo: 0,
    nextPollAt: 30_000,
    lastPoll: null,
    headId: null,
    lastHeadSayMs: -1e12,
    lastTiredSayMs: -1e12,
    result: null,
    board: { heads: [], ustalar: [] },
  };
}

export function createHoron(ctx: GameContext<HoronConfig>, restored?: HoronState): GameInstance<HoronState, HoronView> {
  const s: HoronState = restored?.v === 1 ? restored : freshState();
  const cfg = () => ctx.config;
  const rng = ctx.rng;
  let disposed = false;
  let lastIdleCheck = 0;

  const say = (list: readonly string[], user?: LiveUser | null, extra: Record<string, string | number> = {}) =>
    ctx.ticker(line(rng, list, { isim: user?.nickname ?? '', ...extra }));

  const standing = () => s.order.filter((id) => !s.dancers[id].out);
  const need = () => Math.max(cfg().crowd.minVotes, Math.ceil(standing().length * cfg().crowd.voteShare));

  // --- the line ------------------------------------------------------------------

  function removeDancer(id: string) {
    delete s.dancers[id];
    s.order = s.order.filter((x) => x !== id);
    for (const k of Object.keys(s.votes) as CrowdMove[]) delete s.votes[k][id];
    ctx.emit('leave', { id });
  }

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

  function updateHead() {
    const gifter = ranked(s.gifts, (id) => !!s.dancers[id])[0]?.user.userId ?? null;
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

  function dancerOf(user: LiveUser): Dancer {
    const existing = s.dancers[user.userId];
    if (existing) {
      existing.user = user;
      existing.lastActive = s.clockMs;
      return existing;
    }
    trim(cfg().dancers.max - 1);
    const d: Dancer = {
      user,
      joinedAt: s.clockMs,
      lastActive: s.clockMs,
      hopUntil: 0,
      hopReadyAt: 0,
      shimmyUntil: 0,
      forwardReadyAt: 0,
      stamina: s.phase === 'finale' ? LATE_STAMINA : 100,
      out: false,
      outAt: 0,
      refillAt: 0,
      shieldUntil: 0,
    };
    s.dancers[user.userId] = d;
    s.order.push(user.userId);
    s.joins++;
    ctx.emit('join', { user });
    if (s.joins % 10 === 0) say(LINES.crowd, null, { sayi: s.order.length });
    updateHead();
    return d;
  }

  // --- tempo and crowd moves --------------------------------------------------------

  function setTempo(level: number) {
    const t = Math.max(0, Math.min(MAX_TEMPO, level));
    s.tempoAt = s.clockMs;
    if (t === s.tempo) return;
    const up = t > s.tempo;
    s.tempo = t;
    s.maxTempo = Math.max(s.maxTempo, t);
    ctx.emit('tempo', { level: t, up });
    if (up) say([LINES.tempo[t]]);
  }

  function startMove(kind: 'kneel' | 'shimmy', ms: number) {
    s.move = { kind, until: s.clockMs + ms };
    ctx.emit('move', { kind });
    say(kind === 'kneel' ? LINES.kneel : LINES.shimmy);
  }

  /** A viewer typed a crowd command; enough of them within the window triggers it for everyone. */
  function vote(kind: CrowdMove, id: string) {
    const window = cfg().crowd.voteWindowSeconds * 1000;
    const votes = s.votes[kind];
    votes[id] = s.clockMs;
    for (const [k, t] of Object.entries(votes)) if (s.clockMs - t > window) delete votes[k];
    if (Object.keys(votes).length < need() || s.clockMs < s.voteReadyAt[kind]) return;
    s.votes[kind] = {};
    s.voteReadyAt[kind] = s.clockMs + 6000;
    if (kind === 'speed') setTempo(s.tempo + 1);
    else startMove(kind, 4000);
  }

  function moveForward(id: string) {
    const i = s.order.indexOf(id);
    if (i <= 1) return; // the horonbaşı keeps the head
    [s.order[i - 1], s.order[i]] = [s.order[i], s.order[i - 1]];
    s.dancers[id].forwardReadyAt = s.clockMs + cfg().dancers.forwardCooldownSeconds * 1000;
    ctx.emit('forward', { id });
    say(LINES.forward, s.dancers[id].user);
  }

  function addHype(likes: number) {
    s.hype += likes / cfg().hype.likesToFill;
    while (s.hype >= 1) {
      s.hype -= 1;
      setTempo(s.tempo + 1);
    }
  }

  // --- polls ---------------------------------------------------------------------

  function startPoll() {
    const index = s.pollNo % POLLS.length;
    s.pollNo++;
    s.poll = { index, endsAt: s.clockMs + cfg().polls.durationSeconds * 1000, votes: {} };
    const p = POLLS[index];
    ctx.emit('poll_start', { q: p.q });
    say(LINES.poll, null, { secenek: `${p.q} (${p.a.label.toLocaleLowerCase('tr-TR')} / ${p.b.label.toLocaleLowerCase('tr-TR')})` });
  }

  function endPoll() {
    const poll = s.poll!;
    s.poll = null;
    s.nextPollAt = s.clockMs + cfg().polls.everySeconds * 1000;
    const p = POLLS[poll.index];
    const votes = Object.values(poll.votes);
    if (!votes.length) return;
    const a = votes.filter((v) => v === 'a').length;
    const b = votes.length - a;
    const winner = a === b ? (rng.chance(50) ? 'a' : 'b') : a > b ? 'a' : 'b';
    const opt = p[winner];
    const pct = Math.round(((winner === 'a' ? a : b) / votes.length) * 100);
    s.lastPoll = { no: s.pollNo, key: opt.key, label: opt.label, pct };
    ctx.emit('poll_end', { key: opt.key, label: opt.label, pct, total: votes.length });
    say(LINES.pollEnd, null, { secenek: opt.label, yuzde: pct });
  }

  function pollVote(id: string, comment: string) {
    if (!s.poll || s.poll.votes[id]) return;
    const p = POLLS[s.poll.index];
    const pick = teamFromComment(comment, { a: [...p.a.words, '1'], b: [...p.b.words, '2'] });
    if (pick) s.poll.votes[id] = pick;
  }

  // --- gifts ---------------------------------------------------------------------

  function onGift(user: LiveUser, coins: number) {
    if (coins <= 0) return;
    const d = dancerOf(user);
    addContribution(s.gifts, user, coins, s.clockMs);
    s.totalCoins += coins;
    void ctx.store.addLeaderboard('horon_coin', user, coins);
    const tier = tierFor(coins, cfg());
    ctx.emit('gift', { user, tier, coins });
    say(LINES.gift[tier], user);
    if (s.phase === 'finale' && !d.out) {
      d.stamina = 100;
      d.shieldUntil = s.clockMs + 6000;
    }
    if (tier === 'kemence') setTempo(s.tempo + 1);
    if (tier === 'tulum') {
      setTempo(s.tempo + 1);
      startMove('shimmy', 3500);
    }
    if (tier === 'yayla' || tier === 'efsane') setTempo(MAX_TEMPO);
    if (tier === 'efsane') startMove('shimmy', 5000);
    if (s.phase === 'playing') addHype(coins * cfg().hype.coinValue);
    updateHead();
  }

  // --- rounds ----------------------------------------------------------------------

  function refreshBoard() {
    void Promise.all([ctx.store.getLeaderboard('horonbasi', 'daily', 3), ctx.store.getLeaderboard('usta', 'daily', 3)]).then(([heads, ustalar]) => {
      if (!disposed) s.board = { heads, ustalar };
    });
  }

  function startFinale() {
    if (s.order.length < 2) {
      endRound([]);
      return;
    }
    s.phase = 'finale';
    s.phaseMs = 0;
    s.poll = null;
    s.move = null;
    s.votes = emptyVotes();
    for (const id of s.order) Object.assign(s.dancers[id], { stamina: 100, out: false, outAt: 0, shieldUntil: 0 });
    setTempo(1);
    ctx.emit('finale_start', { dancers: s.order.length });
    say(LINES.finale);
  }

  function stepFinale(dt: number) {
    const f = cfg().finale;
    const level = Math.min(MAX_TEMPO, 1 + Math.floor(s.phaseMs / 20_000));
    if (level !== s.tempo) setTempo(level);
    s.tempoAt = s.clockMs; // no decay during the finale
    const drain = f.drainPerSecond * (1 + s.tempo * 0.35) * dt;
    for (const id of s.order) {
      const d = s.dancers[id];
      if (d.out || d.shieldUntil > s.clockMs) continue;
      d.stamina -= drain;
      if (d.stamina > 0) continue;
      d.stamina = 0;
      d.out = true;
      d.outAt = s.clockMs;
      ctx.emit('tired', { id, user: d.user });
      if (s.clockMs - s.lastTiredSayMs > 2500) {
        s.lastTiredSayMs = s.clockMs;
        say(LINES.tired, d.user);
      }
    }
    const up = standing();
    if (up.length <= 1 || s.phaseMs >= cfg().round.finaleSeconds * 1000) {
      const winners = up.length
        ? up.sort((a, b) => s.dancers[b].stamina - s.dancers[a].stamina)
        : [...s.order].sort((a, b) => s.dancers[b].outAt - s.dancers[a].outAt).slice(0, 1);
      endRound(winners.slice(0, 3).map((id) => s.dancers[id].user));
    }
  }

  function endRound(ustalar: LiveUser[]) {
    const givers = ranked(s.gifts)
      .slice(0, 3)
      .map((r) => ({ user: r.user, coins: r.total }));
    const result: RoundResult = {
      round: s.round,
      startedAt: s.startedAt,
      endedAt: Date.now(),
      head: givers[0] ?? null,
      givers,
      ustalar,
      joins: s.joins,
      totalCoins: s.totalCoins,
      maxTempo: s.maxTempo,
    };
    s.result = result;
    s.phase = 'results';
    s.phaseMs = 0;
    s.poll = null;
    s.move = null;
    ctx.emit('round_end', result);
    if (ustalar[0]) say(LINES.end, ustalar[0]);
    else say(LINES.endEmpty);
    if (result.joins > 0 || result.totalCoins > 0) void ctx.store.saveMatchResult(result);
    const writes: Promise<void>[] = [];
    if (result.head) writes.push(ctx.store.addLeaderboard('horonbasi', result.head.user, 1));
    if (ustalar[0]) writes.push(ctx.store.addLeaderboard('usta', ustalar[0], 1));
    void Promise.all(writes).then(refreshBoard);
  }

  function newRound(reset = false) {
    s.round++;
    s.phase = 'playing';
    s.phaseMs = 0;
    s.startedAt = Date.now();
    s.gifts = {};
    s.totalCoins = 0;
    s.joins = 0;
    s.hype = 0;
    s.maxTempo = 1;
    s.move = null;
    s.poll = null;
    s.votes = emptyVotes();
    s.nextPollAt = s.clockMs + 30_000;
    s.result = null;
    if (reset) {
      s.dancers = {};
      s.order = [];
    }
    for (const id of s.order) Object.assign(s.dancers[id], { stamina: 100, out: false, outAt: 0 });
    setTempo(1);
    updateHead();
    ctx.emit('round_start', { round: s.round });
    say(LINES.start);
  }

  function kickIdle() {
    if (s.phase === 'finale') return;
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

  if (!restored) ctx.emit('round_start', { round: s.round });
  refreshBoard();

  return {
    onEvent(e: LiveEvent) {
      const user = toUser(e);
      const id = user.userId;
      switch (e.type) {
        case 'chat': {
          const d = dancerOf(user);
          const w = cfg().words;
          const text = e.comment;
          if (s.phase === 'finale' && !d.out && s.clockMs - d.refillAt >= 700) {
            d.refillAt = s.clockMs;
            d.stamina = Math.min(100, d.stamina + cfg().finale.refillPerComment);
          }
          pollVote(id, text);
          if (hasWord(text, w.hop) && s.clockMs >= d.hopReadyAt && !d.out) {
            d.hopUntil = s.clockMs + 700;
            d.hopReadyAt = s.clockMs + cfg().dancers.hopCooldownSeconds * 1000;
            ctx.emit('hop', { id });
          }
          if (s.phase !== 'results') {
            if (hasWord(text, w.shimmy)) {
              d.shimmyUntil = s.clockMs + 1500;
              vote('shimmy', id);
            }
            if (hasWord(text, w.speed) && s.phase === 'playing') vote('speed', id);
            if (hasWord(text, w.kneel)) vote('kneel', id);
            if (hasWord(text, w.forward) && s.clockMs >= d.forwardReadyAt) moveForward(id);
          }
          break;
        }
        case 'gift':
          onGift(user, e.coins);
          break;
        case 'like':
          dancerOf(user);
          if (s.phase === 'playing') addHype(e.likeCount);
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
      if (s.clockMs - lastIdleCheck > 1000) {
        lastIdleCheck = s.clockMs;
        kickIdle();
      }
      if (s.move && s.clockMs >= s.move.until) s.move = null;
      if (s.phase === 'playing') {
        s.hype = Math.max(0, s.hype - (dtMs / 1000) * 0.01);
        if (s.tempo > 1 && s.clockMs - s.tempoAt > cfg().crowd.tempoHoldSeconds * 1000) setTempo(s.tempo - 1);
        if (s.poll && s.clockMs >= s.poll.endsAt) endPoll();
        else if (!s.poll && s.clockMs >= s.nextPollAt && s.order.length >= 2) startPoll();
        if (s.phaseMs >= cfg().round.seconds * 1000) startFinale();
      } else if (s.phase === 'finale') {
        stepFinale(dtMs / 1000);
      } else if (s.phaseMs >= cfg().round.resultSeconds * 1000) {
        newRound();
      }
    },

    getSnapshot(): HoronView {
      const c = cfg();
      const limit = (s.phase === 'playing' ? c.round.seconds : s.phase === 'finale' ? c.round.finaleSeconds : c.round.resultSeconds) * 1000;
      const poll = s.poll ? POLLS[s.poll.index] : null;
      const votes = s.poll ? Object.values(s.poll.votes) : [];
      const window = c.crowd.voteWindowSeconds * 1000;
      const count = (k: CrowdMove) => Object.values(s.votes[k]).filter((t) => s.clockMs - t <= window).length;
      return {
        round: s.round,
        phase: s.phase,
        remainingSec: Math.ceil(Math.max(0, limit - s.phaseMs) / 1000),
        paused: s.paused,
        dancers: s.order.map((id) => {
          const d = s.dancers[id];
          return { user: d.user, hop: d.hopUntil > s.clockMs, shimmy: d.shimmyUntil > s.clockMs, out: d.out, stamina: Math.round(d.stamina) };
        }),
        headIsGifter: !!s.headId && !!s.gifts[s.headId],
        hype: Math.round(s.hype * 100),
        tempo: s.tempo,
        move: s.move?.kind ?? null,
        votes: { speed: count('speed'), kneel: count('kneel'), shimmy: count('shimmy'), need: need() },
        poll:
          poll && s.poll
            ? {
                q: poll.q,
                a: { label: poll.a.label, count: votes.filter((v) => v === 'a').length },
                b: { label: poll.b.label, count: votes.filter((v) => v === 'b').length },
                remainingSec: Math.ceil(Math.max(0, s.poll.endsAt - s.clockMs) / 1000),
              }
            : null,
        lastPoll: s.lastPoll,
        standing: standing().length,
        totalCoins: s.totalCoins,
        joins: s.joins,
        givers: ranked(s.gifts)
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
      const phase = s.phase === 'finale' ? ` · SON HORON (${standing().length} ayakta)` : ` · ${TEMPO_LABEL[s.tempo]}`;
      return `Horon ${s.round} · ${s.order.length} kişi${phase}${head ? ` · başta ${head}` : ''}`;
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
        case 'finale':
          if (s.phase === 'playing') startFinale();
          break;
        case 'poll':
          if (s.phase === 'playing' && !s.poll) startPoll();
          break;
        case 'faster':
          setTempo(s.tempo + 1);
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
