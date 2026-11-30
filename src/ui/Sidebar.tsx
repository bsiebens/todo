import { toDateStr } from '../domain/dates';
import { inFocus } from '../domain/focus';
import { needsReview } from '../domain/review';
import { isOpen } from '../domain/types';
import { PALETTE_SHORTCUT } from './CommandPalette';
import { Icon, type IconName } from './Icon';
import { useDerived, useSnapshot, useSyncStatus } from './state';
import { ago } from './SyncSettings';
import { ThemeSwitch } from './ThemeSwitch';
import { viewKey, type View } from './views';

interface Props {
  view: View;
  onNavigate: (v: View) => void;
  open: boolean;
  onClose: () => void;
  onPalette: () => void;
}

export function Sidebar({ view, onNavigate, open, onClose, onPalette }: Props) {
  const s = useSnapshot();
  const d = useDerived();
  const active = viewKey(view);
  const sync = useSyncStatus();
  const openTasks = s.tasks.filter(isOpen);
  const countByProject = new Map<string, number>();
  for (const t of openTasks) if (t.projectId) countByProject.set(t.projectId, (countByProject.get(t.projectId) ?? 0) + 1);
  const countByTag = new Map<string, number>();
  for (const tt of s.taskTags) if (d.tasks.get(tt.taskId) && isOpen(d.tasks.get(tt.taskId)!)) countByTag.set(tt.tagId, (countByTag.get(tt.tagId) ?? 0) + 1);

  // Only projects and tags with open tasks are listed (a parent stays when a sub-project has some).
  // The one you are looking at stays too, so it doesn't vanish when you finish its last task.
  const parentOf = new Map(s.projects.map((p) => [p.id, p.parentId]));
  const liveProjects = new Set<string>();
  for (const id of countByProject.keys()) {
    for (let p: string | null | undefined = id; p && !liveProjects.has(p); p = parentOf.get(p)) liveProjects.add(p);
  }
  if (view.kind === 'project') for (let p: string | null | undefined = view.id; p && !liveProjects.has(p); p = parentOf.get(p)) liveProjects.add(p);
  const shownProjects = d.tree.flatten().filter((x) => !x.project.archivedAt && liveProjects.has(x.project.id));
  const shownTags = s.tags.filter((t) => countByTag.has(t.id) || (view.kind === 'tag' && view.id === t.id));

  const item = (v: View, label: string, icon: IconName, count?: number, indent = 0) => {
    const on = active === viewKey(v);
    return (
      <button key={viewKey(v)} className={`nav ${on ? 'active' : ''}`} style={indent ? { paddingLeft: 10 + indent * 16 } : undefined} onClick={() => onNavigate(v)} aria-current={on ? 'page' : undefined}>
        <Icon name={icon} size={17} />
        <span className="label">{label}</span>
        {count ? <span className="count">{count}</span> : null}
      </button>
    );
  };

  return (
    <nav className={`sidebar ${open ? 'open' : ''}`} aria-label="Views">
      <div className="brand">
        <img src="/icon.svg" alt="" width={26} height={26} />
        <span>ToDo</span>
        <button className="iconbtn drawer-close" aria-label="Close menu" onClick={onClose}>
          <Icon name="close" />
        </button>
      </div>
      <div className="navscroll">
        {item({ kind: 'focus' }, 'Focus', 'focus', openTasks.filter((t) => inFocus(t, toDateStr(d.now)) && !d.blocked.has(t.id)).length)}
        {item({ kind: 'plan' }, 'All open', 'list', openTasks.length)}
        {item({ kind: 'review' }, 'Review', 'review', openTasks.filter((t) => needsReview(t, d.now)).length)}
        {item({ kind: 'upcoming' }, 'Upcoming', 'upcoming')}
        {item({ kind: 'inbox' }, 'Inbox', 'inbox', openTasks.filter((t) => !t.projectId).length)}
        {item({ kind: 'logbook' }, 'Logbook', 'logbook')}
        {item({ kind: 'analytics' }, 'Analytics', 'chart')}
        {item({ kind: 'urgency' }, 'Urgency tuning', 'sliders')}
        {s.settings.savedFilters.length > 0 && (
          <>
            <div className="navhead">
              <span>Filters</span>
            </div>
            {s.settings.savedFilters.map((f) => item({ kind: 'filter', id: f.id }, f.name, 'filter'))}
          </>
        )}
        <div className="navhead">
          <span>Projects</span>
          <button className="linkbtn" onClick={() => onNavigate({ kind: 'projects' })}>Manage</button>
        </div>
        {shownProjects.map(({ project, depth }) => item({ kind: 'project', id: project.id }, project.name, 'folder', countByProject.get(project.id), depth))}
        {s.projects.length === 0 && <div className="navhint">Type @Work/Admin in quick add to create one.</div>}
        {s.projects.length > 0 && shownProjects.length === 0 && <div className="navhint">No projects with open tasks.</div>}
        <div className="navhead">
          <span>Tags</span>
          <button className="linkbtn" onClick={() => onNavigate({ kind: 'tags' })}>Manage</button>
        </div>
        {shownTags.map((t) => item({ kind: 'tag', id: t.id }, t.name, 'tag', countByTag.get(t.id)))}
        {s.tags.length === 0 && <div className="navhint">Type #name in quick add to tag a task.</div>}
        {s.tags.length > 0 && shownTags.length === 0 && <div className="navhint">No tags on open tasks.</div>}
      </div>
      <div className="sidefoot">
        <button className="nav desktop-only" onClick={onPalette} title="Command palette">
          <Icon name="command" size={17} />
          <span className="label">Commands</span>
          <kbd className="navkbd">{PALETTE_SHORTCUT}</kbd>
        </button>
        {item({ kind: 'search', q: '' }, 'Search', 'search')}
        {item({ kind: 'settings' }, 'Settings', 'settings')}
        <button className="syncline nav" onClick={() => onNavigate({ kind: 'settings' })} title="Sync status">
          <span className={`syncdot s-${sync.state}`} aria-hidden="true" />
          <span className="small muted">
            {sync.state === 'signed_out'
              ? 'Not syncing'
              : sync.state === 'syncing'
                ? 'Syncing…'
                : sync.state === 'offline'
                  ? 'Offline'
                  : sync.state === 'error'
                    ? 'Sync problem'
                    : `Synced ${ago(sync.lastSync)}`}
          </span>
        </button>
        <ThemeSwitch compact />
      </div>
    </nav>
  );
}
