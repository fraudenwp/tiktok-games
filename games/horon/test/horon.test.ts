import { describe, expect, it } from 'vitest';
import { deepMerge } from '@canli/core';
import { createTestContext, testEvent } from '@canli/core/testing';
import { defaultConfig, type HoronConfig } from '../server/config';
import { createHoron, rulesFor, tierFor, type HoronState } from '../server/engine';

function setup(override: unknown = {}, seed = 1) {
  const config = deepMerge(structuredClone(defaultConfig), override) as HoronConfig;
  const t = createTestContext(config, { seed });
  const game = createHoron(t.ctx);
  const state = () => game.serialize!() as HoronState;
  const chat = (userId: string, comment = 'selam') => game.onEvent(testEvent({ type: 'chat', userId, nickname: userId, comment }));
  const gift = (userId: string, coins: number) => game.onEvent(testEvent({ type: 'gift', userId, nickname: userId, coins }));
  const like = (userId: string, likeCount: number) => game.onEvent(testEvent({ type: 'like', userId, nickname: userId, likeCount }));
  const run = (ms: number, step = 100) => {
    for (let x = 0; x < ms; x += step) game.tick(step);
  };
  const crowd = (n: number) => Array.from({ length: n }, (_, i) => `u${i}`).forEach((id) => chat(id));
  return { ...t, game, state, chat, gift, like, run, crowd };
}

describe('gift tiers', () => {
  it.each([
    [1, 'hamsi'],
    [5, 'kemence'],
    [100, 'tulum'],
    [500, 'yayla'],
    [1000, 'efsane'],
  ])('%i coins -> %s', (coins, tier) => {
    expect(tierFor(coins, defaultConfig)).toBe(tier);
  });

  it('the biggest gifter leads; Para Tabancası makes it DELİ HORON', () => {
    const g = setup();
    g.crowd(3);
    g.gift('u2', 500);
    expect(g.state().order[0]).toBe('u2');
    expect(g.state().tempo).toBe(3);
  });
});

describe('crowd commands from comments', () => {
  it('enough people typing "sıkıştır" speeds the horon up, then it calms down', () => {
    const g = setup();
    g.crowd(6); // need = max(3, ceil(6 * 0.25)) = 3
    g.chat('u0', 'sıkıştır');
    g.chat('u1', 'sikistir!');
    expect(g.state().tempo).toBe(1);
    expect(g.game.getSnapshot().votes).toMatchObject({ speed: 2, need: 3 });
    g.chat('u2', 'hızlan');
    expect(g.state().tempo).toBe(2);
    expect(g.fx.some((f) => f.fx === 'tempo')).toBe(true);
    g.run(26_000, 500);
    expect(g.state().tempo).toBe(1);
  });

  it('old votes expire', () => {
    const g = setup();
    g.crowd(6);
    g.chat('u0', 'sıkıştır');
    g.chat('u1', 'sıkıştır');
    g.run(9000, 500);
    g.chat('u2', 'sıkıştır');
    expect(g.state().tempo).toBe(1);
  });

  it('"çök" and "titre" trigger moves for the whole line', () => {
    const g = setup();
    g.crowd(4);
    ['u0', 'u1', 'u2'].forEach((id) => g.chat(id, 'çök'));
    expect(g.game.getSnapshot().move).toBe('kneel');
    g.run(4500);
    expect(g.game.getSnapshot().move).toBeNull();
    g.chat('u3', 'titre');
    expect(g.game.getSnapshot().dancers.find((d) => d.user.userId === 'u3')?.shimmy).toBe(true);
  });

  it('"öne" moves one step forward, with a cooldown, never past the horonbaşı', () => {
    const g = setup();
    g.crowd(4);
    g.chat('u3', 'öne');
    expect(g.state().order).toEqual(['u0', 'u1', 'u3', 'u2']);
    g.chat('u3', 'öne');
    expect(g.state().order).toEqual(['u0', 'u1', 'u3', 'u2']);
    g.run(31_000, 1000);
    g.chat('u3', 'öne');
    expect(g.state().order).toEqual(['u0', 'u3', 'u1', 'u2']);
    g.run(31_000, 1000);
    g.chat('u3', 'öne');
    expect(g.state().order[0]).toBe('u0');
  });

  it('likes speed it up too', () => {
    const g = setup({ hype: { likesToFill: 100 } });
    g.like('u0', 120);
    expect(g.state().tempo).toBe(2);
  });
});

describe('polls', () => {
  it('starts after 30 s, counts words and numbers, and announces the winner', () => {
    const g = setup();
    g.crowd(4);
    g.run(30_100, 100);
    const poll = g.game.getSnapshot().poll;
    expect(poll?.q).toContain('Hamsi');
    g.chat('u0', 'hamsi tabii');
    g.chat('u1', '1');
    g.chat('u2', 'mısır ekmeği');
    g.chat('u0', '2'); // only the first answer counts
    expect(g.game.getSnapshot().poll).toMatchObject({ a: { count: 2 }, b: { count: 1 } });
    g.run(20_100, 100);
    expect(g.game.getSnapshot().poll).toBeNull();
    expect(g.state().lastPoll).toMatchObject({ key: 'hamsi', pct: 67 });
    expect(g.fx.find((f) => f.fx === 'poll_end')?.payload).toMatchObject({ key: 'hamsi' });
  });
});

describe('Son Horon', () => {
  it('commenters stay up, the silent get tired; the last one standing is the usta', () => {
    const g = setup();
    g.crowd(3);
    g.game.onAdminCommand('finale');
    expect(g.state().phase).toBe('finale');
    // the silent ones drain in ~10 s at the starting tempo
    for (let t = 0; t < 12; t++) {
      g.chat('u1', 'hoppa');
      g.run(1000, 100);
    }
    const s = g.state();
    expect(s.phase).toBe('results');
    expect(s.result?.ustalar[0]?.userId).toBe('u1');
    expect(g.fx.filter((f) => f.fx === 'tired').length).toBe(2);
  });

  it('late joiners start tired; a gift refills', () => {
    const g = setup();
    g.crowd(2);
    g.game.onAdminCommand('finale');
    g.chat('late');
    expect(g.state().dancers.late.stamina).toBe(55);
    g.run(3000);
    g.gift('late', 1);
    expect(g.state().dancers.late.stamina).toBe(100);
  });

  it('after the results a new round starts with everyone back up', () => {
    const g = setup({ round: { resultSeconds: 5 } });
    g.crowd(2);
    g.game.onAdminCommand('finale');
    g.run(12_000, 500);
    expect(g.state().phase).toBe('results');
    g.run(5_500, 500);
    const s = g.state();
    expect(s.phase).toBe('playing');
    expect(s.round).toBe(2);
    expect(Object.values(s.dancers).every((d) => !d.out && d.stamina === 100)).toBe(true);
  });
});

describe('on-screen rules', () => {
  it('follow the config', () => {
    const c = deepMerge(structuredClone(defaultConfig), { gifts: { tulum: { gift: 'Konfeti' } } }) as HoronConfig;
    const text = rulesFor(c).join('\n');
    expect(text).toContain('"sıkıştır" yazarsa horon HIZLANIR');
    expect(text).toContain('Konfeti → tulum girer');
  });
});
