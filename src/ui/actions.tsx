import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import type { Id, Status, Task } from '../domain/types';
import { quickAddTask, type QuickAddExtras } from '../db/quick-add';
import { StoreError } from '../db/store';
import { useStore } from './state';

interface Actions {
  changeStatus: (id: Id, to: Status) => Promise<void>;
  quickAdd: (text: string, defaults?: { projectId?: Id | null }, extras?: QuickAddExtras) => Promise<Id | null>;
  notify: (msg: string) => void;
  /** In-app yes/no question. Use this, never window.confirm(): the macOS desktop app's
   *  webview (WKWebView under Tauri) has no confirm dialog and returns false at once. */
  ask: (q: Question) => Promise<boolean>;
}

export interface Question {
  title: string;
  body?: string;
  /** Label of the button that says yes, e.g. "Delete". */
  confirm: string;
  /** Show the yes button in the danger colour (for deletes). */
  danger?: boolean;
}

const ActionsContext = createContext<Actions | null>(null);
export const useActions = () => useContext(ActionsContext)!;

export function ActionsProvider({ children }: { children: ReactNode }) {
  const store = useStore();
  const [override, setOverride] = useState<{ task: Task; to: Status; blockers: Task[] } | null>(null);
  const [reason, setReason] = useState('');
  const [toast, setToast] = useState<string | null>(null);
  const [question, setQuestion] = useState<(Question & { resolve: (yes: boolean) => void }) | null>(null);

  const ask = useCallback(
    (q: Question) =>
      new Promise<boolean>((resolve) => {
        setQuestion((prev) => {
          prev?.resolve(false);
          return { ...q, resolve };
        });
      }),
    [],
  );
  const answer = useCallback((yes: boolean) => {
    setQuestion((prev) => {
      prev?.resolve(yes);
      return null;
    });
  }, []);

  const notify = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((t) => (t === msg ? null : t)), 4000);
  }, []);

  const changeStatus = useCallback(
    async (id: Id, to: Status) => {
      try {
        const { nextId } = await store.setStatus(id, to);
        if (nextId) notify(`Next one due ${store.task(nextId).dueDate}`);
      } catch (e) {
        if (e instanceof StoreError && e.code === 'blocked') {
          setReason('');
          setOverride({ task: store.task(id), to, blockers: e.detail as Task[] });
        } else notify(e instanceof Error ? e.message : String(e));
      }
    },
    [store, notify],
  );

  const quickAdd = useCallback((text: string, defaults?: { projectId?: Id | null }, extras?: QuickAddExtras) => quickAddTask(store, text, defaults, extras), [store]);

  const confirmOverride = async () => {
    if (!override || !reason.trim()) return;
    try {
      await store.setStatus(override.task.id, override.to, reason);
    } catch (e) {
      notify(e instanceof Error ? e.message : String(e));
    }
    setOverride(null);
  };

  return (
    <ActionsContext.Provider value={{ changeStatus, quickAdd, notify, ask }}>
      {children}
      {override && (
        <div className="modal-bg" onClick={() => setOverride(null)}>
          <div className="modal" role="dialog" aria-modal="true" aria-labelledby="ov-title" onClick={(e) => e.stopPropagation()}>
            <h2 id="ov-title">"{override.task.title}" is blocked</h2>
            <p className="muted small">Still waiting on: {override.blockers.map((b) => b.title).join(', ')}.</p>
            <p className="small">To {override.to === 'done' ? 'complete' : 'start'} it anyway, give a reason. It is saved as a note on the task.</p>
            <textarea autoFocus value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Reason for the override" onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) confirmOverride(); }} />
            <div className="actions end">
              <button className="btn" onClick={() => setOverride(null)}>Cancel</button>
              <button className="btn primary" disabled={!reason.trim()} onClick={confirmOverride}>
                {override.to === 'done' ? 'Complete anyway' : 'Start anyway'}
              </button>
            </div>
          </div>
        </div>
      )}
      {question && <AskDialog q={question} onAnswer={answer} />}
      {toast && (
        <div role="status" className="toast">
          {toast}
        </div>
      )}
    </ActionsContext.Provider>
  );
}

function AskDialog({ q, onAnswer }: { q: Question; onAnswer: (yes: boolean) => void }) {
  const yesRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    yesRef.current?.focus();
    // Capture phase, and stop it there, so the list's single-key shortcuts (x, s, j, Esc, Cmd+P...)
    // do not fire behind the dialog. Enter/Space/Tab keep their default (press or move between buttons).
    const onKey = (e: KeyboardEvent) => {
      e.stopPropagation();
      if (e.key === 'Escape') {
        e.preventDefault();
        onAnswer(false);
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onAnswer]);
  return (
    <div className="modal-bg ask-bg" onClick={() => onAnswer(false)}>
      <div className="modal ask" role="alertdialog" aria-modal="true" aria-labelledby="ask-title" aria-describedby={q.body ? 'ask-body' : undefined} onClick={(e) => e.stopPropagation()}>
        <h2 id="ask-title">{q.title}</h2>
        {q.body && (
          <p id="ask-body" className="muted small">
            {q.body}
          </p>
        )}
        <div className="actions end">
          <button className="btn" onClick={() => onAnswer(false)}>
            Cancel
          </button>
          <button ref={yesRef} className={q.danger ? 'btn destructive' : 'btn primary'} onClick={() => onAnswer(true)}>
            {q.confirm}
          </button>
        </div>
      </div>
    </div>
  );
}
