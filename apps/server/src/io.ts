import type { AccountStatus, AdminClientEvents, AdminServerEvents, LoggedEvent, OverlayServerEvents } from '@canli/core';
import { eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { Server, type Namespace } from 'socket.io';
import { SESSION_COOKIE, verifySession } from './auth';
import type { Db } from './db/client';
import { accounts } from './db/schema';
import type { AccountRuntime } from './runtime/account-runtime';

export interface IoHub {
  toOverlay<K extends keyof OverlayServerEvents>(accountId: string, event: K, payload: Parameters<OverlayServerEvents[K]>[0]): void;
  toAdmin(accountId: string, event: LoggedEvent): void;
  broadcastStatus(list: AccountStatus[]): void;
  /** Drops overlay sockets of an account (token rotated or account deleted). */
  kickOverlays(accountId: string): void;
  close(): void;
}

/**
 * Overlay sockets authenticate with the account's overlay token and join only `account:<id>`.
 * Admin sockets (namespace /admin) need the session cookie.
 */
export function createIo(app: FastifyInstance, db: Db, getRuntime: (accountId: string) => AccountRuntime | undefined, dev: boolean): IoHub {
  const io = new Server(app.server, {
    serveClient: false,
    cors: dev ? { origin: true, credentials: true } : undefined,
  });

  io.use(async (socket, next) => {
    try {
      const token = socket.handshake.auth?.overlayToken;
      if (typeof token !== 'string' || token.length < 16) return next(new Error('invalid_token'));
      const [acc] = await db
        .select({ id: accounts.id, activeGameId: accounts.activeGameId })
        .from(accounts)
        .where(eq(accounts.overlayToken, token))
        .limit(1);
      if (!acc) return next(new Error('invalid_token'));
      socket.data.accountId = acc.id;
      socket.data.gameId = acc.activeGameId;
      next();
    } catch {
      next(new Error('server_error'));
    }
  });

  io.on('connection', (socket) => {
    const accountId: string = socket.data.accountId;
    socket.join(`account:${accountId}`);
    const rt = getRuntime(accountId);
    socket.emit('game:changed', { gameId: rt?.gameId ?? socket.data.gameId });
    const snap = rt?.currentSnapshot();
    if (snap) socket.emit('snapshot', snap);
  });

  const admin: Namespace<AdminClientEvents, AdminServerEvents> = io.of('/admin');
  admin.use((socket, next) => {
    const cookies = app.parseCookie(socket.handshake.headers.cookie ?? '');
    return verifySession(app, cookies[SESSION_COOKIE]) ? next() : next(new Error('unauthorized'));
  });
  admin.on('connection', (socket) => {
    socket.on('watch', (accountId) => {
      for (const room of socket.rooms) if (room.startsWith('watch:')) socket.leave(room);
      if (typeof accountId === 'string') socket.join(`watch:${accountId}`);
    });
  });

  return {
    toOverlay: (accountId, event, payload) => {
      io.to(`account:${accountId}`).emit(event, payload);
    },
    toAdmin: (accountId, event) => admin.to(`watch:${accountId}`).emit('event', { accountId, event }),
    broadcastStatus: (list) => admin.emit('status', list),
    kickOverlays: (accountId) => io.in(`account:${accountId}`).disconnectSockets(true),
    close: () => io.disconnectSockets(true),
  };
}
