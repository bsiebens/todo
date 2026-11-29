import type { ChecklistItem } from './checklist';
import type { Id, Task } from './types';

/**
 * A small local prediction: earlier tasks with a similar title suggest details,
 * a checklist, a project and tags for the one being typed. Nothing leaves the device.
 */
export interface Prediction {
  /** Earlier tasks that look alike, best first. */
  similar: Task[];
  /** Distinct descriptions of those tasks, best first. */
  details: string[];
  /** The checklist of the best match that has one. */
  checklist: { from: Task; items: ChecklistItem[] } | null;
  /** Project most of the similar tasks were in. */
  projectId: Id | null;
  /** Tags most of the similar tasks had. */
  tags: string[];
}

const STOP = new Set(
  'a an and at be by for from in into is it of on or the to with my our your this that de het een en van voor met op te'.split(' '),
);

export function words(title: string): string[] {
  return [
    ...new Set(
      title
        .toLowerCase()
        .split(/[^\p{L}\p{N}]+/u)
        .filter((w) => w.length > 1 && !STOP.has(w) && !/^\d+$/.test(w)),
    ),
  ];
}

const EMPTY: Prediction = { similar: [], details: [], checklist: null, projectId: null, tags: [] };

export function predict(title: string, tasks: Task[], tagsOf: (id: Id) => string[], opts: { limit?: number } = {}): Prediction {
  const q = words(title);
  if (!q.length) return EMPTY;
  // Rare words say more than common ones.
  const df = new Map<string, number>();
  const tw = new Map<Id, string[]>();
  for (const t of tasks) {
    const w = words(t.title);
    tw.set(t.id, w);
    for (const x of w) df.set(x, (df.get(x) ?? 0) + 1);
  }
  const n = tasks.length || 1;
  const idf = (w: string) => Math.log(1 + n / (df.get(w) ?? 1));
  const qWeight = q.reduce((a, w) => a + idf(w), 0);
  const last = /[\p{L}\p{N}]$/u.test(title) ? q[q.length - 1]! : '';

  const scored: { t: Task; s: number }[] = [];
  for (const t of tasks) {
    const w = tw.get(t.id)!;
    if (!w.length) continue;
    // The last word may still be being typed: "dent" counts for "dentist".
    const shared = w.filter((x) => q.includes(x) || (last.length >= 3 && x.startsWith(last)));
    if (!shared.length) continue;
    const sharedW = shared.reduce((a, x) => a + idf(x), 0);
    const theirs = w.reduce((a, x) => a + idf(x), 0);
    // Share of both titles covered, so "Pay rent" matches "Pay rent" better than "Pay rent and call bank".
    const s = Math.min(1, sharedW / Math.sqrt(qWeight * theirs));
    if (s < 0.35) continue;
    scored.push({ t, s });
  }
  // Equal scores: the newer task is the better guess.
  scored.sort((a, b) => b.s - a.s || b.t.createdAt.localeCompare(a.t.createdAt));
  const similar = scored.slice(0, opts.limit ?? 5).map((x) => x.t);
  if (!similar.length) return EMPTY;

  const details: string[] = [];
  for (const t of similar) {
    const d = t.description.trim();
    if (d && !details.includes(d)) details.push(d);
  }

  const withList = similar.find((t) => t.checklist.length > 0);

  // A project or tag counts when at least half of the similar tasks share it.
  const need = Math.max(1, Math.ceil(similar.length / 2));
  const projCount = new Map<Id, number>();
  for (const t of similar) if (t.projectId) projCount.set(t.projectId, (projCount.get(t.projectId) ?? 0) + 1);
  const bestProj = [...projCount].sort((a, b) => b[1] - a[1])[0];
  const tagCount = new Map<string, number>();
  for (const t of similar) for (const g of tagsOf(t.id)) tagCount.set(g, (tagCount.get(g) ?? 0) + 1);

  return {
    similar,
    details: details.slice(0, 3),
    checklist: withList ? { from: withList, items: withList.checklist } : null,
    projectId: bestProj && bestProj[1] >= need ? bestProj[0] : null,
    tags: [...tagCount].filter(([, c]) => c >= need).sort((a, b) => b[1] - a[1]).map(([g]) => g).slice(0, 3),
  };
}
