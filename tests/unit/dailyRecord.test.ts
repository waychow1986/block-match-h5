import { describe, expect, it } from 'vitest';
import { DAILY_KEY, createDailyStore } from '../../src/storage/dailyRecord';
import { HIGH_SCORE_KEY, LEVEL_KEY, type StorageLike } from '../../src/storage/highScore';

function memoryStorage(initial: Record<string, string> = {}): StorageLike & { data: Record<string, string>; reads: string[]; writes: string[] } {
  const data = { ...initial };
  const reads: string[] = [];
  const writes: string[] = [];
  return {
    data,
    reads,
    writes,
    getItem: (k) => {
      reads.push(k);
      return k in data ? data[k]! : null;
    },
    setItem: (k, v) => {
      writes.push(k);
      data[k] = v;
    },
  };
}

const saved = (s: { data: Record<string, string> }): unknown => JSON.parse(s.data[DAILY_KEY]!);
const valid = (v: unknown): Record<string, string> => ({ [DAILY_KEY]: JSON.stringify(v) });

describe('daily best score and done (AC-5, AC-6, FR-016, FR-017)', () => {
  it('reads 0 and not done when nothing is saved', () => {
    const store = createDailyStore(memoryStorage());
    expect(store.day('2026-12-02')).toEqual({ best: 0, done: false });
    expect(store.streak()).toEqual({ current: 0, longest: 0 });
  });

  it('keeps the highest score of the day; a lower score never lowers it', () => {
    const s = memoryStorage();
    const store = createDailyStore(s);
    expect(store.offerScore('2026-12-02', 900)).toBe(true);
    expect(store.offerScore('2026-12-02', 1830)).toBe(true);
    expect(store.offerScore('2026-12-02', 400)).toBe(false);
    expect(store.day('2026-12-02')).toEqual({ best: 1830, done: false });
    expect(store.day('2026-12-03')).toEqual({ best: 0, done: false });
    expect(saved(s)).toEqual({
      v: 1,
      days: { '2026-12-02': { best: 1830, done: false } },
      streak: { last: null, current: 0, longest: 0 },
    });
  });

  it('stays done for the day once completed', () => {
    const store = createDailyStore(memoryStorage());
    store.offerScore('2026-12-02', 2600);
    store.complete('2026-12-02');
    store.offerScore('2026-12-02', 300);
    expect(store.day('2026-12-02')).toEqual({ best: 2600, done: true });
  });

  it('survives a reload: a new store on the same storage reads the same values', () => {
    const s = memoryStorage();
    const a = createDailyStore(s);
    a.offerScore('2026-12-02', 2610);
    a.complete('2026-12-02');
    const b = createDailyStore(s);
    expect(b.day('2026-12-02')).toEqual({ best: 2610, done: true });
    expect(b.streak()).toEqual({ current: 1, longest: 1 });
  });
});

describe('streaks (AC-7, AC-14, FR-018, FR-019)', () => {
  it('adds 1 when the previous day was completed, restarts at 1 after a gap, counts a day once', () => {
    const store = createDailyStore(memoryStorage());
    store.complete('2026-12-01');
    expect(store.streak()).toEqual({ current: 1, longest: 1 });
    store.complete('2026-12-02');
    expect(store.streak()).toEqual({ current: 2, longest: 2 });
    store.complete('2026-12-02');
    expect(store.streak()).toEqual({ current: 2, longest: 2 });
    store.complete('2026-12-04');
    expect(store.streak()).toEqual({ current: 1, longest: 2 });
  });

  it('crosses month and year ends', () => {
    const store = createDailyStore(memoryStorage());
    store.complete('2026-12-31');
    store.complete('2027-01-01');
    expect(store.streak()).toEqual({ current: 2, longest: 2 });
  });

  it('keeps the longest streak after a break and raises it when the current run passes it', () => {
    const s = memoryStorage(valid({ v: 1, days: {}, streak: { last: '2026-11-28', current: 5, longest: 5 } }));
    const store = createDailyStore(s);
    store.complete('2026-12-02');
    expect(store.streak()).toEqual({ current: 1, longest: 5 });

    const s2 = memoryStorage(valid({ v: 1, days: { '2026-12-01': { best: 2700, done: true } }, streak: { last: '2026-12-01', current: 5, longest: 5 } }));
    const store2 = createDailyStore(s2);
    store2.complete('2026-12-02');
    expect(store2.streak()).toEqual({ current: 6, longest: 6 });
    expect(createDailyStore(s2).streak()).toEqual({ current: 6, longest: 6 });
  });

  it('records a completion on an earlier device date as is (A-7)', () => {
    const store = createDailyStore(memoryStorage(valid({ v: 1, days: {}, streak: { last: '2026-12-05', current: 3, longest: 3 } })));
    store.complete('2026-12-02');
    expect(store.streak()).toEqual({ current: 1, longest: 3 });
    expect(store.day('2026-12-02').done).toBe(true);
  });
});

describe('invalid saved values (A-6)', () => {
  const day = { best: 10, done: false };
  it.each([
    ['not JSON', '{'],
    ['wrong version', JSON.stringify({ v: 2, days: {}, streak: { last: null, current: 0, longest: 0 } })],
    ['bad date key', JSON.stringify({ v: 1, days: { '2026-1-2': day }, streak: { last: null, current: 0, longest: 0 } })],
    ['negative best', JSON.stringify({ v: 1, days: { '2026-12-02': { best: -1, done: false } }, streak: { last: null, current: 0, longest: 0 } })],
    ['fractional best', JSON.stringify({ v: 1, days: { '2026-12-02': { best: 1.5, done: false } }, streak: { last: null, current: 0, longest: 0 } })],
    ['done not boolean', JSON.stringify({ v: 1, days: { '2026-12-02': { best: 1, done: 'yes' } }, streak: { last: null, current: 0, longest: 0 } })],
    ['longest < current', JSON.stringify({ v: 1, days: {}, streak: { last: '2026-12-01', current: 3, longest: 2 } })],
    ['current without last', JSON.stringify({ v: 1, days: {}, streak: { last: null, current: 1, longest: 1 } })],
    ['missing streak', JSON.stringify({ v: 1, days: {} })],
    ['array', '[]'],
    ['null', 'null'],
  ])('treats %s as no record and overwrites it on the next write', (_name, raw) => {
    const s = memoryStorage({ [DAILY_KEY]: raw });
    const store = createDailyStore(s);
    expect(store.day('2026-12-02')).toEqual({ best: 0, done: false });
    expect(store.streak()).toEqual({ current: 0, longest: 0 });
    store.offerScore('2026-12-02', 5);
    expect(saved(s)).toEqual({ v: 1, days: { '2026-12-02': { best: 5, done: false } }, streak: { last: null, current: 0, longest: 0 } });
  });
});

describe('storage unavailable (FR-031)', () => {
  it('keeps values in memory when there is no storage', () => {
    const store = createDailyStore(null);
    store.offerScore('2026-12-02', 2550);
    store.complete('2026-12-02');
    expect(store.day('2026-12-02')).toEqual({ best: 2550, done: true });
    expect(store.streak()).toEqual({ current: 1, longest: 1 });
  });

  it('keeps values in memory when reads and writes throw', () => {
    const throwing: StorageLike = {
      getItem: () => {
        throw new Error('denied');
      },
      setItem: () => {
        throw new Error('denied');
      },
    };
    const store = createDailyStore(throwing);
    expect(store.day('2026-12-02')).toEqual({ best: 0, done: false });
    store.offerScore('2026-12-02', 1200);
    store.offerScore('2026-12-02', 800);
    store.complete('2026-12-02');
    expect(store.day('2026-12-02')).toEqual({ best: 1200, done: true });
    expect(store.streak()).toEqual({ current: 1, longest: 1 });
  });
});

describe('several pages and housekeeping', () => {
  it('re-reads before writing so two pages never lower each other', () => {
    const s = memoryStorage();
    const a = createDailyStore(s);
    const b = createDailyStore(s);
    a.offerScore('2026-12-02', 2000);
    a.complete('2026-12-02');
    b.offerScore('2026-12-02', 1500);
    expect(saved(s)).toMatchObject({ days: { '2026-12-02': { best: 2000, done: true } }, streak: { last: '2026-12-02', current: 1, longest: 1 } });
    expect(b.day('2026-12-02')).toEqual({ best: 2000, done: true });
    b.complete('2026-12-02');
    expect(b.streak()).toEqual({ current: 1, longest: 1 });
  });

  it('drops day records older than 7 days before the written date', () => {
    const s = memoryStorage(
      valid({
        v: 1,
        days: { '2026-11-24': { best: 1, done: true }, '2026-11-25': { best: 2, done: true }, '2026-12-01': { best: 3, done: false } },
        streak: { last: '2026-11-25', current: 2, longest: 2 },
      }),
    );
    createDailyStore(s).offerScore('2026-12-02', 4);
    expect(Object.keys((saved(s) as { days: object }).days).sort()).toEqual(['2026-11-25', '2026-12-01', '2026-12-02']);
  });

  it('never reads or writes the level-mode keys', () => {
    const s = memoryStorage({ [HIGH_SCORE_KEY]: '100', [LEVEL_KEY]: '3' });
    const store = createDailyStore(s);
    store.offerScore('2026-12-02', 9000);
    store.complete('2026-12-02');
    store.day('2026-12-02');
    store.streak();
    expect(new Set([...s.reads, ...s.writes])).toEqual(new Set([DAILY_KEY]));
    expect(s.data[HIGH_SCORE_KEY]).toBe('100');
    expect(s.data[LEVEL_KEY]).toBe('3');
    expect(DAILY_KEY).toBe('swap-match.daily');
  });
});
