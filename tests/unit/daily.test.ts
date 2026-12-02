import { describe, expect, it } from 'vitest';
import { findLines, gridText, isPlayable } from '../../src/game/board';
import { COLS, ROWS } from '../../src/game/levels';
import {
  DAILY_COLORS,
  DAILY_MOVES,
  DAILY_SEED_SALT,
  DAILY_TARGET,
  addDaysKey,
  createDailyGame,
  dailySeed,
  localDateKey,
  previousDateKey,
} from '../../src/game/daily';

describe('daily constants (AC-12, FR-007)', () => {
  it('is fixed at 5 colours, 22 moves and a 2500 target', () => {
    expect(DAILY_COLORS).toBe(5);
    expect(DAILY_MOVES).toBe(22);
    expect(DAILY_TARGET).toBe(2500);
    expect(DAILY_SEED_SALT).toBe('swap-match.daily.v1');
  });

  it('starts a game with score 0, 22 moves, target 2500 and an 8 × 8 board', () => {
    const g = createDailyGame('2026-12-02');
    expect(g).toMatchObject({ level: 0, score: 0, target: 2500, movesLeft: 22, colors: 5, phase: 'playing', nextId: 64 });
    expect(g.grid).toHaveLength(ROWS);
    for (const row of g.grid) expect(row).toHaveLength(COLS);
  });

  it('numbers tile ids from firstId', () => {
    const g = createDailyGame('2026-12-02', 1000);
    expect(g.grid.flat().map((t) => t.id)).toEqual([...Array(64).keys()].map((i) => i + 1000));
    expect(g.nextId).toBe(1064);
  });
});

describe('daily seed and board (AC-2, AC-3, FR-006, FR-008)', () => {
  it('derives the seed by FNV-1a of "salt:date" (golden values)', () => {
    expect(dailySeed('2026-12-02')).toBe(467882253);
    expect(dailySeed('2026-12-03')).toBe(451104634);
  });

  it('builds the same golden board for a date on every call, independent of firstId', () => {
    const expected02 = ['04341432', '14400413', '23422334', '34001401', '31120342', '20320211', '12044131', '03223013'];
    const expected03 = ['33243304', '33214221', '24404310', '43320401', '33141230', '22400303', '10220030', '32322134'];
    expect(gridText(createDailyGame('2026-12-02').grid)).toEqual(expected02);
    expect(gridText(createDailyGame('2026-12-02', 500).grid)).toEqual(expected02);
    expect(gridText(createDailyGame('2026-12-03').grid)).toEqual(expected03);
  });

  it('gives every day of 2026–2035 a playable normal-tile board using exactly colours 0–4, different from the day before', () => {
    let key = '2026-01-01';
    let prev: string | null = null;
    let days = 0;
    while (key <= '2035-12-31') {
      const grid = createDailyGame(key).grid;
      const tiles = grid.flat();
      expect(tiles.every((t) => t.kind === 'normal')).toBe(true);
      expect(new Set(tiles.map((t) => t.color))).toEqual(new Set([0, 1, 2, 3, 4]));
      expect(findLines(grid)).toEqual([]);
      expect(isPlayable(grid)).toBe(true);
      const text = gridText(grid).join('/');
      expect(text).not.toBe(prev);
      prev = text;
      key = addDaysKey(key, 1);
      days++;
    }
    expect(days).toBe(3652);
  });
});

describe('local date keys (FR-009)', () => {
  it('formats the device-local date with zero padding', () => {
    expect(localDateKey(new Date(2026, 0, 5, 0, 0, 0))).toBe('2026-01-05');
    expect(localDateKey(new Date(2026, 11, 2, 23, 59, 59, 999))).toBe('2026-12-02');
    expect(localDateKey(new Date(2026, 11, 3, 0, 0, 0))).toBe('2026-12-03');
  });

  it('steps across month, year, leap day and DST boundaries', () => {
    expect(previousDateKey('2026-12-03')).toBe('2026-12-02');
    expect(previousDateKey('2026-03-01')).toBe('2026-02-28');
    expect(previousDateKey('2028-03-01')).toBe('2028-02-29');
    expect(previousDateKey('2027-01-01')).toBe('2026-12-31');
    expect(addDaysKey('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDaysKey('2026-01-31', 1)).toBe('2026-02-01');
    expect(addDaysKey('2026-03-08', 1)).toBe('2026-03-09');
    expect(addDaysKey('2026-11-01', 1)).toBe('2026-11-02');
    expect(addDaysKey('2026-12-02', -7)).toBe('2026-11-25');
  });
});
