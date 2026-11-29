import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { formatDue, toDateStr } from '../domain/dates';
import { ProjectTree } from '../domain/projects';
import { parseQuickAdd } from '../domain/quickadd';
import type { Project } from '../domain/types';
import { QUICK_ENTRY_DONE, QUICK_ENTRY_SAVE, QUICK_THEME, type QuickEntryDone } from '../platform/desktop-core';
import { Icon } from './Icon';
import { SuggestList, useSuggest } from './Suggest';
import { applyTheme, themePref, type ThemePref } from './theme';

async function tauri() {
  const [{ invoke }, { emitTo, listen }, { getCurrentWindow }] = await Promise.all([
    import('@tauri-apps/api/core'),
    import('@tauri-apps/api/event'),
    import('@tauri-apps/api/window'),
  ]);
  return { invoke, emitTo, listen, win: getCurrentWindow() };
}

type Api = Awaited<ReturnType<typeof tauri>>;

/** Tag names and project paths for the suggestions, read straight from the app's database. */
async function loadNames(api: Api): Promise<{ tags: string[]; projects: string[] }> {
  const q = (sql: string) => api.invoke<Record<string, unknown>[]>('db_query', { sql, params: [] }).catch(() => []);
  const [tags, projects] = await Promise.all([
    q('SELECT name FROM tag WHERE deleted_at IS NULL ORDER BY lower(name)'),
    q("SELECT id, parent_id AS parentId, name, sort_key AS sortKey, archived_at AS archivedAt FROM project WHERE deleted_at IS NULL"),
  ]);
  const tree = new ProjectTree(projects as unknown as Project[]);
  return {
    tags: tags.map((t) => String(t.name)),
    projects: tree.flatten().filter(({ project }) => !project.archivedAt).map(({ project }) => tree.path(project.id, '/')),
  };
}

/**
 * The desktop app's quick-entry window (Ctrl+Alt+N): one line, Enter saves the task
 * to the Inbox (or the @Project typed) and closes, Esc cancels. The main window
 * owns the database and does the saving, so the task shows up there and syncs at once.
 */
export function QuickEntry() {
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  const [caret, setCaret] = useState(0);
  const [names, setNames] = useState<{ tags: string[]; projects: string[] }>({ tags: [], projects: [] });
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const api = useRef<Api | null>(null);
  const busyRef = useRef(false);
  busyRef.current = busy;

  const today = toDateStr(new Date());
  const parsed = useMemo(() => (text.trim() ? parseQuickAdd(text, today) : null), [text, today]);
  const target = parsed?.projectPath ?? 'Inbox';
  const sg = useSuggest({ text, setText, caret, setCaret, input, tags: names.tags, projects: names.projects });

  // The window grows to make room for the suggestions under the field.
  const shown = sg.open ? sg.suggestions.length : 0;
  useLayoutEffect(() => {
    const extra = shown && list.current ? list.current.offsetHeight + 10 : 0;
    void api.current?.invoke('quick_window_extra', { extra }).catch(() => {});
  }, [shown]);

  useEffect(() => {
    const cleanups: (() => void)[] = [];
    let gone = false;
    // The native backdrop (macOS, Windows) follows the app's theme too.
    let pref: ThemePref = themePref();
    const syncTheme = () => {
      const theme = applyTheme(pref);
      void api.current?.invoke('quick_window_theme', { dark: theme === 'dark' }).catch(() => {});
    };
    const reset = async () => {
      syncTheme();
      setText('');
      setCaret(0);
      setError(null);
      setBusy(false);
      void loadNames(api.current!).then(setNames);
      // Not paired yet: nothing may be saved (and the main window shows the sign-in screen).
      const rows = await api.current!.invoke<unknown[]>('db_query', { sql: "SELECT 1 AS ok FROM sync_state WHERE key = 'token'", params: [] }).catch(() => []);
      setSignedIn(rows.length > 0);
      setTimeout(() => input.current?.focus(), 0);
    };
    tauri().then(async (t) => {
      if (gone) return;
      api.current = t;
      cleanups.push(await t.listen('quick-open', reset));
      // Chosen in the main window (this window doesn't see its storage change right away).
      cleanups.push(await t.listen<ThemePref>(QUICK_THEME, (e) => ((pref = e.payload), syncTheme())));
      // Clicking another app puts the window away, like Spotlight.
      cleanups.push(
        await t.win.onFocusChanged(({ payload: focused }) => {
          if (!focused && !busyRef.current) void t.win.hide();
        }),
      );
      await reset();
      void t.invoke('quick_ready').catch(() => {});
    });
    return () => {
      gone = true;
      cleanups.forEach((fn) => fn());
    };
  }, []);

  const hide = () => void api.current?.win.hide();

  const save = async () => {
    const t = api.current;
    if (!t || busy || !text.trim()) return;
    if (!parsed?.title) return setError('Type a name for the task.');
    setBusy(true);
    setError(null);
    const id = crypto.randomUUID();
    try {
      const done = await new Promise<QuickEntryDone>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('ToDo did not answer. Try again.')), 5000);
        void t
          .listen<QuickEntryDone>(QUICK_ENTRY_DONE, (e) => {
            if (e.payload.id !== id) return;
            clearTimeout(timer);
            resolve(e.payload);
          })
          .then((unlisten) => setTimeout(unlisten, 5100));
        void t.emitTo('main', QUICK_ENTRY_SAVE, { id, text });
      });
      if (!done.ok) throw new Error(done.error ?? 'The task was not saved.');
      setText('');
      await t.win.hide();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  if (signedIn === false) {
    return (
      <div className="quick-entry">
        <div className="qe-signin">
          <span>Sign in to ToDo first.</span>
          <button className="btn primary" autoFocus onClick={() => (void api.current?.invoke('show_window'), hide())} onKeyDown={(e) => e.key === 'Escape' && hide()}>
            Open ToDo
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="quick-entry">
      <div className="qe-field">
        <span className="qa-icon" aria-hidden="true"><Icon name="plus" size={20} /></span>
        <input
          ref={input}
          autoFocus
          aria-label="New task"
          {...sg.comboProps('qe-suggest')}
          placeholder="New task: Call accountant fri 14:00 !high #finance ^office"
          value={text}
          disabled={busy}
          onChange={(e) => (setText(e.target.value), setCaret(e.target.selectionStart ?? e.target.value.length), setError(null), sg.typed())}
          onSelect={(e) => setCaret(e.currentTarget.selectionStart ?? e.currentTarget.value.length)}
          onKeyDown={(e) => {
            if (sg.onKeyDown(e)) return;
            if (e.key === 'Enter') void save();
            if (e.key === 'Escape') hide();
          }}
        />
      </div>
      {sg.open && (
        <div ref={list} className="qe-suggest">
          <SuggestList id="qe-suggest" suggestions={sg.suggestions} active={sg.active} setHl={sg.setHl} accept={sg.accept} />
        </div>
      )}
      <div className="qe-foot" aria-live="polite">
        {error ? (
          <span className="qe-error" role="alert">{error}</span>
        ) : (
          <span className="chips">
            {parsed?.chips
              .filter((c) => c.kind !== 'project')
              .map((c, i) => (
                <span className={`chip k-${c.kind}`} key={i}>{c.kind === 'date' ? formatDue(c.label, null, today) : c.label}</span>
              ))}
          </span>
        )}
        <span className="qe-hint">
          <kbd>Enter</kbd> adds to <strong>{target}</strong> · <kbd>Esc</kbd> cancels
        </span>
      </div>
    </div>
  );
}
