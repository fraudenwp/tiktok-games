/** Automatic game playlist of an account: each game runs for `minutes`, then the next one takes over. */
export interface Rotation {
  enabled: boolean;
  items: { gameId: string; minutes: number }[];
}

/** Used when an account never saved its own playlist. */
export const DEFAULT_ROTATION: Rotation = {
  enabled: true,
  items: [
    { gameId: 'halay', minutes: 20 },
    { gameId: 'horon', minutes: 20 },
    { gameId: 'futbol', minutes: 20 },
    { gameId: 'simit', minutes: 15 },
  ],
};

/** After its time is up a game may finish its round, but never for longer than this. */
const MAX_WAIT_FOR_BREAK_MS = 5 * 60_000;

/**
 * Index of the playlist item to switch to now, or null to keep the current game.
 * `pos` is the item believed to be playing; if the running game isn't that item (changed by hand),
 * the playlist restarts from its first item at the next break.
 */
export function nextInRotation(rot: Rotation, pos: number, gameId: string, elapsedMs: number, atBreak: boolean): number | null {
  const n = rot.items.length;
  if (!rot.enabled || n < 2) return null;
  const current = rot.items[pos % n];
  const onList = current?.gameId === gameId;
  const dueMs = onList ? current.minutes * 60_000 : 0;
  if (elapsedMs < dueMs) return null;
  if (!atBreak && elapsedMs < dueMs + MAX_WAIT_FOR_BREAK_MS) return null;
  return onList ? (pos + 1) % n : 0;
}

/** Seconds until the current item is due (for the admin panel), or null if no rotation applies. */
export function secondsUntilSwitch(rot: Rotation, pos: number, gameId: string, elapsedMs: number): number | null {
  const n = rot.items.length;
  if (!rot.enabled || n < 2) return null;
  const current = rot.items[pos % n];
  if (current?.gameId !== gameId) return 0;
  return Math.max(0, Math.ceil((current.minutes * 60_000 - elapsedMs) / 1000));
}
