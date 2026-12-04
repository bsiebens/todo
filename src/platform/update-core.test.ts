import { expect, test } from 'vitest';
import { detectOs, isNewer, parseRelease, parseVersion } from './update-core';

test('versions compare by number, not as text', () => {
  expect(parseVersion('v0.7.1')).toEqual([0, 7, 1]);
  expect(parseVersion('0.10.0')).toEqual([0, 10, 0]);
  expect(parseVersion('desktop-v1.0.0')).toBeNull();
  expect(parseVersion('1.0.0-beta.1')).toBeNull();
  expect(isNewer('v0.10.0', '0.9.9')).toBe(true);
  expect(isNewer('v0.7.1', '0.7.1')).toBe(false);
  expect(isNewer('v0.7.0', '0.7.1')).toBe(false);
  expect(isNewer('v1.0.0', '0.99.99')).toBe(true);
  expect(isNewer('garbage', '0.1.0')).toBe(false);
});

test('the operating system comes from the user agent', () => {
  expect(detectOs('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Edg/131.0')).toBe('windows');
  expect(detectOs('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15')).toBe('mac');
  expect(detectOs('Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/605.1.15')).toBe('linux');
});

const release = {
  tag_name: 'v0.8.0',
  html_url: 'https://github.com/bsiebens/todo/releases/tag/v0.8.0',
  draft: false,
  prerelease: false,
  published_at: '2026-12-04T10:00:00Z',
  assets: ['ToDo_0.8.0_amd64.AppImage', 'ToDo_0.8.0_amd64.deb', 'ToDo_0.8.0_universal.dmg', 'ToDo_0.8.0_x64-setup.exe', 'ToDo_0.8.0_x64_en-US.msi'].map((name) => ({
    name,
    browser_download_url: `https://github.com/bsiebens/todo/releases/download/v0.8.0/${name}`,
  })),
};

test('each computer gets its own installer', () => {
  expect(parseRelease(release, 'mac')?.download).toMatch(/universal\.dmg$/);
  expect(parseRelease(release, 'windows')?.download).toMatch(/x64-setup\.exe$/);
  expect(parseRelease(release, 'linux')?.download).toMatch(/\.AppImage$/);
  expect(parseRelease(release, 'mac')?.version).toBe('0.8.0');
});

test('without a matching installer the release page is used', () => {
  expect(parseRelease({ ...release, assets: [] }, 'windows')?.download).toBe(release.html_url);
});

test('drafts, pre-releases and odd answers are ignored', () => {
  expect(parseRelease({ ...release, prerelease: true }, 'mac')).toBeNull();
  expect(parseRelease({ ...release, draft: true }, 'mac')).toBeNull();
  expect(parseRelease({ message: 'API rate limit exceeded' }, 'mac')).toBeNull();
  expect(parseRelease(null, 'mac')).toBeNull();
  expect(parseRelease({ ...release, html_url: 'https://evil.example/x' }, 'mac')).toBeNull();
  const odd = { ...release, assets: [{ name: 'ToDo.dmg', browser_download_url: 'https://evil.example/ToDo.dmg' }] };
  expect(parseRelease(odd, 'mac')?.download).toBe(release.html_url);
});
