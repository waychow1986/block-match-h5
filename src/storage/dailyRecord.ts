import { addDaysKey, previousDateKey } from '../game/daily';
import type { StorageLike } from './highScore';

/** Daily-challenge records; the level keys are never touched here (FR-029). */
export const DAILY_KEY = 'swap-match.daily';
/** Day records older than this many days before the date being written are dropped. */
const KEEP_DAYS = 7;

export interface DayRecord {
  best: number;
  done: boolean;
  /** Days completed in a row up to and including this day; only on done days (DLV-20261204). */
  run?: number;
}
export interface Streak {
  current: number;
  longest: number;
}

interface Data {
  v: 1;
  days: Record<string, DayRecord>;
  streak: { last: string | null; current: number; longest: number };
}

export interface DailyStore {
  /** Best score and done flag of a local date (0 / not done when absent). */
  day(date: string): DayRecord;
  streak(): Streak;
  /** Raises the date's best score to `score` if higher; returns whether it did (FR-016). */
  offerScore(date: string, score: number): boolean;
  /** Marks the date done, updating the streak once per date (FR-017–FR-019). */
  complete(date: string): void;
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const empty = (): Data => ({ v: 1, days: {}, streak: { last: null, current: 0, longest: 0 } });
const count = (n: unknown): n is number => typeof n === 'number' && Number.isSafeInteger(n) && n >= 0;
const positive = (n: unknown): n is number => count(n) && n > 0;
const isObject = (o: unknown): o is Record<string, unknown> => typeof o === 'object' && o !== null && !Array.isArray(o);

/** Parses a saved value; anything not matching the format reads as no record (A-6). */
function parse(raw: string | null): Data {
  if (raw === null) return empty();
  let o: unknown;
  try {
    o = JSON.parse(raw);
  } catch {
    return empty();
  }
  if (!isObject(o) || o.v !== 1 || !isObject(o.days) || !isObject(o.streak)) return empty();
  const days: Record<string, DayRecord> = {};
  for (const [k, d] of Object.entries(o.days)) {
    if (!DATE_RE.test(k) || !isObject(d) || !count(d.best) || typeof d.done !== 'boolean') return empty();
    if (d.run !== undefined && !positive(d.run)) return empty();
    days[k] = d.done && d.run !== undefined ? { best: d.best, done: true, run: d.run } : { best: d.best, done: d.done };
  }
  const { last, current, longest } = o.streak;
  if (!(last === null || (typeof last === 'string' && DATE_RE.test(last)))) return empty();
  if (!count(current) || !count(longest) || longest < current || (current > 0 && last === null)) return empty();
  return withRuns({ v: 1, days, streak: { last, current, longest } });
}

/**
 * The run of a date: its own when done; the saved streak for the latest
 * completed day whose record housekeeping already dropped; otherwise 0.
 */
function runOf(d: Data, date: string): number {
  const rec = d.days[date];
  if (rec?.done) return rec.run ?? 0;
  return date === d.streak.last ? d.streak.current : 0;
}

/**
 * Gives done days saved without a run (before this version, or written back by
 * an older page) one, in memory only: the latest completed day and any later
 * done day keep the streak shown before; earlier days count on from the day before.
 */
function withRuns(d: Data): Data {
  const { last, current } = d.streak;
  for (const k of Object.keys(d.days).sort()) {
    const rec = d.days[k]!;
    if (!rec.done || rec.run !== undefined) continue;
    rec.run = last !== null && k >= last ? Math.max(current, 1) : runOf(d, previousDateKey(k)) + 1;
  }
  return d;
}

/** Combines two views of the record without ever lowering a best score or undoing a day. */
function merge(a: Data, b: Data): Data {
  const days: Record<string, DayRecord> = { ...a.days };
  for (const [k, d] of Object.entries(b.days)) {
    const x = days[k];
    if (!x) {
      days[k] = { ...d };
      continue;
    }
    const run = Math.max(x.run ?? 0, d.run ?? 0);
    days[k] = { best: Math.max(x.best, d.best), done: x.done || d.done, ...(run > 0 ? { run } : {}) };
  }
  const [sa, sb] = [a.streak, b.streak];
  const later = (sb.last ?? '') > (sa.last ?? '') || (sb.last === sa.last && sb.current > sa.current) ? sb : sa;
  return withRuns({
    v: 1,
    days,
    streak: { last: later.last, current: later.current, longest: Math.max(sa.longest, sb.longest, later.current) },
  });
}

/**
 * Daily records kept in one JSON value. Every write re-reads storage and
 * merges first (like `createMaxStore`); storage failures keep values in
 * memory only, without any message (FR-031).
 */
export function createDailyStore(storage: StorageLike | null): DailyStore {
  const read = (): Data | null => {
    try {
      return parse(storage?.getItem(DAILY_KEY) ?? null);
    } catch {
      return null;
    }
  };
  let data = read() ?? empty();

  const write = (date: string, change: (d: Data) => boolean): boolean => {
    const fresh = read();
    if (fresh) data = merge(data, fresh);
    if (!change(data)) return false;
    const cutoff = addDaysKey(date, -KEEP_DAYS);
    for (const k of Object.keys(data.days)) if (k < cutoff) delete data.days[k];
    try {
      storage?.setItem(DAILY_KEY, JSON.stringify(data));
    } catch {
      // Storage unavailable: keep the in-memory value only.
    }
    return true;
  };

  return {
    day: (date) => {
      const rec = data.days[date];
      return rec ? { best: rec.best, done: rec.done } : { best: 0, done: false };
    },
    streak: () => ({ current: data.streak.current, longest: data.streak.longest }),
    offerScore: (date, score) =>
      write(date, (d) => {
        const rec = d.days[date] ?? { best: 0, done: false };
        if (score <= rec.best) return false;
        d.days[date] = { ...rec, best: score };
        return true;
      }),
    complete: (date) =>
      void write(date, (d) => {
        const rec = d.days[date] ?? { best: 0, done: false };
        if (rec.done) return false;
        // The streak follows which days are done, not the order or page they were done on.
        d.days[date] = { best: rec.best, done: true, run: runOf(d, previousDateKey(date)) + 1 };
        for (let k = date; ; ) {
          const prev = d.days[k]!.run!;
          k = addDaysKey(k, 1);
          const next = d.days[k];
          if (!next?.done || (next.run ?? 0) >= prev + 1) break;
          next.run = prev + 1;
        }
        const s = d.streak;
        const latestDone = Object.keys(d.days).filter((k) => d.days[k]!.done).sort().at(-1)!;
        const anchor = s.last !== null && s.last > latestDone ? s.last : latestDone;
        const current = d.days[anchor]?.run ?? s.current;
        d.streak = { last: anchor, current, longest: Math.max(s.longest, current) };
        return true;
      }),
  };
}
