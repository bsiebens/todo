import { describe, expect, it } from 'vitest';
import { extractChecklist, parseChecklist, serializeChecklist } from './checklist';

describe('checklist', () => {
  it('reads stored lists and survives bad data', () => {
    const items = [{ id: 'a', text: 'One', done: true }];
    expect(parseChecklist(serializeChecklist(items))).toEqual(items);
    expect(parseChecklist('not json')).toEqual([]);
    expect(parseChecklist('{"a":1}')).toEqual([]);
    expect(parseChecklist('[{"text":"x"}]')[0]).toMatchObject({ text: 'x', done: false });
  });

  it('takes Markdown checklist lines out of a description', () => {
    const r = extractChecklist('Intro\n- [ ] One\n* [X] Two\n[ ] Three\n- [ ]\nOutro');
    expect(r.items.map((i) => [i.text, i.done])).toEqual([['One', false], ['Two', true], ['Three', false]]);
    expect(r.description).toBe('Intro\n- [ ]\nOutro');
    expect(extractChecklist('No list here').items).toEqual([]);
  });
});
