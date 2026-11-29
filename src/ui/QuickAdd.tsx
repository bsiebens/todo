import { forwardRef, useDeferredValue, useImperativeHandle, useMemo, useRef, useState } from 'react';
import type { ChecklistItem } from '../domain/checklist';
import { formatDue, toDateStr } from '../domain/dates';
import { predict } from '../domain/predict';
import { parseQuickAdd } from '../domain/quickadd';
import { applySuggestion, projectToken, suggestFor, tagToken, wordAt } from '../domain/suggest';
import type { Id } from '../domain/types';
import { useActions } from './actions';
import { Icon } from './Icon';
import { useDerived, useSnapshot } from './state';

interface Props {
  defaultProjectId?: Id | null;
  onCreated?: (id: Id) => void;
  autoFocus?: boolean;
  /** Text to start with (something shared to ToDo). */
  initialText?: string;
}

export const SHORTCUT = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.userAgent) ? '⌘K' : 'Ctrl K';

/** The words quick add understands, shown under the field. */
export const SYNTAX_HINT: [string, string][] = [
  ['fri 14:00', 'due'],
  ['!high', 'priority'],
  ['#tag', 'tag'],
  ['@Project', 'project'],
  ['^office ^home', 'where'],
  ['^today', 'Focus'],
  ['every week', 'repeat'],
  ['~30m', 'estimate'],
];

/**
 * One line, parsed into chips as you type, with suggestions for #tags, @projects and
 * ^words, a details line, and ideas taken from similar earlier tasks. Enter saves.
 */
export const QuickAdd = forwardRef<HTMLInputElement, Props>(function QuickAdd({ defaultProjectId, onCreated, autoFocus, initialText }, ref) {
  const s = useSnapshot();
  const d = useDerived();
  const { quickAdd } = useActions();
  const [text, setText] = useState(initialText ?? '');
  const [details, setDetails] = useState('');
  const [list, setList] = useState<{ from: string; items: ChecklistItem[] } | null>(null);
  const [caret, setCaret] = useState((initialText ?? '').length);
  const [hl, setHl] = useState(0);
  const [closedFor, setClosedFor] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  useImperativeHandle(ref, () => input.current!, []);

  const today = toDateStr(d.now);
  const parsed = useMemo(() => (text.trim() ? parseQuickAdd(text, today) : null), [text, today]);

  // Suggestions for the word at the caret.
  const projectPaths = useMemo(() => d.tree.flatten().filter(({ project }) => !project.archivedAt).map(({ project }) => d.tree.path(project.id, '/')), [d.tree]);
  const tagNames = useMemo(() => s.tags.map((t) => t.name), [s.tags]);
  const word = wordAt(text, caret);
  const suggestions = useMemo(
    () => (word.word.length >= 1 && closedFor !== `${word.start}:${word.word}` ? suggestFor(word.word, { tags: tagNames, projects: projectPaths }) : []),
    [word.word, word.start, closedFor, tagNames, projectPaths],
  );
  const open = suggestions.length > 0;
  const active = Math.min(hl, suggestions.length - 1);

  // Ideas from similar earlier tasks.
  const title = useDeferredValue(parsed?.title ?? '');
  const tagsOf = (id: Id) => (d.tagsByTask.get(id) ?? []).map((t) => t.name);
  const guess = useMemo(() => predict(title, s.tasks, tagsOf), [title, s.tasks, d.tagsByTask]); // eslint-disable-line react-hooks/exhaustive-deps
  const ideas: { key: string; label: string; title: string; apply: () => void }[] = [];
  if (parsed?.title) {
    if (!details.trim()) {
      for (const [i, text] of guess.details.entries()) {
        const one = text.replace(/\s+/g, ' ');
        ideas.push({ key: `d${i}`, label: one.length > 48 ? `${one.slice(0, 46)}…` : one, title: `Use these details: ${text}`, apply: () => setDetails(text) });
      }
    }
    if (guess.checklist && !list) {
      const c = guess.checklist;
      ideas.push({ key: 'c', label: `Checklist (${c.items.length})`, title: `Copy the checklist of "${c.from.title}": ${c.items.map((x) => x.text).join(', ')}`, apply: () => setList({ from: c.from.title, items: c.items }) });
    }
    if (guess.projectId && !parsed.projectPath && !defaultProjectId && d.tree.byId.get(guess.projectId)) {
      const path = d.tree.path(guess.projectId, '/');
      ideas.push({ key: 'p', label: path, title: `Add to ${path}`, apply: () => append(projectToken(path)) });
    }
    for (const g of guess.tags) {
      if (parsed.tags.some((t) => t.toLowerCase() === g.toLowerCase())) continue;
      ideas.push({ key: `t${g}`, label: `#${g}`, title: `Tag #${g}`, apply: () => append(tagToken(g)) });
    }
  }

  function append(token: string) {
    const next = `${text.trimEnd()} ${token} `;
    setText(next);
    setCaret(next.length);
    requestAnimationFrame(() => {
      input.current?.focus();
      input.current?.setSelectionRange(next.length, next.length);
    });
  }

  const accept = (i: number) => {
    const sug = suggestions[i];
    if (!sug) return;
    const r = applySuggestion(text, caret, sug.insert);
    setText(r.text);
    setCaret(r.caret);
    setHl(0);
    requestAnimationFrame(() => {
      input.current?.focus();
      input.current?.setSelectionRange(r.caret, r.caret);
    });
  };

  const submit = async () => {
    const id = await quickAdd(text, { projectId: defaultProjectId }, { description: details, checklist: list?.items });
    if (id) {
      setText('');
      setDetails('');
      setList(null);
      setCaret(0);
      onCreated?.(id);
      input.current?.focus();
    }
  };

  const trackCaret = (el: HTMLInputElement) => setCaret(el.selectionStart ?? el.value.length);

  return (
    <div className={`quickadd ${text ? 'typing' : ''}`}>
      <span className="qa-icon" aria-hidden="true"><Icon name="plus" size={18} /></span>
      <input
        ref={input}
        autoFocus={autoFocus}
        aria-label="Add a task"
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={open}
        aria-controls="qa-suggest"
        aria-activedescendant={open ? `qa-s${active}` : undefined}
        placeholder="Add a task: Call accountant fri 14:00 !high #finance @Work/Admin"
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          trackCaret(e.target);
          setHl(0);
          setClosedFor(null);
        }}
        onSelect={(e) => trackCaret(e.currentTarget)}
        onKeyDown={(e) => {
          if (open) {
            if (e.key === 'ArrowDown') return (e.preventDefault(), setHl((active + 1) % suggestions.length));
            if (e.key === 'ArrowUp') return (e.preventDefault(), setHl((active - 1 + suggestions.length) % suggestions.length));
            if (e.key === 'Tab' || e.key === 'Enter') return (e.preventDefault(), accept(active));
            if (e.key === 'Escape') return (e.preventDefault(), setClosedFor(`${word.start}:${word.word}`));
          }
          if (e.key === 'Enter') void submit();
          if (e.key === 'Escape') (e.target as HTMLInputElement).blur();
        }}
      />
      <kbd className="qa-kbd" aria-hidden="true">{SHORTCUT}</kbd>
      <div className="qa-panel">
        {open && (
          <div className="qa-suggest" id="qa-suggest" role="listbox" aria-label="Suggestions">
            {suggestions.map((sg, i) => (
              <button
                key={sg.insert + sg.kind}
                id={`qa-s${i}`}
                type="button"
                role="option"
                tabIndex={-1}
                aria-selected={i === active}
                className={i === active ? 'hl' : ''}
                onMouseDown={(e) => e.preventDefault()}
                onMouseEnter={() => setHl(i)}
                onClick={() => accept(i)}
              >
                <span className={`qa-sg-dot k-${sg.kind}`} aria-hidden="true" />
                <span className="qa-sg-label">{sg.label}</span>
                {sg.hint && <span className="qa-sg-hint">{sg.hint}</span>}
              </button>
            ))}
          </div>
        )}
        {parsed && (parsed.chips.length > 0 || parsed.title) && (
          <div className="chips" aria-live="polite">
            {parsed.title && <span className="small muted">{parsed.title}</span>}
            {parsed.chips.map((c, i) => (
              <span className={`chip k-${c.kind}`} key={i}>{c.kind === 'date' ? formatDue(c.label, null, today) : c.label}</span>
            ))}
            {list && (
              <span className="chip k-checklist">
                Checklist ({list.items.length})
                <button type="button" className="chip-x" aria-label="Don't add the checklist" onMouseDown={(e) => e.preventDefault()} onClick={() => setList(null)}>
                  <Icon name="close" size={12} />
                </button>
              </span>
            )}
          </div>
        )}
        <div className="qa-details">
          <input
            aria-label="Details"
            placeholder="Details (optional). Enter saves"
            value={details}
            onChange={(e) => setDetails(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void submit();
              if (e.key === 'Escape') (e.target as HTMLInputElement).blur();
            }}
          />
        </div>
        {ideas.length > 0 && (
          <div className="qa-ideas" aria-label="Suggestions from similar tasks">
            <span className="small muted">Like before:</span>
            {ideas.map((x) => (
              <button key={x.key} type="button" className="qa-idea" title={x.title} onMouseDown={(e) => e.preventDefault()} onClick={x.apply}>
                {x.label}
              </button>
            ))}
          </div>
        )}
        <div className="qa-hint small muted" aria-hidden="true">
          {SYNTAX_HINT.map(([code, what]) => (
            <span key={code}>
              <code>{code}</code> {what}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
});
