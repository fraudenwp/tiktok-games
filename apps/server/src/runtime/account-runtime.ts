import {
  EventPipeline,
  GameHost,
  resolveConfig,
  type GameDefinition,
  type LiveEvent,
  type LoggedEvent,
  type Logger,
  type OverlayServerEvents,
  type PipelineOutput,
  type RawLike,
} from '@canli/core';
import { and, eq } from 'drizzle-orm';
import type { Db } from '../db/client';
import { accountGameConfigs, accounts, gameStateSnapshots, type Account } from '../db/schema';
import { DEFAULT_GAME_ID, type GameCatalog } from '../games';
import { createGameStore } from './game-store';
import { DEFAULT_ROTATION, nextInRotation, secondsUntilSwitch, type Rotation } from './rotation';

export interface RuntimeDeps {
  db: Db;
  games: GameCatalog;
  log: Logger;
  toOverlay<K extends keyof OverlayServerEvents>(accountId: string, event: K, payload: Parameters<OverlayServerEvents[K]>[0]): void;
  toAdmin(accountId: string, event: LoggedEvent): void;
}

const TICK_MS = 50;
const SNAPSHOT_EVERY_TICKS = 2;
const PERSIST_MS = 5000;
const EVENT_LOG_SIZE = 50;
/** Offline longer than this: the next stream starts with a fresh round instead of resuming. */
const FRESH_START_AFTER_MS = 10 * 60_000;
/** Simulator use keeps the game running for this long even while the stream is offline (testing). */
const SIM_OVERRIDE_MS = 30 * 60_000;

/**
 * Hands-free mode: what to do with the game when the stream goes live or offline.
 * Only acts on transitions, so a manual pause/resume by the admin is never overridden.
 */
export function liveCommand(live: boolean, autoPaused: boolean, offlineForMs: number): 'pause' | 'resume' | 'start' | null {
  if (!live) return autoPaused ? null : 'pause';
  if (!autoPaused) return null;
  return offlineForMs > FRESH_START_AFTER_MS ? 'start' : 'resume';
}

export function describeEvent(e: LiveEvent): string {
  switch (e.type) {
    case 'chat':
      return `${e.nickname}: ${e.comment}`;
    case 'gift':
      return `${e.nickname} → ${e.giftName} x${e.repeatCount} (${e.coins} coin)`;
    case 'like':
      return `${e.nickname} ${e.likeCount} beğeni`;
    case 'follow':
      return `${e.nickname} takip etti`;
    case 'share':
      return `${e.nickname} paylaştı`;
    case 'join':
      return `${e.nickname} katıldı`;
  }
}

/**
 * Everything one active account owns: its event pipeline, its game host, its own 20 Hz timer
 * and its persisted snapshot. Nothing here is shared with other accounts.
 */
export class AccountRuntime {
  readonly host: GameHost;
  readonly pipeline = new EventPipeline();
  readonly events: LoggedEvent[] = [];
  configError?: string;
  /** True while the game is paused because the stream is offline. */
  autoPaused = false;
  private offlineSince = 0;
  private simUntil = 0;
  private gameStartedAt = Date.now();
  private rotationPos = 0;
  private rotating = false;
  private tickTimer?: NodeJS.Timeout;
  private persistTimer?: NodeJS.Timeout;
  private lastTick = 0;
  private ticks = 0;
  private lastSnapshotJson = '';

  constructor(
    public account: Account,
    private readonly deps: RuntimeDeps,
  ) {
    this.host = new GameHost({
      accountId: account.id,
      send: (event, payload) => deps.toOverlay(account.id, event, payload),
      storeFor: (gameId) => createGameStore(deps.db, account.id, gameId),
      log: deps.log,
    });
  }

  get gameId(): string {
    return this.host.gameId ?? this.account.activeGameId;
  }

  get rotation(): Rotation {
    return this.account.rotation ?? DEFAULT_ROTATION;
  }

  async start(): Promise<void> {
    await this.loadGame(this.account.activeGameId, true);
    this.syncRotationPos();
    this.lastTick = performance.now();
    this.tickTimer = setInterval(() => this.tick(), TICK_MS);
    this.persistTimer = setInterval(() => {
      this.persist().catch((err) => this.deps.log.error('snapshot save failed', err));
    }, PERSIST_MS);
  }

  async stop(persist = true): Promise<void> {
    clearInterval(this.tickTimer);
    clearInterval(this.persistTimer);
    if (persist) await this.persist().catch((err) => this.deps.log.error('snapshot save failed', err));
    this.host.unload();
  }

  /** Disposes the current game and starts the new one fresh; the TikTok connection is not touched. */
  async switchGame(gameId: string): Promise<void> {
    const old = this.host.gameId;
    this.account = { ...this.account, activeGameId: gameId };
    this.gameStartedAt = Date.now();
    this.syncRotationPos();
    if (old === gameId) return;
    this.host.unload();
    if (old) {
      await this.deps.db
        .delete(gameStateSnapshots)
        .where(and(eq(gameStateSnapshots.accountId, this.account.id), eq(gameStateSnapshots.gameId, old)));
    }
    await this.loadGame(gameId, false);
  }

  async reloadConfig(): Promise<void> {
    const def = this.host.definition;
    if (def) this.host.setConfig(await this.effectiveConfig(def));
  }

  /** Points the playlist position at the running game (keeps it if the game appears more than once). */
  private syncRotationPos() {
    const items = this.rotation.items;
    if (items[this.rotationPos]?.gameId === this.gameId) return;
    const i = items.findIndex((it) => it.gameId === this.gameId);
    this.rotationPos = i >= 0 ? i : 0;
  }

  setRotation(rotation: Rotation): void {
    this.account = { ...this.account, rotation };
    this.syncRotationPos();
  }

  /** Called every second: moves on to the next game of the playlist at a round break. Paused while offline. */
  async tickRotation(now = Date.now()): Promise<void> {
    if (this.rotating || this.autoPaused) return;
    const rot = this.rotation;
    const next = nextInRotation(rot, this.rotationPos, this.gameId, now - this.gameStartedAt, this.host.atBreak());
    if (next === null) return;
    const gameId = rot.items[next].gameId;
    this.rotating = true;
    try {
      if (!this.deps.games.has(gameId)) {
        this.rotationPos = next;
        this.gameStartedAt = now;
        return;
      }
      await this.switchGame(gameId);
      this.rotationPos = next;
      await this.deps.db.update(accounts).set({ activeGameId: gameId, updatedAt: new Date() }).where(eq(accounts.id, this.account.id));
      this.deps.log.info(`rotation: switched to ${gameId}`);
    } catch (err) {
      this.deps.log.error('rotation switch failed', err);
    } finally {
      this.rotating = false;
    }
  }

  /** Next game of the playlist and seconds until it is due (null if no rotation). */
  rotationInfo(now = Date.now()): { gameId: string; inSec: number } | null {
    const rot = this.rotation;
    const inSec = secondsUntilSwitch(rot, this.rotationPos, this.gameId, now - this.gameStartedAt);
    if (inSec === null) return null;
    const onList = rot.items[this.rotationPos]?.gameId === this.gameId;
    const next = onList ? rot.items[(this.rotationPos + 1) % rot.items.length] : rot.items[0];
    return { gameId: next.gameId, inSec };
  }

  markSimActivity(): void {
    this.simUntil = Date.now() + SIM_OVERRIDE_MS;
  }

  /** Called every second: pauses the game when the stream ends, resumes (or starts fresh) when it is back. */
  updateLive(connected: boolean): void {
    const now = Date.now();
    const live = !this.account.tiktokEnabled || connected || now < this.simUntil;
    const cmd = liveCommand(live, this.autoPaused, now - this.offlineSince);
    if (!cmd) return;
    this.host.command(cmd);
    if (cmd === 'pause') {
      this.autoPaused = true;
      this.offlineSince = now;
      this.deps.log.info('stream offline: game paused');
    } else {
      this.autoPaused = false;
      this.deps.log.info(`stream live: game ${cmd === 'start' ? 'restarted' : 'resumed'}`);
    }
  }

  ingest(raw: RawLike, source: LoggedEvent['source']): void {
    for (const out of this.pipeline.push(raw)) this.handle(out, source);
  }

  currentSnapshot(): { gameId: string; state: unknown } | null {
    const state = this.host.snapshot();
    return state === undefined ? null : { gameId: this.gameId, state };
  }

  async persist(): Promise<void> {
    const def = this.host.definition;
    const state = this.host.persistState();
    if (!def || state === undefined) return;
    await this.deps.db
      .insert(gameStateSnapshots)
      .values({ accountId: this.account.id, gameId: def.id, gameVersion: def.version, state })
      .onConflictDoUpdate({
        target: [gameStateSnapshots.accountId, gameStateSnapshots.gameId],
        set: { state, gameVersion: def.version, updatedAt: new Date() },
      });
  }

  private definition(gameId: string): GameDefinition {
    return this.deps.games.get(gameId) ?? this.deps.games.get(DEFAULT_GAME_ID)!;
  }

  private async effectiveConfig(def: GameDefinition): Promise<unknown> {
    const [row] = await this.deps.db
      .select({ config: accountGameConfigs.config })
      .from(accountGameConfigs)
      .where(and(eq(accountGameConfigs.accountId, this.account.id), eq(accountGameConfigs.gameId, def.id)))
      .limit(1);
    const resolved = resolveConfig(def, row?.config);
    this.configError = resolved.ok ? undefined : resolved.error;
    if (!resolved.ok) this.deps.log.warn(`invalid saved config, using defaults: ${resolved.error}`);
    return resolved.config;
  }

  private async loadGame(gameId: string, restore: boolean): Promise<void> {
    const def = this.definition(gameId);
    const config = await this.effectiveConfig(def);
    let restored: unknown;
    if (restore) {
      const [snap] = await this.deps.db
        .select()
        .from(gameStateSnapshots)
        .where(and(eq(gameStateSnapshots.accountId, this.account.id), eq(gameStateSnapshots.gameId, def.id)))
        .limit(1);
      if (snap && snap.gameVersion === def.version) restored = snap.state;
    }
    this.host.load(def, config, restored);
    this.lastSnapshotJson = '';
    this.broadcastSnapshot();
  }

  private handle(out: PipelineOutput, source: LoggedEvent['source']) {
    if (out.streak) this.host.streak(out.streak);
    if (out.event) {
      this.logEvent({ ts: out.event.ts, source, type: out.event.type, text: describeEvent(out.event) });
      this.host.dispatch(out.event);
    }
  }

  private tick() {
    const now = performance.now();
    const dt = Math.min(1000, now - this.lastTick);
    this.lastTick = now;
    for (const out of this.pipeline.flush()) this.handle(out, 'tiktok');
    this.host.tick(dt);
    if (++this.ticks % SNAPSHOT_EVERY_TICKS === 0) this.broadcastSnapshot();
  }

  private broadcastSnapshot() {
    const snap = this.currentSnapshot();
    if (!snap) return;
    const json = JSON.stringify(snap.state);
    if (json === this.lastSnapshotJson) return;
    this.lastSnapshotJson = json;
    this.deps.toOverlay(this.account.id, 'snapshot', snap);
  }

  private logEvent(e: LoggedEvent) {
    this.events.push(e);
    if (this.events.length > EVENT_LOG_SIZE) this.events.shift();
    this.deps.toAdmin(this.account.id, e);
  }
}
