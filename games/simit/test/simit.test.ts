import { describe, expect, it } from 'vitest';
import { createRng, deepMerge } from '@canli/core';
import { createTestContext, testEvent } from '@canli/core/testing';
import { defaultConfig, type SimitConfig } from '../server/config';
import { createSimit, rulesFor, tierFor, WORLD, type SimitState } from '../server/engine';

function setup(override: unknown = {}, seed = 1) {
  const config = deepMerge(structuredClone(defaultConfig), override) as SimitConfig;
  const t = createTestContext(config, { seed });
  const game = createSimit(t.ctx);
  const state = () => game.serialize!() as SimitState;
  const chat = (userId: string, comment = 'selam') => game.onEvent(testEvent({ type: 'chat', userId, nickname: userId, comment }));
  const gift = (userId: string, coins: number) => game.onEvent(testEvent({ type: 'gift', userId, nickname: userId, coins }));
  const run = (ms: number, step = 50) => {
    for (let x = 0; x < ms; x += step) game.tick(step);
  };
  return { ...t, game, state, chat, gift, run };
}

describe('gifts -> simits', () => {
  it.each([
    [1, 'small'],
    [9, 'small'],
    [10, 'medium'],
    [99, 'large'],
    [299, 'huge'],
    [999, 'tray'],
    [5000, 'tray'],
  ])('%i coins -> %s', (coins, tier) => {
    expect(tierFor(coins, defaultConfig)).toBe(tier);
  });

  it('a gift makes the sender a gull, boosts it and throws simits one after another', () => {
    const g = setup();
    g.gift('ali', 99);
    const s = g.state();
    expect(s.gulls.ali).toBeDefined();
    expect(s.gulls.ali.boostUntil).toBeGreaterThan(s.clockMs);
    g.run(50);
    expect(g.state().simits.length).toBeGreaterThan(0);
    expect(g.state().simits.length).toBeLessThan(8);
    g.run(1000);
    expect(g.state().thrown).toBe(8);
  });

  it('a tray contains golden simits', () => {
    const g = setup({ throws: { goldenChance: 0 } });
    g.gift('ali', 999);
    g.run(350); // 4 simits thrown, none catchable yet (grace period)
    expect(g.state().simits.map((m) => m.golden)).toEqual([true, true, true, false]);
  });

  it('simits nobody catches fall into the water', () => {
    const g = setup();
    g.game.onAdminCommand('rain');
    g.run(8000);
    expect(g.state().simits).toHaveLength(0);
    expect(g.fx.filter((f) => f.fx === 'splash')).toHaveLength(20);
  });
});

describe('gulls', () => {
  it('commenting joins the flock; the least active gull leaves when it is full', () => {
    const g = setup({ gulls: { max: 3 } });
    g.chat('a');
    g.run(100);
    g.chat('b');
    g.run(100);
    g.chat('c');
    g.run(100);
    g.chat('a'); // a is active again, so b is now the least active
    g.chat('d');
    expect(Object.keys(g.state().gulls).sort()).toEqual(['a', 'c', 'd']);
    expect(g.fx.some((f) => f.fx === 'leave' && (f.payload as { id: string }).id === 'b')).toBe(true);
  });

  it('"kap" makes the gull dash, with a cooldown', () => {
    const g = setup();
    g.chat('a', 'kap!');
    const first = g.state().gulls.a.dashUntil;
    expect(first).toBeGreaterThan(0);
    g.run(1000);
    g.chat('a', 'kap');
    expect(g.state().gulls.a.dashUntil).toBe(first);
    g.run(2500);
    g.chat('a', 'hop');
    expect(g.state().gulls.a.dashUntil).toBeGreaterThan(first);
  });

  it('likes boost the gull, capped at maxBoostMs', () => {
    const g = setup();
    g.game.onEvent(testEvent({ type: 'like', userId: 'a', likeCount: 10_000 }));
    const s = g.state();
    expect(s.gulls.a.boostUntil - s.clockMs).toBe(defaultConfig.gulls.maxBoostMs);
  });

  it('the nearest gull catches a simit; golden simits score more', () => {
    const g = setup();
    g.chat('near');
    g.chat('far');
    const s = g.state();
    s.gulls.near.pos = [0, 10, 0];
    s.gulls.far.pos = [25, 25, 10];
    s.simits.push({ id: 900, pos: [0.5, 10, 0], vel: [0, 0, 0], golden: false, bornAt: -10_000 });
    s.simits.push({ id: 901, pos: [0, 10.5, 0.5], vel: [0, 0, 0], golden: true, bornAt: -10_000 });
    g.game.tick(10);
    expect(g.state().gulls.near.score).toBe(1 + defaultConfig.scoring.goldenPoints);
    expect(g.state().gulls.far.score).toBe(0);
    expect(g.fx.filter((f) => f.fx === 'catch')).toHaveLength(2);
  });

  it('a freshly thrown simit cannot be caught at the hand', () => {
    const g = setup();
    g.chat('a');
    g.state().gulls.a.pos = [...WORLD.throwOrigin];
    g.state().gulls.a.vel = [0, 0, 0];
    g.gift('b', 1);
    g.game.tick(50);
    expect(g.state().gulls.a.score).toBe(0);
  });
});

describe('rounds', () => {
  it('ends the voyage, saves the winner and starts a new one keeping the flock', async () => {
    const g = setup({ round: { seconds: 20, resultSeconds: 3 } });
    g.chat('a');
    g.state().gulls.a.score = 4;
    g.run(20_000);
    expect(g.state().phase).toBe('results');
    expect(g.state().result?.winner?.user.userId).toBe('a');
    expect(g.store.matches).toHaveLength(1);
    await Promise.resolve();
    expect((await g.store.getLeaderboard('simit', 'daily', 5))[0]).toMatchObject({ userUniqueId: 'a', value: 4 });
    g.run(3_000);
    expect(g.state().phase).toBe('playing');
    expect(g.state().round).toBe(2);
    expect(g.state().gulls.a.score).toBe(0);
  });

  it('a seeded voyage with random viewers is reproducible', () => {
    const play = (seed: number) => {
      const g = setup({ round: { seconds: 40 } }, seed);
      const ev = createRng(seed + 99);
      for (let t = 0; t < 40_000; t += 50) {
        if (ev.chance(6)) {
          const u = `u${ev.int(1, 25)}`;
          const r = ev.next();
          if (r < 0.5) g.chat(u, ev.pick(['selam', 'kap', 'hadi']));
          else if (r < 0.8) g.game.onEvent(testEvent({ type: 'like', userId: u, likeCount: ev.int(1, 20) }));
          else g.gift(u, ev.pick([1, 5, 10, 99, 299]));
        }
        g.game.tick(50);
      }
      return g.state().result;
    };
    const a = play(3);
    const b = play(3);
    expect(a?.caught).toBeGreaterThan(0);
    expect(a?.podium.map((p) => [p.user.userId, p.score])).toEqual(b?.podium.map((p) => [p.user.userId, p.score]));
  });

  it('restores from a saved state', () => {
    const g = setup();
    g.chat('a');
    g.state().gulls.a.score = 7;
    const saved = JSON.parse(JSON.stringify(g.state()));
    const t2 = createTestContext(structuredClone(defaultConfig));
    const restored = createSimit(t2.ctx, saved);
    expect(restored.getSnapshot().standings[0]).toMatchObject({ score: 7 });
  });
});

describe('on-screen rules', () => {
  it('follow the configured thresholds', () => {
    const c = deepMerge(structuredClone(defaultConfig), { throws: { tray: { minCoins: 500, simits: 40 }, shareSimits: 0 } }) as SimitConfig;
    const text = rulesFor(c).join('\n');
    expect(text).toContain('500+ coin → SİMİT TEPSİSİ (40 simit)');
    expect(text).not.toContain('Paylaş');
  });
});
