import { toDateStr } from '../domain/dates';
import { parseQuickAdd } from '../domain/quickadd';
import type { Id } from '../domain/types';
import type { Store } from './store';

export interface QuickAddExtras {
  /** The details line under the field. "- [ ] item" lines in it become checklist items. */
  description?: string;
  /** Checklist items, for example copied from an earlier task. */
  checklist?: { text: string; done?: boolean }[];
}

/**
 * Creates a task from one line of quick-add text ("Call accountant fri 14:00 !high
 * #finance @Work/Admin ^office"). Without an @Project it goes to `defaults.projectId`, or
 * the Inbox. Returns null when the line has no title.
 */
export async function quickAddTask(store: Store, text: string, defaults?: { projectId?: Id | null }, extras: QuickAddExtras = {}): Promise<Id | null> {
  const r = parseQuickAdd(text, toDateStr(new Date()));
  if (!r.title) return null;
  const projectId = r.projectPath ? await store.ensureProjectPath(r.projectPath) : (defaults?.projectId ?? null);
  return store.createTask({
    title: r.title,
    priority: r.priority ?? 0,
    dueDate: r.dueDate,
    dueTime: r.dueTime,
    projectId,
    estimateMin: r.estimateMin,
    tagNames: r.tags,
    recurrence: r.rule ? { rule: r.rule, mode: r.mode } : null,
    context: r.context,
    focus: r.focus,
    description: extras.description?.trim() ?? '',
    // New items start unticked, even when copied from a finished task.
    checklist: (extras.checklist ?? []).map((c) => c.text),
  });
}
