import type { LiveUser, RawLike } from './events';
import type { SimInput } from './sdk';

const NAMES = [
  'Ahmet', 'Mehmet', 'Ayşe', 'Zeynep', 'Mustafa', 'Elif', 'Emre', 'Burak', 'Selin', 'Deniz',
  'Can', 'Ece', 'Kerem', 'Merve', 'Oğuz', 'Hande', 'Barış', 'Derya', 'Serkan', 'Gizem',
  'Tolga', 'Pınar', 'Umut', 'Seda', 'Yasin', 'İrem', 'Kaan', 'Buse', 'Onur', 'Melis',
];

const ASCII: Record<string, string> = { ç: 'c', ğ: 'g', ı: 'i', İ: 'i', ö: 'o', ş: 's', ü: 'u' };

/** Deterministic fake viewer #i (no avatar URL: the overlay draws initials). */
export function fakeUser(i: number): LiveUser {
  const name = NAMES[i % NAMES.length];
  const round = Math.floor(i / NAMES.length);
  const slug = name.toLocaleLowerCase('tr-TR').replace(/[çğıİöşü]/g, (ch) => ASCII[ch] ?? ch);
  return {
    userId: `sim-${i}`,
    uniqueId: `${slug}_${i}`,
    nickname: round ? `${name} ${round + 1}` : name,
    avatarUrl: '',
  };
}

let seq = 0;
const nextId = () => `sim-${Date.now().toString(36)}-${++seq}`;

/**
 * Turns a simulator input into the same RawLike messages TikTok would send.
 * A gift with repeatCount > 1 becomes a streak: n updates sharing one msgId, the last with repeatEnd.
 */
export function simToRaw(input: SimInput, fallbackUser: Partial<LiveUser>): RawLike[] {
  const user: Partial<LiveUser> = { ...fallbackUser, ...input.user };
  if (!user.userId) user.userId = user.uniqueId;

  switch (input.type) {
    case 'chat':
      return [{ type: 'chat', user, comment: input.comment, msgId: nextId() }];
    case 'like':
      return [{ type: 'like', user, likeCount: Math.max(1, Math.floor(input.count)), msgId: nextId() }];
    case 'gift': {
      const coins = Math.max(1, Math.floor(input.coins));
      const n = Math.max(1, Math.floor(input.repeatCount ?? 1));
      const base = { giftId: `sim-${coins}`, name: input.giftName ?? `${coins} coin`, diamondCount: coins };
      const msgId = nextId();
      if (n === 1) {
        return [{ type: 'gift', user, msgId, gift: { ...base, repeatCount: 1, streakable: false, repeatEnd: true } }];
      }
      return Array.from({ length: n }, (_, i) => ({
        type: 'gift' as const,
        user,
        msgId,
        gift: { ...base, repeatCount: i + 1, streakable: true, repeatEnd: i + 1 === n },
      }));
    }
    default:
      return [{ type: input.type, user, msgId: nextId() }];
  }
}
