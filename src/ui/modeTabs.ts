export type Mode = 'level' | 'daily';

/** "闯关" / "每日挑战" tabs below the title, with today's status mark on the daily tab (FR-001, FR-005). */
export class ModeTabs {
  readonly element: HTMLElement;
  private readonly tabs: Record<Mode, HTMLButtonElement>;
  private readonly mark: HTMLElement;

  constructor(doc: Document, onSelect: (mode: Mode) => void) {
    this.element = doc.createElement('div');
    this.element.className = 'mode-tabs';
    this.element.setAttribute('role', 'tablist');
    this.element.setAttribute('aria-label', '游戏模式');
    const tab = (mode: Mode, text: string): HTMLButtonElement => {
      const b = doc.createElement('button');
      b.type = 'button';
      b.className = 'mode-tab';
      b.id = `tab-${mode}`;
      b.dataset.mode = mode;
      b.setAttribute('role', 'tab');
      b.setAttribute('aria-controls', `pane-${mode}`);
      b.textContent = text;
      b.addEventListener('click', () => onSelect(mode));
      return b;
    };
    this.tabs = { level: tab('level', '闯关'), daily: tab('daily', '每日挑战') };
    this.mark = doc.createElement('span');
    this.mark.className = 'tab-mark';
    this.mark.setAttribute('aria-hidden', 'true');
    this.tabs.daily.append(this.mark);
    this.element.append(this.tabs.level, this.tabs.daily);
    this.select('level');
    this.setDailyDone(false);
  }

  tab(mode: Mode): HTMLButtonElement {
    return this.tabs[mode];
  }

  select(mode: Mode): void {
    for (const m of ['level', 'daily'] as const) this.tabs[m].setAttribute('aria-selected', String(m === mode));
  }

  /** Red dot while today is not done, "✓" once done (LF-008). */
  setDailyDone(done: boolean): void {
    const daily = this.tabs.daily;
    daily.dataset.dailyStatus = done ? 'done' : 'todo';
    daily.setAttribute('aria-description', done ? '今天已完成' : '今天未完成');
    const doc = daily.ownerDocument;
    const sign = doc.createElement('span');
    sign.className = done ? 'tab-check' : 'tab-dot';
    if (done) sign.textContent = '✓';
    this.mark.replaceChildren(sign);
  }
}
