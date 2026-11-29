import { describe, expect, it } from 'vitest';
import { sharedItemFrom } from './share-target';

describe('shared to the web app', () => {
  it('ignores ordinary visits', () => {
    expect(sharedItemFrom('')).toBeNull();
    expect(sharedItemFrom('?x=1')).toBeNull();
  });

  it('uses the title as the task and keeps the text and link as notes', () => {
    expect(sharedItemFrom('?share_title=Budget+review&share_text=Look+at+Q1&share_url=https%3A%2F%2Fexample.com%2Fa')).toEqual({
      title: 'Budget review',
      notes: 'Look at Q1\n\nhttps://example.com/a',
    });
  });

  it('takes the first line of text when there is no title, and finds a link in the text', () => {
    expect(sharedItemFrom('?share_text=' + encodeURIComponent('Call Anna back\nabout the lease https://example.com/x'))).toEqual({
      title: 'Call Anna back',
      notes: 'about the lease\n\nhttps://example.com/x',
    });
  });

  it('drops links that are not web links', () => {
    expect(sharedItemFrom('?share_title=Hi&share_url=javascript%3Aalert(1)')).toEqual({ title: 'Hi', notes: '' });
  });
});
