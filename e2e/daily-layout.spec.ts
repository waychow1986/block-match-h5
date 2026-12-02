import { expect, test, type Page } from '@playwright/test';
import { activate, board } from './helpers';
import { TIME_ZONE, openAt, openDaily, playDailyToEnd, seedDaily, shownDialog, statusCard, tab } from './daily-helpers';

test.use({ timezoneId: TIME_ZONE });

const SIZES = {
  desktop: [
    { width: 1280, height: 800 },
    { width: 1024, height: 768 },
    { width: 800, height: 600 },
  ],
  mobile: [
    { width: 390, height: 844 },
    { width: 360, height: 640 },
  ],
} as const;

interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}
const inside = (b: Box, w: number, h: number): boolean => b.x >= -0.5 && b.y >= -0.5 && b.x + b.width <= w + 0.5 && b.y + b.height <= h + 0.5;
const overlap = (a: Box, b: Box): boolean =>
  a.x < b.x + b.width - 0.5 && b.x < a.x + a.width - 0.5 && a.y < b.y + b.height - 0.5 && b.y < a.y + a.height - 0.5;

/** No horizontal scroll; title, tabs, [status card], HUD and the whole board in the first screen. */
async function expectFirstScreen(page: Page, size: { width: number; height: number }, daily: boolean): Promise<void> {
  await page.evaluate(() => window.scrollTo(200, 0));
  const scroll = await page.evaluate(() => ({
    sw: document.documentElement.scrollWidth,
    cw: document.documentElement.clientWidth,
    x: window.scrollX,
  }));
  expect(scroll.sw, `${size.width}x${size.height}`).toBeLessThanOrEqual(scroll.cw);
  expect(scroll.x).toBe(0);
  await page.evaluate(() => window.scrollTo(0, 0));
  const parts = [page.getByRole('heading', { level: 1 }), page.getByRole('tablist', { name: '游戏模式' }), board(page)];
  parts.push(page.getByRole('status', { name: '剩余步数', exact: true }), page.getByRole('button', { name: '静音' }));
  if (daily) parts.push(statusCard(page));
  for (const p of parts) {
    const b = await p.boundingBox();
    expect(b, `${size.width}x${size.height}`).not.toBeNull();
    expect(inside(b!, size.width, size.height), `${size.width}x${size.height} ${JSON.stringify(b)}`).toBe(true);
  }
  if (!daily) return;
  const items = await statusCard(page)
    .locator(':scope > *')
    .evaluateAll((els) =>
      els
        .filter((e) => (e as HTMLElement).offsetParent !== null)
        .map((e) => {
          const r = e.getBoundingClientRect();
          return { x: r.x, y: r.y, width: r.width, height: r.height };
        }),
    );
  expect(items.length).toBe(4);
  for (let i = 0; i < items.length; i++)
    for (let j = i + 1; j < items.length; j++) expect(overlap(items[i]!, items[j]!), `card items ${i} and ${j} overlap`).toBe(false);
}

test('AC-11: the daily challenge (with and without its end prompt) and level mode fit every window with no horizontal scroll', async ({ page }, info) => {
  const touch = info.project.name === 'mobile';
  const sizes = SIZES[info.project.name as keyof typeof SIZES];
  await page.setViewportSize(sizes[0]);
  await openAt(page, '2026-12-02T10:00');
  // The fullest status card: today done with a streak.
  await seedDaily(page, {
    v: 1,
    days: { '2026-12-02': { best: 31250, done: true } },
    streak: { last: '2026-12-02', current: 128, longest: 365 },
  });
  await openDaily(page, touch);
  for (const size of sizes) {
    await page.setViewportSize(size);
    await expectFirstScreen(page, size, true);
  }

  await playDailyToEnd(page, 'weak', touch);
  for (const size of sizes) {
    await page.setViewportSize(size);
    await expectFirstScreen(page, size, true);
    const prompt = await shownDialog(page).locator('.overlay-card').boundingBox();
    expect(inside(prompt!, size.width, size.height)).toBe(true);
    for (const name of [/再试一次|再玩一次/, /回到闯关/]) await expect(shownDialog(page).getByRole('button', { name })).toBeInViewport({ ratio: 1 });
  }

  await activate(page, tab(page, '闯关'), touch);
  for (const size of sizes) {
    await page.setViewportSize(size);
    await expectFirstScreen(page, size, false);
  }
});
