import { describe, expect, it } from 'vitest';
import { calendarDays, calendarEntries, calendarTitle, shiftAnchor, weekStart } from './calendar';
import { makeTask } from './testing';
import type { RecurrenceSeries } from './types';

describe('calendar grid', () => {
  it('starts weeks on Monday', () => {
    expect(weekStart('2026-12-01')).toBe('2026-11-30'); // Tuesday -> Monday
    expect(weekStart('2026-11-29')).toBe('2026-11-23'); // Sunday -> previous Monday
    expect(weekStart('2026-11-30')).toBe('2026-11-30');
  });

  it('covers the whole month in full weeks', () => {
    const dec = calendarDays('2026-12-15', 'month');
    expect(dec[0]).toBe('2026-11-30');
    expect(dec.at(-1)).toBe('2027-01-03');
    expect(dec.length).toBe(35);
    // November 2026 starts on a Sunday, so it needs six rows.
    const nov = calendarDays('2026-11-29', 'month');
    expect(nov[0]).toBe('2026-10-26');
    expect(nov.length).toBe(42);
  });

  it('shows one week in week mode and pages by week or month', () => {
    expect(calendarDays('2026-12-03', 'week')).toEqual(['2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06']);
    expect(shiftAnchor('2026-12-03', 'week', 1)).toBe('2026-12-07');
    expect(shiftAnchor('2026-01-31', 'month', 1)).toBe('2026-02-01');
    expect(shiftAnchor('2026-01-15', 'month', -1)).toBe('2025-12-01');
  });

  it('titles month and week', () => {
    expect(calendarTitle('2026-12-15', 'month')).toBe('December 2026');
    expect(calendarTitle('2026-12-03', 'week')).toBe('30 Nov – 6 Dec 2026');
    expect(calendarTitle('2026-12-09', 'week')).toBe('7 – 13 Dec 2026');
    expect(calendarTitle('2026-12-31', 'week')).toBe('28 Dec 2026 – 3 Jan 2027');
  });
});

describe('calendar entries', () => {
  const weekly: RecurrenceSeries = { id: 's1', rrule: 'FREQ=WEEKLY;BYDAY=FR', mode: 'schedule' };

  it('puts open tasks on their due day, timed ones first, and leaves done ones out', () => {
    const tasks = [
      makeTask({ id: 'late', dueDate: '2026-12-02' }),
      makeTask({ id: 'early', dueDate: '2026-12-02', dueTime: '09:00' }),
      makeTask({ id: 'done', dueDate: '2026-12-02', status: 'done' }),
      makeTask({ id: 'outside', dueDate: '2027-02-01' }),
    ];
    const m = calendarEntries(tasks, [], '2026-11-30', '2027-01-03', '2026-12-01');
    expect(m.get('2026-12-02')!.map((e) => e.task.id)).toEqual(['early', 'late']);
    expect(m.has('2027-02-01')).toBe(false);
  });

  it('shows the later dates of a repeating task ahead, marked as projected', () => {
    const t = makeTask({ id: 'timesheet', dueDate: '2026-12-04', seriesId: 's1' });
    const m = calendarEntries([t], [weekly], '2026-11-30', '2027-01-03', '2026-12-01');
    const days = [...m].filter(([, l]) => l.length).map(([d, l]) => `${d}${l[0]!.projected ? '*' : ''}`);
    expect(days).toEqual(['2026-12-04', '2026-12-11*', '2026-12-18*', '2026-12-25*', '2027-01-01*']);
  });

  it('does not project repeats into a past page', () => {
    const t = makeTask({ id: 'r', dueDate: '2026-12-04', seriesId: 's1' });
    const m = calendarEntries([t], [weekly], '2026-10-26', '2026-11-29', '2026-12-01');
    expect(m.size).toBe(0);
  });

  it('still shows a task whose repeat rule cannot be read', () => {
    const t = makeTask({ id: 'odd', dueDate: '2026-12-04', seriesId: 'bad' });
    const m = calendarEntries([t], [{ id: 'bad', rrule: 'NONSENSE', mode: 'schedule' }], '2026-11-30', '2027-01-03', '2026-12-01');
    expect(m.get('2026-12-04')!.map((e) => e.task.id)).toEqual(['odd']);
  });
});

describe('calendar entries for repeats counted from completion', () => {
  it('does not guess their later dates', () => {
    const t = makeTask({ id: 'plants', dueDate: '2026-12-01', seriesId: 'a' });
    const m = calendarEntries([t], [{ id: 'a', rrule: 'FREQ=DAILY;INTERVAL=3', mode: 'after_completion' }], '2026-11-30', '2027-01-03', '2026-12-01');
    expect([...m.keys()]).toEqual(['2026-12-01']);
  });
});
