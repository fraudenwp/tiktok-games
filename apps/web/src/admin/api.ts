import { useEffect, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import type { AccountStatus, AdminClientEvents, AdminServerEvents, LoggedEvent } from '@canli/core';

export interface Account {
  id: string;
  tiktokUsername: string;
  displayName: string;
  activeGameId: string;
  isActive: boolean;
  tiktokEnabled: boolean;
  rotation: Rotation;
  overlayUrl: string;
  createdAt: string;
}

export interface Rotation {
  enabled: boolean;
  items: { gameId: string; minutes: number }[];
}

export interface JsonSchema {
  type?: string;
  description?: string;
  properties?: Record<string, JsonSchema>;
  items?: JsonSchema;
  enum?: (string | number)[];
  minimum?: number;
  maximum?: number;
  pattern?: string;
}

export interface GameInfo {
  id: string;
  name: string;
  description: string;
  jsonSchema: JsonSchema;
  defaultConfig: Record<string, unknown>;
  commands: { id: string; label: string }[];
  presets: { id: string; label: string }[];
  leaderboards: { metric: string; label: string }[];
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export async function api<T = unknown>(path: string, opts: { method?: string; body?: unknown } = {}): Promise<T> {
  const hasBody = opts.body !== undefined;
  const res = await fetch(path, {
    method: opts.method ?? (hasBody ? 'POST' : 'GET'),
    credentials: 'same-origin',
    headers: hasBody ? { 'content-type': 'application/json' } : undefined,
    body: hasBody ? JSON.stringify(opts.body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, (data as { error?: string }).error ?? res.statusText);
  return data as T;
}

export const post = <T = unknown>(path: string, body?: unknown) => api<T>(path, { method: 'POST', body });

let gamesPromise: Promise<GameInfo[]> | null = null;
export function useGames(): GameInfo[] {
  const [games, setGames] = useState<GameInfo[]>([]);
  useEffect(() => {
    gamesPromise ??= api<GameInfo[]>('/api/games');
    gamesPromise.then(setGames).catch(() => (gamesPromise = null));
  }, []);
  return games;
}

let socket: Socket<AdminServerEvents, AdminClientEvents> | null = null;
export function adminSocket() {
  socket ??= io('/admin', { withCredentials: true });
  return socket;
}
export function closeAdminSocket() {
  socket?.disconnect();
  socket = null;
}

/** Live status of active accounts, keyed by account id. */
export function useStatuses(): Record<string, AccountStatus> {
  const [map, setMap] = useState<Record<string, AccountStatus>>({});
  useEffect(() => {
    const s = adminSocket();
    const onStatus = (list: AccountStatus[]) => setMap(Object.fromEntries(list.map((x) => [x.accountId, x])));
    s.on('status', onStatus);
    return () => {
      s.off('status', onStatus);
    };
  }, []);
  return map;
}

/** Last 50 events of one account (initial fetch + live updates). */
export function useEventLog(accountId: string): LoggedEvent[] {
  const [events, setEvents] = useState<LoggedEvent[]>([]);
  useEffect(() => {
    let alive = true;
    api<LoggedEvent[]>(`/api/accounts/${accountId}/events`)
      .then((list) => alive && setEvents(list))
      .catch(() => {});
    const s = adminSocket();
    const watch = () => s.emit('watch', accountId);
    watch();
    s.on('connect', watch);
    const onEvent = (p: { accountId: string; event: LoggedEvent }) => {
      if (p.accountId === accountId) setEvents((prev) => [...prev.slice(-49), p.event]);
    };
    s.on('event', onEvent);
    return () => {
      alive = false;
      s.off('event', onEvent);
      s.off('connect', watch);
      s.emit('watch', null);
    };
  }, [accountId]);
  return events;
}

export const CONNECTION_LABEL: Record<string, string> = {
  disabled: 'TikTok kapalı',
  queued: 'Sırada',
  connecting: 'Bağlanıyor',
  connected: 'Bağlı',
  reconnecting: 'Yeniden bağlanıyor',
  offline: 'Yayında değil',
  rate_limited: 'İmza limiti',
  error: 'Hata',
};
