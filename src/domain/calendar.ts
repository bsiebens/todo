/** Calendar helpers for the Upcoming view. Dates are floating YYYY-MM-DD strings, weeks start on Monday. */
import { addDays, parseDateStr, toDateStr } from './dates';
import { upcomingDates } from './recurrence';
import { isOpen, type RecurrenceSeries, type Task } from './types';

export type CalendarMode = 'month' | 'week';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** Monday on or before the date. */
export function weekStart(date: string): string {
  const dow = (parseDateStr(date).getDay() + 6) % 7; // 0 = Monday
  return addDays(date, -dow);
}

/** First day of the date's month. */
export const monthStart = (date: string) => `${date.slice(0, 7)}-01`;

/** First day of the month `n` months after the date's month. */
export function shiftMonth(date: string, n: number): string {
  const d = parseDateStr(monthStart(date));
  d.setMonth(d.getMonth() + n);
  return toDateStr(d);
}

/**
 * The days the calendar shows: full Monday-to-Sunday weeks. Month mode covers the whole month
 * of `anchor` (4 to 6 weeks), week mode the week that holds `anchor`.
 */
export function calendarDays(anchor: string, mode: CalendarMode): string[] {
  if (mode === 'week') {
    const start = weekStart(anchor);
    return Array.from({ length: 7 }, (_, i) => addDays(start, i));
  }
  const first = monthStart(anchor);
  const start = weekStart(first);
  const last = addDays(shiftMonth(first, 1), -1);
  const out: string[] = [];
  for (let d = start; d <= last || out.length % 7 !== 0; d = addDays(d, 1)) out.push(d);
  return out;
}

/** "December 2026" for month mode, "30 Nov – 6 Dec 2026" for week mode. */
export function calendarTitle(anchor: string, mode: CalendarMode): string {
  if (mode === 'month') {
    const d = parseDateStr(anchor);
    return `${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
  }
  const a = parseDateStr(weekStart(anchor));
  const b = parseDateStr(addDays(weekStart(anchor), 6));
  const short = (d: Date) => MONTHS[d.getMonth()]!.slice(0, 3);
  const left = a.getMonth() === b.getMonth() ? `${a.getDate()}` : `${a.getDate()} ${short(a)}${a.getFullYear() !== b.getFullYear() ? ` ${a.getFullYear()}` : ''}`;
  return `${left} – ${b.getDate()} ${short(b)} ${b.getFullYear()}`;
}

/** Moves the calendar one page (month or week) back or forward. */
export function shiftAnchor(anchor: string, mode: CalendarMode, n: number): string {
  return mode === 'month' ? shiftMonth(anchor, n) : addDays(weekStart(anchor), 7 * n);
}

export interface CalendarEntry {
  task: Task;
  /** True for a later occurrence of a repeating task: it does not exist yet, it is created when the current one is completed. */
  projected: boolean;
}

/**
 * What each day between `from` and `to` (inclusive) holds: open tasks due that day, and the
 * future dates repeating tasks will be due on (as completing each one on time would create
 * them), so the calendar can show them ahead. Repeats counted from completion are not
 * projected: their dates depend on when each one gets done. Tasks with a time come first, in time order.
 */
export function calendarEntries(tasks: Task[], series: RecurrenceSeries[], from: string, to: string, today: string): Map<string, CalendarEntry[]> {
  const out = new Map<string, CalendarEntry[]>();
  const add = (date: string, e: CalendarEntry) => {
    if (date < from || date > to) return;
    if (!out.has(date)) out.set(date, []);
    out.get(date)!.push(e);
  };
  const byId = new Map(series.map((s) => [s.id, s]));
  for (const t of tasks) {
    if (!isOpen(t) || !t.dueDate) continue;
    add(t.dueDate, { task: t, projected: false });
    const s = t.seriesId ? byId.get(t.seriesId) : undefined;
    // "Every 3 days after done" depends on when it gets done, so only fixed schedules are shown ahead.
    if (!s || s.mode !== 'schedule' || to < today) continue;
    let dates: string[];
    try {
      // Enough occurrences for a daily repeat to fill six weeks.
      dates = upcomingDates(s.rrule, s.mode, t.dueDate, today, 50);
    } catch {
      continue; // a rule this version can't read: show the task, skip the preview
    }
    for (const d of dates) {
      if (d <= t.dueDate) continue;
      if (d > to) break;
      add(d, { task: t, projected: true });
    }
  }
  for (const list of out.values()) {
    list.sort((a, b) => Number(a.projected) - Number(b.projected) || (a.task.dueTime ?? '99').localeCompare(b.task.dueTime ?? '99') || b.task.priority - a.task.priority);
  }
  return out;
}
