import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mountGame, type GameHandle } from '../../src/app';
import { gridText } from '../../src/game/board';
import { createDailyGame } from '../../src/game/daily';
import { mulberry32 } from '../../src/game/rng';
import { DAILY_KEY } from '../../src/storage/dailyRecord';
import { HIGH_SCORE_KEY, LEVEL_KEY, type StorageLike } from '../../src/storage/highScore';
import { HINT_DELAY_MS, SWAP_MS } from '../../src/ui/timing';
import { firstMove, tapSwap } from './helpers';
import { boardText, buttonIn, completeDaily, dialogIn, out, pane, pickMove, playToEnd, readGrid, settle, tab } from './dailyHelpers';

let root: HTMLElement;
let game: GameHandle;
const TODAY = gridText(createDailyGame('2026-12-02').grid);

function mount(storage?: StorageLike | null, seed = 42): void {
  root = document.createElement('div');
  document.body.append(root);
  game = mountGame(root, storage === undefined ? { rng: mulberry32(seed) } : { rng: mulberry32(seed), storage });
}
const card = (): HTMLElement => root.querySelector<HTMLElement>('section.daily-card')!;
const enterDaily = (): void => tab(root, '每日挑战').click();
const enterLevel = (): void => tab(root, '闯关').click();
const intro = (id: string): HTMLElement => root.querySelector<HTMLElement>(`section[aria-labelledby="${id}"]`)!;
const saved = (): { days: Record<string, { best: number; done: boolean }>; streak: object } =>
  JSON.parse(localStorage.getItem(DAILY_KEY)!);

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 11, 2, 10, 0, 0));
  localStorage.clear();
});
afterEach(() => {
  game.destroy();
  root.remove();
  vi.useRealTimers();
});

describe('mode tabs (FR-001, FR-002, FR-005, FR-023, FR-026)', () => {
  beforeEach(() => mount());

  it('opens in level mode with two tabs under the title and no daily panel yet', () => {
    const tabs = [...root.querySelectorAll('[role="tablist"][aria-label="游戏模式"] [role="tab"]')];
    expect(tabs.map((t) => t.textContent!.replace(/✓/, ''))).toEqual(['闯关', '每日挑战']);
    expect(tab(root, '闯关').getAttribute('aria-selected')).toBe('true');
    expect(tab(root, '每日挑战').getAttribute('aria-selected')).toBe('false');
    expect(root.querySelector('main.game')!.getAttribute('data-mode')).toBe('level');
    expect(root.querySelectorAll('.mode-pane')).toHaveLength(1);
    expect(out(pane(root), '当前关卡')).toBe('1');
    expect(intro('intro-title').hidden).toBe(false);
    expect(intro('daily-intro-title').hidden).toBe(true);
    const h1 = root.querySelector('h1')!;
    expect(h1.compareDocumentPosition(tab(root, '闯关')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('shows the red dot on the daily tab while today is not done', () => {
    const t = tab(root, '每日挑战');
    expect(t.dataset.dailyStatus).toBe('todo');
    expect(t.getAttribute('aria-description')).toBe('今天未完成');
    expect(t.querySelector('.tab-mark')!.getAttribute('aria-hidden')).toBe('true');
    expect(t.querySelector('.tab-dot')).not.toBeNull();
  });

  it('enters the daily challenge: status card, 3-item HUD, today\'s board, daily how-to-play (AC-12)', () => {
    enterDaily();
    expect(root.querySelector('main.game')!.getAttribute('data-mode')).toBe('daily');
    expect(tab(root, '每日挑战').getAttribute('aria-selected')).toBe('true');
    expect(tab(root, '闯关').getAttribute('aria-selected')).toBe('false');
    const p = pane(root);
    expect(p.id).toBe('pane-daily');
    expect(p.getAttribute('aria-labelledby')).toBe('tab-daily');
    const hud = [...p.querySelectorAll('header.hud output')].map((o) => o.getAttribute('aria-label'));
    expect(hud).toEqual(['本局得分', '目标分数', '剩余步数']);
    expect(out(p, '本局得分')).toBe('0');
    expect(out(p, '目标分数')).toBe('2500');
    expect(out(p, '剩余步数')).toBe('22');
    expect(p.querySelector('button[aria-label="静音"]')).not.toBeNull();
    expect(card().getAttribute('aria-label')).toBe('今天的每日挑战');
    expect(card().dataset.date).toBe('2026-12-02');
    expect(card().querySelector('.daily-date')!.textContent).toBe('12月2日 每日挑战');
    expect(out(card(), '今天最好成绩')).toBe('0');
    expect(out(card(), '今天是否完成')).toBe('今天未完成');
    expect(card().querySelector<HTMLElement>('.daily-streak')!.hidden).toBe(true);
    expect(boardText(p)).toEqual(TODAY);
    expect(new Set(readGrid(p).flat().map((t) => t.color))).toEqual(new Set([0, 1, 2, 3, 4]));
    expect(intro('intro-title').hidden).toBe(true);
    const di = intro('daily-intro-title');
    expect(di.hidden).toBe(false);
    expect(root.ownerDocument.getElementById('daily-intro-title')!.textContent).toBe('每日挑战怎么玩');
    expect(di.querySelectorAll('li')).toHaveLength(4);
    expect(root.querySelector<HTMLElement>('#pane-level')!.hidden).toBe(true);
  });

  it('switching tabs keeps focus on the clicked tab', () => {
    tab(root, '每日挑战').focus();
    enterDaily();
    expect(root.ownerDocument.activeElement).toBe(tab(root, '每日挑战'));
  });
});

describe('daily records while playing (AC-5, AC-6, AC-7, AC-14, FR-016–FR-020, FR-024)', () => {
  beforeEach(() => mount());

  it('updates today\'s best score right after a valid swap, before the animation ends', () => {
    enterDaily();
    const p = pane(root);
    tapSwap(p, ...pickMove(readGrid(p), 'strong'));
    vi.advanceTimersByTime(1);
    const best = Number(out(card(), '今天最好成绩'));
    expect(best).toBeGreaterThan(0);
    expect(out(p, '剩余步数')).toBe('21');
    expect(saved().days['2026-12-02']).toEqual({ best, done: false });
    settle();
    expect(out(p, '本局得分')).toBe(String(best));
  });

  it('completing shows the prompt, marks today done with streak 1, and "再玩一次" restarts on the same board', () => {
    enterDaily();
    completeDaily(root);
    const p = pane(root);
    const d = dialogIn(p)!;
    expect(d.dataset.kind).toBe('dailyCleared');
    expect(d.querySelector('.overlay-title')!.textContent).toBe('今日挑战完成');
    const score = Number(out(p, '本局得分'));
    expect(score).toBeGreaterThanOrEqual(2500);
    const subs = [...d.querySelectorAll('.overlay-sub')].map((e) => e.textContent);
    expect(subs[0]).toBe('12月2日 每日挑战');
    expect(subs[1]).toBe(`今天最好成绩 ${out(card(), '今天最好成绩')}`);
    expect(d.querySelector('.overlay-score')!.textContent).toMatch(new RegExp(`^本次得分 ${score}`));
    expect(d.querySelector('.overlay-streak')!.textContent).toBe('连续完成 1 天 · 最长 1 天');
    const again = buttonIn(d, '再玩一次');
    expect(root.ownerDocument.activeElement).toBe(again);
    expect(buttonIn(d, '回到闯关').classList.contains('secondary')).toBe(true);
    expect(out(card(), '今天是否完成')).toBe('✓ 今天已完成');
    expect(out(card(), '今天是否完成')).not.toBe(null);
    expect(card().querySelector('.badge-done')).not.toBeNull();
    expect(card().querySelector<HTMLElement>('.daily-streak')!.hidden).toBe(false);
    expect(out(card(), '连续完成天数')).toBe('1');
    expect(out(card(), '最长连续完成天数')).toBe('1');
    expect(tab(root, '每日挑战').dataset.dailyStatus).toBe('done');
    expect(tab(root, '每日挑战').querySelector('.tab-check')!.textContent).toBe('✓');
    expect(saved().days['2026-12-02']!.done).toBe(true);

    again.click();
    expect(dialogIn(p)).toBeNull();
    expect(boardText(p)).toEqual(TODAY);
    expect(out(p, '本局得分')).toBe('0');
    expect(out(p, '剩余步数')).toBe('22');
    expect(out(p, '目标分数')).toBe('2500');
    expect(out(card(), '今天是否完成')).toBe('✓ 今天已完成');
  });

  it('a failed game shows "未完成" with score / target; the first game of a day is a new record', () => {
    enterDaily();
    expect(playToEnd(root, 'weak')).toBe('未完成');
    const p = pane(root);
    const d = dialogIn(p)!;
    const score = out(p, '本局得分');
    expect(d.dataset.kind).toBe('dailyFailed');
    expect(d.querySelector('.overlay-score')!.firstChild!.textContent).toBe(`本次得分 ${score} / 目标 2500`);
    expect(d.querySelector('.new-best')!.textContent).toBe('新纪录');
    expect([...d.querySelectorAll('.overlay-sub')].map((e) => e.textContent)).toEqual(['12月2日 每日挑战', `今天最好成绩 ${score}`]);
    expect(d.querySelector('.overlay-streak')).toBeNull();
    expect(root.ownerDocument.activeElement).toBe(buttonIn(d, '再试一次'));
    expect(out(card(), '今天是否完成')).toBe('今天未完成');
  });

  it('can be retried at least 3 times, always from the same board, 22 moves and target 2500 (AC-4)', () => {
    enterDaily();
    for (let i = 0; i < 3; i++) {
      const p = pane(root);
      expect(boardText(p)).toEqual(TODAY);
      expect([out(p, '本局得分'), out(p, '剩余步数'), out(p, '目标分数')]).toEqual(['0', '22', '2500']);
      expect(playToEnd(root, 'weak')).toBe('未完成');
      buttonIn(p, '再试一次').click();
    }
    expect(boardText(pane(root))).toEqual(TODAY);
  });

  it('a lower later game keeps the best and done; the failed prompt says today is done and shows the streak', () => {
    enterDaily();
    completeDaily(root);
    const best = out(card(), '今天最好成绩');
    buttonIn(pane(root), '再玩一次').click();
    expect(playToEnd(root, 'weak')).toBe('未完成');
    const d = dialogIn(pane(root))!;
    expect(d.querySelector('.new-best')).toBeNull();
    expect([...d.querySelectorAll('.overlay-sub')][1]!.textContent).toBe(`今天最好成绩 ${best}　·　今天已完成`);
    expect(d.querySelector('.overlay-streak')!.textContent).toBe('连续完成 1 天 · 最长 1 天');
    expect(out(card(), '今天最好成绩')).toBe(best);
    expect(out(card(), '今天是否完成')).toBe('✓ 今天已完成');
  });

  it('continues yesterday\'s streak and keeps the longest (AC-7, AC-14)', () => {
    game.destroy();
    root.remove();
    localStorage.setItem(
      DAILY_KEY,
      JSON.stringify({ v: 1, days: { '2026-12-01': { best: 2600, done: true } }, streak: { last: '2026-12-01', current: 3, longest: 5 } }),
    );
    mount();
    expect(tab(root, '每日挑战').dataset.dailyStatus).toBe('todo');
    enterDaily();
    completeDaily(root);
    expect(out(card(), '连续完成天数')).toBe('4');
    expect(out(card(), '最长连续完成天数')).toBe('5');
    expect(dialogIn(pane(root))!.querySelector('.overlay-streak')!.textContent).toBe('连续完成 4 天 · 最长 5 天');
  });

  it('keeps records across a reload, and the daily game restarts from today\'s board', () => {
    enterDaily();
    completeDaily(root);
    const best = out(card(), '今天最好成绩');
    game.destroy();
    root.remove();
    mount(undefined, 99);
    expect(root.querySelector('main.game')!.getAttribute('data-mode')).toBe('level');
    expect(tab(root, '每日挑战').dataset.dailyStatus).toBe('done');
    enterDaily();
    expect(boardText(pane(root))).toEqual(TODAY);
    expect(out(pane(root), '剩余步数')).toBe('22');
    expect(out(card(), '今天最好成绩')).toBe(best);
    expect(out(card(), '今天是否完成')).toBe('✓ 今天已完成');
    expect(out(card(), '连续完成天数')).toBe('1');
  });
});

describe('each mode keeps its own game (AC-13, FR-003, A-3)', () => {
  beforeEach(() => mount());

  it('switching both ways keeps level, score, moves and board of each game', () => {
    tapSwap(pane(root), ...firstMove(game.state.grid));
    settle();
    const lv = pane(root);
    const levelBefore = [out(lv, '当前关卡'), out(lv, '本关得分'), out(lv, '剩余步数'), boardText(lv).join('/')];
    enterDaily();
    const dp = pane(root);
    tapSwap(dp, ...pickMove(readGrid(dp), 'weak'));
    settle();
    const dailyBefore = [out(dp, '本局得分'), out(dp, '剩余步数'), boardText(dp).join('/')];
    expect(dailyBefore[1]).toBe('21');
    enterLevel();
    expect(pane(root)).toBe(lv);
    expect([out(lv, '当前关卡'), out(lv, '本关得分'), out(lv, '剩余步数'), boardText(lv).join('/')]).toEqual(levelBefore);
    enterDaily();
    expect([out(dp, '本局得分'), out(dp, '剩余步数'), boardText(dp).join('/')]).toEqual(dailyBefore);
  });

  it('a swap in progress while switching away is settled when switching back', () => {
    enterDaily();
    const dp = pane(root);
    tapSwap(dp, ...pickMove(readGrid(dp), 'strong'));
    vi.advanceTimersByTime(SWAP_MS / 2);
    enterLevel();
    settle();
    enterDaily();
    expect(dp.querySelector('.board')!.getAttribute('aria-busy')).toBe('false');
    expect(out(dp, '剩余步数')).toBe('21');
    expect(out(dp, '本局得分')).toBe(out(card(), '今天最好成绩'));
  });

  it('an end prompt left by switching away is still shown when switching back', () => {
    enterDaily();
    playToEnd(root, 'weak');
    enterLevel();
    expect(dialogIn(pane(root))).toBeNull();
    enterDaily();
    expect(dialogIn(pane(root))!.getAttribute('aria-label')).toBe('未完成');
  });

  it('"回到闯关" returns to the kept level game; the daily tab then has a fresh game', () => {
    tapSwap(pane(root), ...firstMove(game.state.grid));
    settle();
    const lv = pane(root);
    const levelBefore = [out(lv, '本关得分'), out(lv, '剩余步数'), boardText(lv).join('/')];
    enterDaily();
    playToEnd(root, 'weak');
    buttonIn(pane(root), '回到闯关').click();
    expect(root.querySelector('main.game')!.getAttribute('data-mode')).toBe('level');
    expect(pane(root)).toBe(lv);
    expect([out(lv, '本关得分'), out(lv, '剩余步数'), boardText(lv).join('/')]).toEqual(levelBefore);
    enterDaily();
    expect(dialogIn(pane(root))).toBeNull();
    expect(boardText(pane(root))).toEqual(TODAY);
    expect(out(pane(root), '剩余步数')).toBe('22');
  });

  it('mute is shared between the modes (A-4)', () => {
    pane(root).querySelector<HTMLButtonElement>('button[aria-label="静音"]')!.click();
    enterDaily();
    expect(pane(root).querySelector('button[aria-label="静音"]')!.getAttribute('aria-pressed')).toBe('true');
    pane(root).querySelector<HTMLButtonElement>('button[aria-label="静音"]')!.click();
    enterLevel();
    expect(pane(root).querySelector('button[aria-label="静音"]')!.getAttribute('aria-pressed')).toBe('false');
  });

  it('only the shown panel gets the idle hint', () => {
    enterDaily();
    vi.advanceTimersByTime(HINT_DELAY_MS + 10);
    expect(root.querySelectorAll('#pane-daily [data-state="hint"]')).toHaveLength(2);
    expect(root.querySelectorAll('#pane-level [data-state="hint"]')).toHaveLength(0);
    enterLevel();
    expect(root.querySelectorAll('#pane-daily [data-state="hint"]')).toHaveLength(0);
    vi.advanceTimersByTime(HINT_DELAY_MS + 10);
    expect(root.querySelectorAll('#pane-level [data-state="hint"]')).toHaveLength(2);
  });
});

describe('level mode is not affected (AC-10, FR-029)', () => {
  it('a daily clear above the level high score changes neither the high score nor the reached level', () => {
    localStorage.setItem(HIGH_SCORE_KEY, '100');
    localStorage.setItem(LEVEL_KEY, '3');
    mount();
    expect(out(pane(root), '当前关卡')).toBe('3');
    expect(out(pane(root), '本关目标分数')).toBe('2000');
    expect(out(pane(root), '剩余步数')).toBe('26');
    enterDaily();
    completeDaily(root);
    expect(Number(out(pane(root), '本局得分'))).toBeGreaterThan(100);
    buttonIn(pane(root), '回到闯关').click();
    expect(out(pane(root), '历史最高分')).toBe('100');
    expect(out(pane(root), '当前关卡')).toBe('3');
    expect(localStorage.getItem(HIGH_SCORE_KEY)).toBe('100');
    expect(localStorage.getItem(LEVEL_KEY)).toBe('3');
    expect(game.state.level).toBe(3);
  });
});

describe('storage unavailable (FR-031)', () => {
  it('plays and shows records in memory when there is no storage', () => {
    mount(null);
    enterDaily();
    completeDaily(root);
    expect(out(card(), '今天是否完成')).toBe('✓ 今天已完成');
    expect(Number(out(card(), '今天最好成绩'))).toBeGreaterThanOrEqual(2500);
    expect(localStorage.getItem(DAILY_KEY)).toBeNull();
  });
});
