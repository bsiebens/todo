import type { Store } from '../db/store';
import { Icon } from './Icon';
import { presetName } from './Tuning';
import type { View } from './views';
import { isDesktop } from '../platform/desktop';
import { DesktopSettings } from './DesktopSettings';
import { SyncSettings } from './SyncSettings';
import { LookSwitch, ThemeSwitch } from './ThemeSwitch';
import { currentContext, useNow, useSnapshot, useStore } from './state';

export function downloadExport(store: Store) {
  const blob = new Blob([store.exportJson()], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `todo-export-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export function SettingsView({ onNavigate, onImport }: { onNavigate: (v: View) => void; onImport: () => void }) {
  const store = useStore();
  const s = useSnapshot();
  const now = useNow();

  const st = s.settings;
  return (
    <div className="settings">
      <div className="viewhead"><h1>Settings</h1></div>

      <SyncSettings />

      {isDesktop && (
        <>
          <h2>Desktop app</h2>
          <DesktopSettings />
        </>
      )}

      <h2>Appearance</h2>
      <div className="card">
        <div className="setting-row">
          <div>
            <div>Theme</div>
            <div className="small muted">System follows your device's light or dark setting. Saved on this device only.</div>
          </div>
          <ThemeSwitch full />
        </div>
        <div className="setting-row look-row">
          <div>
            <div>Look</div>
            <div className="small muted">Calm or Terminal, each in light and dark. Saved on this device only.</div>
          </div>
          <LookSwitch />
        </div>
      </div>

      <h2>Home or office</h2>
      <div className="card">
      <p className="card-help">
        Your context tells the app where you are. Tasks in projects set to <b>Office</b> rank higher while you are at the office and lower at home, and the
        other way round for <b>Home</b>. Give a project its context under <b>Projects &gt; Manage</b> (sub-projects inherit it). <b>Automatic</b> switches to
        Office during the days and hours below. You can also switch any time with the Home/Office button at the top of the screen.
      </p>
      <div className="fields">
        <label htmlFor="ctx">Context</label>
        <select id="ctx" value={st.contextMode} onChange={(e) => store.saveSettings({ contextMode: e.target.value as typeof st.contextMode })}>
          <option value="auto">Automatic, now {currentContext(st, now) === 'office' ? 'Office' : 'Home'}</option>
          <option value="home">Always home</option>
          <option value="office">Always office</option>
        </select>
        <label>Office days</label>
        <div className="inline">
          {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((n, i) => (
            <label key={n} className="daychip">
              <input
                type="checkbox"
                checked={st.officeDays.includes(i + 1)}
                onChange={(e) => store.saveSettings({ officeDays: e.target.checked ? [...st.officeDays, i + 1].sort() : st.officeDays.filter((x) => x !== i + 1) })}
              />{' '}
              {n}
            </label>
          ))}
        </div>
        <label>Office hours</label>
        <div className="inline">
          <input type="time" aria-label="Office start" value={st.officeStart} onChange={(e) => store.saveSettings({ officeStart: e.target.value })} />
          <span>to</span>
          <input type="time" aria-label="Office end" value={st.officeEnd} onChange={(e) => store.saveSettings({ officeEnd: e.target.value })} />
        </div>
      </div>
      </div>

      <h2>Urgency</h2>
      <div className="card">
        <div className="setting-row">
          <div>
            <div>Ranking: {presetName(s.settings.weights) ?? 'Custom weights'}</div>
            <div className="small muted">Choose a preset or tune each factor, with a live preview of your list.</div>
          </div>
          <button className="btn" onClick={() => onNavigate({ kind: 'urgency' })}>
            <Icon name="sliders" size={16} /> Tune
          </button>
        </div>
      </div>

      <h2>Data</h2>
      <div className="card">
      <p className="small muted" style={{ marginTop: 0 }}>
        Stored on this device ({store.storage === 'file' ? 'a database file in the app data folder' : store.storage === 'OPFS' ? 'browser private storage, kept offline' : 'memory only: this browser does not allow offline storage, data is lost on reload'}).
      </p>
      <div className="actions">
        <button className="btn" onClick={onImport}>
          <Icon name="upload" size={16} /> Import from another app
        </button>
        <button className="btn" onClick={() => downloadExport(store)}>Export everything as JSON</button>
      </div>
      <p className="small muted">Import reads Todoist and TickTick CSV exports, Outlook and other CSV task lists, plain text lists and ToDo JSON exports.</p>
      </div>
      <p className="small muted version">ToDo {__APP_VERSION__}{isDesktop ? ', desktop app' : ''}</p>
    </div>
  );
}
