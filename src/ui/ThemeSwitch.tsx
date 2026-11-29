import { Icon, type IconName } from './Icon';
import { LOOKS, THEME_PREFS, useLook, useTheme, type ThemePref } from './theme';

const ICONS: Record<ThemePref, IconName> = { system: 'system', light: 'sun', dark: 'moon' };

/** Segmented System / Light / Dark control. `compact` shows icons only (sidebar footer). */
export function ThemeSwitch({ compact = false, full = false }: { compact?: boolean; full?: boolean }) {
  const { pref, setPref } = useTheme();
  return (
    <div className={`segmented ${compact ? 'compact' : ''} ${full ? 'full' : ''}`} role="radiogroup" aria-label="Appearance">
      {THEME_PREFS.map((p) => (
        <button
          key={p.value}
          role="radio"
          aria-checked={pref === p.value}
          className={pref === p.value ? 'on' : ''}
          title={compact ? `${p.label} theme` : undefined}
          aria-label={compact ? `${p.label} theme` : undefined}
          onClick={() => setPref(p.value)}
        >
          <Icon name={ICONS[p.value]} size={16} />
          {!compact && <span>{p.label}</span>}
        </button>
      ))}
    </div>
  );
}

/** Calm / Terminal look picker for Settings > Appearance, each option drawn in its own look. */
export function LookSwitch() {
  const { look, setLook } = useLook();
  return (
    <div className="lookpick" role="radiogroup" aria-label="Look">
      {LOOKS.map((l) => (
        <button key={l.value} role="radio" aria-checked={look === l.value} className={`lookopt look-${l.value} ${look === l.value ? 'on' : ''}`} onClick={() => setLook(l.value)}>
          <span className="lookopt-sample" aria-hidden="true">
            <span className="lookopt-check" />
            <span className="lookopt-line" />
          </span>
          <span className="lookopt-label">{l.label}</span>
          <span className="lookopt-help">{l.help}</span>
        </button>
      ))}
    </div>
  );
}
