export type LiveEventType = 'chat' | 'gift' | 'like' | 'follow' | 'share' | 'join';

export interface LiveUser {
  userId: string;
  uniqueId: string;
  nickname: string;
  avatarUrl: string;
}

/** Normalized event. Games only ever see this shape, never the source (TikTok or simulator). */
export interface LiveEvent extends LiveUser {
  type: LiveEventType;
  coins: number;
  giftName: string;
  repeatCount: number;
  comment: string;
  likeCount: number;
  msgId: string;
  ts: number;
}

/** Intermediate gift-streak update ("combo x{n}"); never counted as a gift by games. */
export interface StreakProgress {
  user: LiveUser;
  giftName: string;
  repeatCount: number;
  coinsSoFar: number;
}

/**
 * Source-agnostic pipeline input. The TikTok adapter and the simulator both
 * produce this so streak merging and dedupe behave identically for both.
 */
export interface RawLike {
  type: LiveEventType;
  user: Partial<LiveUser>;
  msgId?: string;
  ts?: number;
  comment?: string;
  likeCount?: number;
  gift?: {
    giftId: string;
    name: string;
    diamondCount: number;
    repeatCount: number;
    /** TikTok giftType === 1: the gift can be sent as a streak. */
    streakable: boolean;
    repeatEnd: boolean;
  };
}

export function toUser(e: LiveUser): LiveUser {
  return { userId: e.userId, uniqueId: e.uniqueId, nickname: e.nickname, avatarUrl: e.avatarUrl };
}

export function normalizeUser(u: Partial<LiveUser> | undefined): LiveUser {
  const userId = String(u?.userId || u?.uniqueId || 'anon');
  const uniqueId = String(u?.uniqueId || userId);
  return {
    userId,
    uniqueId,
    nickname: String(u?.nickname || uniqueId),
    avatarUrl: String(u?.avatarUrl || ''),
  };
}
