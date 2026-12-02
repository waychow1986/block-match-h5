import { DAILY_MOVES, createDailyGame, localDateKey } from '../game/daily';
import { createGame, nextLevel, retryLevel, type GameState } from '../game/game';
import type { Rng } from '../game/rng';
import type { DailyStore } from '../storage/dailyRecord';
import type { MaxStore } from '../storage/highScore';
import type { PlayMode } from './controller';
import { DailyCard, dateLabel } from './dailyCard';
import { DAILY_FIELDS, LEVEL_FIELDS } from './hud';

/** Level mode: exactly the rules of the current game (FR-030). */
export function levelMode(rng: Rng, highScore: MaxStore, reachedLevel: MaxStore): PlayMode {
  return {
    hudFields: LEVEL_FIELDS,
    firstGame: () => createGame(rng, Math.max(1, reachedLevel.value)),
    recordSwap(state) {
      highScore.offer(state.score);
      if (state.phase === 'levelCleared') reachedLevel.offer(state.level + 1);
    },
    hudExtras: () => ({ highScore: highScore.value }),
    showOutcome(overlay, state, ui) {
      const kind = state.phase === 'levelCleared' ? 'levelCleared' : 'levelFailed';
      ui.playSound(kind === 'levelCleared' ? 'cleared' : 'failed');
      overlay.show(kind, state.level, state.score, () =>
        ui.restart(kind === 'levelCleared' ? nextLevel(state, rng) : retryLevel(state, rng)),
      );
    },
  };
}

export interface DailyModeOptions {
  doc: Document;
  store: DailyStore;
  /** Current local time (injectable for tests). */
  now: () => Date;
  /** The daily record or the game's date changed (tab mark refresh). */
  onChange(): void;
  /** "回到闯关" on the end prompt (FR-025). */
  onBackToLevel(): void;
  /** The board became still (re-check the day after a bounce). */
  onIdle?(): void;
}

export interface DailyMode extends PlayMode {
  /** Date key of the game in progress (FR-010). */
  readonly date: string;
  /** A fresh game for today, continuing tile ids after `nextId`. */
  newGame(nextId: number): GameState;
  /** Whether a game has had no valid swap yet. */
  untouched(state: GameState): boolean;
}

/** Daily-challenge mode: today's board, records in the daily store only (FR-029). */
export function dailyMode(o: DailyModeOptions): DailyMode {
  const card = new DailyCard(o.doc);
  let date = localDateKey(o.now());
  let bestAtStart = 0;

  const start = (nextId: number): GameState => {
    date = localDateKey(o.now());
    bestAtStart = o.store.day(date).best;
    return createDailyGame(date, nextId);
  };
  const refresh = (): void => {
    const day = o.store.day(date);
    card.update({ date, best: day.best, done: day.done, streak: o.store.streak() });
    o.onChange();
  };

  return {
    hudFields: DAILY_FIELDS,
    card: card.element,
    get date() {
      return date;
    },
    newGame: start,
    untouched: (s) => s.phase === 'playing' && s.movesLeft === DAILY_MOVES,
    firstGame: () => start(0),
    recordSwap(state) {
      o.store.offerScore(date, state.score);
      if (state.phase === 'levelCleared') o.store.complete(date);
      refresh();
    },
    hudExtras: () => ({}),
    showOutcome(overlay, state, ui) {
      const cleared = state.phase === 'levelCleared';
      ui.playSound(cleared ? 'cleared' : 'failed');
      const day = o.store.day(date);
      overlay.showDaily({
        kind: cleared ? 'dailyCleared' : 'dailyFailed',
        dateLabel: dateLabel(date),
        score: state.score,
        target: state.target,
        best: day.best,
        dayDone: day.done,
        streak: day.done ? o.store.streak() : null,
        newRecord: state.score > bestAtStart,
        focus: ui.active,
        onAgain: () => ui.restart(start(state.nextId)),
        onBackToLevel: () => {
          ui.restart(start(state.nextId));
          o.onBackToLevel();
        },
      });
    },
    rendered: refresh,
    idle: () => o.onIdle?.(),
  };
}
