import { describe, expect, it } from 'vitest';
import { LOOKS, nextThemePref, parseLook, parseThemePref, resolveTheme, THEME_COLOR } from './theme';

describe('theme', () => {
  it('follows the system setting by default', () => {
    expect(parseThemePref(null)).toBe('system');
    expect(parseThemePref('nonsense')).toBe('system');
    expect(resolveTheme('system', true)).toBe('dark');
    expect(resolveTheme('system', false)).toBe('light');
  });

  it('a manual choice overrides the system setting', () => {
    expect(parseThemePref('dark')).toBe('dark');
    expect(resolveTheme('light', true)).toBe('light');
    expect(resolveTheme('dark', false)).toBe('dark');
  });

  it('cycles System, Light, Dark', () => {
    expect(nextThemePref('system')).toBe('light');
    expect(nextThemePref('light')).toBe('dark');
    expect(nextThemePref('dark')).toBe('system');
  });
});

describe('look', () => {
  it('is Calm unless Terminal was picked', () => {
    expect(parseLook(null)).toBe('calm');
    expect(parseLook('nonsense')).toBe('calm');
    expect(parseLook('terminal')).toBe('terminal');
  });

  it('has a browser chrome colour for every look and theme', () => {
    for (const l of LOOKS) for (const t of ['light', 'dark'] as const) expect(THEME_COLOR[l.value][t]).toMatch(/^#[0-9a-f]{6}$/);
  });
});
