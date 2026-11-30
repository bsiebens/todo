import { startAuthentication, startRegistration } from '@simplewebauthn/browser';
import { useCallback, useEffect, useState } from 'react';
import type { SignInResult } from '../sync/client';
import type { AuthStatus, DeviceInfo } from '../sync/protocol';
import { currentSubscription, disablePush, enablePush, pushSupport } from '../sync/push';
import { isDesktop } from '../platform/desktop';
import { normalizeServerUrl } from '../platform/desktop-core';
import { DesktopNotifications } from './DesktopSettings';
import { Icon } from './Icon';
import { useSnapshot, useStore, useSync, useSyncStatus } from './state';

export function defaultDeviceName(): string {
  const ua = navigator.userAgent;
  const os = /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1) ? 'iPad' : /Android/.test(ua) ? 'Android' : /Windows/.test(ua) ? 'Windows PC' : /Macintosh/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux' : 'Device';
  const browser = /Edg\//.test(ua) ? 'Edge' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : '';
  if (isDesktop) return `${os}, desktop app`;
  return browser ? `${os}, ${browser}` : os;
}

export function ago(iso: string | null, now = Date.now()): string {
  if (!iso) return 'never';
  const s = Math.max(0, Math.round((now - new Date(iso).getTime()) / 1000));
  if (s < 45) return 'just now';
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  return new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}

const errText = (e: unknown) => {
  const name = (e as { name?: string }).name;
  if (name === 'NotAllowedError' || name === 'AbortError') return 'The passkey prompt was cancelled.';
  return e instanceof Error ? e.message : String(e);
};

function useBusy() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = useCallback(async (fn: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(errText(e));
    } finally {
      setBusy(false);
    }
  }, []);
  return { busy, error, run, setError };
}

export function SyncSettings() {
  const status = useSyncStatus();
  return (
    <>
      <h2>Sync and sign-in</h2>
      {status.state === 'signed_out' ? <SignIn /> : <SignedIn />}
      <h2>Reminders</h2>
      <Reminders />
    </>
  );
}

export function SignIn({ initialCode }: { initialCode?: string | null }) {
  const sync = useSync();
  const status = useSyncStatus();
  const [server, setServer] = useState<AuthStatus | 'unreachable' | null>(null);
  const [name, setName] = useState(defaultDeviceName);
  const [code, setCode] = useState(initialCode ?? '');
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const { busy, error, run } = useBusy();

  const [address, setAddress] = useState(sync.baseUrl);

  const check = useCallback(() => {
    // The desktop app isn't served by the sync server: ask only once an address is set.
    if (isDesktop && !sync.baseUrl) return setServer('unreachable');
    setServer(null);
    sync.authStatus().then(setServer, () => setServer('unreachable'));
  }, [sync]);
  useEffect(check, [check]);

  const connect = () =>
    run(async () => {
      const url = normalizeServerUrl(address);
      setAddress(url);
      await sync.setBaseUrl(url);
      check();
    });
  const changeServer = () => run(async () => (await sync.setBaseUrl(''), check()));

  const done = (r: SignInResult) => sync.signedInWith(r);

  if (server === null)
    return (
      <div className="card scard">
        <div className="srow">
          <div className="srow-sub">Looking for the sync server…</div>
        </div>
      </div>
    );
  if (server === 'unreachable' && isDesktop) {
    return (
      <div className="card scard">
        <div className="srow">
          <div className="srow-text">
            <div className="srow-title">
              {sync.baseUrl ? (
                <>
                  <span className="syncdot s-offline" aria-hidden="true" /> No ToDo server answers at {sync.baseUrl}
                </>
              ) : (
                'Server address'
              )}
            </div>
            <div className="srow-sub">
              {sync.baseUrl ? 'Check the address and that this computer can reach it.' : 'Type the address of your ToDo server.'} After that, sign in
              with a one-time code from a device that is already signed in.
            </div>
          </div>
          <form className="srow-form" onSubmit={(e) => (e.preventDefault(), connect())}>
            <input
              aria-label="Server address"
              placeholder="https://todo.your-domain"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              autoCapitalize="none"
              autoComplete="url"
              spellCheck={false}
            />
            <button className="btn primary" disabled={busy || !address.trim()}>
              Connect
            </button>
          </form>
        </div>
        {error && (
          <p className="form-error srow-msg" role="alert">
            {error}
          </p>
        )}
      </div>
    );
  }
  if (server === 'unreachable') {
    const local = ['localhost', '127.0.0.1'].includes(location.hostname);
    return (
      <div className="card scard">
        <div className="srow">
          <div className="srow-text">
            <div className="srow-title">
              <span className="syncdot s-offline" aria-hidden="true" /> No sync server answers at this address
            </div>
            <div className="srow-sub">
              {local ? (
                <>
                  Running locally? Start it in a second terminal with <code>npm run dev:server</code> (no database needed); the setup code is printed there.
                </>
              ) : (
                'Signing in needs the ToDo server. If this is its address, it may be down or restarting.'
              )}
            </div>
          </div>
          <button className="btn" onClick={check}>Try again</button>
        </div>
      </div>
    );
  }

  const codeForm = (label: string, submit: () => Promise<unknown>, button: string, primary = false) => (
    <form className="srow-form" onSubmit={(e) => (e.preventDefault(), run(submit))}>
      <input aria-label={label} placeholder="XXXX-XXXX" value={code} onChange={(e) => setCode(e.target.value)} autoCapitalize="characters" autoComplete="one-time-code" />
      <button className={`btn${primary ? ' primary' : ''}`} disabled={busy || !code.trim()}>{button}</button>
    </form>
  );

  return (
    <div className="card scard">
      {status.error && <p className="form-error srow-msg" role="alert">{status.error}</p>}
      {isDesktop && (
        <div className="srow">
          <div className="srow-text">
            <div className="srow-title">Server</div>
            <div className="srow-sub">{sync.baseUrl}</div>
          </div>
          <button className="btn" disabled={busy} onClick={changeServer}>
            Change
          </button>
        </div>
      )}
      <div className="srow">
        <div className="srow-text">
          <div className="srow-title">This device</div>
          <div className="srow-sub">The name shown in your list of signed-in devices. Once signed in, it also works offline.</div>
        </div>
        <input className="srow-input" aria-label="Device name" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} />
      </div>

      {!server.setupDone ? (
        <div className="srow">
          <div className="srow-text">
            <div className="srow-title">Set up the server</div>
            <div className="srow-sub">This is the first device. The setup code is in the server log (<code>docker compose logs app</code>).</div>
          </div>
          {codeForm('Setup code', async () => done(await sync.api('/auth/setup', { body: { code, deviceName: name }, auth: false })), 'Set up', true)}
        </div>
      ) : (
        <>
          {/* Passkeys are tied to the server's web address, which the desktop app isn't loaded from. */}
          {!isDesktop && (
            <div className="srow">
              <div className="srow-text">
                <div className="srow-title">Passkey</div>
                <div className="srow-sub">Face ID, Touch ID or Windows Hello, if you added a passkey on another device.</div>
              </div>
              <button
                className="btn primary"
                disabled={busy}
                onClick={() =>
                  run(async () => {
                    const { flowId, options } = await sync.api<{ flowId: string; options: never }>('/auth/passkey/login/options', { body: {}, auth: false });
                    const response = await startAuthentication({ optionsJSON: options });
                    await done(await sync.api('/auth/passkey/login/verify', { body: { flowId, response, deviceName: name }, auth: false }));
                  })
                }
              >
                <Icon name="key" size={16} /> Sign in with a passkey
              </button>
            </div>
          )}
          <div className="srow">
            <div className="srow-text">
              <div className="srow-title">One-time code</div>
              <div className="srow-sub">Shown on a signed-in device under Settings, Add a device{server.emailEnabled ? ', or sent by email' : ''}.</div>
            </div>
            {codeForm('One-time code', async () => done(await sync.api('/auth/code/redeem', { body: { code, deviceName: name }, auth: false })), 'Sign in')}
          </div>
          {server.emailEnabled && (
            <div className="srow">
              <div className="srow-text">
                <div className="srow-title">Code by email</div>
                <div className="srow-sub">{sent ? "If that is the owner's address, a code is on its way. Type it above." : 'Only the owner address receives a code.'}</div>
              </div>
              <form
                className="srow-form"
                onSubmit={(e) => (
                  e.preventDefault(),
                  run(async () => {
                    await sync.api('/auth/email', { body: { email }, auth: false });
                    setSent(true);
                  })
                )}
              >
                <input type="email" aria-label="Email address" placeholder="Email address" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
                <button className="btn" disabled={busy || !email.includes('@')}>Send code</button>
              </form>
            </div>
          )}
        </>
      )}
      {error && <p className="form-error srow-msg" role="alert">{error}</p>}
    </div>
  );
}

function SignedIn() {
  const sync = useSync();
  const status = useSyncStatus();
  const [devices, setDevices] = useState<DeviceInfo[]>([]);
  const [passkeys, setPasskeys] = useState<{ id: string; name: string; lastUsedAt: string | null }[]>([]);
  const [pair, setPair] = useState<{ code: string; expiresAt: string } | null>(null);
  const [, tick] = useState(0);
  const { busy, error, run } = useBusy();

  const load = useCallback(() => {
    sync.devices().then(setDevices, () => {});
    sync.api<typeof passkeys>('/auth/passkeys').then(setPasskeys, () => {});
  }, [sync]);
  useEffect(load, [load]);
  useEffect(() => {
    const t = setInterval(() => tick((n) => n + 1), 30_000);
    return () => clearInterval(t);
  }, []);

  const title =
    status.state === 'syncing' ? 'Syncing…' : status.state === 'offline' ? 'Server not reachable' : status.state === 'error' ? 'Sync problem' : 'Up to date';
  const sub =
    status.state === 'offline'
      ? `Will retry automatically${status.pending ? `. ${status.pending} change${status.pending === 1 ? '' : 's'} waiting` : ''}.`
      : status.state === 'error'
        ? status.error
        : `Last synced ${ago(status.lastSync)}`;
  const pairLive = pair && new Date(pair.expiresAt).getTime() > Date.now();

  return (
    <div className="card scard">
      <div className="srow">
        <div className="srow-text">
          <div className="srow-title">
            <span className={`syncdot s-${status.state}`} aria-hidden="true" /> {title}
          </div>
          <div className="srow-sub">{sub}</div>
        </div>
        <button className="btn" onClick={() => sync.syncNow()} disabled={status.state === 'syncing'}>
          <Icon name="repeat" size={15} /> Sync now
        </button>
      </div>

      <div className="srow">
        <div className="srow-text">
          <div className="srow-title">Add a device</div>
          <div className="srow-sub">
            {pairLive
              ? `On the other device, open Settings and type this code. It works once, until ${new Date(pair!.expiresAt).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}.`
              : 'Show a one-time code to type on the other device.'}
          </div>
        </div>
        {pairLive ? (
          <strong className="code">{pair!.code}</strong>
        ) : (
          <button className="btn" disabled={busy} onClick={() => run(async () => setPair(await sync.api('/auth/code/create', { body: {} })))}>Show code</button>
        )}
      </div>

      <div className="srow">
        <div className="srow-text">
          <div className="srow-title">Passkeys</div>
          <div className="srow-sub">
            {isDesktop ? 'Add passkeys in the browser or on your phone. The desktop app signs in with a one-time code.' : `Sign in on new devices with Face ID, Touch ID or Windows Hello.${passkeys.length ? '' : ' None yet.'}`}
          </div>
        </div>
        {!isDesktop && (
          <button
            className="btn"
            disabled={busy}
            onClick={() =>
              run(async () => {
                const name = defaultDeviceName();
                const { flowId, options } = await sync.api<{ flowId: string; options: never }>('/auth/passkey/register/options', { body: { name } });
                const response = await startRegistration({ optionsJSON: options });
                await sync.api('/auth/passkey/register/verify', { body: { flowId, response, name } });
                load();
              })
            }
          >
            <Icon name="key" size={15} /> Add passkey
          </button>
        )}
        {passkeys.length > 0 && (
          <ul className="slist">
            {passkeys.map((p) => (
              <li key={p.id}>
                <Icon name="key" size={15} />
                <span className="slist-name">{p.name}</span>
                <span className="slist-meta">used {ago(p.lastUsedAt)}</span>
                <button className="btn ghost danger small" onClick={() => run(async () => (await sync.api(`/auth/passkeys/${encodeURIComponent(p.id)}`, { method: 'DELETE' }), load()))}>Remove</button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="srow">
        <div className="srow-text">
          <div className="srow-title">Signed-in devices</div>
          <div className="srow-sub">A device that is signed out shows the sign-in screen again.</div>
        </div>
        <ul className="slist">
          {devices.filter((d) => !d.shareKey).map((d) => (
            <li key={d.id}>
              <Icon name="system" size={15} />
              <span className="slist-name">
                {d.name}
                {d.current && <span className="chip">this device</span>}
              </span>
              {!d.current && <span className="slist-meta">seen {ago(d.lastSeenAt)}</span>}
              <button
                className="btn ghost danger small"
                onClick={() => run(async () => (d.current ? sync.signOut() : (await sync.api(`/devices/${d.id}`, { method: 'DELETE' }), load())))}
              >
                Sign out
              </button>
            </li>
          ))}
        </ul>
      </div>
      <ShareKeys keys={devices.filter((d) => d.shareKey)} reload={load} />
      {error && <p className="form-error srow-msg" role="alert">{error}</p>}
    </div>
  );
}

/** The server's address as other apps should call it (this page's origin in the browser). */
function serverUrl(base: string): string {
  return (base || (typeof location !== 'undefined' ? location.origin : '')).replace(/\/$/, '');
}

/**
 * Share keys let a Shortcut (iPhone, iPad, Mac share sheet and Services menu) or the
 * Outlook add-in add tasks to the Inbox. A key can only add; it can't read anything.
 */
function ShareKeys({ keys, reload }: { keys: DeviceInfo[]; reload: () => void }) {
  const sync = useSync();
  const [name, setName] = useState('iPhone Shortcut');
  const [made, setMade] = useState<{ name: string; token: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const { busy, error, run } = useBusy();
  const server = serverUrl(sync.baseUrl);
  const copy = (text: string) => run(async () => (await navigator.clipboard.writeText(text), setCopied(true)));
  const [help, setHelp] = useState(false);

  return (
    <div className="srow">
      <div className="srow-text">
        <div className="srow-title">Share to ToDo</div>
        <div className="srow-sub">
          A share key lets a Shortcut (share sheet on iPhone, iPad and Mac) or the Outlook add-in add tasks to your Inbox. It can only add tasks, never read them. <button type="button" className="linkbtn inline-link" onClick={() => setHelp(true)}>How to set it up</button>
        </div>
      </div>
      {made ? (
        <div className="share-made">
          <p>Copy the key for <strong>{made.name}</strong> now. It is shown only once.</p>
          <div className="share-key">
            <code>{made.token}</code>
            <button className="btn small" onClick={() => copy(made.token)}>{copied ? 'Copied' : 'Copy'}</button>
          </div>
          <p className="srow-sub">
            Send it as <code>Authorization: Bearer &lt;key&gt;</code> with a POST to <code>{server}/api/share</code>. Outlook add-in: <code>{server}/outlook/manifest.xml</code>
          </p>
          <button className="btn" onClick={() => (setMade(null), setCopied(false))}>Done</button>
        </div>
      ) : (
        <form
          className="share-new"
          onSubmit={(e) => {
            e.preventDefault();
            void run(async () => {
              const r = await sync.api<{ token: string }>('/share/keys', { body: { name: name.trim() || 'Share key' } });
              setMade({ name: name.trim() || 'Share key', token: r.token });
              reload();
            });
          }}
        >
          <input aria-label="Name for the share key" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} />
          <button className="btn" disabled={busy}>
            <Icon name="key" size={15} /> Make share key
          </button>
        </form>
      )}
      {keys.length > 0 && (
        <ul className="slist">
          {keys.map((k) => (
            <li key={k.id}>
              <Icon name="key" size={15} />
              <span className="slist-name">{k.name}</span>
              <span className="slist-meta">used {ago(k.lastSeenAt)}</span>
              <button className="btn ghost danger small" onClick={() => run(async () => (await sync.api(`/devices/${k.id}`, { method: 'DELETE' }), reload()))}>Revoke</button>
            </li>
          ))}
        </ul>
      )}
      {error && <p className="form-error srow-msg" role="alert">{error}</p>}
      {help && <ShareHelp server={server} onClose={() => setHelp(false)} />}
    </div>
  );
}

/**
 * Set-up steps for share keys, shown in the app itself so they work offline and in the
 * desktop app (which does not open web links), with this server's address filled in.
 */
function ShareHelp({ server, onClose }: { server: string; onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="modal-bg" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal wide sharehelp" role="dialog" aria-modal="true" aria-labelledby="sharehelp-title">
        <div className="sharehelp-head">
          <h2 id="sharehelp-title">Share to ToDo</h2>
          <button type="button" className="iconbtn" aria-label="Close" onClick={onClose}>
            <Icon name="close" size={18} />
          </button>
        </div>
        <p>
          Everything you share lands as a task in your Inbox. First make a share key under Share to ToDo and copy it, because it is shown only once. Make one key per
          place, so you can revoke them one at a time.
        </p>

        <h3>Shortcut for iPhone, iPad and Mac</h3>
        <p className="small muted">Gives you Add to ToDo in the share sheet and, on a Mac, in the Services menu. Make it once in the Shortcuts app; iCloud syncs it to your other Apple devices.</p>
        <ol>
          <li>Make a new shortcut called <b>Add to ToDo</b>.</li>
          <li>In its details turn on <b>Show in Share Sheet</b>. On a Mac also turn on <b>Use as Quick Action</b> &gt; <b>Services Menu</b>.</li>
          <li>Set the first action to receive <b>Text</b> and <b>URLs</b>, and <i>If there's no input</i> to <b>Ask For Text</b>.</li>
          <li>
            Add <b>Get Contents of URL</b> with URL <code>{server}/api/share</code>, method <b>POST</b>, header <code>Authorization</code> = <code>Bearer</code> followed by a
            space and your share key, and a <b>JSON</b> body with <code>title</code> = <b>Shortcut Input</b> and <code>source</code> = <code>iPhone</code> (or <code>Mac</code>).
          </li>
          <li>Add <b>Show Notification</b> with the text <i>Added to ToDo</i>.</li>
        </ol>

        <h3>Outlook add-in</h3>
        <p className="small muted">Adds an Add to ToDo button to an open email in Outlook on Windows, Mac and the web. Install it once per mailbox.</p>
        <ol>
          <li>Open <code>https://aka.ms/olksideload</code> in a browser signed in to the mailbox (or in Outlook: Get Add-ins &gt; My add-ins).</li>
          <li>Under <b>Custom Addins</b> choose <b>Add a custom add-in</b> &gt; <b>Add from URL</b> and enter <code>{server}/outlook/manifest.xml</code></li>
          <li>Open an email, press <b>Add to ToDo</b> and paste a share key the first time.</li>
        </ol>
        <p className="small muted">A work mailbox can have custom add-ins turned off by IT. The office computer must reach your ToDo server, as it already does for sync.</p>

        <h3>Windows and Android</h3>
        <p className="small muted">Install the web app from Edge or Chrome; it then shows up in the system share sheet as ToDo. No share key needed.</p>

        <h3>Other tools</h3>
        <p className="small muted">
          Send <code>POST {server}/api/share</code> with <code>Authorization: Bearer &lt;key&gt;</code> and a JSON body such as{' '}
          <code>{'{ "title": "Call Anna back", "notes": "About the lease", "url": "https://example.com" }'}</code>. Only <code>title</code> is required.
        </p>
        <div className="actions end">
          <button type="button" className="btn primary" onClick={onClose}>Done</button>
        </div>
      </div>
    </div>
  );
}

const LEADS = [0, 5, 10, 15, 30, 60];
const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

function Reminders() {
  const store = useStore();
  const status = useSyncStatus();
  const r = useSnapshot().settings.reminders;

  // The desktop app shows reminders itself; elsewhere the sync server sends them by Web Push.
  if (status.state === 'signed_out' && !isDesktop) {
    return (
      <div className="card scard">
        <div className="srow">
          <div className="srow-text">
            <div className="srow-title">Not available yet</div>
            <div className="srow-sub">Reminders are sent by the sync server, so sign in first.</div>
          </div>
        </div>
      </div>
    );
  }
  const save = (patch: Partial<typeof r>) => store.saveSettings({ reminders: { ...r, ...patch } });

  return (
    <div className="card scard">
      {isDesktop ? <DesktopNotifications /> : <WebPushNotifications />}

      <div className="srow">
        <label className="scheck">
          <input type="checkbox" checked={r.atDueTime} onChange={(e) => save({ atDueTime: e.target.checked })} />
          <span className="srow-text">
            <span className="srow-title">Due time</span>
            <span className="srow-sub">For tasks that have a time</span>
          </span>
        </label>
        <select aria-label="When to remind" value={r.leadMin} disabled={!r.atDueTime} onChange={(e) => save({ leadMin: Number(e.target.value) })}>
          {LEADS.map((m) => (
            <option key={m} value={m}>{m ? `${m} min before` : 'At the due time'}</option>
          ))}
        </select>
      </div>

      <div className="srow">
        <label className="scheck">
          <input type="checkbox" checked={r.digest} onChange={(e) => save({ digest: e.target.checked })} />
          <span className="srow-text">
            <span className="srow-title">Morning summary</span>
            <span className="srow-sub">What is due today and overdue</span>
          </span>
        </label>
        <input type="time" aria-label="Summary time" value={r.digestTime} disabled={!r.digest} onChange={(e) => e.target.value && save({ digestTime: e.target.value })} />
      </div>

      <div className="srow">
        <label className="scheck">
          <input type="checkbox" checked={r.review} onChange={(e) => save({ review: e.target.checked })} />
          <span className="srow-text">
            <span className="srow-title">Weekly review</span>
            <span className="srow-sub">Tasks not looked at in two weeks, on this device's clock</span>
          </span>
        </label>
        <div className="srow-pair">
          <select aria-label="Review day" value={r.reviewDay} disabled={!r.review} onChange={(e) => save({ reviewDay: Number(e.target.value) })}>
            {WEEKDAYS.map((name, i) => (
              <option key={name} value={i + 1}>{name}</option>
            ))}
          </select>
          <input type="time" aria-label="Review time" value={r.reviewTime} disabled={!r.review} onChange={(e) => e.target.value && save({ reviewTime: e.target.value })} />
        </div>
      </div>
      <p className="srow-note">These settings apply to all your devices.</p>
    </div>
  );
}

function WebPushNotifications() {
  const sync = useSync();
  const status = useSyncStatus();
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [tested, setTested] = useState<string | null>(null);
  const { busy, error, run } = useBusy();
  const support = typeof window === 'undefined' ? 'unsupported' : pushSupport();

  useEffect(() => {
    if (support !== 'ok') return;
    currentSubscription().then(
      (s) => setEnabled(!!s && Notification.permission === 'granted'),
      () => setEnabled(false),
    );
  }, [support, status.state]);

  return (
    <>
      <div className="srow">
        <div className="srow-text">
          <div className="srow-title">Notifications on this device</div>
          <div className="srow-sub">
            {support === 'needs_home_screen'
              ? 'On iPhone and iPad, add the app to the Home Screen first (Share, Add to Home Screen), then open it from there and turn this on.'
              : support === 'unsupported'
                ? 'This browser cannot receive notifications from a web app.'
                : enabled
                  ? (tested ?? 'On. Reminders arrive even when the app is closed.')
                  : 'Off. Turn on to get reminders here.'}
          </div>
        </div>
        {support === 'ok' && (
          <div className="srow-actions">
            {enabled ? (
              <>
                <button className="btn" disabled={busy} onClick={() => run(async () => setTested((await sync.api<{ sent: number }>('/push/test', { body: {} })).sent ? 'Test sent. It should appear in a few seconds.' : 'No device is set up for notifications.'))}>
                  Send a test
                </button>
                <button className="btn" disabled={busy} onClick={() => run(async () => (await disablePush(sync), setEnabled(false), setTested(null)))}>Turn off</button>
              </>
            ) : (
              <button className="btn primary" disabled={busy || enabled === null} onClick={() => run(async () => (await enablePush(sync), setEnabled(true)))}>
                <Icon name="bell" size={15} /> Turn on
              </button>
            )}
          </div>
        )}
      </div>

      {error && <p className="form-error srow-msg" role="alert">{error}</p>}
    </>
  );
}
