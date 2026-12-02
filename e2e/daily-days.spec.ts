import { expect, test } from '@playwright/test';
import { board } from './helpers';
import {
  TIME_ZONE,
  boardSignature,
  dailyStat,
  local,
  openAt,
  openDaily,
  readDailyNumber,
  seedDaily,
  statusCard,
  tab,
} from './daily-helpers';

test.use({ timezoneId: TIME_ZONE });
const isTouch = (name: string): boolean => name === 'mobile';

test('AC-2: two browsers that share no storage, in different time zones, get the same board, moves and target on the same local date', async ({
  browser,
}) => {
  const zones = [
    { timezoneId: 'Asia/Shanghai', time: new Date('2026-12-02T10:00:00+08:00') },
    { timezoneId: 'America/New_York', time: new Date('2026-12-02T10:00:00-05:00') },
  ];
  const seen: { board: string[]; moves: number; target: number }[] = [];
  for (const z of zones) {
    const context = await browser.newContext({ timezoneId: z.timezoneId });
    const page = await context.newPage();
    await page.clock.setFixedTime(z.time);
    await page.goto('/');
    await expect(board(page).getByRole('button')).toHaveCount(64);
    await openDaily(page, false);
    await expect(statusCard(page)).toContainText('12月2日 每日挑战');
    seen.push({
      board: await boardSignature(page),
      moves: await readDailyNumber(page, '剩余步数'),
      target: await readDailyNumber(page, '目标分数'),
    });
    await context.close();
  }
  expect(seen[0]!.board).toHaveLength(8);
  expect(seen[1]).toEqual(seen[0]);
  expect(seen[0]!.moves).toBe(22);
  expect(seen[0]!.target).toBe(2500);
});

test('AC-3: the next local day has a different board', async ({ page }, info) => {
  const touch = isTouch(info.project.name);
  await openAt(page, '2026-12-03T10:00');
  await openDaily(page, touch);
  const day3 = await boardSignature(page);

  await page.clock.setFixedTime(local('2026-12-02T10:00'));
  await page.reload();
  await openDaily(page, touch);
  await expect(statusCard(page)).toContainText('12月2日 每日挑战');
  expect(await boardSignature(page)).not.toEqual(day3);
});

test('AC-3: with the page left open across 0:00, an untouched daily game becomes the new day\'s board', async ({ page }, info) => {
  const touch = isTouch(info.project.name);
  await page.clock.install({ time: local('2026-12-02T23:59:30') });
  await page.goto('/');
  await expect(board(page).getByRole('button')).toHaveCount(64);
  await openDaily(page, touch);
  await expect(statusCard(page)).toContainText('12月2日 每日挑战');
  const day2 = await boardSignature(page);
  await page.clock.fastForward('00:40');
  await expect(statusCard(page)).toContainText('12月3日 每日挑战');
  await expect.poll(() => boardSignature(page)).not.toEqual(day2);
  expect(await readDailyNumber(page, '剩余步数')).toBe(22);
  expect(await readDailyNumber(page, '本局得分')).toBe(0);
});

test('AC-8: after 0:00 today\'s best is 0, not done, and the tab shows not done again', async ({ page }, info) => {
  const touch = isTouch(info.project.name);
  await page.clock.install({ time: local('2026-12-02T23:59:00') });
  await page.goto('/');
  await expect(board(page).getByRole('button')).toHaveCount(64);
  await seedDaily(page, {
    v: 1,
    days: { '2026-12-02': { best: 2710, done: true } },
    streak: { last: '2026-12-02', current: 2, longest: 2 },
  });
  await expect(tab(page, '每日挑战')).toHaveAccessibleDescription('今天已完成');
  await openDaily(page, touch);
  await expect(dailyStat(page, '今天最好成绩')).toHaveText('2710');
  await expect(dailyStat(page, '今天是否完成')).toHaveText('✓ 今天已完成');
  await expect(dailyStat(page, '连续完成天数')).toHaveText('2');

  await page.clock.fastForward('01:30');
  await expect(statusCard(page)).toContainText('12月3日 每日挑战');
  await expect(dailyStat(page, '今天最好成绩')).toHaveText('0');
  await expect(dailyStat(page, '今天是否完成')).toHaveText('今天未完成');
  await expect(dailyStat(page, '连续完成天数')).toBeHidden();
  await expect(tab(page, '每日挑战')).toHaveAccessibleDescription('今天未完成');
});
