import type { SeededRng } from '../rng';

/** userId -> team. Plain object so it serializes into game state as-is. */
export type Roster<T extends string> = Record<string, T>;

export function normalizeText(s: string): string {
  return s.toLocaleLowerCase('tr-TR').normalize('NFC').trim();
}

/** Splits a comment into lowercase word tokens (Turkish aware). */
export function tokenize(comment: string): string[] {
  return normalizeText(comment)
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
}

/** True if any token of the comment equals one of the words. */
export function hasWord(comment: string, words: readonly string[]): boolean {
  if (!words.length) return false;
  const set = new Set(words.map(normalizeText));
  return tokenize(comment).some((t) => set.has(t));
}

/**
 * Team chosen by a comment such as "1", "kırmızı", "mavi". The first matching token wins;
 * returns undefined if the comment names no team.
 */
export function teamFromComment<T extends string>(comment: string, keywords: Record<T, readonly string[]>): T | undefined {
  const tokens = tokenize(comment);
  const entries = Object.entries(keywords) as [T, readonly string[]][];
  for (const token of tokens) {
    for (const [team, words] of entries) {
      if (words.some((w) => normalizeText(w) === token)) return team;
    }
  }
  return undefined;
}

export function teamCounts<T extends string>(roster: Roster<T>, teams: readonly T[]): Record<T, number> {
  const counts = Object.fromEntries(teams.map((t) => [t, 0])) as Record<T, number>;
  for (const team of Object.values(roster) as T[]) {
    if (team in counts) counts[team]++;
  }
  return counts;
}

/** Team with the fewest members; ties broken by rng (or the first team without rng). */
export function smallestTeam<T extends string>(roster: Roster<T>, teams: readonly T[], rng?: SeededRng): T {
  const counts = teamCounts(roster, teams);
  const min = Math.min(...teams.map((t) => counts[t]));
  const candidates = teams.filter((t) => counts[t] === min);
  return rng ? rng.pick(candidates) : candidates[0];
}

/** Puts the user into `team` unless they already have one. Returns true if assigned. */
export function joinTeam<T extends string>(roster: Roster<T>, userId: string, team: T): boolean {
  if (roster[userId]) return false;
  roster[userId] = team;
  return true;
}

/** Returns the user's team, auto-assigning them to the smallest team if they have none. */
export function ensureTeam<T extends string>(
  roster: Roster<T>,
  userId: string,
  teams: readonly T[],
  rng?: SeededRng,
): { team: T; assigned: boolean } {
  const existing = roster[userId];
  if (existing) return { team: existing, assigned: false };
  const team = smallestTeam(roster, teams, rng);
  roster[userId] = team;
  return { team, assigned: true };
}
