import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { checklistProgress, newItem, type ChecklistItem } from '../domain/checklist';
import { Icon } from './Icon';

interface Props {
  items: ChecklistItem[];
  onChange: (items: ChecklistItem[]) => void;
}

/**
 * A task's checklist: tick, edit in place, add (Enter adds the next one, pasting
 * several lines adds one item per line), remove, and reorder by dragging or Alt+↑/↓.
 */
export function Checklist({ items: saved, onChange: save }: Props) {
  // Saving is async; quick edits in a row build on the newest list, not the last saved one.
  const latest = useRef(saved);
  const [items, setItems] = useState(saved);
  useEffect(() => {
    latest.current = saved;
    setItems(saved);
  }, [saved]);
  const onChange = (next: ChecklistItem[]) => {
    latest.current = next;
    setItems(next);
    save(next);
  };
  const [draft, setDraft] = useState('');
  const draftRef = useRef('');
  const [dragId, setDragId] = useState<string | null>(null);
  // While dragging, the new order is only shown; it is saved once on drop.
  const [preview, setPreview] = useState<ChecklistItem[] | null>(null);
  const [focusId, setFocusId] = useState<string | null>(null);
  const refs = useRef(new Map<string, HTMLTextAreaElement>());
  const addRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!focusId) return;
    refs.current.get(focusId)?.focus();
    setFocusId(null);
  }, [focusId, items]);

  const set = (id: string, patch: Partial<ChecklistItem>) => onChange(latest.current.map((i) => (i.id === id ? { ...i, ...patch } : i)));
  const remove = (id: string) => onChange(latest.current.filter((i) => i.id !== id));
  const move = (id: string, by: number) => {
    const items = latest.current;
    const from = items.findIndex((i) => i.id === id);
    const to = from + by;
    if (from < 0 || to < 0 || to >= items.length) return;
    const next = [...items];
    next.splice(to, 0, next.splice(from, 1)[0]!);
    onChange(next);
    setFocusId(id);
  };
  const add = (lines: string[]) => {
    const fresh = lines.map((l) => l.replace(/^\s*(?:[-*+]\s+)?(?:\[[ xX]\]\s*)?/, '').trim()).filter(Boolean).map((t) => newItem(t));
    if (fresh.length) onChange([...latest.current, ...fresh]);
    draftRef.current = '';
    setDraft('');
  };

  const { done, total } = checklistProgress(items);
  const shown = preview ?? items;

  return (
    <div className="checklist">
      {total > 0 && (
        <div className="sr-only" aria-live="polite">
          {done} of {total} done
        </div>
      )}
      {shown.map((item, idx) => (
        <Row
          key={item.id}
          item={item}
          inputRef={(el) => (el ? refs.current.set(item.id, el) : refs.current.delete(item.id))}
          dragging={dragId === item.id}
          onToggle={() => set(item.id, { done: !item.done })}
          onText={(text) => (text.trim() ? text.trim() !== item.text && set(item.id, { text: text.trim() }) : remove(item.id))}
          onRemove={() => {
            remove(item.id);
            const near = items[idx + 1] ?? items[idx - 1];
            if (near) setFocusId(near.id);
            else addRef.current?.focus();
          }}
          onMove={(by) => move(item.id, by)}
          onNext={() => {
            const next = items[idx + 1];
            if (next) refs.current.get(next.id)?.focus();
            else addRef.current?.focus();
          }}
          onDragStart={() => (setDragId(item.id), setPreview(items))}
          onDragEnd={() => {
            if (preview && preview.some((x, i) => x.id !== items[i]?.id)) onChange(preview);
            setDragId(null);
            setPreview(null);
          }}
          onDragOver={() => {
            if (!dragId || dragId === item.id || !preview) return;
            const from = preview.findIndex((i) => i.id === dragId);
            if (from >= 0) {
              const next = [...preview];
              next.splice(idx, 0, next.splice(from, 1)[0]!);
              setPreview(next);
            }
          }}
        />
      ))}
      <div className="cl-add">
        <span className="cl-plus" aria-hidden="true"><Icon name="plus" size={16} /></span>
        <input
          ref={addRef}
          aria-label="Add a checklist item"
          placeholder={total ? 'Add an item' : 'Add a checklist item'}
          value={draft}
          onChange={(e) => ((draftRef.current = e.target.value), setDraft(e.target.value))}
          onPaste={(e) => {
            const text = e.clipboardData.getData('text');
            if (!/\n/.test(text.trim())) return;
            e.preventDefault();
            add(text.split(/\r?\n/));
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              add([draftRef.current]);
            }
            if (e.key === 'Escape') (e.target as HTMLInputElement).blur();
            if (e.key === 'Backspace' && !draft && items.length) {
              e.preventDefault();
              refs.current.get(items[items.length - 1]!.id)?.focus();
            }
          }}
          onBlur={() => draftRef.current.trim() && add([draftRef.current])}
        />
      </div>
    </div>
  );
}

function Row(p: {
  item: ChecklistItem;
  inputRef: (el: HTMLTextAreaElement | null) => void;
  dragging: boolean;
  onToggle: () => void;
  onText: (text: string) => void;
  onRemove: () => void;
  onMove: (by: number) => void;
  onNext: () => void;
  onDragStart: () => void;
  onDragEnd: () => void;
  onDragOver: () => void;
}) {
  const [text, setText] = useState(p.item.text);
  useEffect(() => setText(p.item.text), [p.item.text]);
  // Long items wrap onto more lines: the field grows to fit its text.
  const field = useRef<HTMLTextAreaElement | null>(null);
  useLayoutEffect(() => fit(field.current), [text]);
  useEffect(() => {
    const el = field.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    let width = el.clientWidth;
    const ro = new ResizeObserver(() => {
      if (el.clientWidth !== width) (width = el.clientWidth), fit(el);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return (
    <div
      className={`cl-item ${p.item.done ? 'done' : ''} ${p.dragging ? 'dragging' : ''}`}
      draggable
      onDragStart={(e) => {
        e.dataTransfer.effectAllowed = 'move';
        p.onDragStart();
      }}
      onDragEnd={p.onDragEnd}
      onDragOver={(e) => {
        e.preventDefault();
        p.onDragOver();
      }}
    >
      <input type="checkbox" checked={p.item.done} onChange={p.onToggle} aria-label={`${p.item.done ? 'Untick' : 'Tick'} ${p.item.text}`} />
      <textarea
        ref={(el) => ((field.current = el), p.inputRef(el))}
        className="cl-text"
        aria-label="Checklist item"
        rows={1}
        value={text}
        // One item is one line of text; pasted line breaks become spaces.
        onChange={(e) => setText(e.target.value.replace(/\s*\r?\n\s*/g, ' '))}
        onBlur={() => p.onText(text)}
        onKeyDown={(e) => {
          if (e.altKey && e.key === 'ArrowUp') return (e.preventDefault(), p.onMove(-1));
          if (e.altKey && e.key === 'ArrowDown') return (e.preventDefault(), p.onMove(1));
          if (e.key === 'Enter') return (e.preventDefault(), p.onNext());
          if (e.key === 'Backspace' && !text) return (e.preventDefault(), p.onRemove());
          if (e.key === 'Escape') (e.target as HTMLTextAreaElement).blur();
        }}
      />
      <button type="button" className="iconbtn" aria-label={`Remove ${p.item.text}`} title="Remove" onClick={p.onRemove}>
        <Icon name="close" size={15} />
      </button>
    </div>
  );
}

/** Sizes a one-row textarea to its content. */
function fit(el: HTMLTextAreaElement | null) {
  if (!el) return;
  el.style.height = 'auto';
  el.style.height = `${el.scrollHeight + el.offsetHeight - el.clientHeight}px`;
}
