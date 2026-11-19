import type { LiveUser } from '../events';

/** userId -> running total. Plain object so it serializes into game state. */
export type Contributions = Record<string, { user: LiveUser; total: number; at: number }>;

/** Adds to a user's total; `at` is when the total last grew (ties: whoever got there first ranks higher). */
export function addContribution(c: Contributions, user: LiveUser, amount: number, at: number): void {
  const cur = c[user.userId];
  if (cur) {
    cur.total += amount;
    cur.at = at;
    cur.user = user;
  } else {
    c[user.userId] = { user, total: amount, at };
  }
}

export function ranked(c: Contributions, filter?: (userId: string) => boolean): { user: LiveUser; total: number }[] {
  return Object.entries(c)
    .filter(([id, v]) => v.total > 0 && (!filter || filter(id)))
    .sort(([, a], [, b]) => b.total - a.total || a.at - b.at)
    .map(([, v]) => ({ user: v.user, total: v.total }));
}

/** The user at `rank` (0 = top contributor), e.g. rank 0 = captain, rank 1 = keeper. */
export function roleAt(c: Contributions, rank: number, filter?: (userId: string) => boolean): LiveUser | null {
  return ranked(c, filter)[rank]?.user ?? null;
}
