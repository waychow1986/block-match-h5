import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mountGame, type GameHandle } from '../../src/app';
import { mulberry32 } from '../../src/game/rng';
import { DAILY_KEY } from '../../src/storage/dailyRecord';
import { tapSwap } from './helpers';
import { buttonIn, completeDaily, dialogIn, out, pane, pickMove, playToEnd, readGrid, settle, tab } from './dailyHelpers';

/**
 * DLV-20261204 IT-1: two pages of the same browser (one document, shared
 * localStorage) in the reported order. Queries stay inside each page's root.
 */
interface Page {
  root: HTMLElement;
  game: GameHandle;
}
const pages: Page[] = [];

function open(seed: number): Page {
  const root = document.createElement('div');
  document.body.append(root);
  const page = { root, game: mountGame(root, { rng: mulberry32(seed) }) };
  pages.push(page);
  return page;
}
function close(page: Page): void {
  page.game.destroy();
  page.root.remove();
  pages.splice(pages.indexOf(page), 1);
}
const card = (p: Page): HTMLElement => p.root.querySelector<HTMLElement>('section.daily-card')!;
const enterDaily = (p: Page): void => tab(p.root, '每日挑战').click();
const streakOf = (p: Page): [string | null, string | null] => [out(card(p), '连续完成天数'), out(card(p), '最长连续完成天数')];
const promptText = (p: Page): string => dialogIn(pane(p.root))!.querySelector('.overlay-streak')!.textContent!;
const step = (p: Page): void => {
  const pn = pane(p.root);
  tapSwap(pn, ...pickMove(readGrid(pn), 'strong'));
  settle();
};

/** Seed of page A whose 2026-12-03 game started before midnight is completed by the strong strategy. */
const PAGE_A_SEED = 7;

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  // Saved before this version (no `run`): completed through D-2 (12-02), streak 10, longest 11.
  localStorage.setItem(
    DAILY_KEY,
    JSON.stringify({
      v: 1,
      days: { '2026-12-01': { best: 2600, done: true }, '2026-12-02': { best: 2700, done: true } },
      streak: { last: '2026-12-02', current: 10, longest: 11 },
    }),
  );
});
afterEach(() => {
  for (const p of [...pages]) close(p);
  vi.useRealTimers();
});

describe('two pages across midnight keep the streak (DLV-20261204 AC-1, AC-2, AC-5, FR-007, FR-008, FR-012)', () => {
  it('IT-1 page B completes the new day, page A then finishes the day before: both end at 12, the next day 13', () => {
    vi.setSystemTime(new Date(2026, 11, 3, 23, 58, 0));
    const a = open(PAGE_A_SEED);
    enterDaily(a);
    expect(card(a).dataset.date).toBe('2026-12-03');
    step(a);
    vi.advanceTimersByTime(4 * 60_000); // past 0:00; page A's game is already played and stays 12-03's

    const b = open(99);
    enterDaily(b);
    expect(card(b).dataset.date).toBe('2026-12-04');
    completeDaily(b.root);
    expect(promptText(b)).toBe('连续完成 1 天 · 最长 11 天');

    expect(playToEnd(a.root, 'strong')).toBe('今日挑战完成');
    expect(dialogIn(pane(a.root))!.textContent).toContain('12月3日 每日挑战');
    expect(promptText(a)).toBe('连续完成 12 天 · 最长 12 天');
    expect(streakOf(a)).toEqual(['12', '12']);

    buttonIn(pane(b.root), '再玩一次').click();
    step(b);
    expect(streakOf(b)).toEqual(['12', '12']);

    close(b);
    const b2 = open(99);
    enterDaily(b2);
    expect(card(b2).dataset.date).toBe('2026-12-04');
    expect(streakOf(b2)).toEqual(['12', '12']);
    close(b2);
    close(a);

    vi.setSystemTime(new Date(2026, 11, 5, 10, 0, 0));
    const c = open(5);
    enterDaily(c);
    completeDaily(c.root);
    expect(promptText(c)).toBe('连续完成 13 天 · 最长 13 天');
    expect(streakOf(c)).toEqual(['13', '13']);
  });
});
