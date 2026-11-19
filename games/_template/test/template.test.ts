import { describe, expect, it } from 'vitest';
import { EventPipeline, GameHost, resolveConfig, simToRaw, type SimInput } from '@canli/core';
import { MemoryGameStore, silentLogger } from '@canli/core/testing';
import template, { type TemplateView } from '../server/index';

/** End to end: simulator input -> pipeline -> host -> game -> snapshot, exactly like the server wires it. */
function setup() {
  const store = new MemoryGameStore();
  const sent: { event: string; payload: unknown }[] = [];
  const host = new GameHost({
    accountId: 'acc',
    send: (event, payload) => sent.push({ event, payload }),
    storeFor: () => store,
    log: silentLogger,
  });
  host.load(template, resolveConfig(template, {}).config);
  const pipeline = new EventPipeline();
  const sim = (input: SimInput, user = { userId: 'u1', uniqueId: 'ali', nickname: 'Ali' }) => {
    for (const raw of simToRaw(input, user)) {
      for (const out of pipeline.push(raw)) {
        if (out.streak) host.streak(out.streak);
        if (out.event) host.dispatch(out.event);
      }
    }
  };
  return { host, sim, sent, store };
}

describe('_template game (e2e)', () => {
  it('simulated gifts raise the sender column', async () => {
    const { host, sim, sent, store } = setup();
    sim({ type: 'gift', coins: 5, repeatCount: 3 });
    sim({ type: 'gift', coins: 100 }, { userId: 'u2', uniqueId: 'ayse', nickname: 'Ayşe' });
    sim({ type: 'like', count: 15 });

    const view = host.snapshot() as TemplateView;
    expect(view.columns.map((c) => [c.user.nickname, c.coins])).toEqual([
      ['Ayşe', 100],
      ['Ali', 15],
    ]);
    expect(view.totalCoins).toBe(115);
    expect(view.likes).toBe(15);
    expect(sent.filter((m) => m.event === 'streak')).toHaveLength(2);
    expect(sent.filter((m) => m.event === 'fx')).toHaveLength(2);
    expect(await store.getLeaderboard('coins', 'daily', 5)).toHaveLength(2);
  });

  it('reset saves the match and clears the columns; pause ignores gifts', () => {
    const { host, sim, store } = setup();
    sim({ type: 'gift', coins: 10 });
    host.command('reset');
    expect(store.matches).toHaveLength(1);
    host.command('pause');
    sim({ type: 'gift', coins: 10 });
    expect((host.snapshot() as TemplateView).totalCoins).toBe(0);
  });
});
