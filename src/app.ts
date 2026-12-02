import { mulberry32, randomSeed, type Rng } from './game/rng';
import type { GameState } from './game/game';
import { browserStorage, createHighScoreStore, createLevelStore, type StorageLike } from './storage/highScore';
import { createDailyStore } from './storage/dailyRecord';
import { GameShell } from './ui/shell';

export interface MountOptions {
  /** Injectable randomness for tests; defaults to a crypto-seeded generator. */
  rng?: Rng;
  /** Injectable storage for tests; defaults to localStorage (null when unavailable). */
  storage?: StorageLike | null;
}

export interface GameHandle {
  readonly state: GameState;
  destroy(): void;
}

export function mountGame(root: HTMLElement, options: MountOptions = {}): GameHandle {
  const rng = options.rng ?? mulberry32(randomSeed());
  const storage = options.storage !== undefined ? options.storage : browserStorage();
  const shell = new GameShell(root.ownerDocument, rng, {
    highScore: createHighScoreStore(storage),
    reachedLevel: createLevelStore(storage),
    daily: createDailyStore(storage),
  });
  root.append(shell.element);
  return {
    /** The level-mode game (unchanged meaning). */
    get state() {
      return shell.level.state;
    },
    destroy: () => shell.destroy(),
  };
}
