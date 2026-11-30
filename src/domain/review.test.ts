import { describe, expect, it } from 'vitest';
import { byLastReview, needsReview } from './review';
import { makeTask } from './testing';

const now = new Date('2026-11-30T09:00:00Z');

describe('needsReview', () => {
  it('open tasks never reviewed or reviewed more than two weeks ago', () => {
    expect(needsReview(makeTask(), now)).toBe(true);
    expect(needsReview(makeTask({ reviewedAt: '2026-11-10T09:00:00.000Z' }), now)).toBe(true);
    expect(needsReview(makeTask({ reviewedAt: '2026-11-20T09:00:00.000Z' }), now)).toBe(false);
    expect(needsReview(makeTask({ status: 'in_progress', reviewedAt: '2026-11-01T00:00:00.000Z' }), now)).toBe(true);
  });
  it('closed tasks never need a review', () => {
    expect(needsReview(makeTask({ status: 'done' }), now)).toBe(false);
    expect(needsReview(makeTask({ status: 'cancelled' }), now)).toBe(false);
  });
  it('sorts never reviewed first, then the oldest review', () => {
    const list = [makeTask({ id: 'b', reviewedAt: '2026-11-05T00:00:00Z' }), makeTask({ id: 'n' }), makeTask({ id: 'a', reviewedAt: '2026-11-01T00:00:00Z' })];
    expect(list.sort(byLastReview).map((t) => t.id)).toEqual(['n', 'a', 'b']);
  });
});
