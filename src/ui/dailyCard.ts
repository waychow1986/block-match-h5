import { dateOfKey } from '../game/daily';

export interface DailyCardValues {
  /** `YYYY-MM-DD` of the game shown. */
  date: string;
  best: number;
  done: boolean;
  streak: { current: number; longest: number };
}

/** "{月}月{日}日" of a date key. */
export function dateLabel(key: string): string {
  const d = dateOfKey(key);
  return `${d.getMonth() + 1}月${d.getDate()}日`;
}

/** Status card above the daily HUD: date, today's best, done badge, streak when done (FR-020, FR-022). */
export class DailyCard {
  readonly element: HTMLElement;
  private readonly date: HTMLElement;
  private readonly best: HTMLOutputElement;
  private readonly status: HTMLOutputElement;
  private readonly streakBox: HTMLElement;
  private readonly current: HTMLOutputElement;
  private readonly longest: HTMLOutputElement;

  constructor(doc: Document) {
    const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text = ''): HTMLElementTagNameMap[K] => {
      const e = doc.createElement(tag);
      e.className = cls;
      e.textContent = text;
      return e;
    };
    const out = (name: string): HTMLOutputElement => {
      const o = el('output', 'v', '0');
      o.setAttribute('role', 'status');
      o.setAttribute('aria-label', name);
      return o;
    };
    const k = (text: string): HTMLElement => {
      const s = el('span', 'k', text);
      s.setAttribute('aria-hidden', 'true');
      return s;
    };
    this.element = el('section', 'daily-card');
    this.element.setAttribute('aria-label', '今天的每日挑战');
    this.date = el('span', 'daily-date');
    this.best = out('今天最好成绩');
    const bestItem = el('span', 'daily-item daily-best');
    bestItem.append(k('今天最好成绩'), this.best);
    this.status = el('output', 'badge');
    this.status.setAttribute('role', 'status');
    this.status.setAttribute('aria-label', '今天是否完成');
    const statusItem = el('span', 'daily-item daily-status');
    statusItem.append(this.status);
    this.current = out('连续完成天数');
    this.longest = out('最长连续完成天数');
    this.streakBox = el('span', 'daily-item daily-streak');
    this.streakBox.append(k('连续完成'), this.current, k('天 · 最长'), this.longest, k('天'));
    this.element.append(this.date, bestItem, statusItem, this.streakBox);
  }

  update(v: DailyCardValues): void {
    this.element.dataset.date = v.date;
    this.element.dataset.done = String(v.done);
    this.date.textContent = `${dateLabel(v.date)} 每日挑战`;
    this.best.textContent = String(v.best);
    this.status.textContent = v.done ? '✓ 今天已完成' : '今天未完成';
    this.status.className = `badge ${v.done ? 'badge-done' : 'badge-todo'}`;
    this.streakBox.hidden = !v.done;
    this.current.textContent = String(v.streak.current);
    this.longest.textContent = String(v.streak.longest);
  }
}
