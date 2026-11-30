import { isOpen, type Task } from './types';

/** A task looked at less recently than this comes back in the weekly review. */
export const REVIEW_DAYS = 14;

/** When a task last needs to have been reviewed to stay out of the review list. */
export const reviewCutoff = (now: Date) => new Date(now.getTime() - REVIEW_DAYS * 86_400_000).toISOString();

/** Open and not reviewed in the last REVIEW_DAYS days (or never). */
export const needsReview = (t: Pick<Task, 'status' | 'reviewedAt'>, now: Date) => isOpen(t) && (!t.reviewedAt || t.reviewedAt < reviewCutoff(now));

/** Never reviewed first, then the longest ago. */
export const byLastReview = (a: Pick<Task, 'reviewedAt'>, b: Pick<Task, 'reviewedAt'>) => (a.reviewedAt ?? '').localeCompare(b.reviewedAt ?? '');
