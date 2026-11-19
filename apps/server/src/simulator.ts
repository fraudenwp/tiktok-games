import { fakeUser, simToRaw, type LiveUser, type RawLike, type SimInput } from '@canli/core';

const STREAK_STEP_MS = 120;
const CROWD_INTERVAL_MS = 200;
const CROWD_COMMENTS = ['1', '2', 'kırmızı', 'mavi', 'gol', 'hadi', 'vur', 'harika!', 'selam', 'hadi be', 'süper', 'şut çek'];
const CROWD_COINS = [1, 1, 1, 1, 5, 5, 10, 10, 30, 99, 299, 999];

interface Crowd {
  timer: NodeJS.Timeout;
  users: number;
  rate: number;
}

/** Fills in ids for simulator users given only a nickname, e.g. typed into the admin panel. */
function completeUser(u: Partial<LiveUser> | undefined, fallback: LiveUser): Partial<LiveUser> {
  if (!u || (!u.userId && !u.uniqueId && !u.nickname)) return fallback;
  const slug =
    (u.uniqueId || u.nickname || 'sim')
      .toLocaleLowerCase('tr-TR')
      .replace(/[^\p{L}\p{N}]+/gu, '_')
      .slice(0, 30) || 'sim';
  return { ...u, uniqueId: u.uniqueId || slug, userId: u.userId || `sim-${slug}` };
}

/**
 * Fake events for any account and any game. Events go through the account's normal pipeline
 * (same streak/dedupe handling as TikTok) and only reach that account.
 */
export class Simulator {
  private readonly crowds = new Map<string, Crowd>();
  private counter = 0;

  constructor(private readonly ingest: (accountId: string, raw: RawLike) => void) {}

  send(accountId: string, input: SimInput): void {
    const raws = simToRaw({ ...input, user: completeUser(input.user, fakeUser(this.counter++ % 30)) } as SimInput, {});
    if (raws.length === 1) {
      this.ingest(accountId, raws[0]);
      return;
    }
    raws.forEach((raw, i) => setTimeout(() => this.ingest(accountId, raw), i * STREAK_STEP_MS));
  }

  isCrowd(accountId: string): boolean {
    return this.crowds.has(accountId);
  }

  crowdInfo(accountId: string): { users: number; rate: number } | null {
    const c = this.crowds.get(accountId);
    return c ? { users: c.users, rate: c.rate } : null;
  }

  /** `users` fake viewers producing roughly `rate` events per second in total. */
  startCrowd(accountId: string, users: number, rate: number): void {
    this.stopCrowd(accountId);
    const pool = Array.from({ length: users }, (_, i) => fakeUser(i));
    const perTick = (rate * CROWD_INTERVAL_MS) / 1000;
    const timer = setInterval(() => {
      let n = Math.floor(perTick) + (Math.random() < perTick % 1 ? 1 : 0);
      while (n-- > 0) this.randomEvent(accountId, pool[Math.floor(Math.random() * pool.length)]);
    }, CROWD_INTERVAL_MS);
    this.crowds.set(accountId, { timer, users, rate });
  }

  stopCrowd(accountId: string): void {
    const c = this.crowds.get(accountId);
    if (!c) return;
    clearInterval(c.timer);
    this.crowds.delete(accountId);
  }

  stopAll(): void {
    for (const id of [...this.crowds.keys()]) this.stopCrowd(id);
  }

  private randomEvent(accountId: string, user: LiveUser) {
    const pick = <T>(xs: readonly T[]) => xs[Math.floor(Math.random() * xs.length)];
    const r = Math.random();
    let input: SimInput;
    if (r < 0.5) input = { type: 'chat', user, comment: pick(CROWD_COMMENTS) };
    else if (r < 0.8) input = { type: 'like', user, count: 1 + Math.floor(Math.random() * 15) };
    else if (r < 0.92) {
      const coins = pick(CROWD_COINS);
      input = { type: 'gift', user, coins, repeatCount: coins === 1 ? 1 + Math.floor(Math.random() * 8) : 1 };
    } else if (r < 0.96) input = { type: 'follow', user };
    else input = { type: 'share', user };
    this.send(accountId, input);
  }
}
