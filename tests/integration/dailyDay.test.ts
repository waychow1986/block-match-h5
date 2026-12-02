import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mountGame, type GameHandle } from '../../src/app';
import { gridText } from '../../src/game/board';
import { createDailyGame } from '../../src/game/daily';
import { mulberry32 } from '../../src/game/rng';
import { DAILY_KEY } from '../../src/storage/dailyRecord';
import { BOUNCE_MS } from '../../src/ui/timing';
import { invalidSwap, tapSwap } from './helpers';
import { boardText, buttonIn, dialogIn, out, pane, pickMove, playToEnd, readGrid, settle, tab } from './dailyHelpers';

let root: HTMLElement;
let game: GameHandle;
const DAY2 = gridText(createDailyGame('2026-12-02').grid);
const DAY3 = gridText(createDailyGame('2026-12-03').grid);

const card = (): HTMLElement => root.querySelector<HTMLElement>('section.daily-card')!;
const enterDaily = (): void => tab(root, '每日挑战').click();
const enterLevel = (): void => tab(root, '闯关').click();
const status = (): string => tab(root, '每日挑战').dataset.dailyStatus!;
const saved = (): { days: Record<string, { best: number; done: boolean }> } => JSON.parse(localStorage.getItem(DAILY_KEY)!);

function mountAt(time: Date): void {
  vi.setSystemTime(time);
  root = document.createElement('div');
  document.body.append(root);
  game = mountGame(root, { rng: mulberry32(42) });
}

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
});
afterEach(() => {
  game.destroy();
  root.remove();
  vi.useRealTimers();
});

describe('local midnight (FR-009, FR-010, FR-021, AC-3, AC-8)', () => {
  it('an untouched game becomes the next day\'s game at 0:00, with 0 best and not done', () => {
    mountAt(new Date(2026, 11, 2, 23, 59, 50));
    enterDaily();
    expect(boardText(pane(root))).toEqual(DAY2);
    expect(card().dataset.date).toBe('2026-12-02');
    vi.advanceTimersByTime(9_000);
    expect(boardText(pane(root))).toEqual(DAY2);
    vi.advanceTimersByTime(2_000);
    expect(DAY3).not.toEqual(DAY2);
    expect(boardText(pane(root))).toEqual(DAY3);
    expect(card().dataset.date).toBe('2026-12-03');
    expect(card().querySelector('.daily-date')!.textContent).toBe('12月3日 每日挑战');
    expect(out(card(), '今天最好成绩')).toBe('0');
    expect(out(card(), '今天是否完成')).toBe('今天未完成');
    expect(out(pane(root), '剩余步数')).toBe('22');
  });

  it('a game already played is not interrupted; the next game after it is the new day\'s, with 0 best (A-2)', () => {
    mountAt(new Date(2026, 11, 2, 23, 59, 0));
    enterDaily();
    const p = pane(root);
    tapSwap(p, ...pickMove(readGrid(p), 'weak'));
    settle();
    const board = boardText(p);
    vi.advanceTimersByTime(60_000);
    expect(boardText(p)).toEqual(board);
    expect(card().dataset.date).toBe('2026-12-02');
    expect(out(p, '剩余步数')).toBe('21');
    expect(playToEnd(root, 'weak')).toBe('未完成');
    expect(dialogIn(p)!.querySelector('.overlay-sub')!.textContent).toBe('12月2日 每日挑战');
    const best = Number(out(p, '本局得分'));
    expect(saved().days['2026-12-02']!.best).toBe(best);
    expect(saved().days['2026-12-03']).toBeUndefined();
    buttonIn(p, '再试一次').click();
    expect(boardText(p)).toEqual(DAY3);
    expect(card().dataset.date).toBe('2026-12-03');
    expect(out(card(), '今天最好成绩')).toBe('0');
    expect(out(card(), '今天是否完成')).toBe('今天未完成');
  });

  it('a game started before midnight and completed after it counts for the day it started; the tab follows that day until it ends (A-2, A-5)', () => {
    mountAt(new Date(2026, 11, 2, 23, 59, 0));
    enterDaily();
    const p = pane(root);
    tapSwap(p, ...pickMove(readGrid(p), 'strong'));
    settle();
    vi.advanceTimersByTime(60_000);
    expect(playToEnd(root, 'strong')).toBe('今日挑战完成');
    expect(saved().days['2026-12-02']!.done).toBe(true);
    expect(status()).toBe('done');
    expect(out(card(), '今天是否完成')).toBe('✓ 今天已完成');
    buttonIn(p, '再玩一次').click();
    expect(boardText(p)).toEqual(DAY3);
    expect(status()).toBe('todo');
    expect(out(card(), '今天是否完成')).toBe('今天未完成');
  });

  it('in level mode the daily tab mark switches to the new day at midnight (A-5)', () => {
    localStorage.setItem(
      DAILY_KEY,
      JSON.stringify({ v: 1, days: { '2026-12-02': { best: 2600, done: true } }, streak: { last: '2026-12-02', current: 1, longest: 1 } }),
    );
    mountAt(new Date(2026, 11, 2, 23, 59, 50));
    expect(status()).toBe('done');
    vi.advanceTimersByTime(11_000);
    expect(status()).toBe('todo');
    expect(tab(root, '每日挑战').querySelector('.tab-dot')).not.toBeNull();
  });

  it('a hidden untouched daily game is replaced at midnight while level mode is shown', () => {
    mountAt(new Date(2026, 11, 2, 23, 59, 50));
    enterDaily();
    enterLevel();
    vi.advanceTimersByTime(11_000);
    enterDaily();
    expect(boardText(pane(root))).toEqual(DAY3);
    expect(card().dataset.date).toBe('2026-12-03');
  });

  it('re-checks the day when the page becomes visible again (timers may be late after sleep)', () => {
    mountAt(new Date(2026, 11, 2, 10, 0, 0));
    enterDaily();
    vi.setSystemTime(new Date(2026, 11, 3, 8, 0, 0));
    expect(boardText(pane(root))).toEqual(DAY2);
    document.dispatchEvent(new Event('visibilitychange'));
    expect(boardText(pane(root))).toEqual(DAY3);
    expect(card().dataset.date).toBe('2026-12-03');
  });

  it('re-checks the day when entering the daily tab', () => {
    mountAt(new Date(2026, 11, 2, 10, 0, 0));
    enterDaily();
    enterLevel();
    vi.setSystemTime(new Date(2026, 11, 3, 8, 0, 0));
    enterDaily();
    expect(boardText(pane(root))).toEqual(DAY3);
  });

  it('a bounce in progress at midnight is finished first, then the untouched game is replaced', () => {
    mountAt(new Date(2026, 11, 2, 23, 59, 59, 900));
    enterDaily();
    const p = pane(root);
    tapSwap(p, ...invalidSwap(readGrid(p))!);
    expect(p.querySelector('.board')!.getAttribute('aria-busy')).toBe('true');
    vi.advanceTimersByTime(150);
    expect(boardText(p)).toEqual(DAY2);
    vi.advanceTimersByTime(BOUNCE_MS);
    expect(p.querySelector('.board')!.getAttribute('aria-busy')).toBe('false');
    expect(boardText(p)).toEqual(DAY3);
    expect(out(p, '剩余步数')).toBe('22');
  });
});
