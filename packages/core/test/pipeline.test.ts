import { describe, expect, it } from 'vitest';
import { EventPipeline, simToRaw, type RawLike } from '../src';

const user = { userId: '1', uniqueId: 'ali', nickname: 'Ali', avatarUrl: '' };
const gift = (repeatCount: number, repeatEnd: boolean, streakable = true): RawLike => ({
  type: 'gift',
  user,
  msgId: 'g1',
  gift: { giftId: '5655', name: 'Gül', diamondCount: 1, repeatCount, streakable, repeatEnd },
});

describe('EventPipeline', () => {
  it('turns streak updates into progress and emits one gift with diamond * repeatCount', () => {
    const p = new EventPipeline();
    const outs = [gift(1, false), gift(2, false), gift(3, false), gift(3, true)].flatMap((r) => p.push(r));
    expect(outs.filter((o) => o.streak).map((o) => o.streak!.repeatCount)).toEqual([1, 2, 3]);
    const gifts = outs.filter((o) => o.event);
    expect(gifts).toHaveLength(1);
    expect(gifts[0].event).toMatchObject({ type: 'gift', coins: 3, repeatCount: 3, giftName: 'Gül', uniqueId: 'ali' });
  });

  it('emits non-streakable gifts immediately', () => {
    const p = new EventPipeline();
    const outs = p.push({ ...gift(1, false, false), gift: { ...gift(1, false, false).gift!, diamondCount: 99 } });
    expect(outs).toHaveLength(1);
    expect(outs[0].event?.coins).toBe(99);
  });

  it('drops duplicate messages by msgId', () => {
    const p = new EventPipeline();
    const chat: RawLike = { type: 'chat', user, comment: 'selam', msgId: 'c1' };
    expect(p.push(chat)).toHaveLength(1);
    expect(p.push(chat)).toHaveLength(0);
    expect(p.push(gift(2, true))).toHaveLength(1);
    expect(p.push(gift(2, true))).toHaveLength(0);
  });

  it('flushes a streak whose end never arrived', () => {
    let now = 0;
    const p = new EventPipeline({ now: () => now, streakTimeoutMs: 1000 });
    p.push({ ...gift(4, false), ts: 0 });
    expect(p.flush(500)).toHaveLength(0);
    now = 2000;
    const out = p.flush(2000);
    expect(out[0].event).toMatchObject({ coins: 4, repeatCount: 4 });
    expect(p.flush(3000)).toHaveLength(0);
  });

  it('fills missing fields with defaults', () => {
    const p = new EventPipeline();
    const [out] = p.push({ type: 'like', user: { userId: '9' } });
    expect(out.event).toMatchObject({ userId: '9', uniqueId: '9', nickname: '9', avatarUrl: '', likeCount: 1, comment: '' });
    expect(out.event!.msgId).toBeTruthy();
    const [anon] = p.push({ type: 'follow', user: {} });
    expect(anon.event).toMatchObject({ userId: 'anon', nickname: 'anon' });
  });

  it('simulator streak gifts produce the same result as TikTok streaks', () => {
    const p = new EventPipeline();
    const outs = simToRaw({ type: 'gift', coins: 5, repeatCount: 4 }, user).flatMap((r) => p.push(r));
    expect(outs.filter((o) => o.streak)).toHaveLength(3);
    expect(outs.filter((o) => o.event).map((o) => o.event!.coins)).toEqual([20]);
  });
});
