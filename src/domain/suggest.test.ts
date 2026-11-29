import { describe, expect, it } from 'vitest';
import { applySuggestion, suggestFor, wordAt } from './suggest';
import { parseQuickAdd } from './quickadd';

const data = { tags: ['finance', 'family', 'waiting'], projects: ['Work', 'Work/Admin', 'Home Office'] };

describe('quick add suggestions', () => {
  it('finds the word at the caret', () => {
    expect(wordAt('Call #fin today', 9)).toEqual({ start: 5, end: 9, word: '#fin' });
    expect(wordAt('Call ', 5).word).toBe('');
  });

  it('suggests tags, projects by path and ^words, plus a new one', () => {
    expect(suggestFor('#f', data).map((s) => s.insert)).toEqual(['#finance', '#family', '#f']);
    expect(suggestFor('#finance', data).map((s) => s.kind)).toEqual(['tag']);
    expect(suggestFor('@adm', data)[0]).toMatchObject({ insert: '@Work/Admin', kind: 'project' });
    expect(suggestFor('@home_of', data)[0]).toMatchObject({ insert: '@Home_Office' });
    expect(suggestFor('@Garden', data).at(-1)).toMatchObject({ insert: '@Garden', kind: 'new' });
    expect(suggestFor('^', data).map((s) => s.insert)).toEqual(['^home', '^office', '^any', '^today']);
    expect(suggestFor('^of', data).map((s) => s.insert)).toEqual(['^office']);
    expect(suggestFor('plain', data)).toEqual([]);
  });

  it('replaces the word and the result parses back', () => {
    const r = applySuggestion('Call @adm fri', 9, '@Work/Admin');
    expect(r).toEqual({ text: 'Call @Work/Admin fri', caret: 17 });
    expect(applySuggestion('Plan @home_of', 13, '@Home_Office').text).toBe('Plan @Home_Office ');
    expect(parseQuickAdd('Plan @Home_Office ^office ^today', '2026-11-24')).toMatchObject({ title: 'Plan', projectPath: 'Home Office', context: 'office', focus: true });
  });
});
