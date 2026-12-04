import { useState, useSyncExternalStore } from 'react';
import { desktopPrefs, subscribeDesktopPrefs, updateDesktopPrefs } from '../platform/desktop';
import { checkForUpdates, dismissUpdate, openExternal, showUpdateBanner, subscribeUpdates, updateState, type UpdateState } from '../platform/updates';

const useUpdates = () => useSyncExternalStore(subscribeUpdates, updateState);

function open(url: string, setError: (e: string | null) => void) {
  setError(null);
  openExternal(url).catch((e) => setError(e instanceof Error ? e.message : String(e)));
}

/** The line at the top of the desktop app when a newer version is out. */
export function UpdateBanner() {
  const s = useUpdates();
  const [error, setError] = useState<string | null>(null);
  if (!showUpdateBanner(s) || !s.latest) return null;
  return (
    <div role="status" className="banner notice update-banner">
      <span>
        <b>ToDo {s.latest.version}</b> is available. You have {__APP_VERSION__}.{error && <span className="form-error"> {error}</span>}
      </span>
      <span className="banner-actions">
        <button className="linkbtn" onClick={() => open(s.latest!.download, setError)}>Download</button>
        <button className="linkbtn" onClick={() => open(s.latest!.page, setError)}>What's new</button>
        <button className="linkbtn" onClick={dismissUpdate}>Later</button>
      </span>
    </div>
  );
}

function when(t: number) {
  return new Date(t).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
}

function statusLine(s: UpdateState, auto: boolean): string {
  const mine = `You have ${__APP_VERSION__}.`;
  switch (s.status) {
    case 'checking':
      return `${mine} Checking…`;
    case 'available':
      return `${mine} Version ${s.latest!.version} is available. Download it and run the installer; your tasks stay as they are.`;
    case 'current':
      return `${mine} That's the latest version (checked at ${when(s.checkedAt!)}).`;
    case 'error':
      return `${mine} ${s.error}`;
    default:
      return auto ? `${mine} ToDo looks for a new version a few seconds after it starts and every 6 hours.` : `${mine} Automatic checks are off.`;
  }
}

/** The updates rows of the Desktop app card in Settings. */
export function UpdateSettings() {
  const s = useUpdates();
  const prefs = useSyncExternalStore(subscribeDesktopPrefs, desktopPrefs);
  const [error, setError] = useState<string | null>(null);
  return (
    <>
      <div className="srow">
        <div className="srow-text">
          <div className="srow-title">Updates</div>
          <div className="srow-sub" aria-live="polite">{statusLine(s, prefs.updateCheck)}</div>
        </div>
        <div className="srow-actions">
          {s.status === 'available' && s.latest ? (
            <>
              <button className="btn" onClick={() => open(s.latest!.page, setError)}>What's new</button>
              <button className="btn primary" onClick={() => open(s.latest!.download, setError)}>Download {s.latest.version}</button>
            </>
          ) : (
            <button className="btn" disabled={s.status === 'checking'} onClick={() => void checkForUpdates()}>
              Check now
            </button>
          )}
        </div>
      </div>
      <div className="srow">
        <label className="scheck">
          <input type="checkbox" checked={prefs.updateCheck} onChange={(e) => void updateDesktopPrefs({ updateCheck: e.target.checked })} />
          <span className="srow-text">
            <span className="srow-title">Check for updates automatically</span>
            <span className="srow-sub">Asks GitHub for the latest release. Nothing is sent about you or your tasks.</span>
          </span>
        </label>
      </div>
      {error && <p className="form-error srow-msg" role="alert">{error}</p>}
    </>
  );
}
