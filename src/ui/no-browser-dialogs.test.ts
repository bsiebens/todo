import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// The macOS desktop app runs in WKWebView (Tauri), which has no confirm/alert/prompt dialog:
// confirm() returns false at once, so the action silently does nothing. Use useActions().ask instead.
function files(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) return files(p);
    return /\.tsx?$/.test(n) && !/\.test\.tsx?$/.test(n) ? [p] : [];
  });
}

describe('browser dialogs', () => {
  it('are not used anywhere in the app', () => {
    const hits = files('src').flatMap((p) =>
      readFileSync(p, 'utf8')
        .split('\n')
        .map((line, i) => ({ line, at: `${p}:${i + 1}` }))
        .filter(({ line }) => !/^\s*(\/\/|\*|\/\*)/.test(line) && /(^|[^\w.]|window\.)(confirm|alert|prompt)\(/.test(line))
        .map(({ at }) => at),
    );
    expect(hits).toEqual([]);
  });
});
