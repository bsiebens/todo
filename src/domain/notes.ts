import type { Note } from './types';

/**
 * Notes someone wrote, as opposed to the automatic history ("Created", "Moved to …").
 * A reason typed when overriding blockers is saved as a history line but is the
 * person's own words, so it counts too.
 */
export function isWrittenNote(n: Pick<Note, 'kind' | 'body'>): boolean {
  return n.kind === 'user' || / \(override\): \S/.test(n.body);
}

export const writtenNotes = <T extends Pick<Note, 'kind' | 'body'>>(notes: readonly T[] | undefined): T[] => (notes ?? []).filter(isWrittenNote);
