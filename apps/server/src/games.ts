import type { GameDefinition, Logger } from '@canli/core';
import { games } from '@canli/games/registry';
import type { FastifyBaseLogger } from 'fastify';

export type GameCatalog = Map<string, GameDefinition>;

export const DEFAULT_GAME_ID = 'futbol';

/** Loads every registered game engine once at boot. */
export async function loadGames(): Promise<GameCatalog> {
  const catalog: GameCatalog = new Map();
  for (const entry of games) {
    const def = (await entry.server()).default;
    if (def.id !== entry.id) throw new Error(`games/registry.ts: id "${entry.id}" does not match definition id "${def.id}"`);
    catalog.set(def.id, def);
  }
  return catalog;
}

/** Adapts pino to the SDK Logger (message first, extra data second). */
export function toLogger(log: FastifyBaseLogger): Logger {
  const wrap = (level: 'debug' | 'info' | 'warn' | 'error') => (msg: string, extra?: unknown) =>
    extra === undefined ? log[level](msg) : log[level]({ extra: extra instanceof Error ? { message: extra.message, stack: extra.stack } : extra }, msg);
  return { debug: wrap('debug'), info: wrap('info'), warn: wrap('warn'), error: wrap('error') };
}
