import type { ConnectionStatus, Logger, RawLike } from '@canli/core';
import { ControlEvent, SignatureRateLimitError, TikTokLiveConnection, UserOfflineError, WebcastEvent } from 'tiktok-live-connector';
import { adaptChat, adaptGift, adaptLike, adaptMember, adaptSocial, viewerCount } from './tiktok-adapter';

export interface SourceHooks {
  onRaw(raw: RawLike): void;
  /** Asks the manager to (re)connect through its throttled queue. */
  requestConnect(): void;
  log: Logger;
  eulerApiKey: string;
  rawLog?: (type: string, data: unknown) => void;
}

/** How often an offline streamer is re-checked (the live check happens before signing, so it doesn't use Euler quota). */
const OFFLINE_RETRY_MS = 30_000;
/** A connected socket that delivers nothing (not even viewer counts) for this long is considered dead. */
const STALL_MS = 150_000;
const MIN_RATE_LIMIT_WAIT_MS = 60_000;
const MAX_BACKOFF_MS = 5 * 60_000;

/** One TikTok LIVE connection with status tracking, exponential backoff and offline polling. */
export class TikTokSource {
  status: ConnectionStatus = 'queued';
  error?: string;
  nextRetryAt?: number;
  viewers = 0;
  private conn: TikTokLiveConnection | null = null;
  private attempt = 0;
  private retryTimer?: NodeJS.Timeout;
  private watchdog?: NodeJS.Timeout;
  private lastMessageAt = 0;
  private stopped = false;

  constructor(
    readonly username: string,
    private readonly hooks: SourceHooks,
  ) {}

  async connect(): Promise<void> {
    if (this.stopped || this.status === 'connected' || this.status === 'connecting') return;
    this.clearRetry();
    this.status = 'connecting';
    const conn = new TikTokLiveConnection(this.username, {
      // No enableExtendedGiftInfo: fetching the room gift list needs a signed request that Euler only
      // allows on its paid Business plan, so it aborts the whole connect. gift.diamondCount is enough.
      ...(this.hooks.eulerApiKey ? { signApiKey: this.hooks.eulerApiKey } : {}),
    });
    this.conn = conn;
    this.wire(conn);
    try {
      await conn.connect();
      if (this.conn !== conn || this.stopped) {
        await conn.disconnect().catch(() => {});
        return;
      }
      this.status = 'connected';
      this.error = undefined;
      this.attempt = 0;
      this.lastMessageAt = Date.now();
      this.startWatchdog(conn);
      this.hooks.log.info(`connected to @${this.username}`);
    } catch (err) {
      if (this.conn !== conn) return;
      this.dropConnection();
      this.onFailure(err);
    }
  }

  /** Reconnects a socket that went silent without a disconnect event. */
  private startWatchdog(conn: TikTokLiveConnection) {
    clearInterval(this.watchdog);
    this.watchdog = setInterval(() => {
      if (this.conn !== conn || this.status !== 'connected') return;
      if (Date.now() - this.lastMessageAt < STALL_MS) return;
      this.hooks.log.warn(`@${this.username}: no data for ${STALL_MS / 1000}s, reconnecting`);
      this.dropConnection();
      this.status = 'reconnecting';
      this.schedule(2000);
    }, 30_000);
  }

  async stop(): Promise<void> {
    this.stopped = true;
    this.clearRetry();
    clearInterval(this.watchdog);
    this.status = 'disabled';
    const conn = this.conn;
    this.conn = null;
    if (conn) {
      conn.removeAllListeners();
      await conn.disconnect().catch(() => {});
    }
  }

  private onFailure(err: unknown) {
    if (this.stopped) return;
    const message = err instanceof Error ? err.message : String(err);
    if (err instanceof UserOfflineError || /offline|isn't online|not live/i.test(message)) {
      this.status = 'offline';
      this.error = 'Yayında değil, düzenli olarak tekrar denenecek';
      this.schedule(OFFLINE_RETRY_MS);
    } else if (err instanceof SignatureRateLimitError || /rate.?limit|429/i.test(message)) {
      const retryAfter = err instanceof SignatureRateLimitError ? err.retryAfter : 0;
      this.status = 'rate_limited';
      this.error = 'Euler imza limiti doldu (ücretsiz mod). Bekleniyor...';
      this.schedule(Math.max(retryAfter, MIN_RATE_LIMIT_WAIT_MS));
    } else {
      this.status = 'error';
      this.error = message.slice(0, 300);
      this.attempt++;
      this.schedule(this.backoff());
    }
    this.hooks.log.warn(`@${this.username}: ${this.status} (${message})`);
  }

  private backoff(): number {
    return Math.min(5000 * 2 ** Math.max(0, this.attempt - 1), MAX_BACKOFF_MS);
  }

  private wire(conn: TikTokLiveConnection) {
    const own = () => this.conn === conn && !this.stopped;
    const forward = (type: string, data: unknown, raw: () => RawLike) => {
      if (!own()) return;
      this.lastMessageAt = Date.now();
      this.hooks.rawLog?.(type, data);
      try {
        this.hooks.onRaw(raw());
      } catch (err) {
        this.hooks.log.error(`@${this.username}: failed to handle ${type}`, err);
      }
    };

    conn.on(WebcastEvent.CHAT, (d) => forward('chat', d, () => adaptChat(d)));
    conn.on(WebcastEvent.GIFT, (d) => forward('gift', d, () => adaptGift(d)));
    conn.on(WebcastEvent.LIKE, (d) => forward('like', d, () => adaptLike(d)));
    conn.on(WebcastEvent.MEMBER, (d) => forward('member', d, () => adaptMember(d)));
    conn.on(WebcastEvent.FOLLOW, (d) => forward('follow', d, () => adaptSocial('follow', d)));
    conn.on(WebcastEvent.SHARE, (d) => forward('share', d, () => adaptSocial('share', d)));
    conn.on(WebcastEvent.ROOM_USER, (d) => {
      if (!own()) return;
      this.lastMessageAt = Date.now();
      this.viewers = viewerCount(d);
    });
    conn.on(WebcastEvent.STREAM_END, () => {
      if (!own()) return;
      this.dropConnection();
      this.status = 'offline';
      this.error = 'Yayın bitti, yeniden açılınca otomatik bağlanacak';
      this.schedule(OFFLINE_RETRY_MS);
    });
    conn.on(ControlEvent.DISCONNECTED, () => {
      if (!own() || this.status !== 'connected') return;
      this.dropConnection();
      this.status = 'reconnecting';
      this.attempt++;
      this.schedule(this.backoff());
    });
    conn.on(ControlEvent.ERROR, (e: { info?: string; exception?: Error }) => {
      if (own()) this.hooks.log.warn(`@${this.username}: ${e?.info ?? 'error'} ${e?.exception?.message ?? ''}`);
    });
  }

  private dropConnection() {
    const conn = this.conn;
    this.conn = null;
    this.viewers = 0;
    clearInterval(this.watchdog);
    if (conn) {
      conn.removeAllListeners();
      conn.disconnect().catch(() => {});
    }
  }

  private schedule(ms: number) {
    this.clearRetry();
    this.nextRetryAt = Date.now() + ms;
    this.retryTimer = setTimeout(() => {
      this.nextRetryAt = undefined;
      if (!this.stopped) this.hooks.requestConnect();
    }, ms);
  }

  private clearRetry() {
    clearTimeout(this.retryTimer);
    this.retryTimer = undefined;
    this.nextRetryAt = undefined;
  }
}
