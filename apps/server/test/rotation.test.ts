import { describe, expect, it } from 'vitest';
import { DEFAULT_ROTATION, nextInRotation, secondsUntilSwitch, type Rotation } from '../src/runtime/rotation';

const min = (m: number) => m * 60_000;
const rot: Rotation = {
  enabled: true,
  items: [
    { gameId: 'futbol', minutes: 20 },
    { gameId: 'simit', minutes: 15 },
    { gameId: '_template', minutes: 5 },
  ],
};

describe('game rotation', () => {
  it('keeps the game until its time is up', () => {
    expect(nextInRotation(rot, 0, 'futbol', min(19), true)).toBeNull();
  });

  it('switches at the next break once the time is up', () => {
    expect(nextInRotation(rot, 0, 'futbol', min(21), false)).toBeNull();
    expect(nextInRotation(rot, 0, 'futbol', min(21), true)).toBe(1);
    expect(nextInRotation(rot, 2, '_template', min(6), true)).toBe(0);
  });

  it('does not wait for a break forever', () => {
    expect(nextInRotation(rot, 0, 'futbol', min(26), false)).toBe(1);
  });

  it('goes back to the start of the list after a manual game change', () => {
    expect(nextInRotation(rot, 1, 'futbol', min(1), true)).toBe(0);
  });

  it('does nothing when disabled or with a single game', () => {
    expect(nextInRotation({ ...rot, enabled: false }, 0, 'futbol', min(99), true)).toBeNull();
    expect(nextInRotation({ enabled: true, items: [{ gameId: 'futbol', minutes: 5 }] }, 0, 'futbol', min(99), true)).toBeNull();
  });

  it('reports the remaining time', () => {
    expect(secondsUntilSwitch(DEFAULT_ROTATION, 0, 'futbol', min(5))).toBe(15 * 60);
  });
});
