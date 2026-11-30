import { useEffect, useMemo, useRef, useState } from 'react';
import { formatTimestamp, toDateStr } from '../domain/dates';
import { pickedToday } from '../domain/focus';
import { writtenNotes } from '../domain/notes';
import { byLastReview, needsReview, REVIEW_DAYS } from '../domain/review';
import { isOpen, PRIORITY_LABELS, type Context, type Id, type Priority, type Tag, type Task } from '../domain/types';
import { useActions } from './actions';
import { Icon } from './Icon';
import { ProjectPicker } from './ProjectPicker';
import { byUrgency, useDerived, useSnapshot, useStore, type Derived } from './state';
import './review.css';

type Mode = 'due' | 'all';

const DAY_NAMES = ['', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

/** "never", "today", "3 days ago", "5 weeks ago". */
export function reviewedAgo(at: string | null, now: Date): string {
  if (!at) return 'Never reviewed';
  const days = Math.floor((now.getTime() - new Date(at).getTime()) / 86_400_000);
  if (days < 1) return 'Reviewed today';
  if (days === 1) return 'Reviewed yesterday';
  if (days < 14) return `Reviewed ${days} days ago`;
  return `Reviewed ${Math.floor(days / 7)} weeks ago`;
}

/** Inbox first, then by project path; inside a project the longest unreviewed first, then most urgent. */
function reviewOrder(tasks: Task[], d: Derived): Id[] {
  const path = (t: Task) => (t.projectId ? d.tree.path(t.projectId).toLowerCase() : '');
  const sortU = byUrgency(d);
  return [...tasks].sort((a, b) => path(a).localeCompare(path(b)) || byLastReview(a, b) || sortU(a, b)).map((t) => t.id);
}

/**
 * Weekly review: every open task not looked at in the last two weeks, each editable in place
 * (project, priority, due date, where, tags, a note) without opening the task detail.
 * Any change, or "Reviewed", records the review. Tasks stay where they are on screen until you
 * leave, so the list doesn't jump while you work through it.
 */
export function ReviewView() {
  const s = useSnapshot();
  const d = useDerived();
  const store = useStore();
  const { ask } = useActions();
  const [mode, setMode] = useState<Mode>('due');
  const source = (m: Mode) => s.tasks.filter((t) => (m === 'due' ? needsReview(t, d.now) : isOpen(t)));
  const [ids, setIds] = useState<Id[]>(() => reviewOrder(source('due'), d));
  /** Reviewed with the button (or completed) in this session: shown folded, with Undo. */
  const [folded, setFolded] = useState<Map<Id, { prev: string | null; done: boolean }>>(new Map());
  /** Changed in this session: when the review was recorded, and what it was before (for Undo). */
  const [touched, setTouched] = useState<Map<Id, string | null>>(new Map());

  // Tasks that come due for review while the screen is open (or are added) join at the end.
  useEffect(() => {
    setIds((cur) => {
      const have = new Set(cur);
      const fresh = source(mode).filter((t) => !have.has(t.id));
      return fresh.length ? [...cur, ...reviewOrder(fresh, d)] : cur;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s.tasks]);

  const switchMode = (m: Mode) => {
    setMode(m);
    setIds(reviewOrder(source(m), d));
    setFolded(new Map());
    setTouched(new Map());
  };

  const tasks = ids.map((id) => d.tasks.get(id)).filter((t): t is Task => !!t);
  const reviewedNow = (t: Task) => folded.has(t.id) || touched.has(t.id);
  const left = tasks.filter((t) => !reviewedNow(t) && needsReview(t, d.now));
  const doneCount = tasks.filter(reviewedNow).length;
  const total = tasks.length;
  const r = s.settings.reminders;

  /** Records the review once per session; remembers the old value for Undo. */
  const touch = (t: Task) => {
    if (touched.has(t.id) || folded.has(t.id)) return;
    setTouched((m) => new Map(m).set(t.id, t.reviewedAt));
    void store.markReviewed([t.id]);
  };
  const fold = (t: Task, done = false) => {
    const prev = touched.has(t.id) ? touched.get(t.id)! : t.reviewedAt;
    setFolded((m) => new Map(m).set(t.id, { prev, done }));
    if (!touched.has(t.id)) void store.markReviewed([t.id]);
  };
  const undo = async (t: Task) => {
    const f = folded.get(t.id);
    if (!f) return;
    setFolded((m) => {
      const n = new Map(m);
      n.delete(t.id);
      return n;
    });
    setTouched((m) => {
      const n = new Map(m);
      n.delete(t.id);
      return n;
    });
    if (f.done && !isOpen(t)) await store.setStatus(t.id, 'todo').catch(() => undefined);
    await store.markReviewed([t.id], f.prev);
  };
  const markAll = async () => {
    if (!left.length) return;
    const yes = await ask({
      title: `Mark ${left.length} task${left.length === 1 ? '' : 's'} as reviewed?`,
      body: `They leave the review list for ${REVIEW_DAYS / 7} weeks. Nothing else changes.`,
      confirm: 'Mark reviewed',
    });
    if (!yes) return;
    setFolded((m) => {
      const n = new Map(m);
      for (const t of left) n.set(t.id, { prev: t.reviewedAt, done: false });
      return n;
    });
    await store.markReviewed(left.map((t) => t.id));
  };

  const pct = total ? Math.round((doneCount / total) * 100) : 100;
  return (
    <div className="review">
      <div className="viewhead">
        <h1>Review</h1>
        <span className="muted viewsub">{mode === 'due' ? `open tasks not looked at in ${REVIEW_DAYS / 7} weeks` : 'all open tasks'}</span>
      </div>

      <div className="rv-bar">
        <div className="segmented" role="tablist" aria-label="Which tasks">
          <button role="tab" aria-selected={mode === 'due'} className={mode === 'due' ? 'on' : ''} onClick={() => switchMode('due')}>Needs review</button>
          <button role="tab" aria-selected={mode === 'all'} className={mode === 'all' ? 'on' : ''} onClick={() => switchMode('all')}>All open</button>
        </div>
        {total > 0 && (
          <div className="rv-progress" aria-label={`${doneCount} of ${total} reviewed`}>
            <div className="rv-meter" aria-hidden="true">
              <span style={{ width: `${pct}%` }} />
            </div>
            <span className="small muted">{doneCount} of {total} reviewed</span>
          </div>
        )}
        {left.length > 1 && (
          <button className="btn small rv-all" onClick={markAll}>
            <Icon name="check" size={15} /> Mark all reviewed
          </button>
        )}
      </div>

      {total === 0 && (
        <div className="empty rv-empty">
          <Icon name="check" size={22} />
          <div>
            <strong>All caught up.</strong> Every open task was looked at in the last {REVIEW_DAYS / 7} weeks.
            {r.review && <div className="small muted">Next reminder: {DAY_NAMES[r.reviewDay]} {r.reviewTime}.</div>}
          </div>
        </div>
      )}

      <div className="rv-list">
        {tasks.map((t) =>
          folded.has(t.id) ? (
            <FoldedCard key={t.id} task={t} done={folded.get(t.id)!.done} onUndo={() => void undo(t)} />
          ) : (
            <ReviewCard key={t.id} task={t} reviewed={touched.has(t.id)} onTouch={() => touch(t)} onReviewed={(done) => fold(t, done)} />
          ),
        )}
      </div>

      {total > 0 && left.length === 0 && (
        <div className="empty rv-empty">
          <Icon name="check" size={22} />
          <div>
            <strong>Review done.</strong> {doneCount} task{doneCount === 1 ? '' : 's'} looked at.
            {r.review && <span className="muted"> See you {DAY_NAMES[r.reviewDay]} at {r.reviewTime}.</span>}
          </div>
        </div>
      )}
    </div>
  );
}

function FoldedCard({ task, done, onUndo }: { task: Task; done: boolean; onUndo: () => void }) {
  return (
    <div className="rv-card folded" data-task={task.id}>
      <span className={`rv-foldmark ${done ? 'done' : ''}`} aria-hidden="true">
        <Icon name="check" size={14} />
      </span>
      <span className="rv-foldtitle">{task.title}</span>
      <span className="small muted rv-foldstate">{done ? (task.status === 'cancelled' ? 'Cancelled' : 'Done') : 'Reviewed'}</span>
      <button className="linkbtn" onClick={onUndo}>Undo</button>
    </div>
  );
}

function ReviewCard({ task, reviewed, onTouch, onReviewed }: { task: Task; reviewed: boolean; onTouch: () => void; onReviewed: (done: boolean) => void }) {
  const store = useStore();
  const d = useDerived();
  const s = useSnapshot();
  const { changeStatus, notify } = useActions();
  const [title, setTitle] = useState(task.title);
  const [note, setNote] = useState('');
  useEffect(() => setTitle(task.title), [task.title]);

  const today = toDateStr(d.now);
  const picked = pickedToday(task, today);
  const blocked = d.blocked.has(task.id);
  const tags = d.tagsByTask.get(task.id) ?? [];
  const notes = writtenNotes(d.notesByTask.get(task.id));
  const overdue = !!task.dueDate && task.dueDate < today;
  const open = isOpen(task);

  const update = (patch: Parameters<typeof store.updateTask>[1]) => {
    onTouch();
    return store.updateTask(task.id, patch).catch((e) => notify(String(e)));
  };
  const saveNote = async () => {
    if (!note.trim()) return;
    onTouch();
    await store.addNote(task.id, note);
    setNote('');
  };
  const detailLine = [task.description.split('\n').find((l) => l.trim())?.trim(), task.checklist.length ? `Checklist ${task.checklist.filter((c) => c.done).length}/${task.checklist.length}` : '']
    .filter(Boolean)
    .join(' · ');

  return (
    <div className={`rv-card pr${open ? task.priority : 0} ${reviewed ? 'reviewed' : ''}`} data-task={task.id}>
      <div className="rv-head">
        <button
          className={`check ${blocked ? 'locked' : task.status === 'in_progress' ? 'progress' : ''} p${task.priority}`}
          aria-label={blocked ? 'Blocked. Complete anyway' : 'Mark done'}
          title={blocked ? 'Blocked' : 'Done'}
          onClick={async () => {
            await changeStatus(task.id, 'done');
            if (!isOpen(store.task(task.id))) onReviewed(true);
          }}
        >
          {blocked ? <Icon name="lock" size={12} /> : null}
        </button>
        <div className="rv-titlewrap">
          <input
            className="rv-title"
            aria-label="Title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            onBlur={() => title.trim() && title !== task.title && update({ title: title.trim() })}
            onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
          />
          <div className="rv-sub">
            <span className={reviewed ? 'rv-age ok' : 'rv-age'}>{reviewed ? 'Reviewed just now' : reviewedAgo(task.reviewedAt, d.now)}</span>
            {task.status === 'in_progress' && <span className="badge accent"><Icon name="play" size={10} />Started</span>}
            {blocked && <span className="meta warn"><Icon name="lock" size={13} />Blocked by {d.graph.openBlockers(task.id, d.tasks).map((b) => b.title).join(', ')}</span>}
            {detailLine && <span className="rv-desc" title={detailLine}>{detailLine}</span>}
          </div>
        </div>
        <button
          className={`pick ${picked ? 'on' : ''}`}
          aria-pressed={picked}
          aria-label={picked ? 'Remove from Focus' : 'Add to Focus for today'}
          title={picked ? 'Remove from Focus' : 'Add to Focus for today'}
          onClick={() => {
            onTouch();
            void store.setFocus([task.id], !picked);
          }}
        >
          <Icon name="star" size={18} filled={picked} />
        </button>
        <button className={`btn small rv-ok desktop-only ${reviewed ? 'on' : ''}`} onClick={() => onReviewed(false)} title="Nothing to change: mark as reviewed">
          <Icon name="check" size={15} /> {reviewed ? 'Next' : 'Reviewed'}
        </button>
      </div>

      <div className="rv-fields">
        <div className="rv-field rv-project">
          <span className="rv-label">Project</span>
          <ProjectPicker value={task.projectId} onChange={(projectId) => update({ projectId })} />
        </div>
        <div className="rv-field rv-prio">
          <span className="rv-label">Priority</span>
          <div className="segmented rv-seg" role="radiogroup" aria-label="Priority">
            {([0, 1, 2, 3, 4] as Priority[]).map((p) => (
              <button
                key={p}
                role="radio"
                aria-checked={task.priority === p}
                aria-label={PRIORITY_LABELS[p]}
                title={PRIORITY_LABELS[p]}
                className={`${task.priority === p ? 'on' : ''} p${p}`}
                onClick={() => update({ priority: p })}
              >
                {p === 0 ? '–' : PRIORITY_SHORT[p]}
              </button>
            ))}
          </div>
        </div>
        <div className="rv-field rv-due">
          <span className="rv-label">Due{overdue && <span className="rv-overdue"> · overdue</span>}</span>
          <div className="rv-inline">
            <input
              type="date"
              aria-label="Due date"
              className={overdue ? 'overdue' : ''}
              value={task.dueDate ?? ''}
              onChange={(e) => update({ dueDate: e.target.value || null, ...(e.target.value ? {} : { dueTime: null }) })}
            />
            {task.dueDate && (
              <button className="iconbtn rv-clear" aria-label="Clear due date" title="Clear due date" onClick={() => update({ dueDate: null, dueTime: null })}>
                <Icon name="close" size={15} />
              </button>
            )}
          </div>
        </div>
        <div className="rv-field rv-where">
          <span className="rv-label">Where</span>
          <select aria-label="Where" value={task.context ?? ''} onChange={(e) => update({ context: (e.target.value || null) as Context | null })}>
            <option value="">Like project</option>
            <option value="office">Office</option>
            <option value="home">Home</option>
            <option value="any">Anywhere</option>
          </select>
        </div>
        <div className="rv-field rv-tagsfield">
          <span className="rv-label">Tags</span>
          <TagField
            tags={tags}
            all={s.tags}
            onChange={(names) => {
              onTouch();
              void store.setTags(task.id, names);
            }}
          />
        </div>
      </div>

      <div className="rv-note">
        <Icon name="note" size={15} className="rv-noteicon" />
        <input
          aria-label="Add a note"
          placeholder="Add a note and press Enter"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              void saveNote();
            }
          }}
        />
        {note.trim() && <button className="btn small" onClick={() => void saveNote()}>Add</button>}
        {notes[0] && (
          <span className="rv-lastnote" title={notes[0].body}>
            {formatTimestamp(notes[0].createdAt)}: {notes[0].body.replace(/\s+/g, ' ')}
          </span>
        )}
      </div>
      {/* Phone: the main action sits at the bottom of the card, under the thumb. */}
      <button className={`btn rv-ok rv-ok-phone phone-only ${reviewed ? 'on' : ''}`} onClick={() => onReviewed(false)}>
        <Icon name="check" size={16} /> {reviewed ? 'Done with this one' : 'Reviewed, nothing to change'}
      </button>
    </div>
  );
}

const PRIORITY_SHORT: Record<Priority, string> = { 0: '–', 1: 'Low', 2: 'Med', 3: 'High', 4: 'Crit' };

/** Tags as chips with ×, plus a field that suggests existing tags (Enter or comma adds). */
function TagField({ tags, all, onChange }: { tags: Tag[]; all: Tag[]; onChange: (names: string[]) => void }) {
  const [q, setQ] = useState('');
  const [hl, setHl] = useState(0);
  const [focused, setFocused] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const names = tags.map((t) => t.name);
  const term = q.trim().replace(/^#/, '').toLowerCase();
  const matches = useMemo(
    () => (focused ? all.filter((t) => !names.some((n) => n.toLowerCase() === t.name.toLowerCase()) && t.name.toLowerCase().includes(term)).slice(0, 6) : []),
    [all, names.join(','), term, focused], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const add = (name: string) => {
    const clean = name.trim().replace(/^#/, '');
    setQ('');
    setHl(0);
    if (!clean || names.some((n) => n.toLowerCase() === clean.toLowerCase())) return;
    onChange([...names, clean]);
  };
  return (
    <div className="rv-tags" onClick={() => input.current?.focus()}>
      {tags.map((t) => (
        <span key={t.id} className="chip k-tag">
          #{t.name}
          <button
            className="chip-x"
            aria-label={`Remove tag ${t.name}`}
            onClick={(e) => {
              e.stopPropagation();
              onChange(names.filter((n) => n !== t.name));
            }}
          >
            <Icon name="close" size={12} />
          </button>
        </span>
      ))}
      <input
        ref={input}
        aria-label="Add a tag"
        placeholder={tags.length ? '' : 'Add tag'}
        value={q}
        onFocus={() => setFocused(true)}
        onBlur={() => {
          setFocused(false);
          if (q.trim()) add(q);
        }}
        onChange={(e) => {
          const v = e.target.value;
          if (v.endsWith(',')) add(v.slice(0, -1));
          else {
            setQ(v);
            setHl(0);
          }
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' && matches.length) {
            e.preventDefault();
            setHl((h) => Math.min(h + 1, matches.length - 1));
          } else if (e.key === 'ArrowUp' && matches.length) {
            e.preventDefault();
            setHl((h) => Math.max(h - 1, 0));
          } else if (e.key === 'Enter') {
            e.preventDefault();
            add(term && matches[hl] && matches[hl]!.name.toLowerCase().startsWith(term) ? matches[hl]!.name : q);
          } else if (e.key === 'Backspace' && !q && names.length) {
            onChange(names.slice(0, -1));
          } else if (e.key === 'Escape') {
            setQ('');
            (e.target as HTMLInputElement).blur();
          }
        }}
      />
      {matches.length > 0 && (term || focused) && (
        <div className="suggest" role="listbox">
          {matches.map((t, i) => (
            <button key={t.id} className={i === hl ? 'hl' : ''} role="option" aria-selected={i === hl} onMouseDown={(e) => e.preventDefault()} onClick={() => add(t.name)}>
              #{t.name}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
