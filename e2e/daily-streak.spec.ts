import { expect, test, type Browser, type Page } from '@playwright/test';
import { activate } from './helpers';
import {
  TIME_ZONE,
  completeDaily,
  dailyStat,
  local,
  openAt,
  openDaily,
  playDailySwap,
  playDailyToEnd,
  seedDaily,
  shownDialog,
  statusCard,
} from './daily-helpers';

/**
 * DLV-20261204: two pages of one browser (one context, shared localStorage)
 * completing daily challenges around midnight. D-2 = 12-02, D-1 = 12-03,
 * D = 12-04, D+1 = 12-05 (plan §5).
 */
test.use({ timezoneId: TIME_ZONE });
const isTouch = (name: string): boolean => name === 'mobile';

/** Saved before this version (no `run`): completed through D-2, streak 10. */
const throughD2 = (longest: number): unknown => ({
  v: 1,
  days: { '2026-12-01': { best: 2600, done: true }, '2026-12-02': { best: 2700, done: true } },
  streak: { last: '2026-12-02', current: 10, longest },
});

async function expectStreak(page: Page, current: number, longest: number): Promise<void> {
  await expect(dailyStat(page, '连续完成天数')).toHaveText(String(current));
  await expect(dailyStat(page, '最长连续完成天数')).toHaveText(String(longest));
}

async function setTime(page: Page, wall: string): Promise<void> {
  await page.clock.setFixedTime(local(wall));
}

/**
 * Page A opens at 23:30 on D-1 with the seeded record, enters the daily
 * challenge and plays one swap (so the game stays D-1's after midnight);
 * then the clock passes midnight and page B opens on D.
 */
async function startAcrossMidnight(browser: Browser, longest: number, touch: boolean) {
  const context = await browser.newContext();
  const a = await context.newPage();
  await openAt(a, '2026-12-03T23:30');
  await seedDaily(a, throughD2(longest));
  await openDaily(a, touch);
  await expect(statusCard(a)).toContainText('12月3日 每日挑战');
  await playDailySwap(a, 'strong', touch);
  await setTime(a, '2026-12-04T00:10');
  const b = await context.newPage();
  await openAt(b, '2026-12-04T00:10');
  await openDaily(b, touch);
  await expect(statusCard(b)).toContainText('12月4日 每日挑战');
  return { context, a, b };
}

/**
 * Page A's D-1 game has a single chance (another game would be D's), about
 * 96 % to clear: an unfinished one restarts the whole scenario in a new
 * context, at most 3 times (plan §6.3).
 */
async function withPageA(browser: Browser, scenario: (attempt: number) => Promise<boolean>): Promise<void> {
  for (let attempt = 0; attempt < 3; attempt++) if (await scenario(attempt)) return;
  throw new Error("page A's game of 2026-12-03 was not completed in 3 scenarios");
}

test('AC-1 AC-2 AC-5 FR-012: two pages across midnight keep the streak', async ({ browser }, info) => {
  const touch = isTouch(info.project.name);
  await withPageA(browser, async () => {
    const { context, a, b } = await startAcrossMidnight(browser, 11, touch);
    try {
      await completeDaily(b, touch);
      await expect(shownDialog(b)).toContainText('连续完成 1 天 · 最长 11 天');

      if ((await playDailyToEnd(a, 'strong', touch)) !== '今日挑战完成') return false;
      await expect(shownDialog(a)).toContainText('12月3日 每日挑战');
      await expect(shownDialog(a)).toContainText('连续完成 12 天 · 最长 12 天');
      await expectStreak(a, 12, 12);

      // Page B shows the new value after its next recorded score (FR-008).
      await activate(b, shownDialog(b).getByRole('button', { name: '再玩一次' }), touch);
      await expect(shownDialog(b)).toHaveCount(0);
      await playDailySwap(b, 'strong', touch);
      await expectStreak(b, 12, 12);

      await b.reload();
      await openDaily(b, touch);
      await expect(statusCard(b)).toContainText('12月4日 每日挑战');
      await expectStreak(b, 12, 12);

      await setTime(b, '2026-12-05T10:00');
      await b.reload();
      await openDaily(b, touch);
      await expect(statusCard(b)).toContainText('12月5日 每日挑战');
      await completeDaily(b, touch);
      await expect(shownDialog(b)).toContainText('连续完成 13 天 · 最长 13 天');
      await expectStreak(b, 13, 13);
      return true;
    } finally {
      await context.close();
    }
  });
});

test('AC-3 AC-4 AC-5: completing the earlier day first on the other page ends at the same streak', async ({ browser }, info) => {
  const touch = isTouch(info.project.name);
  await withPageA(browser, async () => {
    const { context, a, b } = await startAcrossMidnight(browser, 15, touch);
    try {
      if ((await playDailyToEnd(a, 'strong', touch)) !== '今日挑战完成') return false;
      await expect(shownDialog(a)).toContainText('连续完成 11 天 · 最长 15 天');
      await expectStreak(a, 11, 15);

      await completeDaily(b, touch);
      await expect(shownDialog(b)).toContainText('连续完成 12 天 · 最长 15 天');
      await expectStreak(b, 12, 15);

      await a.reload();
      await openDaily(a, touch);
      await expect(statusCard(a)).toContainText('12月4日 每日挑战');
      await expectStreak(a, 12, 15);
      return true;
    } finally {
      await context.close();
    }
  });
});

test('AC-7: records saved before the update show the same streak and keep counting', async ({ page }, info) => {
  const touch = isTouch(info.project.name);
  await openAt(page, '2026-12-04T10:00');
  await seedDaily(page, {
    v: 1,
    days: { '2026-12-03': { best: 2600, done: true }, '2026-12-04': { best: 2650, done: true } },
    streak: { last: '2026-12-04', current: 10, longest: 15 },
  });
  await openDaily(page, touch);
  await expectStreak(page, 10, 15);
  await page.reload();
  await openDaily(page, touch);
  await expectStreak(page, 10, 15);
  await setTime(page, '2026-12-05T10:00');
  await page.reload();
  await openDaily(page, touch);
  await completeDaily(page, touch);
  await expectStreak(page, 11, 15);

  // A record already lowered by the bug keeps its value and counts on from it (FR-011).
  await setTime(page, '2026-12-04T10:00');
  await seedDaily(page, {
    v: 1,
    days: {
      '2026-12-02': { best: 2600, done: true },
      '2026-12-03': { best: 2600, done: true },
      '2026-12-04': { best: 2600, done: true },
    },
    streak: { last: '2026-12-03', current: 1, longest: 10 },
  });
  await openDaily(page, touch);
  await expectStreak(page, 1, 10);
  await setTime(page, '2026-12-05T10:00');
  await page.reload();
  await openDaily(page, touch);
  await completeDaily(page, touch);
  await expectStreak(page, 2, 10);
});
