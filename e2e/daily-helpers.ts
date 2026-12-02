import { expect, type Locator, type Page } from '@playwright/test';
import { activate, board, dragSwap, pickSwap, readGrid, tapSwap } from './helpers';

/** Every daily spec runs in this time zone so "local date" is predictable (plan §6.3). */
export const TIME_ZONE = 'Asia/Shanghai';

/** A wall-clock time in Asia/Shanghai, e.g. local('2026-12-02T10:00'). */
export const local = (wall: string): Date => new Date(`${/T\d\d:\d\d$/.test(wall) ? `${wall}:00` : wall}+08:00`);

export type DailyStatName =
  | '本局得分'
  | '目标分数'
  | '剩余步数'
  | '今天最好成绩'
  | '今天是否完成'
  | '连续完成天数'
  | '最长连续完成天数';

export const tab = (page: Page, name: '闯关' | '每日挑战'): Locator => page.getByRole('tab', { name, exact: true });
export const dailyStat = (page: Page, name: DailyStatName): Locator => page.getByRole('status', { name, exact: true });
/** The visible end prompt (a hidden panel's prompt is not matched). */
export const shownDialog = (page: Page): Locator => page.getByRole('dialog');
export const statusCard = (page: Page): Locator => page.getByRole('region', { name: '今天的每日挑战' });

export async function readDailyNumber(page: Page, name: DailyStatName): Promise<number> {
  return Number(await dailyStat(page, name).textContent());
}

/** Fixes the page's clock at a local time (timers keep running), then opens the page. */
export async function openAt(page: Page, wall: string): Promise<void> {
  await page.clock.setFixedTime(local(wall));
  await page.goto('/');
  await expect(board(page).getByRole('button')).toHaveCount(64);
}

export async function openDaily(page: Page, touch: boolean): Promise<void> {
  await activate(page, tab(page, '每日挑战'), touch);
  await expect(tab(page, '每日挑战')).toHaveAttribute('aria-selected', 'true');
  await expect(dailyStat(page, '目标分数')).toBeVisible();
  await expect(board(page).getByRole('button')).toHaveCount(64);
}

/** Board text of the shown panel, one string per row, "颜色:种类" per tile. */
export async function boardSignature(page: Page): Promise<string[]> {
  const grid = await readGrid(page);
  return grid.map((row) => row.map((t) => `${t?.color ?? '-'}:${t?.kind ?? '-'}`).join(' '));
}

/** Waits until the board is still or an end prompt is shown. */
export async function waitStill(page: Page): Promise<void> {
  await expect
    .poll(async () => (await shownDialog(page).count()) > 0 || (await board(page).getAttribute('aria-busy')) === 'false', {
      timeout: 15_000,
    })
    .toBe(true);
}

/** Plays one swap with the strategy, alternating drag and tap like the level specs. */
export async function playDailySwap(page: Page, strategy: 'strong' | 'weak', touch: boolean, i = 0): Promise<void> {
  const move = pickSwap(await readGrid(page), strategy);
  expect(move, 'a valid swap exists').not.toBeNull();
  if (i % 2 === 0) await dragSwap(page, move![0], move![1], touch);
  else await tapSwap(page, move![0], move![1], touch);
  await waitStill(page);
}

/** Plays until the end prompt; returns its name ("今日挑战完成" / "未完成"). */
export async function playDailyToEnd(page: Page, strategy: 'strong' | 'weak', touch: boolean): Promise<string> {
  for (let i = 0; i < 30 && (await shownDialog(page).count()) === 0; i++) await playDailySwap(page, strategy, touch, i);
  await expect(shownDialog(page)).toHaveCount(1);
  return (await shownDialog(page).getAttribute('aria-label')) ?? '';
}

/** Plays until one game is completed, retrying via "再试一次" (plan §1.1: ≤ 4 attempts). */
export async function completeDaily(page: Page, touch: boolean, attempts = 4): Promise<void> {
  for (let i = 0; i < attempts; i++) {
    if ((await playDailyToEnd(page, 'strong', touch)) === '今日挑战完成') return;
    await activate(page, shownDialog(page).getByRole('button', { name: '再试一次' }), touch);
    await expect(shownDialog(page)).toHaveCount(0);
  }
  throw new Error(`daily challenge not completed in ${attempts} attempts`);
}

/** Saves a valid `swap-match.daily` value (format: plan §5.2) and reloads. */
export async function seedDaily(page: Page, value: unknown): Promise<void> {
  await page.evaluate((v) => localStorage.setItem('swap-match.daily', JSON.stringify(v)), value);
  await page.reload();
  await expect(board(page).getByRole('button')).toHaveCount(64);
}

/** Plays weak games until one ends unfinished ("未完成"); a lucky clear is replayed via "再玩一次". */
export async function failDaily(page: Page, touch: boolean, attempts = 4): Promise<void> {
  for (let i = 0; i < attempts; i++) {
    if ((await playDailyToEnd(page, 'weak', touch)) === '未完成') return;
    await activate(page, shownDialog(page).getByRole('button', { name: '再玩一次' }), touch);
    await expect(shownDialog(page)).toHaveCount(0);
  }
  throw new Error(`no unfinished daily game in ${attempts} attempts`);
}
