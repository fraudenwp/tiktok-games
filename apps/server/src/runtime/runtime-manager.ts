import type { AccountStatus, Logger } from '@canli/core';
import type { Account } from '../db/schema';
import { HttpError } from '../http-error';
import { ConnectionManager } from '../live/connection-manager';
import { Simulator } from '../simulator';
import { AccountRuntime, type RuntimeDeps } from './account-runtime';

export interface ManagerOptions extends RuntimeDeps {
  maxActive: number;
  eulerApiKey: string;
  debugRawEvents: boolean;
  logDir: string;
  /** Per-account logger (pino child with the username). */
  accountLog(account: Account): Logger;
}

/**
 * accountId -> runtime. Owns the TikTok connections and the simulator; both deliver events
 * by looking up the runtime at delivery time, so switching games never touches a connection.
 */
export class RuntimeManager {
  private readonly runtimes = new Map<string, AccountRuntime>();
  readonly connections: ConnectionManager;
  readonly simulator: Simulator;

  constructor(private readonly opts: ManagerOptions) {
    this.connections = new ConnectionManager({
      eulerApiKey: opts.eulerApiKey,
      debugRawEvents: opts.debugRawEvents,
      logDir: opts.logDir,
      log: opts.log,
      onRaw: (id, raw) => this.runtimes.get(id)?.ingest(raw, 'tiktok'),
    });
    this.simulator = new Simulator((id, raw) => {
      const rt = this.runtimes.get(id);
      rt?.markSimActivity();
      rt?.ingest(raw, 'sim');
    });
  }

  get(accountId: string): AccountRuntime | undefined {
    return this.runtimes.get(accountId);
  }

  require(accountId: string): AccountRuntime {
    const rt = this.runtimes.get(accountId);
    if (!rt) throw new HttpError(409, 'Hesap aktif değil. Önce hesabı aktif edin.');
    return rt;
  }

  async activate(account: Account): Promise<void> {
    if (this.runtimes.has(account.id)) return;
    if (this.runtimes.size >= this.opts.maxActive) {
      throw new HttpError(409, `Aynı anda en fazla ${this.opts.maxActive} aktif hesap olabilir (MAX_ACTIVE_ACCOUNTS).`);
    }
    const rt = new AccountRuntime(account, { ...this.opts, log: this.opts.accountLog(account) });
    this.runtimes.set(account.id, rt);
    try {
      await rt.start();
    } catch (err) {
      this.runtimes.delete(account.id);
      await rt.stop(false);
      throw err;
    }
    if (account.tiktokEnabled) this.connections.add(account.id, account.tiktokUsername);
  }

  async deactivate(accountId: string): Promise<void> {
    this.simulator.stopCrowd(accountId);
    await this.connections.remove(accountId);
    const rt = this.runtimes.get(accountId);
    if (!rt) return;
    this.runtimes.delete(accountId);
    await rt.stop(true);
  }

  /** Applies tiktok_enabled / username changes to a running account (reconnects if needed). */
  async updateConnection(account: Account): Promise<void> {
    const rt = this.runtimes.get(account.id);
    if (!rt) return;
    rt.account = { ...rt.account, tiktokEnabled: account.tiktokEnabled, tiktokUsername: account.tiktokUsername };
    await this.connections.remove(account.id);
    if (account.tiktokEnabled) this.connections.add(account.id, account.tiktokUsername);
  }

  /** Re-activates every account that was active before the restart (their games resume from snapshots). */
  async restoreAll(accounts: Account[]): Promise<void> {
    for (const account of accounts) {
      try {
        await this.activate(account);
      } catch (err) {
        this.opts.log.error(`could not restore @${account.tiktokUsername}`, err);
      }
    }
  }

  /** Hands-free mode: games follow the stream (paused while offline, resumed when live). */
  syncLive(): void {
    for (const rt of this.runtimes.values()) {
      rt.updateLive(this.connections.get(rt.account.id)?.status === 'connected');
      void rt.tickRotation();
    }
  }

  statuses(): AccountStatus[] {
    return [...this.runtimes.values()].map((rt) => {
      const src = this.connections.get(rt.account.id);
      return {
        accountId: rt.account.id,
        gameId: rt.gameId,
        connection: src?.status ?? 'disabled',
        error: src?.error ?? rt.configError,
        nextRetryAt: src?.nextRetryAt,
        viewers: src?.viewers ?? 0,
        summary: rt.host.summary(),
        crowd: this.simulator.isCrowd(rt.account.id),
        waiting: rt.autoPaused,
        nextGame: rt.rotationInfo(),
      };
    });
  }

  /** SIGTERM: close TikTok connections, save every running game, then stop. */
  async shutdown(): Promise<void> {
    this.simulator.stopAll();
    await this.connections.stopAll();
    const all = [...this.runtimes.values()];
    this.runtimes.clear();
    await Promise.all(all.map((rt) => rt.stop(true)));
  }
}
