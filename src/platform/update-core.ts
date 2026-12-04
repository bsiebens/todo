/**
 * Pure parts of the desktop app's update check (see updates.ts): reading a GitHub
 * release, comparing versions and picking the installer for this computer.
 */

/** Where the desktop app looks for new versions. The repository is public, so no sign-in is needed. */
export const LATEST_RELEASE_URL = 'https://api.github.com/repos/bsiebens/todo/releases/latest';

/** How often the app looks while it runs. */
export const CHECK_EVERY_MS = 6 * 60 * 60 * 1000;

export type DesktopOs = 'mac' | 'windows' | 'linux';

export interface Release {
  version: string;
  /** The release page, with the notes and every installer. */
  page: string;
  /** The installer for this computer, or the release page when there is none. */
  download: string;
  publishedAt: string | null;
}

/** "v0.7.1" or "0.7.1" to [0, 7, 1]; null when it isn't a plain version. Pre-release tags never count. */
export function parseVersion(v: string): [number, number, number] | null {
  const m = /^v?(\d+)\.(\d+)\.(\d+)$/.exec(v.trim());
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
}

/** True when `latest` is a newer version than `current`. */
export function isNewer(latest: string, current: string): boolean {
  const a = parseVersion(latest);
  const b = parseVersion(current);
  if (!a || !b) return false;
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i]! > b[i]!;
  return false;
}

export function detectOs(ua: string): DesktopOs {
  if (/Windows/i.test(ua)) return 'windows';
  if (/Mac/i.test(ua)) return 'mac';
  return 'linux';
}

/** Installer file names the release workflow publishes (.github/workflows/desktop.yml). */
const INSTALLER: Record<DesktopOs, RegExp[]> = {
  mac: [/\.dmg$/i],
  windows: [/-setup\.exe$/i, /\.msi$/i],
  linux: [/\.AppImage$/i, /\.deb$/i],
};

interface GitHubRelease {
  tag_name?: unknown;
  html_url?: unknown;
  draft?: unknown;
  prerelease?: unknown;
  published_at?: unknown;
  assets?: { name?: unknown; browser_download_url?: unknown }[];
}

/** Reads GitHub's "latest release" answer. Null when it isn't a usable, published release. */
export function parseRelease(json: unknown, os: DesktopOs): Release | null {
  const r = json as GitHubRelease | null;
  if (!r || typeof r !== 'object' || r.draft === true || r.prerelease === true) return null;
  if (typeof r.tag_name !== 'string' || typeof r.html_url !== 'string' || !parseVersion(r.tag_name)) return null;
  if (!r.html_url.startsWith('https://github.com/')) return null;
  const assets = (Array.isArray(r.assets) ? r.assets : []).filter(
    (a): a is { name: string; browser_download_url: string } =>
      typeof a?.name === 'string' && typeof a.browser_download_url === 'string' && a.browser_download_url.startsWith('https://github.com/'),
  );
  let download = r.html_url;
  for (const re of INSTALLER[os]) {
    const hit = assets.find((a) => re.test(a.name));
    if (hit) {
      download = hit.browser_download_url;
      break;
    }
  }
  return {
    version: r.tag_name.replace(/^v/, ''),
    page: r.html_url,
    download,
    publishedAt: typeof r.published_at === 'string' ? r.published_at : null,
  };
}
