import { describe, expect, it } from 'vitest';
import { sharedTask } from './share';

describe('shared task', () => {
  it('keeps a plain title and adds notes and link to the description', () => {
    expect(sharedTask({ title: ' Reply  to Anna ', notes: 'About the budget', url: 'https://x.example/1', source: 'Outlook' })).toEqual({
      title: 'Reply to Anna',
      description: 'About the budget\n\nhttps://x.example/1',
      source: 'Outlook',
    });
  });

  it('splits shared text into a title and notes', () => {
    expect(sharedTask({ title: '\nCall the plumber\r\nabout the leak\nbefore Friday' })).toMatchObject({ title: 'Call the plumber', description: 'about the leak\nbefore Friday' });
  });

  it('turns a bare link into a reading task and keeps the link', () => {
    expect(sharedTask({ title: 'https://www.example.com/blog/post/' })).toMatchObject({ title: 'Read example.com/blog/post', description: 'https://www.example.com/blog/post/' });
  });

  it('refuses an empty title and links that are not web or mail links', () => {
    expect(sharedTask({ title: '  \n ' })).toEqual({ error: 'The task needs a name.' });
    expect(sharedTask({ title: 'x', url: 'javascript:alert(1)' })).toHaveProperty('error');
    expect(sharedTask({ title: 5 })).toHaveProperty('error');
  });
});
