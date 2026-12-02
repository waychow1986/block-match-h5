import { generateGrid } from './board';
import type { GameState } from './game';
import { COLS, ROWS } from './levels';
import { mulberry32 } from './rng';

/** Fixed daily difficulty, the same every day (like level 5; not derived from levels.ts). */
export const DAILY_COLORS = 5;
export const DAILY_MOVES = 22;
export const DAILY_TARGET = 2500;
/** Seed prefix; changing it replaces every date's board (A-8). */
export const DAILY_SEED_SALT = 'swap-match.daily.v1';

const pad = (n: number): string => String(n).padStart(2, '0');

/** The device-local date as `YYYY-MM-DD` (FR-009). */
export function localDateKey(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Local midnight of a date key. */
export function dateOfKey(key: string): Date {
  const [y, m, d] = key.split('-').map(Number) as [number, number, number];
  return new Date(y, m - 1, d);
}

/** The date key n days after `key` (n may be negative); month, year and DST safe. */
export function addDaysKey(key: string, n: number): string {
  const d = dateOfKey(key);
  return localDateKey(new Date(d.getFullYear(), d.getMonth(), d.getDate() + n));
}

export function previousDateKey(key: string): string {
  return addDaysKey(key, -1);
}

/** 32-bit FNV-1a over the UTF-16 code units of "salt:key". */
export function dailySeed(key: string): number {
  const s = `${DAILY_SEED_SALT}:${key}`;
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/**
 * The daily challenge of a date: the same starting board, 22 moves and a 2500
 * target for every player (FR-006, FR-007). `level: 0` marks "not a level".
 * Refills after the start use the page's own randomness (FR-015).
 */
export function createDailyGame(key: string, firstId = 0): GameState {
  const grid = generateGrid(ROWS, COLS, DAILY_COLORS, mulberry32(dailySeed(key)), firstId);
  return {
    level: 0,
    score: 0,
    target: DAILY_TARGET,
    movesLeft: DAILY_MOVES,
    colors: DAILY_COLORS,
    grid,
    phase: 'playing',
    nextId: firstId + ROWS * COLS,
  };
}
