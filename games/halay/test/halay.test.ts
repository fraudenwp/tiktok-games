import { describe, expect, it } from 'vitest';
import { deepMerge } from '@canli/core';
import { createTestContext, testEvent } from '@canli/core/testing';
import { defaultConfig, type HalayConfig } from '../server/config';
import { createHalay, rulesFor, tierFor, type HalayState } from '../server/engine';

function setup(override: unknown = {}, seed = 1) {
  const config = deepMerge(structuredClone(defaultConfig), override) as HalayConfig;
  const t = createTestContext(config, { seed });
  const game = createHalay(t.ctx);
  const state = () => game.serialize!() as HalayState;
  const chat = (userId: string, comment = 'selam') => game.onEvent(testEvent({ type: 'chat', userId, nickname: userId, comment }));
  const gift = (userId: string, coins: number) => game.onEvent(testEvent({ type: 'gift', userId, nickname: userId, coins }));
  const like = (userId: string, likeCount: number) => game.onEvent(testEvent({ type: 'like', userId, nickname: userId, likeCount }));
  const run = (ms: number, step = 50) => {
    for (let x = 0; x < ms; x += step) game.tick(step);
  };
  return { ...t, game, state, chat, gift, like, run };
}

describe('gift tiers', () => {
  it.each([
    [1, 'taki'],
    [4, 'taki'],
    [5, 'para'],
    [99, 'para'],
    [100, 'bilezik'],
    [499, 'bilezik'],
    [500, 'fisek'],
    [1000, 'sahne'],
    [30000, 'sahne'],
  ])('%i coins -> %s', (coins, tier) => {
    expect(tierFor(coins, defaultConfig)).toBe(tier);
  });
});

describe('the halay line', () => {
  it('commenters join at the tail; the first one leads until someone gifts', () => {
    const g = setup();
    g.chat('ali');
    g.chat('ayse');
    g.chat('mehmet');
    expect(g.state().order).toEqual(['ali', 'ayse', 'mehmet']);
    expect(g.game.getSnapshot().headIsGifter).toBe(false);

    g.gift('mehmet', 5);
    expect(g.state().order[0]).toBe('mehmet');
    expect(g.game.getSnapshot().headIsGifter).toBe(true);
    expect(g.fx.some((f) => f.fx === 'head')).toBe(true);

    // a bigger gifter takes the handkerchief
    g.gift('ayse', 50);
    expect(g.state().order).toEqual(['ayse', 'mehmet', 'ali']);
  });

  it('keeps at most max dancers, dropping the least active but never the halaybaşı', () => {
    const g = setup({ dancers: { max: 4 } });
    g.chat('a');
    g.gift('a', 10);
    for (const id of ['b', 'c', 'd']) {
      g.run(100);
      g.chat(id);
    }
    g.run(100);
    g.chat('e');
    const order = g.state().order;
    expect(order.length).toBe(4);
    expect(order[0]).toBe('a');
    expect(order).not.toContain('b');
  });

  it('"oley" makes the dancer jump, with a cooldown', () => {
    const g = setup();
    g.chat('ali', 'oley oley');
    expect(g.game.getSnapshot().dancers[0].hop).toBe(true);
    g.run(1000);
    g.chat('ali', 'oley');
    expect(g.fx.filter((f) => f.fx === 'hop').length).toBe(1);
    g.run(3000);
    g.chat('ali', 'hop');
    expect(g.fx.filter((f) => f.fx === 'hop').length).toBe(2);
  });

  it('idle dancers leave the line', () => {
    const g = setup({ dancers: { idleKickSeconds: 30 } });
    g.chat('ali');
    g.run(33_000, 500);
    expect(g.state().order).toEqual([]);
  });
});

describe('coşku', () => {
  it('likes fill the bar and start the fever', () => {
    const g = setup({ hype: { likesToFill: 100, feverSeconds: 10 } });
    g.like('ali', 60);
    expect(g.game.getSnapshot().fever).toBe(false);
    g.like('ali', 50);
    expect(g.game.getSnapshot().fever).toBe(true);
    g.run(10_500, 500);
    expect(g.game.getSnapshot().fever).toBe(false);
  });

  it('fireworks start the fever too', () => {
    const g = setup();
    g.gift('ali', 500);
    expect(g.game.getSnapshot().fever).toBe(true);
    expect(g.fx.find((f) => f.fx === 'gift')?.payload).toMatchObject({ tier: 'fisek', coins: 500 });
  });
});

describe('weddings', () => {
  it('ends with the biggest gifter as halaybaşı, then starts a new wedding keeping the dancers', async () => {
    const g = setup({ round: { seconds: 60, resultSeconds: 5 } });
    g.chat('ali');
    g.gift('ayse', 99);
    g.gift('ali', 10);
    g.run(60_000, 500);
    const s = g.state();
    expect(s.phase).toBe('results');
    expect(s.result?.head?.user.userId).toBe('ayse');
    expect(s.result?.totalCoins).toBe(109);
    expect(g.game.isAtBreak!()).toBe(true);
    await new Promise((r) => setTimeout(r, 0));
    expect(await g.store.getLeaderboard('halaybasi', 'daily', 3)).toMatchObject([{ value: 1 }]);

    g.run(5_000, 500);
    expect(g.state().phase).toBe('playing');
    expect(g.state().round).toBe(2);
    expect(g.state().totalCoins).toBe(0);
    expect(g.state().order.length).toBe(2);
  });

  it('restores from a snapshot', () => {
    const g = setup();
    g.chat('ali');
    g.gift('ali', 10);
    const saved = structuredClone(g.state());
    const t = createTestContext(structuredClone(defaultConfig));
    const again = createHalay(t.ctx, saved);
    expect((again.serialize!() as HalayState).order).toEqual(['ali']);
    expect(again.getSnapshot().totalCoins).toBe(10);
  });
});

describe('on-screen rules', () => {
  it('follow the configured thresholds', () => {
    const c = deepMerge(structuredClone(defaultConfig), { gifts: { bilezik: { gift: 'Konfeti' } } }) as HalayConfig;
    const text = rulesFor(c).join('\n');
    expect(text).toContain('🌹 Gül → çeyrek altın takar');
    expect(text).toContain('Konfeti → bilezik takar');
    expect(text).toContain('"oley" yaz');
  });
});
