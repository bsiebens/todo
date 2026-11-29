import { describe, expect, it } from 'vitest';
import { newItem } from './checklist';
import { predict, words } from './predict';
import { makeTask } from './testing';

describe('predict', () => {
  const tasks = [
    makeTask({ id: 'a', title: 'Pay rent', description: 'IBAN BE12 3456, ref "rent"', projectId: 'home', createdAt: '2026-10-01T08:00:00' }),
    makeTask({ id: 'b', title: 'Pay rent', description: 'IBAN BE12 3456, ref "rent"', projectId: 'home', createdAt: '2026-11-01T08:00:00' }),
    makeTask({ id: 'c', title: 'Pack for the trip to Rome', checklist: [newItem('Passport'), newItem('Charger')] }),
    makeTask({ id: 'd', title: 'Call dentist', description: 'Dr. Peeters 03 123 45 67' }),
    makeTask({ id: 'e', title: 'Write report' }),
  ];
  const tags: Record<string, string[]> = { a: ['finance'], b: ['finance', 'monthly'] };
  const tagsOf = (id: string) => tags[id] ?? [];

  it('ignores short and common words', () => {
    expect(words('Pay the rent for 12 months')).toEqual(['pay', 'rent', 'months']);
  });

  it('suggests details, project and tags from similar earlier tasks', () => {
    const p = predict('Pay rent', tasks, tagsOf);
    expect(p.similar.map((t) => t.id)).toEqual(['b', 'a']);
    expect(p.details).toEqual(['IBAN BE12 3456, ref "rent"']);
    expect(p.projectId).toBe('home');
    expect(p.tags).toEqual(['finance', 'monthly']);
  });

  it('offers the checklist of a similar task, and matches a word still being typed', () => {
    expect(predict('Pack for trip', tasks, tagsOf).checklist?.items.map((i) => i.text)).toEqual(['Passport', 'Charger']);
    expect(predict('Call dent', tasks, tagsOf).details).toEqual(['Dr. Peeters 03 123 45 67']);
  });

  it('stays quiet when nothing is alike', () => {
    expect(predict('Buy flowers', tasks, tagsOf)).toMatchObject({ similar: [], details: [], checklist: null, projectId: null, tags: [] });
    expect(predict('', tasks, tagsOf).similar).toEqual([]);
  });
});
