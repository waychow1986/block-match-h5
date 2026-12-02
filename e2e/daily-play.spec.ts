import { expect, test, type Page } from '@playwright/test';
import { activate, board, playOneSwap, readGrid, readNumber, stat, type StatName } from './helpers';
import {
  TIME_ZONE,
  boardSignature,
  completeDaily,
  dailyStat,
  failDaily,
  openAt,
  openDaily,
  playDailySwap,
  playDailyToEnd,
  readDailyNumber,
  shownDialog,
  statusCard,
  tab,
} from './daily-helpers';

test.use({ timezoneId: TIME_ZONE });
const isTouch = (name: string): boolean => name === 'mobile';
const LEVEL_STATS: StatName[] = ['当前关卡', '本关得分', '本关目标分数', '剩余步数', '历史最高分'];

async function dailyStart(page: Page): Promise<[number, number, number]> {
  return [await readDailyNumber(page, '本局得分'), await readDailyNumber(page, '剩余步数'), await readDailyNumber(page, '目标分数')];
}

test('AC-1 AC-12: enter the daily challenge, play it to its end prompt and return to level mode (mouse only / touch only)', async ({ page }, info) => {
  const touch = isTouch(info.project.name);
  await openAt(page, '2026-12-02T10:00');
  await expect(tab(page, '闯关')).toHaveAttribute('aria-selected', 'true');
  await expect(stat(page, '当前关卡')).toBeVisible();
  await openDaily(page, touch);
  await expect(statusCard(page)).toBeVisible();
  expect(await dailyStart(page)).toEqual([0, 22, 2500]);
  await expect(page.getByRole('status', { name: '当前关卡', exact: true })).toHaveCount(0);
  await expect(page.getByRole('status', { name: '历史最高分', exact: true })).toHaveCount(0);
  const colors = new Set((await readGrid(page)).flat().map((t) => t?.color));
  expect(colors.size).toBe(5);

  const name = await playDailyToEnd(page, 'strong', touch);
  expect(['今日挑战完成', '未完成']).toContain(name);
  await expect(shownDialog(page).getByRole('button', { name: name === '未完成' ? '再试一次' : '再玩一次' })).toBeVisible();
  await activate(page, shownDialog(page).getByRole('button', { name: '回到闯关' }), touch);
  await expect(tab(page, '闯关')).toHaveAttribute('aria-selected', 'true');
  for (const s of LEVEL_STATS) await expect(stat(page, s)).toBeVisible();
  expect(await readNumber(page, '当前关卡')).toBe(1);
  await expect(board(page).getByRole('button')).toHaveCount(64);
});

test('AC-4: retrying after a failed game, replaying after a clear and reopening after a reload all start from the same board, 22 moves and 2500', async ({ page }, info) => {
  const touch = isTouch(info.project.name);
  await openAt(page, '2026-12-02T10:00');
  await openDaily(page, touch);
  const first = await boardSignature(page);
  expect(await dailyStart(page)).toEqual([0, 22, 2500]);

  await failDaily(page, touch);
  await activate(page, shownDialog(page).getByRole('button', { name: '再试一次' }), touch);
  await expect(shownDialog(page)).toHaveCount(0);
  expect(await boardSignature(page)).toEqual(first);
  expect(await dailyStart(page)).toEqual([0, 22, 2500]);

  await completeDaily(page, touch);
  await activate(page, shownDialog(page).getByRole('button', { name: '再玩一次' }), touch);
  await expect(shownDialog(page)).toHaveCount(0);
  expect(await boardSignature(page)).toEqual(first);
  expect(await dailyStart(page)).toEqual([0, 22, 2500]);

  await page.reload();
  await expect(tab(page, '闯关')).toHaveAttribute('aria-selected', 'true');
  await openDaily(page, touch);
  expect(await boardSignature(page)).toEqual(first);
  expect(await dailyStart(page)).toEqual([0, 22, 2500]);
  await expect(dailyStat(page, '今天是否完成')).toHaveText('✓ 今天已完成');
});

test('AC-13: switching modes both ways keeps each game in progress', async ({ page }, info) => {
  const touch = isTouch(info.project.name);
  await openAt(page, '2026-12-02T10:00');
  await playOneSwap(page, touch);
  await playOneSwap(page, touch);
  const levelStats = await Promise.all(LEVEL_STATS.map((s) => readNumber(page, s)));
  const levelBoard = await boardSignature(page);

  await openDaily(page, touch);
  await playDailySwap(page, 'weak', touch, 0);
  await playDailySwap(page, 'weak', touch, 1);
  const dailyStats = [await readDailyNumber(page, '本局得分'), await readDailyNumber(page, '剩余步数')];
  expect(dailyStats[1]).toBe(20);
  const dailyBoard = await boardSignature(page);

  await activate(page, tab(page, '闯关'), touch);
  await expect(tab(page, '闯关')).toHaveAttribute('aria-selected', 'true');
  expect(await Promise.all(LEVEL_STATS.map((s) => readNumber(page, s)))).toEqual(levelStats);
  expect(await boardSignature(page)).toEqual(levelBoard);

  await activate(page, tab(page, '每日挑战'), touch);
  await expect(tab(page, '每日挑战')).toHaveAttribute('aria-selected', 'true');
  expect([await readDailyNumber(page, '本局得分'), await readDailyNumber(page, '剩余步数')]).toEqual(dailyStats);
  expect(await boardSignature(page)).toEqual(dailyBoard);
});
