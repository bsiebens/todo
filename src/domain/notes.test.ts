import { describe, expect, it } from 'vitest';
import { isWrittenNote, writtenNotes } from './notes';

describe('written notes', () => {
  it('counts user notes and override reasons, not history', () => {
    expect(isWrittenNote({ kind: 'user', body: 'Called, no answer' })).toBe(true);
    expect(isWrittenNote({ kind: 'system', body: 'Created' })).toBe(false);
    expect(isWrittenNote({ kind: 'system', body: 'Moved to Work' })).toBe(false);
    expect(isWrittenNote({ kind: 'system', body: 'Blocked by: Pay rent' })).toBe(false);
    expect(isWrittenNote({ kind: 'system', body: 'Done despite blockers (override): sent it anyway' })).toBe(true);
    expect(writtenNotes(undefined)).toEqual([]);
  });
});
