import { describe, expect, it } from 'vitest';
import { addContribution, createRng, ensureTeam, hasWord, roleAt, teamFromComment, type Contributions, type Roster } from '../src';

const keywords = { red: ['1', 'kırmızı', 'kirmizi'], blue: ['2', 'mavi'] };
const u = (id: string) => ({ userId: id, uniqueId: id, nickname: id, avatarUrl: '' });

describe('teams', () => {
  it('reads the team from a comment (Turkish case aware)', () => {
    expect(teamFromComment('1', keywords)).toBe('red');
    expect(teamFromComment('KIRMIZI takım!', keywords)).toBe('red');
    expect(teamFromComment('ben mavi', keywords)).toBe('blue');
    expect(teamFromComment('100 gol', keywords)).toBeUndefined();
  });

  it('auto-assigns to the smallest team', () => {
    const roster: Roster<'red' | 'blue'> = { a: 'red', b: 'red', c: 'blue' };
    expect(ensureTeam(roster, 'd', ['red', 'blue'])).toEqual({ team: 'blue', assigned: true });
    expect(ensureTeam(roster, 'a', ['red', 'blue'])).toEqual({ team: 'red', assigned: false });
  });

  it('matches whole words only', () => {
    expect(hasWord('HADİ gidelim', ['hadi'])).toBe(true);
    expect(hasWord('golcü', ['gol'])).toBe(false);
  });
});

describe('roles', () => {
  it('ranks by total, ties go to whoever reached it first', () => {
    const c: Contributions = {};
    addContribution(c, u('a'), 10, 1);
    addContribution(c, u('b'), 30, 2);
    addContribution(c, u('c'), 10, 3);
    expect(roleAt(c, 0)?.userId).toBe('b');
    expect(roleAt(c, 1)?.userId).toBe('a');
    expect(roleAt(c, 0, (id) => id !== 'b')?.userId).toBe('a');
    expect(roleAt(c, 5)).toBeNull();
  });
});

describe('rng', () => {
  it('is reproducible with a seed', () => {
    const a = createRng(42);
    const b = createRng(42);
    expect([a.next(), a.int(1, 6), a.chance(50)]).toEqual([b.next(), b.int(1, 6), b.chance(50)]);
  });
});
