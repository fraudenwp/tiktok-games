import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { defineGame, GameHost, resolveConfig, type GameStore, type LiveEvent } from '../src';
import { MemoryGameStore, silentLogger, testEvent } from '../src/testing';

let disposed: string[] = [];

const counter = defineGame<{ step: number }, { total: number }>({
  id: 'counter',
  name: 'Sayaç',
  description: 'test',
  version: 1,
  configSchema: z.object({ step: z.number() }),
  defaultConfig: { step: 1 },
  createGame(ctx, restored) {
    const state = { total: restored?.total ?? 0 };
    return {
      onEvent: (e: LiveEvent) => {
        if (e.type === 'gift') {
          state.total += e.coins * ctx.config.step;
          ctx.emit('bump', { total: state.total });
        }
      },
      tick() {},
      getSnapshot: () => ({ ...state }),
      onAdminCommand: (cmd) => {
        if (cmd === 'reset') state.total = 0;
      },
      onConfigChange() {},
      dispose: () => disposed.push(`counter:${ctx.accountId}`),
    };
  },
});

const other = defineGame<{}, { n: number }>({
  ...counter,
  id: 'other',
  configSchema: z.object({}),
  defaultConfig: {},
  createGame: (ctx) => ({
    onEvent() {},
    tick() {},
    getSnapshot: () => ({ n: 1 }),
    onAdminCommand() {},
    onConfigChange() {},
    dispose: () => disposed.push(`other:${ctx.accountId}`),
  }),
});

function makeHost(accountId: string) {
  const sent: { event: string; payload: unknown }[] = [];
  const stores = new Map<string, GameStore>();
  const host = new GameHost({
    accountId,
    send: (event, payload) => sent.push({ event, payload }),
    storeFor: (gameId) => stores.get(gameId) ?? stores.set(gameId, new MemoryGameStore()).get(gameId)!,
    log: silentLogger,
  });
  return { host, sent };
}

describe('GameHost', () => {
  it('keeps accounts isolated: events for A never change B', () => {
    const a = makeHost('A');
    const b = makeHost('B');
    a.host.load(counter, { step: 1 });
    b.host.load(counter, { step: 10 });
    a.host.dispatch(testEvent({ type: 'gift', coins: 5 }));
    a.host.dispatch(testEvent({ type: 'gift', coins: 5 }));
    b.host.dispatch(testEvent({ type: 'gift', coins: 1 }));
    expect(a.host.snapshot()).toEqual({ total: 10 });
    expect(b.host.snapshot()).toEqual({ total: 10 });
    a.host.command('reset');
    expect(a.host.snapshot()).toEqual({ total: 0 });
    expect(b.host.snapshot()).toEqual({ total: 10 });
    expect(a.sent.filter((m) => m.event === 'fx')).toHaveLength(2);
    expect(b.sent.filter((m) => m.event === 'fx')).toHaveLength(1);
  });

  it('disposes the old instance when switching games and announces the new one', () => {
    disposed = [];
    const a = makeHost('A');
    a.host.load(counter, { step: 1 });
    a.host.load(other, {});
    expect(disposed).toEqual(['counter:A']);
    expect(a.host.gameId).toBe('other');
    expect(a.sent.filter((m) => m.event === 'game:changed').map((m) => m.payload)).toEqual([
      { gameId: 'counter' },
      { gameId: 'other' },
    ]);
    a.host.unload();
    expect(disposed).toEqual(['counter:A', 'other:A']);
  });

  it('ignores emits from a disposed instance context', () => {
    let leakedCtx: { emit: (fx: string) => void } | undefined;
    const leaky = defineGame<{}, {}>({
      ...other,
      id: 'leaky',
      createGame: (ctx) => {
        leakedCtx = ctx;
        return { onEvent() {}, tick() {}, getSnapshot: () => ({}), onAdminCommand() {}, onConfigChange() {}, dispose() {} };
      },
    });
    const a = makeHost('A');
    a.host.load(leaky, {});
    a.host.load(other, {});
    const before = a.sent.length;
    leakedCtx!.emit('late');
    expect(a.sent.length).toBe(before);
  });

  it('restores from saved state and applies live config', () => {
    const a = makeHost('A');
    a.host.load(counter, { step: 1 }, { total: 7 });
    a.host.setConfig({ step: 3 });
    a.host.dispatch(testEvent({ type: 'gift', coins: 1 }));
    expect(a.host.snapshot()).toEqual({ total: 10 });
  });

  it('a throwing game does not crash the host', () => {
    const broken = defineGame<{}, {}>({
      ...other,
      id: 'broken',
      createGame: () => ({
        onEvent() {
          throw new Error('boom');
        },
        tick() {},
        getSnapshot: () => ({}),
        onAdminCommand() {},
        onConfigChange() {},
        dispose() {},
      }),
    });
    const a = makeHost('A');
    a.host.load(broken, {});
    expect(() => a.host.dispatch(testEvent({ type: 'chat' }))).not.toThrow();
  });
});

describe('resolveConfig', () => {
  it('merges the override over defaults and validates', () => {
    expect(resolveConfig(counter, { step: 4 })).toEqual({ ok: true, config: { step: 4 } });
    const bad = resolveConfig(counter, { step: 'x' });
    expect(bad.ok).toBe(false);
    expect(bad.config).toEqual({ step: 1 });
  });
});
