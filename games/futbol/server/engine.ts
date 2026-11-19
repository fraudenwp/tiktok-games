import {
  addContribution,
  ensureTeam,
  hasWord,
  ranked,
  roleAt,
  teamCounts,
  teamFromComment,
  toUser,
  type Contributions,
  type GameContext,
  type GameInstance,
  type LeaderboardEntry,
  type LiveEvent,
  type LiveUser,
} from '@canli/core';
import { LINES, line } from './commentary';
import { TEAMS, type FutbolConfig, type TeamId } from './config';

export type Phase = 'first_half' | 'halftime' | 'second_half' | 'golden_goal' | 'ended';
export type GiftTier = 'shot' | 'hardShot' | 'penalty' | 'freeKick' | 'star';
/** attack = full like bar, chatShot = "şut" comment, header = new follower's header from a corner. */
export type ActionKind = GiftTier | 'attack' | 'chatShot' | 'header';
export type Outcome = 'goal' | 'save' | 'miss';

export interface QueuedAction {
  id: number;
  team: TeamId;
  kind: ActionKind;
  /** null for crowd attacks triggered by the pressure bar. */
  user: LiveUser | null;
}

export interface ActiveAction extends QueuedAction {
  chance: number;
  durationMs: number;
  elapsedMs: number;
  outcome: Outcome;
  keeper: LiveUser | null;
  resolved: boolean;
}

export interface Goal {
  team: TeamId;
  user: LiveUser | null;
  kind: ActionKind;
  minute: number;
}

export interface MatchResult {
  matchNo: number;
  startedAt: number;
  endedAt: number;
  score: Record<TeamId, number>;
  winner: TeamId | null;
  teamNames: Record<TeamId, string>;
  manOfTheMatch: { user: LiveUser; goals: number } | null;
  topSupporter: { user: LiveUser; coins: number; team: TeamId } | null;
  captains: Record<TeamId, LiveUser | null>;
  goals: Goal[];
}

export interface Board {
  dailyWins: LeaderboardEntry[];
  dailyScorers: LeaderboardEntry[];
  allTimeScorers: LeaderboardEntry[];
}

/** Full persisted state (restored after a server restart). */
export interface FutbolState {
  v: 1;
  matchNo: number;
  phase: Phase;
  phaseMs: number;
  clockMs: number;
  paused: boolean;
  startedAt: number;
  score: Record<TeamId, number>;
  /** userId -> team; kept across matches (switching is allowed on the end screen). */
  roster: Record<string, TeamId>;
  /** Coins per user in the current match, per team (captain = 1st, keeper = 2nd). */
  contributions: Record<TeamId, Contributions>;
  goals: Goal[];
  bars: Record<TeamId, number>;
  queue: QueuedAction[];
  current: ActiveAction | null;
  stands: Record<TeamId, LiveUser[]>;
  stars: Record<TeamId, LiveUser[]>;
  lastCheerMs: Record<TeamId, number>;
  result: MatchResult | null;
  board: Board;
  nextId: number;
  /** Last "şut" comment per user (clock ms) and followers who already had their header, this match. */
  chatShotAt?: Record<string, number>;
  headered?: Record<string, true>;
}

export interface TeamView {
  name: string;
  color: string;
  score: number;
  fans: number;
  /** Pressure bar 0..1 */
  bar: number;
  captain: LiveUser | null;
  keeper: LiveUser | null;
  star: LiveUser | null;
  stand: LiveUser[];
  /** Viewers playing the characters, from the keeper (index 0) forward to the striker (last). */
  lineup: (LiveUser | null)[];
}

/** Lightweight state sent to the overlay ~10 times per second. */
export interface FutbolView {
  matchNo: number;
  phase: Phase;
  phaseLabel: string;
  clock: string;
  remainingSec: number;
  paused: boolean;
  teams: Record<TeamId, TeamView>;
  current: ActiveAction | null;
  queue: { length: number; next: QueuedAction[] };
  result: MatchResult | null;
  board: Board;
  rules: string[];
}

export const other = (t: TeamId): TeamId => (t === 'red' ? 'blue' : 'red');

const GIFT_TIERS: GiftTier[] = ['shot', 'hardShot', 'penalty', 'freeKick', 'star'];

/** On-screen "how to play" lines, built from the config so they always match the real thresholds. */
export function rulesFor(c: FutbolConfig): string[] {
  const a = c.actions;
  const goal = (n: number) => (n >= 100 ? 'gol garanti' : `%${n} gol`);
  const lines = [
    `⚽ ${c.teams.red.keywords[0]} yaz → ${c.teams.red.name} · ${c.teams.blue.keywords[0]} yaz → ${c.teams.blue.name}`,
    `🎁 ${a.shot.minCoins}+ coin → ŞUT · ${a.hardShot.minCoins}+ coin → SERT ŞUT`,
    `🎁 ${a.penalty.minCoins}+ coin → PENALTI · ${a.freeKick.minCoins}+ coin → FRİKİK`,
    `⭐ ${a.star.minCoins}+ coin → YILDIZ TRANSFER (${goal(a.star.chance)})`,
  ];
  if (a.chatShot.words.length && a.chatShot.chance > 0) {
    lines.push(`💬 "${a.chatShot.words[0]}" yaz → coin'siz şut (${a.chatShot.cooldownSeconds} sn'de bir)`);
  }
  if (a.header.chance > 0) lines.push('➕ Takip et → kafa vuruşu (maç başı 1 kez)');
  lines.push('❤️ Beğen → baskı barı dolar, takım atağa kalkar', '👑 En çok coin atan KAPTAN, ikinci KALECİ olur');
  return lines;
}

/** Highest tier whose minCoins the per-gift coin value reaches. */
export function tierFor(coins: number, cfg: FutbolConfig): GiftTier {
  const sorted = [...GIFT_TIERS].sort((a, b) => cfg.actions[b].minCoins - cfg.actions[a].minCoins);
  return sorted.find((t) => coins >= cfg.actions[t].minCoins) ?? 'shot';
}

/** Goal chance in percent; an opposing keeper lowers it, except for the guaranteed star goal. */
export function goalChance(kind: ActionKind, cfg: FutbolConfig, opponentHasKeeper: boolean): number {
  if (kind === 'star') return 100;
  const base =
    kind === 'attack'
      ? cfg.pressure.autoAttackChance
      : kind === 'chatShot'
        ? cfg.actions.chatShot.chance
        : kind === 'header'
          ? cfg.actions.header.chance
          : cfg.actions[kind].chance;
  return Math.max(0, Math.min(100, base - (opponentHasKeeper ? cfg.actions.keeperBonus : 0)));
}

const PHASE_LABEL: Record<Phase, string> = {
  first_half: '1. Devre',
  halftime: 'Devre Arası',
  second_half: '2. Devre',
  golden_goal: 'Altın Gol',
  ended: 'Maç Sonu',
};

const perTeam = <T>(make: () => T): Record<TeamId, T> => ({ red: make(), blue: make() });
const ROSTER_MAX = 5000;

export function freshState(now = Date.now()): FutbolState {
  return {
    v: 1,
    matchNo: 1,
    phase: 'first_half',
    phaseMs: 0,
    clockMs: 0,
    paused: false,
    startedAt: now,
    score: perTeam(() => 0),
    roster: {},
    contributions: perTeam(() => ({})),
    goals: [],
    bars: perTeam(() => 0),
    queue: [],
    current: null,
    stands: perTeam(() => []),
    stars: perTeam(() => []),
    lastCheerMs: perTeam(() => -1e12),
    result: null,
    board: { dailyWins: [], dailyScorers: [], allTimeScorers: [] },
    nextId: 1,
  };
}

export function createFutbol(ctx: GameContext<FutbolConfig>, restored?: FutbolState): GameInstance<FutbolState, FutbolView> {
  const s: FutbolState = restored?.v === 1 ? restored : freshState();
  s.chatShotAt ??= {};
  s.headered ??= {};
  const cfg = () => ctx.config;
  let disposed = false;

  const teamName = (t: TeamId) => cfg().teams[t].name;
  const captain = (t: TeamId) => roleAt(s.contributions[t], 0);
  const keeper = (t: TeamId) => roleAt(s.contributions[t], 1);
  const playing = () => s.phase === 'first_half' || s.phase === 'second_half' || s.phase === 'golden_goal';

  const phaseLimitMs = (): number => {
    const m = cfg().match;
    switch (s.phase) {
      case 'first_half':
      case 'second_half':
        return m.halfSeconds * 1000;
      case 'halftime':
        return m.halftimeSeconds * 1000;
      case 'golden_goal':
        return m.goldenGoalSeconds * 1000;
      case 'ended':
        return m.endScreenSeconds * 1000;
    }
  };

  const minute = (): number => {
    const frac = Math.min(1, s.phaseMs / Math.max(1, cfg().match.halfSeconds * 1000));
    if (s.phase === 'first_half') return Math.min(45, 1 + Math.floor(frac * 45));
    if (s.phase === 'second_half') return Math.min(90, 46 + Math.floor(frac * 45));
    if (s.phase === 'halftime') return 45;
    return 90;
  };

  const vars = (team: TeamId, user?: LiveUser | null): Record<string, string> => ({
    isim: user?.nickname ?? 'Taraftarlar',
    takim: teamName(team),
    rakip: teamName(other(team)),
    kaleci: keeper(other(team))?.nickname ?? 'Kaleci',
    skor: `${teamName('red')} ${s.score.red}-${s.score.blue} ${teamName('blue')}`,
  });

  const say = (list: readonly string[], team: TeamId, user?: LiveUser | null) => ctx.ticker(line(ctx.rng, list, vars(team, user)));

  const setPhase = (p: Phase) => {
    s.phase = p;
    s.phaseMs = 0;
  };

  /**
   * ponytail: drops team picks beyond ROSTER_MAX so all-day streams don't grow the saved state forever;
   * which ones go is arbitrary (numeric ids sort first), those viewers just pick a team again.
   */
  function capRoster() {
    const keys = Object.keys(s.roster);
    for (let i = 0; i < keys.length - ROSTER_MAX; i++) delete s.roster[keys[i]];
  }

  function addToStand(team: TeamId, user: LiveUser) {
    const stand = s.stands[team].filter((u) => u.userId !== user.userId);
    stand.push(user);
    while (stand.length > cfg().crowd.standCapacity) stand.shift();
    s.stands[team] = stand;
  }

  function removeFromStand(team: TeamId, userId: string) {
    s.stands[team] = s.stands[team].filter((u) => u.userId !== userId);
  }

  function addBar(team: TeamId, amount: number) {
    s.bars[team] = Math.min(cfg().pressure.likesToFill, s.bars[team] + amount);
    tryAttacks();
  }

  /** A full bar becomes a crowd attack as soon as the queue has room (it stays full until then). */
  function tryAttacks() {
    for (const t of TEAMS) {
      if (s.bars[t] >= cfg().pressure.likesToFill && s.queue.length < cfg().actions.queueLimit) {
        s.bars[t] = 0;
        s.queue.push({ id: s.nextId++, team: t, kind: 'attack', user: null });
      }
    }
  }

  function makeStar(team: TeamId, user: LiveUser) {
    if (s.stars[team].some((u) => u.userId === user.userId)) return;
    s.stars[team].push(user);
    ctx.emit('star', { team, user });
    ctx.sound('star');
    say(LINES.starArrived, team, user);
  }

  function cheer(team: TeamId) {
    if (s.clockMs - s.lastCheerMs[team] < cfg().crowd.cheerCooldownSeconds * 1000) return;
    s.lastCheerMs[team] = s.clockMs;
    ctx.emit('wave', { team });
    ctx.sound('cheer');
  }

  function onChat(user: LiveUser, comment: string) {
    const c = cfg();
    const chosen = teamFromComment(comment, { red: c.teams.red.keywords, blue: c.teams.blue.keywords });
    let team = s.roster[user.userId];
    if (chosen && chosen !== team && (!team || s.phase === 'ended')) {
      if (team) removeFromStand(team, user.userId);
      s.roster[user.userId] = chosen;
      team = chosen;
      capRoster();
    }
    if (!team) return;
    addToStand(team, user);
    if (hasWord(comment, c.crowd.cheerWords)) cheer(team);
    tryChatShot(team, user, comment);
  }

  /** Non-gifters get a small chance too: "şut" queues a weak shot (per-user cooldown, only when the queue is short). */
  function tryChatShot(team: TeamId, user: LiveUser, comment: string) {
    const c = cfg().actions.chatShot;
    if (!playing() || s.queue.length >= 2 || !hasWord(comment, c.words)) return;
    const last = s.chatShotAt![user.userId] ?? -1e12;
    if (s.clockMs - last < c.cooldownSeconds * 1000) return;
    s.chatShotAt![user.userId] = s.clockMs;
    s.queue.push({ id: s.nextId++, team, kind: 'chatShot', user });
  }

  /** A new follower gets one header from a corner per match. */
  function tryHeader(user: LiveUser) {
    const team = s.roster[user.userId];
    if (!team || !playing() || s.headered![user.userId] || s.queue.length >= cfg().actions.queueLimit) return;
    s.headered![user.userId] = true;
    s.queue.push({ id: s.nextId++, team, kind: 'header', user });
  }

  function onGift(user: LiveUser, coins: number, repeatCount: number) {
    if (coins <= 0) return;
    const c = cfg();
    const { team, assigned } = ensureTeam(s.roster, user.userId, TEAMS, ctx.rng);
    if (assigned) {
      capRoster();
      addToStand(team, user);
      ctx.emit('transfer', { team, user });
      say(LINES.transfer, team, user);
    }
    addContribution(s.contributions[team], user, coins, s.clockMs);
    void ctx.store.addLeaderboard('coins', user, coins);

    const count = Math.max(1, repeatCount);
    const unit = coins / count;
    const tier = tierFor(unit, c);
    const actions = Math.min(count, c.actions.maxPerStreak);
    let leftover = (count - actions) * unit;
    if (tier === 'star') makeStar(team, user);
    let queued = 0;
    for (let i = 0; i < actions; i++) {
      if (s.queue.length < c.actions.queueLimit) {
        s.queue.push({ id: s.nextId++, team, kind: tier, user });
        queued++;
      } else {
        leftover += unit;
      }
    }
    ctx.emit('gift', { team, user, kind: tier, actions: queued, coins });
    ctx.sound('gift');
    if (leftover > 0) addBar(team, leftover * c.pressure.coinValue);
  }

  function startAction(a: QueuedAction) {
    const c = cfg();
    const k = keeper(other(a.team));
    const chance = goalChance(a.kind, c, k !== null);
    const outcome: Outcome = ctx.rng.chance(chance) ? 'goal' : k ? 'save' : 'miss';
    const durationMs = a.kind === 'freeKick' ? c.actions.freeKickDurationMs : c.actions.durationMs;
    s.current = { ...a, chance, durationMs, elapsedMs: 0, outcome, keeper: k, resolved: false };
    ctx.emit('action', { id: a.id, team: a.team, kind: a.kind, user: a.user, keeper: k, outcome, durationMs });
    ctx.sound(a.kind === 'freeKick' || a.kind === 'penalty' ? 'whistle' : 'kick');
    say(LINES.start[a.kind], a.team, a.user);
  }

  function resolveAction(a: ActiveAction) {
    a.resolved = true;
    if (a.outcome === 'goal') {
      s.score[a.team]++;
      s.goals.push({ team: a.team, user: a.user, kind: a.kind, minute: minute() });
      if (a.user) void ctx.store.addLeaderboard('goals', a.user, 1);
      ctx.emit('goal', { team: a.team, user: a.user, kind: a.kind, score: { ...s.score } });
      ctx.sound('goal');
      say(a.kind === 'star' ? LINES.goalStar : a.user ? LINES.goal : LINES.goalTeam, a.team, a.user);
    } else if (a.outcome === 'save') {
      ctx.emit('save', { team: other(a.team), keeper: a.keeper, shooter: a.user });
      ctx.sound('save');
      say(LINES.save, a.team, a.user);
    } else {
      ctx.emit('miss', { team: a.team, user: a.user });
      ctx.sound('miss');
      say(LINES.miss, a.team, a.user);
    }
  }

  function stepAction(dt: number) {
    const cur = s.current;
    if (cur) {
      cur.elapsedMs += dt;
      if (!cur.resolved && cur.elapsedMs >= cur.durationMs * 0.7) resolveAction(cur);
      if (cur.elapsedMs >= cur.durationMs) s.current = null;
      return;
    }
    if (s.queue.length && s.phaseMs < phaseLimitMs()) startAction(s.queue.shift()!);
  }

  function refreshBoard() {
    void Promise.all([
      ctx.store.getLeaderboard('team_wins', 'daily', 2),
      ctx.store.getLeaderboard('goals', 'daily', 5),
      ctx.store.getLeaderboard('goals', 'all_time', 5),
    ]).then(([dailyWins, dailyScorers, allTimeScorers]) => {
      if (!disposed) s.board = { dailyWins, dailyScorers, allTimeScorers };
    });
  }

  function endMatch() {
    const winner: TeamId | null = s.score.red > s.score.blue ? 'red' : s.score.blue > s.score.red ? 'blue' : null;
    const scorers = new Map<string, { user: LiveUser; goals: number }>();
    for (const g of s.goals) {
      if (!g.user) continue;
      const cur = scorers.get(g.user.userId) ?? { user: g.user, goals: 0 };
      cur.goals++;
      scorers.set(g.user.userId, cur);
    }
    const manOfTheMatch = [...scorers.values()].reduce<{ user: LiveUser; goals: number } | null>(
      (best, x) => (!best || x.goals > best.goals ? x : best),
      null,
    );
    const supporters = TEAMS.flatMap((team) => ranked(s.contributions[team]).map((r) => ({ ...r, team })));
    const top = supporters.sort((a, b) => b.total - a.total)[0];
    const result: MatchResult = {
      matchNo: s.matchNo,
      startedAt: s.startedAt,
      endedAt: Date.now(),
      score: { ...s.score },
      winner,
      teamNames: { red: teamName('red'), blue: teamName('blue') },
      manOfTheMatch,
      topSupporter: top ? { user: top.user, coins: top.total, team: top.team } : null,
      captains: { red: captain('red'), blue: captain('blue') },
      goals: [...s.goals],
    };
    s.result = result;
    s.current = null;
    setPhase('ended');
    ctx.emit('fulltime', result);
    ctx.sound('whistle');
    if (winner) say(LINES.fulltimeWin, winner);
    else say(LINES.fulltimeDraw, 'red');
    // an empty 0-0 with no gifts (nobody watching) is not worth a history row
    if (s.goals.length > 0 || supporters.length > 0) void ctx.store.saveMatchResult(result);
    if (winner) {
      const id = `team:${winner}`;
      void ctx.store
        .addLeaderboard('team_wins', { userId: id, uniqueId: id, nickname: teamName(winner), avatarUrl: '' }, 1)
        .then(refreshBoard);
    } else {
      refreshBoard();
    }
  }

  function newMatch(clearQueue = false) {
    s.matchNo++;
    setPhase('first_half');
    s.startedAt = Date.now();
    s.score = perTeam(() => 0);
    s.contributions = perTeam(() => ({}));
    s.goals = [];
    s.bars = perTeam(() => 0);
    s.current = null;
    s.stars = perTeam(() => []);
    s.result = null;
    s.chatShotAt = {};
    s.headered = {};
    if (clearQueue) s.queue = [];
    ctx.emit('kickoff', { matchNo: s.matchNo });
    ctx.sound('whistle');
    say(LINES.kickoff, 'red');
  }

  function goGolden() {
    const level = Math.max(s.score.red, s.score.blue);
    s.score = { red: level, blue: level };
    s.current = null;
    setPhase('golden_goal');
    ctx.emit('golden_goal', {});
    ctx.sound('whistle');
    say(LINES.goldenGoal, 'red');
  }

  function tick(dt: number) {
    if (s.paused || dt <= 0) return;
    s.clockMs += dt;
    s.phaseMs += dt;
    if (playing()) stepAction(dt);
    const over = s.phaseMs >= phaseLimitMs();

    switch (s.phase) {
      case 'first_half':
        if (over && !s.current) {
          setPhase('halftime');
          ctx.emit('halftime', { score: { ...s.score } });
          ctx.sound('whistle');
          say(LINES.halftime, 'red');
        }
        break;
      case 'halftime':
        if (over) {
          setPhase('second_half');
          ctx.emit('kickoff', { matchNo: s.matchNo, half: 2 });
          ctx.sound('whistle');
          say(LINES.secondHalf, 'red');
        }
        break;
      case 'second_half':
        if (over && !s.current) {
          if (s.score.red === s.score.blue && cfg().match.goldenGoalSeconds > 0) goGolden();
          else endMatch();
        }
        break;
      case 'golden_goal':
        if ((s.score.red !== s.score.blue || over) && !s.current) endMatch();
        break;
      case 'ended':
        if (over) newMatch();
        break;
    }
    tryAttacks();
  }

  /**
   * Who plays which character: the keeper role keeps the goal, the star (or captain) is the striker,
   * then the next biggest gifters, then the most recent fans in the stand. Empty slots stay null.
   */
  function lineup(t: TeamId): (LiveUser | null)[] {
    const n = cfg().match.playersPerTeam;
    const keeperUser = keeper(t);
    const seen = new Set<string>(keeperUser ? [keeperUser.userId] : []);
    const pool: LiveUser[] = [];
    const add = (u: LiveUser | null | undefined) => {
      if (!u || seen.has(u.userId) || pool.length >= n - 1) return;
      seen.add(u.userId);
      pool.push(u);
    };
    add(s.stars[t].at(-1));
    for (const r of ranked(s.contributions[t])) add(r.user);
    for (let i = s.stands[t].length - 1; i >= 0; i--) add(s.stands[t][i]);
    // most valuable viewers up front: pool[0] is the striker (last slot), pool[1] the next one back, ...
    const out: (LiveUser | null)[] = Array(n).fill(null);
    out[0] = keeperUser;
    for (let i = 0; i < n - 1; i++) out[n - 1 - i] = pool[i] ?? null;
    return out;
  }

  function teamView(t: TeamId, fans: number): TeamView {
    const c = cfg();
    return {
      name: c.teams[t].name,
      color: c.teams[t].color,
      score: s.score[t],
      fans,
      bar: s.bars[t] / c.pressure.likesToFill,
      captain: captain(t),
      keeper: keeper(t),
      star: s.stars[t].at(-1) ?? null,
      stand: s.stands[t],
      lineup: lineup(t),
    };
  }

  if (!restored) ctx.emit('kickoff', { matchNo: s.matchNo });
  refreshBoard();

  return {
    onEvent(e: LiveEvent) {
      const user = toUser(e);
      switch (e.type) {
        case 'chat':
          onChat(user, e.comment);
          break;
        case 'gift':
          onGift(user, e.coins, e.repeatCount);
          break;
        case 'like': {
          const team = s.roster[user.userId];
          if (team) addBar(team, e.likeCount);
          else TEAMS.forEach((t) => addBar(t, e.likeCount / 2));
          break;
        }
        case 'follow':
          ctx.emit('flag', { team: s.roster[user.userId] ?? null, user });
          tryHeader(user);
          break;
        case 'share': {
          const team = s.roster[user.userId];
          const bonus = cfg().pressure.shareBonus;
          if (team) addBar(team, bonus);
          else TEAMS.forEach((t) => addBar(t, bonus / 2));
          ctx.emit('bus', { team: team ?? null, user });
          if (team) say(LINES.bus, team, user);
          break;
        }
      }
    },

    tick,

    getSnapshot(): FutbolView {
      const counts = teamCounts(s.roster, TEAMS);
      const remaining = Math.max(0, phaseLimitMs() - s.phaseMs);
      return {
        matchNo: s.matchNo,
        phase: s.phase,
        phaseLabel: PHASE_LABEL[s.phase],
        clock: s.phase === 'golden_goal' ? "90+'" : `${minute()}'`,
        remainingSec: Math.ceil(remaining / 1000),
        paused: s.paused,
        teams: { red: teamView('red', counts.red), blue: teamView('blue', counts.blue) },
        current: s.current,
        queue: { length: s.queue.length, next: s.queue.slice(0, 3) },
        result: s.result,
        board: s.board,
        rules: rulesFor(cfg()),
      };
    },

    serialize: () => s,

    isAtBreak: () => s.phase === 'ended',

    getSummary() {
      const clock = s.phase === 'ended' ? '' : ` ${minute()}'`;
      return `${teamName('red')} ${s.score.red}-${s.score.blue} ${teamName('blue')} · ${PHASE_LABEL[s.phase]}${clock}`;
    },

    onAdminCommand(cmd) {
      switch (cmd) {
        case 'start':
          s.paused = false;
          newMatch();
          break;
        case 'pause':
          s.paused = true;
          break;
        case 'resume':
          s.paused = false;
          break;
        case 'reset':
          s.paused = false;
          newMatch(true);
          break;
        case 'golden_goal':
          s.paused = false;
          goGolden();
          break;
        case 'skip_phase':
          s.current = null;
          s.phaseMs = phaseLimitMs();
          break;
      }
    },

    onConfigChange() {
      for (const t of TEAMS) {
        while (s.stands[t].length > cfg().crowd.standCapacity) s.stands[t].shift();
      }
    },

    dispose() {
      disposed = true;
    },
  };
}
