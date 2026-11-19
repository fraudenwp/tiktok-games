import { normalizeUser, type LiveEvent, type LiveUser, type RawLike, type StreakProgress } from './events';

export interface PipelineOutput {
  event?: LiveEvent;
  streak?: StreakProgress;
}

interface PendingStreak {
  user: LiveUser;
  giftName: string;
  diamondCount: number;
  repeatCount: number;
  msgId: string;
  lastAt: number;
}

export interface PipelineOptions {
  dedupeSize?: number;
  /** A streak with no repeatEnd for this long is flushed as a finished gift. */
  streakTimeoutMs?: number;
  now?: () => number;
}

/**
 * Normalizes RawLike input into LiveEvents:
 * - drops duplicates by msgId (gift updates are keyed with repeatCount/repeatEnd too),
 * - turns streak updates into StreakProgress and emits a single gift when the streak ends,
 * - fills missing fields with safe defaults.
 */
export class EventPipeline {
  private seen = new Set<string>();
  private seenOrder: string[] = [];
  private streaks = new Map<string, PendingStreak>();
  private seq = 0;
  private readonly dedupeSize: number;
  private readonly streakTimeoutMs: number;
  private readonly now: () => number;

  constructor(opts: PipelineOptions = {}) {
    this.dedupeSize = opts.dedupeSize ?? 5000;
    this.streakTimeoutMs = opts.streakTimeoutMs ?? 10_000;
    this.now = opts.now ?? Date.now;
  }

  push(raw: RawLike): PipelineOutput[] {
    const ts = raw.ts ?? this.now();
    const msgId = raw.msgId || `gen-${++this.seq}`;
    if (raw.msgId) {
      const key = raw.gift
        ? `${raw.type}:${raw.msgId}:${raw.gift.repeatCount}:${raw.gift.repeatEnd ? 1 : 0}`
        : `${raw.type}:${raw.msgId}`;
      if (this.seen.has(key)) return [];
      this.remember(key);
    }

    const user = normalizeUser(raw.user);
    const base: LiveEvent = {
      ...user,
      type: raw.type,
      coins: 0,
      giftName: '',
      repeatCount: 0,
      comment: '',
      likeCount: 0,
      msgId,
      ts,
    };

    switch (raw.type) {
      case 'chat':
        return [{ event: { ...base, comment: String(raw.comment ?? '') } }];
      case 'like':
        return [{ event: { ...base, likeCount: Math.max(1, Number(raw.likeCount) || 1) } }];
      case 'gift':
        return this.gift(raw, base, user, ts);
      default:
        return [{ event: base }];
    }
  }

  /** Emits gifts for streaks whose end message never arrived. Call periodically. */
  flush(now = this.now()): PipelineOutput[] {
    const out: PipelineOutput[] = [];
    for (const [key, s] of this.streaks) {
      if (now - s.lastAt < this.streakTimeoutMs) continue;
      this.streaks.delete(key);
      out.push({ event: this.giftEvent(s.user, s.giftName, s.diamondCount, s.repeatCount, s.msgId, now) });
    }
    return out;
  }

  private gift(raw: RawLike, base: LiveEvent, user: LiveUser, ts: number): PipelineOutput[] {
    const g = raw.gift;
    if (!g) return [{ event: { ...base, repeatCount: 1 } }];
    const diamond = Math.max(0, Number(g.diamondCount) || 0);
    const repeat = Math.max(1, Number(g.repeatCount) || 1);
    const name = g.name || 'Hediye';

    if (!g.streakable) {
      return [{ event: this.giftEvent(user, name, diamond, repeat, base.msgId, ts) }];
    }

    const key = `${user.userId}:${g.giftId}`;
    const pending = this.streaks.get(key);
    const count = Math.max(repeat, pending?.repeatCount ?? 0);

    if (!g.repeatEnd) {
      this.streaks.set(key, { user, giftName: name, diamondCount: diamond, repeatCount: count, msgId: base.msgId, lastAt: ts });
      return [{ streak: { user, giftName: name, repeatCount: count, coinsSoFar: diamond * count } }];
    }

    this.streaks.delete(key);
    return [{ event: this.giftEvent(user, name, diamond, count, base.msgId, ts) }];
  }

  private giftEvent(user: LiveUser, giftName: string, diamond: number, repeat: number, msgId: string, ts: number): LiveEvent {
    return {
      ...user,
      type: 'gift',
      coins: diamond * repeat,
      giftName,
      repeatCount: repeat,
      comment: '',
      likeCount: 0,
      msgId,
      ts,
    };
  }

  private remember(key: string) {
    this.seen.add(key);
    this.seenOrder.push(key);
    if (this.seenOrder.length > this.dedupeSize) {
      this.seen.delete(this.seenOrder.shift()!);
    }
  }
}
