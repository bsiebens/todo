import type { ReminderSettings } from '../sync/protocol';
import { addDays, localParts, zonedToUtc } from './tz';

/** An open task with a due date, as reminders need it. */
export interface DueTask {
  id: string;
  title: string;
  dueDate: string;
  dueTime: string | null;
}

export interface Reminder {
  /** Stable id: a reminder with the same key is shown once. */
  key: string;
  title: string;
  body: string;
  tag: string;
  url: string;
}

/** A reminder this late (computer asleep, server down) is still shown; older ones are dropped. */
export const MISSED_WINDOW_MS = 30 * 60_000;

/** The digest is sent at most this long after its time. */
const DIGEST_WINDOW_H = 3;

/**
 * Which reminders are due at `now`: a task's due time minus the lead time, and a
 * morning summary of what is due today or overdue. Times without a zone are read
 * in `tz`. The same rules run on the server (Web Push) and in the desktop app
 * (native notifications); callers remember the keys they have shown.
 */
export function dueReminders(tasks: DueTask[], settings: ReminderSettings, now: Date, tz: string): Reminder[] {
  const local = localParts(now, tz);
  const tomorrow = addDays(local.date, 1);
  const relevant = tasks.filter((t) => t.dueDate <= tomorrow);
  const out: Reminder[] = [];

  if (settings.atDueTime) {
    for (const t of relevant) {
      if (!t.dueTime) continue;
      const at = zonedToUtc(t.dueDate, t.dueTime, tz).getTime() - settings.leadMin * 60_000;
      if (at <= now.getTime() && at > now.getTime() - MISSED_WINDOW_MS) {
        out.push({
          key: `due:${t.id}:${t.dueDate}T${t.dueTime}:${settings.leadMin}`,
          title: t.title,
          body: settings.leadMin ? `Due at ${t.dueTime}, in ${settings.leadMin} min` : `Due now (${t.dueTime})`,
          tag: t.id,
          url: `/#task=${t.id}`,
        });
      }
    }
  }

  if (settings.digest && local.time >= settings.digestTime && local.time < addHours(settings.digestTime, DIGEST_WINDOW_H)) {
    const sorted = [...relevant].sort((a, b) => (a.dueDate + (a.dueTime ?? '')).localeCompare(b.dueDate + (b.dueTime ?? '')));
    const today = sorted.filter((t) => t.dueDate === local.date);
    const overdue = sorted.filter((t) => t.dueDate < local.date);
    if (today.length || overdue.length) {
      const parts = [today.length && `${today.length} due today`, overdue.length && `${overdue.length} overdue`].filter(Boolean).join(', ');
      const names = [...overdue, ...today]
        .slice(0, 3)
        .map((t) => t.title)
        .join(' · ');
      out.push({ key: `digest:${local.date}`, title: parts.charAt(0).toUpperCase() + parts.slice(1), body: names, tag: 'digest', url: '/' });
    }
  }
  return out;
}

/** Weekday of a YYYY-MM-DD date: 1 = Monday ... 7 = Sunday. */
function isoWeekday(date: string): number {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay() || 7;
}

/** Whether `now` is in the weekly review reminder's window (its day, from its time for a few hours). */
export function reviewWindow(settings: ReminderSettings, now: Date, tz: string): { date: string } | null {
  if (!settings.review) return null;
  const local = localParts(now, tz);
  if (isoWeekday(local.date) !== settings.reviewDay) return null;
  if (local.time < settings.reviewTime || local.time >= addHours(settings.reviewTime, DIGEST_WINDOW_H)) return null;
  return { date: local.date };
}

/**
 * The weekly nudge to review open tasks not looked at in two weeks (Monday 09:00 by
 * default, device time). `pending` counts them; with none pending nothing is sent.
 */
export function reviewReminder(pending: number, settings: ReminderSettings, now: Date, tz: string): Reminder | null {
  const w = reviewWindow(settings, now, tz);
  if (!w || pending <= 0) return null;
  return {
    key: `review:${w.date}`,
    title: 'Weekly review',
    body: `${pending} open ${pending === 1 ? 'task needs' : 'tasks need'} a look. Check projects, tags, due dates and priorities.`,
    tag: 'review',
    url: '/#review',
  };
}

function addHours(hm: string, h: number): string {
  const [hh, mm] = hm.split(':').map(Number) as [number, number];
  const total = Math.min(hh + h, 24);
  return `${String(total).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}
