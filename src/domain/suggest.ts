import { CARET_WORDS } from './quickadd';
import { fuzzyFilter } from './fuzzy';

/** The word the caret is in (or right after), with where it starts and ends. */
export function wordAt(text: string, caret: number): { start: number; end: number; word: string } {
  let start = caret;
  while (start > 0 && !/\s/.test(text[start - 1]!)) start--;
  let end = caret;
  while (end < text.length && !/\s/.test(text[end]!)) end++;
  return { start, end, word: text.slice(start, end) };
}

export interface Suggestion {
  /** What replaces the word, for example "@Work/Admin" or "#finance". */
  insert: string;
  label: string;
  hint?: string;
  kind: 'tag' | 'project' | 'context' | 'focus' | 'new';
}

/** Project paths use "/" between levels; spaces are typed as "_" in quick add. */
export const projectToken = (path: string) => `@${path.replace(/ /g, '_')}`;
export const tagToken = (name: string) => `#${name.replace(/ /g, '_')}`;

/**
 * Suggestions for the word being typed: #tags, @projects (by full path) and ^ words.
 * Empty when the word starts with something else.
 */
export function suggestFor(word: string, data: { tags: string[]; projects: string[] }, limit = 6): Suggestion[] {
  const sigil = word[0];
  const q = word.slice(1).replace(/_/g, ' ');
  if (sigil === '#') {
    const hits = fuzzyFilter(q, data.tags, (t) => t, limit).map((t): Suggestion => ({ insert: tagToken(t), label: `#${t}`, kind: 'tag' }));
    if (q && !data.tags.some((t) => t.toLowerCase() === q.toLowerCase())) hits.push({ insert: tagToken(q), label: `#${q}`, hint: 'new tag', kind: 'new' });
    return hits.slice(0, limit);
  }
  if (sigil === '@') {
    const hits = fuzzyFilter(q, data.projects, (p) => p, limit).map((p): Suggestion => ({ insert: projectToken(p), label: p, kind: 'project' }));
    if (q && !data.projects.some((p) => p.toLowerCase() === q.toLowerCase())) hits.push({ insert: projectToken(q), label: q, hint: 'new project', kind: 'new' });
    return hits.slice(0, limit);
  }
  if (sigil === '^') {
    const seen = new Set<string>();
    return Object.entries(CARET_WORDS)
      .filter(([w]) => w.startsWith(q.toLowerCase()))
      .filter(([, c]) => !seen.has(c.label) && (seen.add(c.label), true))
      .map(([w, c]): Suggestion => ({
        insert: `^${w}`,
        label: `^${w}`,
        hint: c.focus ? 'put in Focus today' : c.context === 'any' ? 'any place' : `ranks higher at ${c.label.toLowerCase()}`,
        kind: c.focus ? 'focus' : 'context',
      }));
  }
  return [];
}

/** Replaces the word at the caret with `insert` plus a space. Returns the new text and caret. */
export function applySuggestion(text: string, caret: number, insert: string): { text: string; caret: number } {
  const { start, end } = wordAt(text, caret);
  const after = text.slice(end);
  const glue = after.startsWith(' ') ? '' : ' ';
  const next = text.slice(0, start) + insert + glue + after;
  return { text: next, caret: start + insert.length + 1 };
}
