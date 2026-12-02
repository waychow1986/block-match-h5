import { expect, test, type Page, type Request } from '@playwright/test';
import { activate, board, readNumber, stat } from './helpers';
import {
  TIME_ZONE,
  completeDaily,
  dailyStat,
  failDaily,
  local,
  openAt,
  openDaily,
  playDailyToEnd,
  readDailyNumber,
  seedDaily,
  shownDialog,
  tab,
} from './daily-helpers';

test.use({ timezoneId: TIME_ZONE });
const isTouch = (name: string): boolean => name === 'mobile';

async function again(page: Page, touch: boolean): Promise<void> {
  const name = (await shownDialog(page).getAttribute('aria-label')) === '未完成' ? '再试一次' : '再玩一次';
  await activate(page, shownDialog(page).getByRole('button', { name }), touch);
  await expect(shownDialog(page)).toHaveCount(0);
}

async function expectStreak(page: Page, current: number, longest: number): Promise<void> {
  await expect(dailyStat(page, '连续完成天数')).toHaveText(String(current));
  await expect(dailyStat(page, '最长连续完成天数')).toHaveText(String(longest));
}

test('AC-5 AC-6: today\'s best is the highest score of the day and done stays once reached; both survive reload and reopening', async ({ page, context }, info) => {
  const touch = isTouch(info.project.name);
  await openAt(page, '2026-12-02T10:00');
  await openDaily(page, touch);
  await expect(dailyStat(page, '今天最好成绩')).toHaveText('0');
  await expect(dailyStat(page, '今天是否完成')).toHaveText('今天未完成');
  await expect(dailyStat(page, '连续完成天数')).toBeHidden();

  await failDaily(page, touch);
  let best = await readDailyNumber(page, '本局得分');
  await expect(dailyStat(page, '今天最好成绩')).toHaveText(String(best));
  await expect(dailyStat(page, '今天是否完成')).toHaveText('今天未完成');
  await again(page, touch);

  await completeDaily(page, touch);
  best = Math.max(best, await readDailyNumber(page, '本局得分'));
  await expect(dailyStat(page, '今天最好成绩')).toHaveText(String(best));
  await expect(dailyStat(page, '今天是否完成')).toHaveText('✓ 今天已完成');
  await again(page, touch);

  await failDaily(page, touch);
  const lower = await readDailyNumber(page, '本局得分');
  best = Math.max(best, lower);
  await expect(dailyStat(page, '今天最好成绩')).toHaveText(String(best));
  await expect(dailyStat(page, '今天是否完成')).toHaveText('✓ 今天已完成');
  await expect(shownDialog(page)).toContainText('今天已完成');

  await page.reload();
  await openDaily(page, touch);
  await expect(dailyStat(page, '今天最好成绩')).toHaveText(String(best));
  await expect(dailyStat(page, '今天是否完成')).toHaveText('✓ 今天已完成');

  await page.close();
  const reopened = await context.newPage();
  await reopened.goto('/');
  await expect(board(reopened).getByRole('button')).toHaveCount(64);
  await openDaily(reopened, touch);
  await expect(dailyStat(reopened, '今天最好成绩')).toHaveText(String(best));
  await expect(dailyStat(reopened, '今天是否完成')).toHaveText('✓ 今天已完成');
});

test('AC-7: completing on consecutive days counts up, a second clear the same day counts once', async ({ page }, info) => {
  const touch = isTouch(info.project.name);
  await openAt(page, '2026-12-02T10:00');
  await openDaily(page, touch);
  await completeDaily(page, touch);
  await expectStreak(page, 1, 1);
  await expect(shownDialog(page)).toContainText('连续完成 1 天 · 最长 1 天');

  await page.clock.setFixedTime(local('2026-12-03T10:00'));
  await page.reload();
  await openDaily(page, touch);
  await expect(dailyStat(page, '今天是否完成')).toHaveText('今天未完成');
  await expect(dailyStat(page, '连续完成天数')).toBeHidden();
  await completeDaily(page, touch);
  await expectStreak(page, 2, 2);
  await again(page, touch);
  await completeDaily(page, touch);
  await expectStreak(page, 2, 2);
});

test('AC-7 AC-14: a missed day restarts at 1 and keeps the longest; passing the longest raises it; both survive a reload', async ({ page }, info) => {
  const touch = isTouch(info.project.name);
  await openAt(page, '2026-12-02T10:00');
  await seedDaily(page, {
    v: 1,
    days: { '2026-11-30': { best: 2600, done: true } },
    streak: { last: '2026-11-30', current: 5, longest: 5 },
  });
  await openDaily(page, touch);
  await completeDaily(page, touch);
  await expectStreak(page, 1, 5);
  await expect(shownDialog(page)).toContainText('连续完成 1 天 · 最长 5 天');

  await seedDaily(page, {
    v: 1,
    days: { '2026-12-01': { best: 2600, done: true } },
    streak: { last: '2026-12-01', current: 5, longest: 5 },
  });
  await openDaily(page, touch);
  await completeDaily(page, touch);
  await expectStreak(page, 6, 6);
  await page.reload();
  await openDaily(page, touch);
  await expectStreak(page, 6, 6);
});

test('AC-9: records stay in this browser only and nothing is sent while playing', async ({ page, browser }, info) => {
  const touch = isTouch(info.project.name);
  const requests: Request[] = [];
  const sockets: string[] = [];
  page.on('request', (r) => requests.push(r));
  page.on('websocket', (w) => sockets.push(w.url()));
  await openAt(page, '2026-12-02T10:00');
  await page.waitForLoadState('networkidle');
  const origin = new URL(page.url()).origin;
  for (const r of requests) {
    expect(new URL(r.url()).origin, r.url()).toBe(origin);
    expect(r.method(), r.url()).toBe('GET');
    expect(['document', 'script', 'stylesheet', 'image', 'font'], r.url()).toContain(r.resourceType());
  }
  requests.length = 0;

  await openDaily(page, touch);
  await completeDaily(page, touch);
  await again(page, touch);
  await playDailyToEnd(page, 'weak', touch);
  await expect(dailyStat(page, '今天是否完成')).toHaveText('✓ 今天已完成');
  expect(requests.map((r) => `${r.method()} ${r.resourceType()} ${r.url()}`)).toEqual([]);
  expect(sockets).toEqual([]);

  const other = await browser.newContext({ timezoneId: TIME_ZONE });
  const otherPage = await other.newPage();
  await otherPage.clock.setFixedTime(local('2026-12-02T10:00'));
  await otherPage.goto('/');
  await expect(board(otherPage).getByRole('button')).toHaveCount(64);
  await openDaily(otherPage, false);
  await expect(dailyStat(otherPage, '今天最好成绩')).toHaveText('0');
  await expect(dailyStat(otherPage, '今天是否完成')).toHaveText('今天未完成');
  await other.close();

  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await expect(tab(page, '每日挑战')).toHaveAccessibleDescription('今天未完成');
  await openDaily(page, touch);
  await expect(dailyStat(page, '今天最好成绩')).toHaveText('0');
  await expect(dailyStat(page, '今天是否完成')).toHaveText('今天未完成');
});

test('AC-10: a daily clear above the level high score leaves the level high score, level and level HUD unchanged', async ({ page }, info) => {
  const touch = isTouch(info.project.name);
  await openAt(page, '2026-12-02T10:00');
  await page.evaluate(() => {
    localStorage.setItem('swap-match.highScore', '100');
    localStorage.setItem('swap-match.level', '3');
  });
  await page.reload();
  await expect(board(page).getByRole('button')).toHaveCount(64);
  const levelHud = async (): Promise<number[]> =>
    Promise.all((['当前关卡', '本关得分', '本关目标分数', '剩余步数', '历史最高分'] as const).map((s) => readNumber(page, s)));
  expect(await levelHud()).toEqual([3, 0, 2000, 26, 100]);

  await openDaily(page, touch);
  await completeDaily(page, touch);
  expect(await readDailyNumber(page, '本局得分')).toBeGreaterThan(100);
  await activate(page, shownDialog(page).getByRole('button', { name: '回到闯关' }), touch);
  await expect(stat(page, '历史最高分')).toBeVisible();
  expect(await levelHud()).toEqual([3, 0, 2000, 26, 100]);

  await page.reload();
  await expect(board(page).getByRole('button')).toHaveCount(64);
  expect(await levelHud()).toEqual([3, 0, 2000, 26, 100]);
});
