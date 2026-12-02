import { vi } from 'vitest';
import { findMoves, gridText, type ColorId, type Grid, type Pos, type TileKind } from '../../src/game/board';
import { resolveSwap } from '../../src/game/cascade';
import { mulberry32 } from '../../src/game/rng';
import { SETTLE_ALL_MS, tapSwap } from './helpers';

/** The panel of the mode shown (plan §6.1: queries are scoped to it). */
export const pane = (root: HTMLElement): HTMLElement => root.querySelector<HTMLElement>('.mode-pane:not([hidden])')!;
export const tab = (root: HTMLElement, name: '闯关' | '每日挑战'): HTMLButtonElement =>
  [...root.querySelectorAll<HTMLButtonElement>('[role="tab"]')].find((t) => t.textContent!.startsWith(name))!;
export const out = (scope: HTMLElement, name: string): string | null =>
  scope.querySelector(`output[aria-label="${name}"]`)?.textContent ?? null;
export const dialogIn = (scope: HTMLElement): HTMLElement | null => scope.querySelector('[role="dialog"][aria-modal="true"]');
export const buttonIn = (scope: HTMLElement, name: string): HTMLButtonElement =>
  [...scope.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.textContent === name)!;
export const settle = (): void => void vi.advanceTimersByTime(SETTLE_ALL_MS);

const LABEL = /第(\d+)行第(\d+)列$/;

/** Reads the board of a panel from tile data attributes and accessible names. */
export function readGrid(scope: HTMLElement): Grid {
  const grid: Grid = Array.from({ length: 8 }, () => []);
  for (const el of scope.querySelectorAll<HTMLElement>('button.tile')) {
    const m = LABEL.exec(el.getAttribute('aria-label')!)!;
    const color = el.dataset.color === undefined ? null : (Number(el.dataset.color) as ColorId);
    grid[Number(m[1]) - 1]![Number(m[2]) - 1] = { id: 0, kind: el.dataset.kind as TileKind, color };
  }
  return grid;
}

export const boardText = (scope: HTMLElement): string[] => gridText(readGrid(scope));

/** Valid swap scored by a trial resolution: 'strong' the highest, 'weak' the lowest. */
export function pickMove(grid: Grid, strategy: 'strong' | 'weak'): [Pos, Pos] {
  const moves = findMoves(grid);
  if (moves.length === 0) throw new Error('no valid swap');
  const gain = (m: [Pos, Pos]): number =>
    resolveSwap(grid, m[0], m[1], { colors: 5, rng: mulberry32(1), nextId: 10_000 }).resolution.gained;
  const ranked = moves.map((m) => [gain(m), m] as const).sort((x, y) => x[0] - y[0]);
  return (strategy === 'strong' ? ranked.at(-1)! : ranked[0]!)[1];
}

/** Plays the panel's game with the strategy until its end prompt shows; returns the prompt name. */
export function playToEnd(root: HTMLElement, strategy: 'strong' | 'weak'): string {
  for (let i = 0; i < 40; i++) {
    const p = pane(root);
    const d = dialogIn(p);
    if (d) return d.getAttribute('aria-label')!;
    tapSwap(p, ...pickMove(readGrid(p), strategy));
    settle();
  }
  throw new Error('game did not end');
}

/** Plays games until one is completed (closing failed prompts with "再试一次"). */
export function completeDaily(root: HTMLElement, attempts = 6): void {
  for (let i = 0; i < attempts; i++) {
    if (playToEnd(root, 'strong') === '今日挑战完成') return;
    buttonIn(pane(root), '再试一次').click();
  }
  throw new Error('could not complete the daily challenge');
}
