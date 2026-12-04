import { desktopPrefs, isDesktop, showNotification, subscribeDesktopPrefs } from './desktop';
import { CHECK_EVERY_MS, detectOs, isNewer, LATEST_RELEASE_URL, parseRelease, type Release } from './update-core';

/**
 * The desktop app's update check. It asks GitHub for the latest release now and then,
 * and when that is newer than this app it offers the installer for this computer.
 * Nothing is downloaded or installed by itself: the person runs the installer.
 */

export interface UpdateState {
  status: 'idle' | 'checking' | 'current' | 'available' | 'error';
  latest: Release | null;
  checkedAt: number | null;
  error: string | null;
  /** The version whose banner the person closed with Later. */
  dismissed: string | null;
}

const DISMISSED_KEY = 'todo.desktop.update-dismissed';
const NOTIFIED_KEY = 'todo.desktop.update-notified';

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* storage blocked: it is asked again after a restart */
  }
}

let state: UpdateState = { status: 'idle', latest: null, checkedAt: null, error: null, dismissed: read(DISMISSED_KEY) };
const listeners = new Set<() => void>();

function set(patch: Partial<UpdateState>) {
  state = { ...state, ...patch };
  for (const fn of listeners) fn();
}

export function updateState(): UpdateState {
  return state;
}

export function subscribeUpdates(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** True when the banner should show: a newer version the person hasn't put off. */
export function showUpdateBanner(s: UpdateState): boolean {
  return s.status === 'available' && !!s.latest && s.dismissed !== s.latest.version;
}

let running: Promise<void> | null = null;

/** Asks GitHub for the latest release. A manual check also reports errors. */
export function checkForUpdates(): Promise<void> {
  if (!isDesktop) return Promise.resolve();
  running ??= (async () => {
    set({ status: 'checking', error: null });
    try {
      const res = await fetch(LATEST_RELEASE_URL, { headers: { Accept: 'application/vnd.github+json' }, cache: 'no-store' });
      if (res.status === 404) {
        set({ status: 'current', latest: null, checkedAt: Date.now() });
        return;
      }
      if (!res.ok) throw new Error(res.status === 403 || res.status === 429 ? 'GitHub is busy. Try again in an hour.' : `GitHub answered ${res.status}.`);
      const latest = parseRelease(await res.json(), detectOs(navigator.userAgent));
      const newer = !!latest && isNewer(latest.version, __APP_VERSION__);
      set({ status: newer ? 'available' : 'current', latest, checkedAt: Date.now() });
      if (newer && latest && read(NOTIFIED_KEY) !== latest.version && desktopPrefs().notifications) {
        // Once per version, so it is seen while ToDo only runs in the tray / menu bar.
        write(NOTIFIED_KEY, latest.version);
        await showNotification(`ToDo ${latest.version} is available`, 'Open ToDo to download it.').catch(() => {});
      }
    } catch (e) {
      const offline = e instanceof TypeError;
      set({ status: 'error', checkedAt: Date.now(), error: offline ? 'Could not reach GitHub. Are you online?' : e instanceof Error ? e.message : String(e) });
    }
  })().finally(() => {
    running = null;
  });
  return running;
}

/** Hides the banner for this version; Settings still offers it. */
export function dismissUpdate(): void {
  if (!state.latest) return;
  write(DISMISSED_KEY, state.latest.version);
  set({ dismissed: state.latest.version });
}

/** Opens a GitHub link (installer or release page) in the default browser. */
export async function openExternal(url: string): Promise<void> {
  const { openUrl } = await import('@tauri-apps/plugin-opener');
  await openUrl(url);
}

let timer: ReturnType<typeof setInterval> | null = null;

/** Checks shortly after start and every few hours, while the setting is on. */
export function startUpdateChecks(): void {
  const apply = () => {
    const on = desktopPrefs().updateCheck;
    if (on && !timer) {
      timer = setInterval(() => void checkForUpdates(), CHECK_EVERY_MS);
      setTimeout(() => desktopPrefs().updateCheck && void checkForUpdates(), 10_000);
    } else if (!on && timer) {
      clearInterval(timer);
      timer = null;
    }
  };
  apply();
  subscribeDesktopPrefs(apply);
}
