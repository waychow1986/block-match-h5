export type OverlayKind = 'levelCleared' | 'levelFailed' | 'dailyCleared' | 'dailyFailed';

/** Content of a daily-challenge end prompt (FR-024). */
export interface DailyOutcome {
  kind: 'dailyCleared' | 'dailyFailed';
  /** "{月}月{日}日" of the game's date. */
  dateLabel: string;
  score: number;
  target: number;
  /** The day's best score, including this game. */
  best: number;
  /** Whether the day is done (always true for a clear). */
  dayDone: boolean;
  /** Shown only when the day is done (FR-020). */
  streak: { current: number; longest: number } | null;
  /** This game beat the day's best from before it started (LF-007). */
  newRecord: boolean;
  /** Whether to move focus to the first button (false while the panel is hidden). */
  focus: boolean;
  onAgain(): void;
  onBackToLevel(): void;
}

const TEXT: Record<'levelCleared' | 'levelFailed', { title: string; action: string }> = {
  levelCleared: { title: '过关', action: '下一关' },
  levelFailed: { title: '本关失败', action: '重玩本关' },
};

/** Modal prompt shown above the board when a level ends (FR-061, FR-062, A-17). */
export class Overlay {
  private current: HTMLElement | null = null;

  constructor(
    private readonly doc: Document,
    private readonly host: HTMLElement,
  ) {}

  get kind(): OverlayKind | null {
    return (this.current?.dataset.kind as OverlayKind | undefined) ?? null;
  }

  show(kind: 'levelCleared' | 'levelFailed', level: number, score: number, onAction: () => void): void {
    this.hide();
    const { title, action } = TEXT[kind];
    const dialog = this.doc.createElement('div');
    dialog.className = `overlay overlay-${kind}`;
    dialog.dataset.kind = kind;
    dialog.setAttribute('role', 'dialog');
    dialog.setAttribute('aria-modal', 'true');
    dialog.setAttribute('aria-label', title);
    const card = this.doc.createElement('div');
    card.className = 'overlay-card';
    const h = this.doc.createElement('h2');
    h.className = 'overlay-title';
    h.textContent = title;
    const lv = this.doc.createElement('p');
    lv.className = 'overlay-level';
    lv.textContent = `第 ${level} 关`;
    const p = this.doc.createElement('p');
    p.className = 'overlay-score';
    p.textContent = `本关得分 ${score}`;
    const btn = this.doc.createElement('button');
    btn.type = 'button';
    btn.className = 'overlay-action';
    btn.textContent = action;
    btn.addEventListener('click', () => {
      this.hide();
      onAction();
    });
    card.append(h, lv, p, btn);
    dialog.append(card);
    this.host.append(dialog);
    this.current = dialog;
    btn.focus();
  }

  /** Daily-challenge end prompt: title, date, score, best, streak and two buttons (FR-024, LF-006). */
  showDaily(o: DailyOutcome): void {
    this.hide();
    const cleared = o.kind === 'dailyCleared';
    const title = cleared ? '今日挑战完成' : '未完成';
    const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text = ''): HTMLElementTagNameMap[K] => {
      const e = this.doc.createElement(tag);
      e.className = cls;
      e.textContent = text;
      return e;
    };
    const dialog = el('div', `overlay overlay-${o.kind}`);
    dialog.dataset.kind = o.kind;
    dialog.setAttribute('role', 'dialog');
    dialog.setAttribute('aria-modal', 'true');
    dialog.setAttribute('aria-label', title);
    const card = el('div', 'overlay-card');
    const score = el('p', 'overlay-score', cleared ? `本次得分 ${o.score}` : `本次得分 ${o.score} / 目标 ${o.target}`);
    if (o.newRecord) score.append(el('span', 'new-best', '新纪录'));
    card.append(
      el('h2', 'overlay-title', title),
      el('p', 'overlay-sub', `${o.dateLabel} 每日挑战`),
      score,
      el('p', 'overlay-sub', `今天最好成绩 ${o.best}${!cleared && o.dayDone ? '　·　今天已完成' : ''}`),
    );
    if (o.streak) card.append(el('p', 'overlay-streak', `连续完成 ${o.streak.current} 天 · 最长 ${o.streak.longest} 天`));
    const actions = el('div', 'overlay-actions');
    const again = el('button', 'overlay-action', cleared ? '再玩一次' : '再试一次');
    const back = el('button', 'overlay-action secondary', '回到闯关');
    for (const [btn, fn] of [
      [again, o.onAgain],
      [back, o.onBackToLevel],
    ] as const) {
      btn.type = 'button';
      btn.addEventListener('click', () => {
        this.hide();
        fn();
      });
    }
    actions.append(again, back);
    card.append(actions);
    dialog.append(card);
    this.host.append(dialog);
    this.current = dialog;
    if (o.focus) again.focus();
  }

  hide(): void {
    this.current?.remove();
    this.current = null;
  }
}
