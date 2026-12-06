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
    // DLV-20261204 FR-003/AC-4: completing an earlier, unconnected day keeps the shown streak.
    expect(store.streak()).toEqual({ current: 3, longest: 3 });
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

describe('streak by actual completed days (DLV-20261204)', () => {
  const D3 = '2026-12-01';
  const D2 = '2026-12-02';
  const D1 = '2026-12-03';
  const D = '2026-12-04';
  const D_1 = '2026-12-05';
  /** Saved before the update (no `run`): completed through D-2, streak 10, longest L. */
  const before = (longest = 11): Record<string, string> =>
    valid({
      v: 1,
      days: { [D3]: { best: 2600, done: true }, [D2]: { best: 2700, done: true } },
      streak: { last: D2, current: 10, longest },
    });
  type Saved = { days: Record<string, { best: number; done: boolean; run?: number }>; streak: { last: string | null; current: number; longest: number } };

  it('U-1 reported order: page B completes D, page A then finishes D-1, D+1 continues (AC-1, AC-2, FR-012)', () => {
    const s = memoryStorage(before());
    const a = createDailyStore(s);
    const b = createDailyStore(s);
    b.complete(D);
    expect(b.streak()).toEqual({ current: 1, longest: 11 });
    a.complete(D1);
    expect(a.streak()).toEqual({ current: 12, longest: 12 });
    expect(createDailyStore(s).streak()).toEqual({ current: 12, longest: 12 });
    const c = createDailyStore(s);
    c.complete(D_1);
    expect(c.streak()).toEqual({ current: 13, longest: 13 });
    expect(createDailyStore(s).streak()).toEqual({ current: 13, longest: 13 });
  });

  it('U-1 page B picks up the new streak on its next score write (FR-008)', () => {
    const s = memoryStorage(before());
    const a = createDailyStore(s);
    const b = createDailyStore(s);
    b.complete(D);
    a.complete(D1);
    expect(b.streak()).toEqual({ current: 1, longest: 11 });
    b.offerScore(D, 9999);
    expect(b.streak()).toEqual({ current: 12, longest: 12 });
  });

  const permutations = <T,>(xs: T[]): T[][] =>
    xs.length <= 1 ? [xs] : xs.flatMap((x, i) => permutations([...xs.slice(0, i), ...xs.slice(i + 1)]).map((p) => [x, ...p]));

  it('U-2 every completion order on one or two pages ends at the same streak and never drops (AC-3, AC-4)', () => {
    let cases = 0;
    for (const order of permutations([D1, D, D_1])) {
      for (let mask = 0; mask < 8; mask++) {
        const s = memoryStorage(before(11));
        const pages = [createDailyStore(s), createDailyStore(s)];
        let shown = 10;
        order.forEach((date, i) => {
          const page = pages[(mask >> i) & 1]!;
          page.complete(date);
          const now = page.streak().current;
          expect(now, `${order.join(',')} mask ${mask} step ${i}`).toBeGreaterThanOrEqual(date < (order.slice(0, i).sort().at(-1) ?? '') ? shown : 0);
          shown = now;
        });
        expect(createDailyStore(s).streak(), `${order.join(',')} mask ${mask}`).toEqual({ current: 13, longest: 13 });
        cases++;
      }
    }
    expect(cases).toBe(48);
  });

  it('U-2 completing an earlier day never lowers the streak shown before (AC-4)', () => {
    const s = memoryStorage(before());
    const a = createDailyStore(s);
    a.complete(D);
    a.complete(D_1);
    const shown = a.streak().current;
    a.complete(D1);
    expect(a.streak().current).toBeGreaterThanOrEqual(shown);
    expect(a.streak()).toEqual({ current: 13, longest: 13 });
  });

  it('U-3 longest rises with the corrected streak, or stays when it was larger (AC-5)', () => {
    for (const [longest, expected] of [
      [11, 12],
      [15, 15],
    ] as const) {
      const s = memoryStorage(before(longest));
      const a = createDailyStore(s);
      createDailyStore(s).complete(D);
      a.complete(D1);
      expect(a.streak()).toEqual({ current: 12, longest: expected });
    }
  });

  it('U-4 an earlier unconnected day keeps the streak; filling the gap joins both runs (FR-003, A-2)', () => {
    const store = createDailyStore(memoryStorage());
    store.complete('2026-11-30');
    store.complete(D);
    expect(store.streak()).toEqual({ current: 1, longest: 1 });
    store.complete('2026-11-28');
    expect(store.streak()).toEqual({ current: 1, longest: 1 });
    store.complete(D3);
    expect(store.streak()).toEqual({ current: 1, longest: 1 });
    store.complete(D2);
    expect(store.streak()).toEqual({ current: 1, longest: 1 });
    store.complete(D1);
    expect(store.streak()).toEqual({ current: 5, longest: 5 });
  });

  it('U-5 existing rules: a gap restarts at 1, one day counts once on two pages, daily play adds 1 (AC-6)', () => {
    const s = memoryStorage();
    const a = createDailyStore(s);
    const b = createDailyStore(s);
    a.complete(D2);
    a.complete(D1);
    expect(a.streak()).toEqual({ current: 2, longest: 2 });
    b.complete(D1);
    expect(b.streak()).toEqual({ current: 2, longest: 2 });
    a.complete(D);
    expect(a.streak()).toEqual({ current: 3, longest: 3 });
    a.complete('2026-12-06');
    expect(a.streak()).toEqual({ current: 1, longest: 3 });
    expect(createDailyStore(s).streak()).toEqual({ current: 1, longest: 3 });
  });

  it('U-6 records saved before the update show the same streak, are not rewritten on open, and keep counting (AC-7)', () => {
    const raw = valid({ v: 1, days: { [D1]: { best: 2600, done: true }, [D]: { best: 2650, done: true } }, streak: { last: D, current: 10, longest: 15 } });
    const s = memoryStorage(raw);
    const store = createDailyStore(s);
    expect(store.streak()).toEqual({ current: 10, longest: 15 });
    expect(store.day(D)).toEqual({ best: 2650, done: true });
    expect(s.writes).toEqual([]);
    expect(s.data[DAILY_KEY]).toBe(raw[DAILY_KEY]);
    store.complete(D_1);
    expect(store.streak()).toEqual({ current: 11, longest: 15 });
    expect((saved(s) as Saved).days[D_1]!.run).toBe(11);
  });

  it('U-7 records already lowered by the bug keep their value and count on from it (AC-7, FR-011, A-1)', () => {
    const s = memoryStorage(
      valid({
        v: 1,
        days: { [D2]: { best: 1, done: true }, [D1]: { best: 1, done: true }, [D]: { best: 1, done: true } },
        streak: { last: D1, current: 1, longest: 10 },
      }),
    );
    const store = createDailyStore(s);
    expect(store.streak()).toEqual({ current: 1, longest: 10 });
    store.complete(D_1);
    expect(store.streak()).toEqual({ current: 2, longest: 10 });
  });

  it('U-8 a page of the old version writing back without runs does not lower the streak (A-3)', () => {
    const s = memoryStorage(before());
    const a = createDailyStore(s);
    a.complete(D1);
    a.complete(D);
    expect(a.streak().current).toBe(12);
    const stripped = saved(s) as Saved;
    for (const d of Object.values(stripped.days)) delete d.run;
    s.data[DAILY_KEY] = JSON.stringify(stripped);
    const b = createDailyStore(s);
    expect(b.streak()).toEqual({ current: 12, longest: 12 });
    b.complete(D_1);
    expect(b.streak()).toEqual({ current: 13, longest: 13 });
  });

  it.each([
    ['zero', 0],
    ['negative', -2],
    ['fractional', 1.5],
    ['string', '3'],
  ])('U-9 treats a %s run as no record', (_name, run) => {
    const store = createDailyStore(memoryStorage(valid({ v: 1, days: { [D]: { best: 1, done: true, run } }, streak: { last: D, current: 1, longest: 1 } })));
    expect(store.streak()).toEqual({ current: 0, longest: 0 });
    expect(store.day(D)).toEqual({ best: 0, done: false });
  });

  it('U-9 ignores a run on a day not done and keeps a valid run across reloads', () => {
    const s = memoryStorage(valid({ v: 1, days: { [D1]: { best: 5, done: false, run: 4 } }, streak: { last: null, current: 0, longest: 0 } }));
    const store = createDailyStore(s);
    expect(store.day(D1)).toEqual({ best: 5, done: false });
    store.complete(D);
    expect(store.streak()).toEqual({ current: 1, longest: 1 });
    expect((saved(s) as Saved).days[D1]).toEqual({ best: 5, done: false });
    store.complete(D1);
    expect((saved(s) as Saved).days[D]!.run).toBe(2);
    expect(createDailyStore(s).streak()).toEqual({ current: 2, longest: 2 });
    expect(createDailyStore(s).day(D)).toEqual({ best: 0, done: true });
  });

  it('U-10 the latest day already dropped by housekeeping keeps its streak when an earlier day is finished', () => {
    const store = createDailyStore(memoryStorage(valid({ v: 1, days: {}, streak: { last: '2026-12-12', current: 4, longest: 6 } })));
    store.complete('2026-12-11');
    expect(store.streak()).toEqual({ current: 4, longest: 6 });
  });

  it('U-11 without storage the same rules apply in memory', () => {
    const store = createDailyStore(null);
    store.complete(D2);
    store.complete(D);
    expect(store.streak()).toEqual({ current: 1, longest: 1 });
    store.complete(D1);
    expect(store.streak()).toEqual({ current: 3, longest: 3 });
  });
});
