import type { ShareRequest } from '../src/sync/protocol';

const LINK = /^(https?|message|outlook|ms-outlook):/i;

/**
 * Turns what a Shortcut or the Outlook add-in sent into a task. A Shortcut often sends
 * only the shared thing as the title: several lines of text become a title (the first
 * line) plus notes, and a bare link becomes "Read example.com/page" with the link kept.
 * Returns an error message for input that can't be a task.
 */
export function sharedTask(b: Partial<Record<keyof ShareRequest, unknown>>): { title: string; description: string; source: string } | { error: string } {
  const s = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : '');
  const lines = s(b.title, 20_000).replace(/\r/g, '').split('\n').map((l) => l.trim());
  let title = (lines.find(Boolean) ?? '').replace(/\s+/g, ' ');
  const extra = lines.slice(lines.indexOf(lines.find(Boolean) ?? '') + 1).join('\n').trim();
  let link = s(b.url, 2000).trim();
  if (link && !LINK.test(link)) return { error: 'That link is not a web or mail link.' };
  if (/^https?:\/\/\S+$/i.test(title)) {
    if (!link) link = title;
    try {
      const u = new URL(title);
      const path = u.pathname.replace(/\/$/, '');
      title = `Read ${u.hostname.replace(/^www\./, '')}${path.length > 40 ? `${path.slice(0, 39)}…` : path}`;
    } catch {
      /* keep it as typed */
    }
  }
  title = title.slice(0, 500);
  if (!title) return { error: 'The task needs a name.' };
  const notes = s(b.notes, 20_000).trim();
  const description = [extra, notes, link].filter(Boolean).join('\n\n');
  return { title, description, source: s(b.source, 40).replace(/[\u0000-\u001f]/g, '').trim() };
}
