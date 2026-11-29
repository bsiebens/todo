import { useMemo, useState } from 'react';
import { calendarDays, calendarEntries, calendarTitle, shiftAnchor, type CalendarEntry, type CalendarMode } from '../domain/calendar';
import { parseDateStr, toDateStr } from '../domain/dates';
import type { Id } from '../domain/types';
import { Icon } from './Icon';
import { useDerived, useSnapshot, useStore } from './state';
import { dayTitle } from './views';
import './calendar.css';

const MODE_KEY = 'todo.calendar';
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
/** Drag payload for moving a task to another day (task rows and calendar chips both set it). */
export const DRAG_TYPE = 'application/x-todo-task';

function loadMode(): CalendarMode {
  try {
    return localStorage.getItem(MODE_KEY) === 'week' ? 'week' : 'month';
  } catch {
    return 'month';
  }
}

interface Props {
  /** The picked day (YYYY-MM-DD), or undefined when the list shows everything upcoming. */
  day: string | undefined;
  onPickDay: (day: string | undefined) => void;
  onOpenTask: (id: Id) => void;
}

/** Month (or week) calendar at the top of Upcoming. Pick a day to list only its tasks; drag a task onto a day to move its due date. */
export function Calendar({ day, onPickDay, onOpenTask }: Props) {
  const s = useSnapshot();
  const d = useDerived();
  const store = useStore();
  const today = toDateStr(d.now);
  const [mode, setModeState] = useState<CalendarMode>(loadMode);
  const [anchor, setAnchor] = useState(day ?? today);
  const [dropOn, setDropOn] = useState<string | null>(null);

  const setMode = (m: CalendarMode) => {
    setModeState(m);
    // Week view opens on the picked day, else on today when it is in the month on screen.
    setAnchor(day ?? (anchor.slice(0, 7) === today.slice(0, 7) ? today : anchor));
    try {
      if (m === 'month') localStorage.removeItem(MODE_KEY);
      else localStorage.setItem(MODE_KEY, m);
    } catch {
      /* per-device preference only */
    }
  };

  const days = useMemo(() => calendarDays(anchor, mode), [anchor, mode]);
  const entries = useMemo(() => calendarEntries(s.tasks, s.series, days[0]!, days.at(-1)!, today), [s.tasks, s.series, days, today]);
  const month = anchor.slice(0, 7);
  const colorOf = (e: CalendarEntry) => (e.task.projectId ? s.projects.find((p) => p.id === e.task.projectId)?.color : null) ?? 'var(--accent)';
  const maxChips = mode === 'week' ? 8 : 3;

  const pick = (x: string) => onPickDay(x === day ? undefined : x);
  const drop = (e: React.DragEvent, x: string) => {
    const id = e.dataTransfer.getData(DRAG_TYPE);
    setDropOn(null);
    if (!id) return;
    e.preventDefault();
    const t = d.tasks.get(id);
    if (t && t.dueDate !== x) void store.updateTask(id, { dueDate: x });
  };

  const projectedOnDay = day ? (entries.get(day) ?? []).filter((e) => e.projected) : [];

  return (
    <div className={`calendar ${mode}`}>
      <div className="cal-bar">
        <h2 className="cal-title">{calendarTitle(anchor, mode)}</h2>
        <div className="seg" role="group" aria-label="Calendar size">
          {(['month', 'week'] as const).map((m) => (
            <button key={m} className={mode === m ? 'on' : ''} aria-pressed={mode === m} onClick={() => setMode(m)}>
              {m === 'month' ? 'Month' : 'Week'}
            </button>
          ))}
        </div>
        <button className="iconbtn" aria-label={mode === 'month' ? 'Previous month' : 'Previous week'} onClick={() => setAnchor(shiftAnchor(anchor, mode, -1))}>
          <Icon name="back" size={18} />
        </button>
        <button
          className="btn small"
          onClick={() => {
            setAnchor(today);
            onPickDay(undefined);
          }}
        >
          Today
        </button>
        <button className="iconbtn" aria-label={mode === 'month' ? 'Next month' : 'Next week'} onClick={() => setAnchor(shiftAnchor(anchor, mode, 1))}>
          <Icon name="back" size={18} className="flip" />
        </button>
      </div>

      <div className="cal-grid" role="grid" aria-label={calendarTitle(anchor, mode)}>
        <div className="cal-row cal-head" role="row">
          {WEEKDAYS.map((w) => (
            <div key={w} role="columnheader" className="cal-wd">
              {w}
            </div>
          ))}
        </div>
        {Array.from({ length: days.length / 7 }, (_, r) => (
          <div className="cal-row" role="row" key={r}>
            {days.slice(r * 7, r * 7 + 7).map((x) => {
              const list = entries.get(x) ?? [];
              const n = list.filter((e) => !e.projected).length;
              const cls = [
                'cal-day',
                x === today && 'today',
                x === day && 'picked',
                x < today && 'past',
                mode === 'month' && x.slice(0, 7) !== month && 'outside',
                (parseDateStr(x).getDay() + 6) % 7 >= 5 && 'weekend',
                dropOn === x && 'drop',
              ]
                .filter(Boolean)
                .join(' ');
              const label = `${dayTitle(x, today)}, ${n === 1 ? '1 task' : `${n} tasks`}${list.length > n ? `, ${list.length - n} repeating` : ''}`;
              return (
                <div
                  key={x}
                  role="gridcell"
                  aria-selected={x === day}
                  className={cls}
                  onClick={() => pick(x)}
                  onDragOver={(e) => {
                    if (!e.dataTransfer.types.includes(DRAG_TYPE)) return;
                    e.preventDefault();
                    e.dataTransfer.dropEffect = 'move';
                    if (dropOn !== x) setDropOn(x);
                  }}
                  onDragLeave={() => dropOn === x && setDropOn(null)}
                  onDrop={(e) => drop(e, x)}
                >
                  <button
                    className="cal-num"
                    aria-label={label}
                    aria-pressed={x === day}
                    onClick={(e) => {
                      e.stopPropagation();
                      pick(x);
                    }}
                  >
                    {parseDateStr(x).getDate()}
                  </button>
                  <div className="cal-items">
                    {list.slice(0, maxChips).map((e) => (
                      <button
                        key={`${e.task.id}${e.projected ? 'p' : ''}`}
                        className={`cal-chip ${e.projected ? 'projected' : ''} ${e.task.priority >= 3 ? 'hot' : ''}`}
                        style={{ '--chip': colorOf(e) } as React.CSSProperties}
                        title={e.projected ? `${e.task.title} (repeats: appears when the current one is done)` : e.task.dueTime ? `${e.task.dueTime} ${e.task.title}` : e.task.title}
                        draggable={!e.projected}
                        onDragStart={(ev) => {
                          ev.dataTransfer.setData(DRAG_TYPE, e.task.id);
                          ev.dataTransfer.effectAllowed = 'move';
                        }}
                        onClick={(ev) => {
                          ev.stopPropagation();
                          onOpenTask(e.task.id);
                        }}
                      >
                        {e.projected && <Icon name="repeat" size={11} />}
                        <span className="cal-text">
                          {mode === 'week' && e.task.dueTime && !e.projected && <span className="cal-time">{e.task.dueTime}</span>}
                          {e.task.title}
                        </span>
                      </button>
                    ))}
                    {list.length > maxChips && <span className="cal-more">+{list.length - maxChips}</span>}
                  </div>
                </div>
              );
            })}
          </div>
        ))}
      </div>

      {projectedOnDay.length > 0 && (
        <p className="small muted cal-note">
          <Icon name="repeat" size={13} /> Also due this day once the current copy is done:{' '}
          {projectedOnDay.map((e, i) => (
            <span key={e.task.id}>
              {i > 0 && ', '}
              <button className="linkbtn" onClick={() => onOpenTask(e.task.id)}>
                {e.task.title}
              </button>
            </span>
          ))}
        </p>
      )}
      {day && (
        <div className="cal-pickbar">
          <button className="linkbtn" onClick={() => onPickDay(undefined)}>
            Show all upcoming
          </button>
        </div>
      )}
    </div>
  );
}
