import type { z } from 'zod';
import type { LiveEvent, LiveUser, StreakProgress } from './events';
import type { SeededRng } from './rng';

export interface Logger {
  debug(msg: string, extra?: unknown): void;
  info(msg: string, extra?: unknown): void;
  warn(msg: string, extra?: unknown): void;
  error(msg: string, extra?: unknown): void;
}

export interface LeaderboardEntry {
  userUniqueId: string;
  nickname: string;
  avatarUrl: string;
  value: number;
}

export type LeaderboardScope = 'daily' | 'all_time';

/** Persistent storage, automatically scoped to (accountId, gameId). Games never touch the DB directly. */
export interface GameStore {
  /** Adds `value` to the user's daily and all-time totals for `metric`. */
  addLeaderboard(metric: string, user: LiveUser, value: number): Promise<void>;
  getLeaderboard(metric: string, scope: LeaderboardScope, limit: number): Promise<LeaderboardEntry[]>;
  /** If `result.startedAt` (epoch ms) is present it is stored as the match start time. */
  saveMatchResult(result: unknown): Promise<void>;
}

export interface GameContext<Config> {
  accountId: string;
  /** Always the current effective config; replaced in place on live config changes. */
  config: Config;
  rng: SeededRng;
  /** One-shot effect/animation event, delivered only to this account's overlay. */
  emit(fx: string, payload?: unknown): void;
  /** Commentator ticker line. */
  ticker(text: string): void;
  /** Plays /sfx/<id>.mp3 on the overlay (silently skipped if missing). */
  sound(id: string): void;
  store: GameStore;
  log: Logger;
}

export type SimInput =
  | { type: 'chat'; user?: Partial<LiveUser>; comment: string }
  | { type: 'gift'; user?: Partial<LiveUser>; coins: number; repeatCount?: number; giftName?: string }
  | { type: 'like'; user?: Partial<LiveUser>; count: number }
  | { type: 'follow' | 'share' | 'join'; user?: Partial<LiveUser> };

export interface SimulatorPreset {
  id: string;
  label: string;
  /** Events sent in order through the normal pipeline. */
  events?: SimInput[];
  /** Admin command executed after the events. */
  command?: { cmd: string; payload?: unknown };
}

export interface GameCommand {
  id: string;
  label: string;
}

export interface LeaderboardInfo {
  metric: string;
  label: string;
}

export interface GameInstance<State = unknown, View = State> {
  onEvent(e: LiveEvent): void;
  /** Optional: in-progress gift streak (e.g. to show "combo x{n}"). Never a real gift. */
  onStreak?(p: StreakProgress): void;
  /** Server loop, called ~20 Hz with elapsed milliseconds. */
  tick(dtMs: number): void;
  /** State sent to the overlay. */
  getSnapshot(): View;
  /** Full state for persistence/restore; defaults to getSnapshot() when omitted. */
  serialize?(): State;
  /** Short one-line summary for the admin account card (e.g. "Kırmızı 2-1 Mavi 34'"). */
  getSummary?(): string;
  /** True between rounds (e.g. on the results screen): a good moment for the automatic game rotation. Default: always. */
  isAtBreak?(): boolean;
  /** start / pause / resume / reset plus game specific commands. */
  onAdminCommand(cmd: string, payload?: unknown): void;
  onConfigChange(config: unknown): void;
  dispose(): void;
}

export interface GameDefinition<Config = any, State = any, View = any> {
  id: string;
  name: string;
  description: string;
  /** Bump when the State/Config shape changes; older snapshots are discarded. */
  version: number;
  configSchema: z.ZodType<Config>;
  defaultConfig: Config;
  createGame(ctx: GameContext<Config>, restoredState?: State): GameInstance<State, View>;
  /** Extra commands shown in the admin panel next to the base commands. */
  commands?: GameCommand[];
  simulatorPresets?: SimulatorPreset[];
  leaderboards?: LeaderboardInfo[];
}

export const BASE_COMMANDS: GameCommand[] = [
  { id: 'start', label: 'Başlat' },
  { id: 'pause', label: 'Duraklat' },
  { id: 'resume', label: 'Devam' },
  { id: 'reset', label: 'Sıfırla' },
];

export function defineGame<Config, State, View = State>(def: GameDefinition<Config, State, View>) {
  return def;
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/** Recursive merge of plain objects; arrays and primitives in `override` replace the base. */
export function deepMerge<T>(base: T, override: unknown): T {
  if (!isPlainObject(base) || !isPlainObject(override)) return (override === undefined ? base : override) as T;
  const out: Record<string, unknown> = { ...base };
  for (const [k, v] of Object.entries(override)) {
    out[k] = k in base ? deepMerge((base as Record<string, unknown>)[k], v) : v;
  }
  return out as T;
}

export type ConfigResult<C> = { ok: true; config: C } | { ok: false; error: string; config: C };

/** Effective config = defaultConfig + account override, validated by the schema. Falls back to defaults if invalid. */
export function resolveConfig<C>(def: GameDefinition<C>, override: unknown): ConfigResult<C> {
  const merged = deepMerge(def.defaultConfig, override ?? {});
  const parsed = def.configSchema.safeParse(merged);
  if (parsed.success) return { ok: true, config: parsed.data };
  return { ok: false, error: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '), config: def.defaultConfig };
}
