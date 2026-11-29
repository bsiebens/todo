import { useMemo, useState, type KeyboardEvent, type RefObject } from 'react';
import { applySuggestion, suggestFor, wordAt, type Suggestion } from '../domain/suggest';

/**
 * Suggestions for the #tag, @project or ^word at the caret of a one-line field,
 * shared by the quick-add bar and the desktop quick-entry window.
 */
export function useSuggest(opts: {
  text: string;
  setText: (text: string) => void;
  caret: number;
  setCaret: (caret: number) => void;
  input: RefObject<HTMLInputElement | null>;
  tags: string[];
  projects: string[];
}) {
  const { text, setText, caret, setCaret, input, tags, projects } = opts;
  const [hl, setHl] = useState(0);
  const [closedFor, setClosedFor] = useState<string | null>(null);
  const word = wordAt(text, caret);
  const suggestions = useMemo(
    () => (word.word.length >= 1 && closedFor !== `${word.start}:${word.word}` ? suggestFor(word.word, { tags, projects }) : []),
    [word.word, word.start, closedFor, tags, projects],
  );
  const open = suggestions.length > 0;
  const active = Math.min(hl, suggestions.length - 1);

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

  return {
    suggestions,
    open,
    active,
    setHl,
    accept,
    /** Call when the text changes by typing: the list opens again from the top. */
    typed: () => (setHl(0), setClosedFor(null)),
    /** Arrow keys, Tab/Enter and Esc while the list is open. True when the key was used. */
    onKeyDown: (e: KeyboardEvent<HTMLInputElement>): boolean => {
      if (!open) return false;
      if (e.key === 'ArrowDown') return (e.preventDefault(), setHl((active + 1) % suggestions.length), true);
      if (e.key === 'ArrowUp') return (e.preventDefault(), setHl((active - 1 + suggestions.length) % suggestions.length), true);
      if (e.key === 'Tab' || e.key === 'Enter') return (e.preventDefault(), accept(active), true);
      if (e.key === 'Escape') return (e.preventDefault(), setClosedFor(`${word.start}:${word.word}`), true);
      return false;
    },
    /** ARIA props for the field. */
    comboProps: (listId: string) => ({
      role: 'combobox' as const,
      'aria-autocomplete': 'list' as const,
      'aria-expanded': open,
      'aria-controls': listId,
      'aria-activedescendant': open ? `${listId}-${active}` : undefined,
    }),
  };
}

export function SuggestList({ id, suggestions, active, setHl, accept }: { id: string; suggestions: Suggestion[]; active: number; setHl: (i: number) => void; accept: (i: number) => void }) {
  return (
    <div className="qa-suggest" id={id} role="listbox" aria-label="Suggestions">
      {suggestions.map((sg, i) => (
        <button
          key={sg.insert + sg.kind}
          id={`${id}-${i}`}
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
  );
}
