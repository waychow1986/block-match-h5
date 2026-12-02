import { localDateKey } from '../game/daily';
import type { Rng } from '../game/rng';
import { createSound, type Sound } from '../audio/sound';
import type { DailyStore } from '../storage/dailyRecord';
import type { MaxStore } from '../storage/highScore';
import { GameController } from './controller';
import { createDailyIntro, createIntro, createTitle } from './intro';
import { ModeTabs, type Mode } from './modeTabs';
import { dailyMode, levelMode, type DailyMode } from './modes';

/** Events whose handlers may start Web Audio (HTML user activation, plus click). */
const UNLOCK_EVENTS = ['touchend', 'pointerup', 'click', 'keydown', 'mousedown'] as const;

export interface ShellStores {
  highScore: MaxStore;
  reachedLevel: MaxStore;
  daily: DailyStore;
}

/**
 * The page: title, mode tabs, one panel per mode and the matching
 * how-to-play section. Each mode keeps its own game while the other is shown
 * (FR-003); the daily panel is created on first entry. Owns the shared sound
 * (A-4) and the local-midnight day check (FR-009, FR-010, FR-021).
 */
export class GameShell {
  readonly element: HTMLElement;
  readonly level: GameController;
  private dailyCtl: GameController | null = null;
  private daily: DailyMode | null = null;
  private mode: Mode = 'level';
  private readonly tabs: ModeTabs;
  private readonly screen: HTMLElement;
  private readonly levelIntro: HTMLElement;
  private readonly dailyIntro: HTMLElement;
  private readonly sound: Sound;
  private dayTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly unlockAudio = (): void => this.sound.unlock();
  private readonly onVisibility = (): void => {
    if (this.doc.visibilityState === 'hidden') return;
    this.sound.resume();
    this.checkDay();
  };

  constructor(
    private readonly doc: Document,
    private readonly rng: Rng,
    private readonly stores: ShellStores,
    private readonly now: () => Date = () => new Date(),
  ) {
    this.sound = createSound(doc.defaultView);
    // Audio may only start in a user-activation event (TD-010); a finger's pointerdown is not one.
    // Capture listeners on the document run before the board's own pointerup swap handler.
    for (const type of UNLOCK_EVENTS) doc.addEventListener(type, this.unlockAudio, true);
    doc.addEventListener('visibilitychange', this.onVisibility);

    this.element = doc.createElement('main');
    this.element.className = 'game';
    this.element.dataset.mode = 'level';
    this.tabs = new ModeTabs(doc, (m) => this.switchTo(m));
    this.level = new GameController(doc, rng, this.sound, levelMode(rng, stores.highScore, stores.reachedLevel));
    this.initPane(this.level.element, 'level');
    // First screen: title, tabs, the panel's HUD and board in the space left (TD-015); "怎么玩" below it.
    this.screen = doc.createElement('div');
    this.screen.className = 'first-screen';
    this.screen.append(createTitle(doc), this.tabs.element, this.level.element);
    this.levelIntro = createIntro(doc);
    this.dailyIntro = createDailyIntro(doc);
    this.dailyIntro.hidden = true;
    this.element.append(this.screen, this.levelIntro, this.dailyIntro);
    this.refreshMark();
    this.scheduleMidnight();
  }

  get currentMode(): Mode {
    return this.mode;
  }

  /** The daily panel's controller, once daily mode was entered. */
  get dailyController(): GameController | null {
    return this.dailyCtl;
  }

  private initPane(pane: HTMLElement, mode: Mode): void {
    pane.id = `pane-${mode}`;
    pane.setAttribute('aria-labelledby', `tab-${mode}`);
  }

  private ensureDaily(): GameController {
    if (this.dailyCtl) return this.dailyCtl;
    this.daily = dailyMode({
      doc: this.doc,
      store: this.stores.daily,
      now: this.now,
      onChange: () => this.refreshMark(),
      onBackToLevel: () => this.switchTo('level'),
      onIdle: () => this.checkDay(),
    });
    const ctl = new GameController(this.doc, this.rng, this.sound, this.daily);
    this.initPane(ctl.element, 'daily');
    ctl.setActive(false);
    this.screen.append(ctl.element);
    this.dailyCtl = ctl;
    return ctl;
  }

  /** Shows the other mode; the hidden one keeps its game as it is (FR-003, A-3). */
  switchTo(mode: Mode): void {
    if (mode === this.mode) return;
    const daily = this.ensureDaily();
    const [from, to] = mode === 'daily' ? [this.level, daily] : [daily, this.level];
    from.setActive(false);
    this.mode = mode;
    this.element.dataset.mode = mode;
    this.tabs.select(mode);
    this.levelIntro.hidden = mode !== 'level';
    this.dailyIntro.hidden = mode !== 'daily';
    to.setActive(true);
    if (mode === 'daily') this.checkDay();
  }

  /**
   * Re-checks the local date (plan §4.1): an untouched daily game from an
   * earlier day becomes today's game; a game already played is not
   * interrupted (FR-010). Then refreshes the tab mark (A-5).
   */
  checkDay(): void {
    const ctl = this.dailyCtl;
    const daily = this.daily;
    if (ctl && daily && daily.date !== localDateKey(this.now()) && daily.untouched(ctl.state) && !ctl.isBusy)
      ctl.restart(daily.newGame(ctl.state.nextId));
    this.refreshMark();
  }

  private refreshMark(): void {
    const date = this.daily?.date ?? localDateKey(this.now());
    this.tabs.setDailyDone(this.stores.daily.day(date).done);
  }

  private scheduleMidnight(): void {
    const now = this.now();
    const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    this.dayTimer = setTimeout(
      () => {
        this.dayTimer = null;
        this.checkDay();
        this.scheduleMidnight();
      },
      Math.max(0, next.getTime() - now.getTime()),
    );
  }

  destroy(): void {
    if (this.dayTimer !== null) clearTimeout(this.dayTimer);
    this.dayTimer = null;
    this.level.destroy();
    this.dailyCtl?.destroy();
    for (const type of UNLOCK_EVENTS) this.doc.removeEventListener(type, this.unlockAudio, true);
    this.doc.removeEventListener('visibilitychange', this.onVisibility);
    this.sound.setMuted(true);
    this.element.remove();
  }
}
