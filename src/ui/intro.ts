/** Game name, shown as the page's level-1 heading and in `<title>` (TD-015, A-22). */
export const GAME_NAME = '方块换换';

export function createTitle(doc: Document): HTMLHeadingElement {
  const h1 = doc.createElement('h1');
  h1.className = 'game-title';
  h1.textContent = GAME_NAME;
  return h1;
}

const RULES = [
  '交换相邻的两个方块（拖动、滑动，或先后点选），让 3 个及以上同色方块连成一线即可消除；不能连成一线的交换会弹回，不扣步数。',
  '一次连成 4 个会生成带条纹的消除方块，消除时清空整行或整列；连成 5 个会生成带星的彩色消除方块，与相邻方块交换可消除棋盘上所有该颜色的方块。',
  '在步数用完前让本关得分达到本关目标分数即可过关；连锁消除得分更高。',
  '顶部的“静音”按钮可随时关闭或恢复音效。手机处于静音模式等系统原因时听不到声音。',
];

/** Always-visible "怎么玩" section below the board (TD-015, AC-16, A-23). */
export function createIntro(doc: Document): HTMLElement {
  const section = doc.createElement('section');
  section.className = 'intro';
  section.setAttribute('aria-labelledby', 'intro-title');
  const h2 = doc.createElement('h2');
  h2.id = 'intro-title';
  h2.textContent = '怎么玩';
  const list = doc.createElement('ul');
  for (const text of RULES) {
    const li = doc.createElement('li');
    li.textContent = text;
    list.append(li);
  }
  section.append(h2, list);
  return section;
}

const DAILY_RULES = [
  '每天一关：同一天所有玩家的初始棋盘、步数（22 步）和目标分数（2500 分）都一样，过了本地时间 0 点换成新的一关。',
  '在步数用完前让本局得分达到目标分数即为今天完成；当天可以反复挑战，次数不限，每次都从今天相同的棋盘开始。',
  '状态卡显示今天的最好成绩和是否完成；今天完成后显示连续完成天数和最长连续完成天数，中断一天就从 1 重新算。',
  '成绩只记在这个浏览器里，不会上传；每日挑战的得分不计入闯关的历史最高分。玩法与闯关相同（交换、特殊方块、连锁、静音）。',
];

/** "每日挑战怎么玩", shown below the board in daily mode instead of "怎么玩" (FR-026, LF-010). */
export function createDailyIntro(doc: Document): HTMLElement {
  const section = doc.createElement('section');
  section.className = 'intro intro-daily';
  section.setAttribute('aria-labelledby', 'daily-intro-title');
  const h2 = doc.createElement('h2');
  h2.id = 'daily-intro-title';
  h2.textContent = '每日挑战怎么玩';
  const list = doc.createElement('ul');
  for (const text of DAILY_RULES) {
    const li = doc.createElement('li');
    li.textContent = text;
    list.append(li);
  }
  section.append(h2, list);
  return section;
}
