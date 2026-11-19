import type { GameStore, LeaderboardEntry, LeaderboardScope } from '@canli/core';
import { and, desc, eq, sql } from 'drizzle-orm';
import type { Db } from '../db/client';
import { leaderboardEntries as lb, matches } from '../db/schema';

/** Day key (YYYY-MM-DD) in the server time zone (TZ, default Europe/Istanbul). */
export function dayKey(d = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: process.env.TZ || 'Europe/Istanbul',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(d);
}

export async function readLeaderboard(
  db: Db,
  accountId: string,
  gameId: string,
  metric: string,
  scope: LeaderboardScope,
  limit: number,
): Promise<LeaderboardEntry[]> {
  return db
    .select({ userUniqueId: lb.userUniqueId, nickname: lb.nickname, avatarUrl: lb.avatarUrl, value: lb.value })
    .from(lb)
    .where(
      and(
        eq(lb.accountId, accountId),
        eq(lb.gameId, gameId),
        eq(lb.scope, scope),
        eq(lb.period, scope === 'daily' ? dayKey() : ''),
        eq(lb.metric, metric),
      ),
    )
    .orderBy(desc(lb.value), lb.updatedAt)
    .limit(limit);
}

/** ctx.store for one (account, game) pair. Every query is filtered by both ids. */
export function createGameStore(db: Db, accountId: string, gameId: string): GameStore {
  return {
    async addLeaderboard(metric, user, value) {
      const base = {
        accountId,
        gameId,
        metric,
        userUniqueId: user.uniqueId,
        nickname: user.nickname,
        avatarUrl: user.avatarUrl,
        value,
      };
      await db
        .insert(lb)
        .values([
          { ...base, scope: 'daily', period: dayKey() },
          { ...base, scope: 'all_time', period: '' },
        ])
        .onConflictDoUpdate({
          target: [lb.accountId, lb.gameId, lb.scope, lb.period, lb.metric, lb.userUniqueId],
          set: {
            value: sql`${lb.value} + excluded.value`,
            nickname: sql`excluded.nickname`,
            avatarUrl: sql`excluded.avatar_url`,
            updatedAt: sql`now()`,
          },
        });
    },

    getLeaderboard: (metric, scope, limit) => readLeaderboard(db, accountId, gameId, metric, scope, limit),

    async saveMatchResult(result) {
      const startedAt = (result as { startedAt?: unknown } | null)?.startedAt;
      await db.insert(matches).values({
        accountId,
        gameId,
        startedAt: typeof startedAt === 'number' ? new Date(startedAt) : new Date(),
        result: result ?? {},
      });
    },
  };
}
