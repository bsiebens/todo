import { uuidv7 } from './ids';

/** One line of a task's checklist. */
export interface ChecklistItem {
  id: string;
  text: string;
  done: boolean;
}

/**
 * The checklist is stored on the task as one JSON text column, so it syncs as one
 * field (the last edit of the whole list wins). Anything unreadable becomes an empty list.
 */
export function parseChecklist(raw: unknown): ChecklistItem[] {
  if (typeof raw !== 'string' || !raw) return [];
  try {
    const v = JSON.parse(raw) as unknown;
    if (!Array.isArray(v)) return [];
    return v
      .filter((x): x is Record<string, unknown> => !!x && typeof x === 'object' && typeof (x as { text?: unknown }).text === 'string')
      .map((x) => ({ id: typeof x.id === 'string' && x.id ? x.id : uuidv7(), text: String(x.text), done: x.done === true }));
  } catch {
    return [];
  }
}

export const serializeChecklist = (items: ChecklistItem[]): string => JSON.stringify(items.map(({ id, text, done }) => ({ id, text, done })));

export const newItem = (text: string, done = false): ChecklistItem => ({ id: uuidv7(), text: text.trim(), done });

const BOX = /^\s*(?:[-*+]\s+)?\[([ xX])\]\s+(.*\S)\s*$/;

/**
 * Takes Markdown checklist lines ("- [ ] item", "- [x] item") out of a description.
 * This is how checklists were written before they were real; old data is moved over
 * with this, and the description keeps everything else.
 */
export function extractChecklist(description: string): { description: string; items: ChecklistItem[] } {
  if (!/\[[ xX]\]/.test(description)) return { description, items: [] };
  const keep: string[] = [];
  const items: ChecklistItem[] = [];
  for (const line of description.split(/\r?\n/)) {
    const m = BOX.exec(line);
    if (m) items.push(newItem(m[2]!, m[1] !== ' '));
    else keep.push(line);
  }
  if (!items.length) return { description, items };
  // Tidy the gaps the removed lines leave behind.
  const rest = keep.join('\n').replace(/\n{3,}/g, '\n\n').trim();
  return { description: rest, items };
}

export function checklistProgress(items: ChecklistItem[]): { done: number; total: number } {
  return { done: items.filter((i) => i.done).length, total: items.length };
}

/** Plain text of the list, for search. */
export const checklistText = (items: ChecklistItem[]) => items.map((i) => i.text).join(' ');
