import { describe, expect, it } from 'vitest';
import { createRng, deepMerge } from '@canli/core';
import { createTestContext, testEvent } from '@canli/core/testing';
import { defaultConfig, type FutbolConfig } from '../server/config';
import { createFutbol, goalChance, rulesFor, tierFor, type FutbolState } from '../server/engine';

function setup(override: unknown = {}, seed = 1) {
  const config = deepMerge(structuredClone(defaultConfig), override) as FutbolConfig;
  const t = createTestContext(config, { seed });
  const game = createFutbol(t.ctx);
  const state = () => game.serialize!() as FutbolState;
  const chat = (userId: string, comment: string) => game.onEvent(testEvent({ type: 'chat', userId, nickname: userId, comment }));
  const gift = (userId: string, coins: number, repeatCount = 1) =>
    game.onEvent(testEvent({ type: 'gift', userId, nickname: userId, coins, repeatCount }));
  const run = (ms: number, step = 50) => {
    for (let t = 0; t < ms; t += step) game.tick(step);
  };
  return { ...t, game, state, chat, gift, run };
}

describe('coin -> action mapping', () => {
  it.each([
    [1, 'shot'],
    [9, 'shot'],
    [10, 'hardShot'],
    [98, 'hardShot'],
    [99, 'penalty'],
    [298, 'penalty'],
    [299, 'freeKick'],
    [998, 'freeKick'],
    [999, 'star'],
    [30000, 'star'],
  ])('%i coins -> %s', (coins, tier) => {
    expect(tierFor(coins, defaultConfig)).toBe(tier);
  });
});

describe('keeper bonus', () => {
  it('lowers the goal chance by keeperBonus, never for the star', () => {
    expect(goalChance('penalty', defaultConfig, false)).toBe(75);
    expect(goalChance('penalty', defaultConfig, true)).toBe(65);
    expect(goalChance('shot', defaultConfig, true)).toBe(5);
    expect(goalChance('star', defaultConfig, true)).toBe(100);
    expect(goalChance('attack', defaultConfig, true)).toBe(10);
  });

  it('is applied when the opponent has a keeper (2nd biggest gifter)', () => {
    const g = setup();
    g.chat('b1', '2');
    g.chat('b2', '2');
    g.gift('b1', 50);
    g.gift('b2', 20);
    g.state().queue = [];
    g.chat('r1', '1');
    g.gift('r1', 99);
    g.run(50);
    expect(g.state().current).toMatchObject({ kind: 'penalty', chance: 65, keeper: { userId: 'b2' } });
  });
});

describe('teams', () => {
  it('chooses a team by comment and keeps it for the match', () => {
    const g = setup();
    g.chat('a', '1');
    g.chat('b', 'mavi');
    g.chat('a', '2');
    expect(g.state().roster).toEqual({ a: 'red', b: 'blue' });
    expect(g.state().stands.red.map((u) => u.userId)).toEqual(['a']);
  });

  it('assigns a teamless gifter to the smaller team and announces the transfer', () => {
    const g = setup();
    g.chat('a', '1');
    g.chat('b', '1');
    g.chat('c', '2');
    g.gift('x', 5);
    expect(g.state().roster.x).toBe('blue');
    expect(g.tickers.some((t) => t.includes('x') && t.includes('Mavi'))).toBe(true);
    expect(g.fx.some((f) => f.fx === 'transfer')).toBe(true);
  });

  it('allows switching teams only on the end screen', () => {
    const g = setup();
    g.chat('a', '1');
    g.state().phase = 'ended';
    g.chat('a', '2');
    expect(g.state().roster.a).toBe('blue');
  });
});

describe('queue', () => {
  it('turns a streak into at most maxPerStreak actions; the rest goes to the pressure bar', () => {
    const g = setup();
    g.chat('a', '1');
    g.gift('a', 20, 20);
    expect(g.state().queue).toHaveLength(5);
    expect(g.state().queue.every((q) => q.kind === 'shot')).toBe(true);
    expect(g.state().bars.red).toBe(150);
  });

  it('never queues more than queueLimit actions; overflow coins go to the bar', () => {
    const g = setup();
    g.chat('a', '1');
    for (let i = 0; i < 10; i++) g.gift('a', 10);
    expect(g.state().queue).toHaveLength(8);
    expect(g.state().bars.red).toBe(200);
  });

  it('a full like bar becomes a crowd attack', () => {
    const g = setup();
    g.chat('a', '1');
    g.game.onEvent(testEvent({ type: 'like', userId: 'a', likeCount: 300 }));
    expect(g.state().queue).toEqual([expect.objectContaining({ kind: 'attack', team: 'red', user: null })]);
    expect(g.state().bars.red).toBe(0);
  });
});

describe('roles', () => {
  it('captain = top gifter, keeper = 2nd, star = 999+ gifter', () => {
    const g = setup();
    ['a', 'b', 'c'].forEach((u) => g.chat(u, '1'));
    g.gift('a', 50);
    g.gift('b', 120);
    g.gift('c', 10);
    let red = g.game.getSnapshot().teams.red;
    expect(red.captain?.userId).toBe('b');
    expect(red.keeper?.userId).toBe('a');
    g.gift('c', 999);
    red = g.game.getSnapshot().teams.red;
    expect(red.captain?.userId).toBe('c');
    expect(red.keeper?.userId).toBe('b');
    expect(red.star?.userId).toBe('c');
  });
});

describe('lineup', () => {
  it('maps viewers onto the characters: keeper role in goal, star up front, then gifters, then fans', () => {
    const g = setup({ match: { playersPerTeam: 5 } });
    ['fan1', 'fan2', 'a', 'b', 'c'].forEach((u) => g.chat(u, '1'));
    expect(g.game.getSnapshot().teams.red.lineup.map((u) => u?.userId ?? null)).toEqual([null, 'fan2', 'a', 'b', 'c']);
    g.gift('a', 100);
    g.gift('b', 50);
    g.gift('c', 999);
    // ranked: c (captain + star), a (keeper), b
    const ids = g.game.getSnapshot().teams.red.lineup.map((u) => u?.userId ?? null);
    expect(ids[0]).toBe('a');
    expect(ids[4]).toBe('c');
    expect(ids[3]).toBe('b');
    expect(new Set(ids.filter(Boolean)).size).toBe(ids.filter(Boolean).length);
  });
});

describe('more ways to play', () => {
  it('the lineup has playersPerTeam slots (11 by default)', () => {
    expect(setup().game.getSnapshot().teams.red.lineup).toHaveLength(11);
  });

  it('"şut" in a comment queues a chat shot, once per cooldown and only when the queue is short', () => {
    const g = setup();
    g.chat('a', '1');
    g.chat('a', 'şut!');
    expect(g.state().queue.map((q) => q.kind)).toEqual(['chatShot']);
    g.chat('a', 'şut');
    expect(g.state().queue).toHaveLength(1);
    g.chat('b', '1');
    g.gift('b', 10);
    g.gift('b', 10);
    g.chat('b', 'şut');
    expect(g.state().queue.filter((q) => q.kind === 'chatShot')).toHaveLength(1);
  });

  it('a follower with a team gets one header per match', () => {
    const g = setup();
    g.chat('a', '2');
    const follow = () => g.game.onEvent(testEvent({ type: 'follow', userId: 'a', nickname: 'a' }));
    follow();
    follow();
    expect(g.state().queue).toEqual([expect.objectContaining({ kind: 'header', team: 'blue' })]);
  });
});

describe('match flow', () => {
  const short = { match: { halfSeconds: 10, halftimeSeconds: 2, goldenGoalSeconds: 20, endScreenSeconds: 3 } };

  it('goes to golden goal on a draw and the first goal ends the match', () => {
    const g = setup(short);
    g.run(10_000);
    expect(g.state().phase).toBe('halftime');
    g.run(2_000);
    g.run(10_000);
    expect(g.state().phase).toBe('golden_goal');
    g.chat('r', '1');
    g.gift('r', 999);
    g.run(3_000);
    const s = g.state();
    expect(s.phase).toBe('ended');
    expect(s.result).toMatchObject({ winner: 'red', score: { red: 1, blue: 0 }, manOfTheMatch: { goals: 1 } });
    expect(g.store.matches).toHaveLength(1);
    g.run(3_000);
    expect(g.state().phase).toBe('first_half');
    expect(g.state().matchNo).toBe(2);
  });

  it('ends as a draw if golden goal time runs out', () => {
    const g = setup(short);
    g.run(22_000 + 20_000 + 100);
    expect(g.state().phase).toBe('ended');
    expect(g.state().result?.winner).toBeNull();
  });

  it('a full seeded match is reproducible', () => {
    const playMatch = (seed: number) => {
      const g = setup({ match: { halfSeconds: 60, halftimeSeconds: 5, goldenGoalSeconds: 30, endScreenSeconds: 5 } }, seed);
      const events = createRng(seed + 1000);
      for (let t = 0; t < 200_000 && g.state().phase !== 'ended'; t += 50) {
        if (events.chance(4)) {
          const user = `u${events.int(1, 30)}`;
          const r = events.next();
          if (r < 0.4) g.chat(user, events.pick(['1', '2', 'gol', 'hadi']));
          else if (r < 0.8) g.game.onEvent(testEvent({ type: 'like', userId: user, likeCount: events.int(1, 30) }));
          else g.gift(user, events.pick([1, 5, 10, 99, 299, 999]), events.int(1, 3));
        }
        g.game.tick(50);
      }
      return g.state();
    };
    const a = playMatch(7);
    const b = playMatch(7);
    expect(a.phase).toBe('ended');
    expect(a.score).toEqual(b.score);
    expect(a.goals).toEqual(b.goals);
    expect(a.score.red + a.score.blue).toBeGreaterThan(0);
  });

  it('restores from a serialized state', () => {
    const g = setup();
    g.chat('a', '1');
    g.gift('a', 999);
    g.run(3_000);
    const saved = JSON.parse(JSON.stringify(g.state()));
    const t2 = createTestContext(structuredClone(defaultConfig));
    const restored = createFutbol(t2.ctx, saved);
    expect(restored.getSnapshot().teams.red.score).toBe(1);
    expect(restored.getSnapshot().teams.red.star?.userId).toBe('a');
  });
});

describe('on-screen rules', () => {
  it('follow the configured thresholds and hide disabled actions', () => {
    const c = deepMerge(structuredClone(defaultConfig), {
      actions: { penalty: { minCoins: 50 }, header: { chance: 0 } },
    }) as FutbolConfig;
    const text = rulesFor(c).join('\n');
    expect(text).toContain('50+ coin → PENALTI');
    expect(text).toContain('gol garanti');
    expect(text).not.toContain('kafa vuruşu');
    expect(setup().game.getSnapshot().rules.length).toBeGreaterThan(3);
  });
});
