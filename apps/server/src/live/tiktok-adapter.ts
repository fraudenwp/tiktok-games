import type { LiveUser, RawLike } from '@canli/core';
import type {
  WebcastChatMessage,
  WebcastGiftMessage,
  WebcastLikeMessage,
  WebcastMemberMessage,
  WebcastRoomUserSeqMessage,
  WebcastSocialMessage,
} from 'tiktok-live-connector';

/**
 * The only place that knows TikTok's message shapes (tiktok-live-connector 2.5 / tiktok-live-proto v3).
 * Verified against the installed typings: the username is `user.displayId` (there is no `uniqueId`
 * field in v3), the numeric id is `user.id`, gift value and type live in `gift.diamondCount` / `gift.type`.
 */

type ProtoUser = WebcastChatMessage['user'];

function user(u: ProtoUser): Partial<LiveUser> {
  const legacy = u as unknown as { uniqueId?: string } | undefined;
  return {
    userId: u?.id ? String(u.id) : undefined,
    uniqueId: u?.displayId || legacy?.uniqueId || undefined,
    nickname: u?.nickname || undefined,
    avatarUrl: u?.avatarThumb?.urlList?.[0] ?? '',
  };
}

const msgId = (d: { common?: { msgId?: string } | undefined }) => (d.common?.msgId ? String(d.common.msgId) : undefined);

export function adaptChat(d: WebcastChatMessage): RawLike {
  return { type: 'chat', user: user(d.user), comment: d.content ?? '', msgId: msgId(d) };
}

export function adaptGift(d: WebcastGiftMessage): RawLike {
  // Older payloads used giftDetails; v3 uses gift; extendedGiftInfo comes from the room gift list.
  const legacy = (d as unknown as { giftDetails?: { diamondCount?: number; giftType?: number; giftName?: string } }).giftDetails;
  const ext = d.extendedGiftInfo as { diamond_count?: number; type?: number; name?: string } | undefined;
  const diamondCount = Number(legacy?.diamondCount || d.gift?.diamondCount || ext?.diamond_count || 0);
  const giftType = Number(legacy?.giftType ?? d.gift?.type ?? ext?.type ?? 0);
  return {
    type: 'gift',
    user: user(d.user),
    msgId: msgId(d),
    gift: {
      giftId: String(d.giftId ?? ''),
      name: d.gift?.name || ext?.name || legacy?.giftName || 'Hediye',
      diamondCount,
      repeatCount: Number(d.repeatCount) || 1,
      streakable: giftType === 1,
      repeatEnd: Boolean(d.repeatEnd),
    },
  };
}

export function adaptLike(d: WebcastLikeMessage): RawLike {
  return { type: 'like', user: user(d.user), likeCount: Number(d.count) || 1, msgId: msgId(d) };
}

export function adaptMember(d: WebcastMemberMessage): RawLike {
  return { type: 'join', user: user(d.user), msgId: msgId(d) };
}

export function adaptSocial(type: 'follow' | 'share', d: WebcastSocialMessage): RawLike {
  return { type, user: user(d.user), msgId: msgId(d) };
}

export function viewerCount(d: WebcastRoomUserSeqMessage): number {
  return Number(d.total) || Number(d.totalUser) || 0;
}
