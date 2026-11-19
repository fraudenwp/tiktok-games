import type { LiveEvent, StreakProgress } from './events';
import type { OverlayServerEvents } from './protocol';
import { createRng } from './rng';
import type { GameContext, GameDefinition, GameInstance, GameStore, Logger } from './sdk';

type Payload<K extends keyof OverlayServerEvents> = Parameters<OverlayServerEvents[K]>[0];

export interface HostDeps {
  accountId: string;
  /** Delivers a message to this account's overlay room only. */
  send<K extends keyof OverlayServerEvents>(event: K, payload: Payload<K>): void;
  storeFor(gameId: string): GameStore;
  log: Logger;
  seed?: number;
}

/**
 * Hosts the single active game instance of one account. Owns its own RNG and context,
 * so two hosts never share state. Switching games disposes the old instance first, and
 * calls from a disposed instance's context (late timers, async store results) are dropped.
 */
export class GameHost {
  private def?: GameDefinition;
  private instance?: GameInstance<unknown, unknown>;
  private ctx?: GameContext<unknown>;
  private generation = 0;

  constructor(private readonly deps: HostDeps) {}

  get gameId(): string | undefined {
    return this.def?.id;
  }

  get definition(): GameDefinition | undefined {
    return this.def;
  }

  load(def: GameDefinition, config: unknown, restoredState?: unknown): void {
    this.unload();
    const gen = ++this.generation;
    const alive = () => gen === this.generation;
    const { send, log } = this.deps;
    const ctx: GameContext<unknown> = {
      accountId: this.deps.accountId,
      config,
      rng: createRng(this.deps.seed),
      emit: (fx, payload) => alive() && send('fx', { gameId: def.id, fx, payload: payload ?? null }),
      ticker: (text) => alive() && send('ticker', { text }),
      sound: (id) => alive() && send('sound', { id }),
      store: guardStore(this.deps.storeFor(def.id), log),
      log,
    };
    this.def = def;
    this.ctx = ctx;
    this.instance = def.createGame(ctx, restoredState) as GameInstance<unknown, unknown>;
    send('game:changed', { gameId: def.id });
  }

  unload(): void {
    const inst = this.instance;
    this.instance = undefined;
    this.ctx = undefined;
    this.def = undefined;
    this.generation++;
    if (inst) this.safe('dispose', () => inst.dispose());
  }

  dispatch(e: LiveEvent): void {
    const inst = this.instance;
    if (inst) this.safe('onEvent', () => inst.onEvent(e));
  }

  streak(p: StreakProgress): void {
    const inst = this.instance;
    if (!inst) return;
    this.deps.send('streak', p);
    this.safe('onStreak', () => inst.onStreak?.(p));
  }

  tick(dtMs: number): void {
    const inst = this.instance;
    if (inst) this.safe('tick', () => inst.tick(dtMs));
  }

  command(cmd: string, payload?: unknown): void {
    const inst = this.instance;
    if (inst) this.safe('onAdminCommand', () => inst.onAdminCommand(cmd, payload));
  }

  setConfig(config: unknown): void {
    const inst = this.instance;
    if (!inst || !this.ctx) return;
    this.ctx.config = config;
    this.safe('onConfigChange', () => inst.onConfigChange(config));
  }

  snapshot(): unknown {
    return this.instance ? this.safe('getSnapshot', () => this.instance!.getSnapshot()) : undefined;
  }

  persistState(): unknown {
    const inst = this.instance;
    if (!inst) return undefined;
    return this.safe('serialize', () => (inst.serialize ? inst.serialize() : inst.getSnapshot()));
  }

  atBreak(): boolean {
    const inst = this.instance;
    if (!inst?.isAtBreak) return true;
    return this.safe('isAtBreak', () => inst.isAtBreak!()) ?? true;
  }

  summary(): string {
    const inst = this.instance;
    return (inst?.getSummary && this.safe('getSummary', () => inst.getSummary!())) || '';
  }

  private safe<T>(what: string, fn: () => T): T | undefined {
    try {
      return fn();
    } catch (err) {
      this.deps.log.error(`game ${this.def?.id ?? '?'} ${what} failed`, err);
      return undefined;
    }
  }
}

/** Store failures are logged instead of crashing the game loop; reads degrade to empty results. */
function guardStore(store: GameStore, log: Logger): GameStore {
  return {
    addLeaderboard: (metric, user, value) =>
      store.addLeaderboard(metric, user, value).catch((err) => log.error('store.addLeaderboard failed', err)),
    getLeaderboard: (metric, scope, limit) =>
      store.getLeaderboard(metric, scope, limit).catch((err) => {
        log.error('store.getLeaderboard failed', err);
        return [];
      }),
    saveMatchResult: (result) => store.saveMatchResult(result).catch((err) => log.error('store.saveMatchResult failed', err)),
  };
}
