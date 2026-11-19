import { normalizeUser, type LiveEvent, type LiveUser } from './events';
import { createRng } from './rng';
import type { GameContext, GameStore, LeaderboardEntry, LeaderboardScope, Logger } from './sdk';

/** In-memory GameStore for tests (daily and all-time behave the same within a test run). */
export class MemoryGameStore implements GameStore {
  readonly totals = new Map<string, Map<string, LeaderboardEntry>>();
  readonly matches: unknown[] = [];

  async addLeaderboard(metric: string, user: LiveUser, value: number) {
    const board = this.totals.get(metric) ?? new Map<string, LeaderboardEntry>();
    this.totals.set(metric, board);
    const cur = board.get(user.uniqueId);
    board.set(user.uniqueId, {
      userUniqueId: user.uniqueId,
      nickname: user.nickname,
      avatarUrl: user.avatarUrl,
      value: (cur?.value ?? 0) + value,
    });
  }

  async getLeaderboard(metric: string, _scope: LeaderboardScope, limit: number) {
    return [...(this.totals.get(metric)?.values() ?? [])].sort((a, b) => b.value - a.value).slice(0, limit);
  }

  async saveMatchResult(result: unknown) {
    this.matches.push(result);
  }
}

export const silentLogger: Logger = { debug() {}, info() {}, warn() {}, error() {} };

export function createTestContext<C>(config: C, opts: { seed?: number; accountId?: string } = {}) {
  const fx: { fx: string; payload: unknown }[] = [];
  const tickers: string[] = [];
  const sounds: string[] = [];
  const store = new MemoryGameStore();
  const ctx: GameContext<C> = {
    accountId: opts.accountId ?? 'test-account',
    config,
    rng: createRng(opts.seed ?? 1),
    emit: (name, payload) => fx.push({ fx: name, payload }),
    ticker: (text) => tickers.push(text),
    sound: (id) => sounds.push(id),
    store,
    log: silentLogger,
  };
  return { ctx, fx, tickers, sounds, store };
}

let n = 0;
/** Builds a complete LiveEvent from a partial one (user defaults to "u1"). */
export function testEvent(e: Partial<LiveEvent> & Pick<LiveEvent, 'type'>): LiveEvent {
  const user = normalizeUser({ userId: e.userId ?? 'u1', uniqueId: e.uniqueId, nickname: e.nickname, avatarUrl: e.avatarUrl });
  return {
    coins: 0,
    giftName: '',
    repeatCount: e.type === 'gift' ? 1 : 0,
    comment: '',
    likeCount: 0,
    msgId: `t-${++n}`,
    ts: 0,
    ...e,
    ...user,
  };
}
