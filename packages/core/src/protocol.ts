import type { StreakProgress } from './events';

/** Server -> overlay messages (only ever sent to room `account:<id>`). */
export interface OverlayServerEvents {
  'game:changed': (p: { gameId: string }) => void;
  snapshot: (p: { gameId: string; state: unknown }) => void;
  fx: (p: { gameId: string; fx: string; payload: unknown }) => void;
  ticker: (p: { text: string }) => void;
  sound: (p: { id: string }) => void;
  streak: (p: StreakProgress) => void;
}

export type ConnectionStatus =
  | 'disabled'
  | 'queued'
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'offline'
  | 'rate_limited'
  | 'error';

export interface AccountStatus {
  accountId: string;
  gameId: string;
  connection: ConnectionStatus;
  error?: string;
  nextRetryAt?: number;
  viewers: number;
  summary: string;
  crowd: boolean;
  /** Game auto-paused because the stream is offline (resumes by itself when it goes live). */
  waiting: boolean;
  /** Automatic game rotation: the next game and seconds until it is due (switches at the next round break). */
  nextGame: { gameId: string; inSec: number } | null;
}

export interface LoggedEvent {
  ts: number;
  source: 'tiktok' | 'sim';
  type: string;
  text: string;
}

/** Server -> admin panel messages (namespace /admin). */
export interface AdminServerEvents {
  status: (list: AccountStatus[]) => void;
  event: (p: { accountId: string; event: LoggedEvent }) => void;
}

export interface AdminClientEvents {
  watch: (accountId: string | null) => void;
}
