import type { GameDefinition } from '@canli/core';
import type { GameClientModule } from '@canli/core/client';

export interface GameEntry {
  id: string;
  /** Game engine (runs on the server). */
  server: () => Promise<{ default: GameDefinition }>;
  /** Renderer (runs in the overlay). */
  client: () => Promise<GameClientModule>;
}

/**
 * The only list of games. Adding a game = new folder + one line here.
 * Both sides are lazy so the server never loads Pixi and the browser loads only the active renderer.
 */
export const games: GameEntry[] = [
  { id: 'futbol', server: () => import('./futbol/server/index'), client: () => import('./futbol/client/index') },
  { id: 'simit', server: () => import('./simit/server/index'), client: () => import('./simit/client/index') },
  { id: 'halay', server: () => import('./halay/server/index'), client: () => import('./halay/client/index') },
  { id: 'horon', server: () => import('./horon/server/index'), client: () => import('./horon/client/index') },
  { id: '_template', server: () => import('./_template/server/index'), client: () => import('./_template/client/index') },
];
