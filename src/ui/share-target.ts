/**
 * The installed web app is a share target (Windows and Android share sheets, see the
 * manifest's share_target): the shared page or text arrives as ?share_title=…&share_text=…&share_url=….
 * This reads it once, removes it from the address bar and turns it into a task line
 * plus notes for the description. The task is only made after the person presses Enter.
 */
export interface SharedItem {
  title: string;
  notes: string;
}

export function sharedItemFrom(search: string): SharedItem | null {
  const q = new URLSearchParams(search);
  if (!q.has('share_title') && !q.has('share_text') && !q.has('share_url')) return null;
  const title = (q.get('share_title') ?? '').trim();
  const text = (q.get('share_text') ?? '').trim();
  let url = (q.get('share_url') ?? '').trim();
  // Some apps put the link in the text instead.
  const inText = !url && /https?:\/\/\S+/.exec(text);
  if (inText) url = inText[0];
  if (url && !/^https?:\/\//i.test(url)) url = '';
  const rest = inText ? text.replace(inText[0], '').trim() : text;
  const firstLine = (title || rest.split('\n')[0] || url).replace(/\s+/g, ' ').trim().slice(0, 300);
  const notes = [title ? rest : rest.split('\n').slice(1).join('\n').trim(), url].filter(Boolean).join('\n\n');
  if (!firstLine && !notes) return null;
  return { title: firstLine, notes };
}

export function takeSharedItem(): SharedItem | null {
  if (typeof location === 'undefined') return null;
  const item = sharedItemFrom(location.search);
  if (item) {
    const q = new URLSearchParams(location.search);
    for (const k of ['share_title', 'share_text', 'share_url']) q.delete(k);
    const rest = q.toString();
    history.replaceState(null, '', location.pathname + (rest ? `?${rest}` : '') + location.hash);
  }
  return item;
}
