import { describe, expect, it } from 'vitest';
import { liveCommand } from '../src/runtime/account-runtime';

describe('hands-free mode (liveCommand)', () => {
  it('pauses once when the stream goes offline', () => {
    expect(liveCommand(false, false, 0)).toBe('pause');
    expect(liveCommand(false, true, 60_000)).toBeNull();
  });

  it('resumes after a short break and starts a fresh round after a long one', () => {
    expect(liveCommand(true, true, 2 * 60_000)).toBe('resume');
    expect(liveCommand(true, true, 30 * 60_000)).toBe('start');
  });

  it('never overrides the admin: no command while live and not auto-paused', () => {
    expect(liveCommand(true, false, 0)).toBeNull();
  });
});
