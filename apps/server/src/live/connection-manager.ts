import { appendFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import type { Logger, RawLike } from '@canli/core';
import { TikTokSource } from './tiktok-source';

export interface ConnectionManagerOptions {
  eulerApiKey: string;
  debugRawEvents: boolean;
  logDir: string;
  log: Logger;
  onRaw(accountId: string, raw: RawLike): void;
  /** Minimum gap between two connection attempts (sign limits are per server). */
  gapMs?: number;
}

const RAW_LOG_LIMIT = 50;

/** One TikTok connection per active account; connection attempts go through a serial, throttled queue. */
export class ConnectionManager {
  private readonly sources = new Map<string, TikTokSource>();
  private queue: string[] = [];
  private pumping = false;
  private lastAttemptAt = 0;

  constructor(private readonly opts: ConnectionManagerOptions) {}

  get(accountId: string): TikTokSource | undefined {
    return this.sources.get(accountId);
  }

  add(accountId: string, username: string): void {
    if (this.sources.has(accountId)) return;
    const source = new TikTokSource(username, {
      onRaw: (raw) => this.opts.onRaw(accountId, raw),
      requestConnect: () => this.enqueue(accountId),
      log: this.opts.log,
      eulerApiKey: this.opts.eulerApiKey,
      rawLog: this.opts.debugRawEvents ? this.rawLogger(username) : undefined,
    });
    this.sources.set(accountId, source);
    this.enqueue(accountId);
  }

  async remove(accountId: string): Promise<void> {
    const source = this.sources.get(accountId);
    if (!source) return;
    this.sources.delete(accountId);
    this.queue = this.queue.filter((id) => id !== accountId);
    await source.stop();
  }

  async stopAll(): Promise<void> {
    this.queue = [];
    const all = [...this.sources.values()];
    this.sources.clear();
    await Promise.all(all.map((s) => s.stop()));
  }

  private enqueue(accountId: string) {
    if (!this.queue.includes(accountId)) this.queue.push(accountId);
    void this.pump();
  }

  private async pump() {
    if (this.pumping) return;
    this.pumping = true;
    try {
      while (this.queue.length) {
        const wait = this.lastAttemptAt + (this.opts.gapMs ?? 3000) - Date.now();
        if (wait > 0) await new Promise((r) => setTimeout(r, wait));
        const id = this.queue.shift();
        const source = id ? this.sources.get(id) : undefined;
        if (!source) continue;
        this.lastAttemptAt = Date.now();
        await source.connect();
      }
    } finally {
      this.pumping = false;
    }
  }

  /** Writes the first N raw TikTok events of an account to logs/raw-<username>.jsonl (DEBUG_RAW_EVENTS). */
  private rawLogger(username: string) {
    let count = 0;
    const file = path.join(this.opts.logDir, `raw-${username.replace(/[^\w.-]/g, '_')}.jsonl`);
    const ready = mkdir(this.opts.logDir, { recursive: true });
    return (type: string, data: unknown) => {
      if (count >= RAW_LOG_LIMIT) return;
      count++;
      const line = JSON.stringify({ ts: Date.now(), type, data }, (_k, v) => (typeof v === 'bigint' ? v.toString() : v));
      ready.then(() => appendFile(file, `${line}\n`)).catch((err) => this.opts.log.warn('raw event log failed', err));
    };
  }
}
