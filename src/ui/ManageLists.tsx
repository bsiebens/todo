import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import type { Context, Project, Tag } from '../domain/types';
import { isOpen } from '../domain/types';
import { useActions } from './actions';
import { Icon, type IconName } from './Icon';
import { useDerived, useSnapshot, useStore } from './state';
import './manage.css';

/* Projects > Manage and Tags > Manage: a quiet list with inline rename, a context chip and
   everything else (move, weight, delete) in a row menu that shows on hover. */

const CONTEXT_LABEL: Record<Context, string> = { office: 'Office', home: 'Home', any: 'Anywhere' };
const CONTEXT_ICON: Partial<Record<Context, IconName>> = { office: 'office', home: 'home' };

function weightText(w: number): string {
  return w > 0 ? `+${w}` : w < 0 ? `−${Math.abs(w)}` : '0';
}

type ChipOption = { value: string; label: string; icon?: IconName; depth?: number; disabled?: boolean };

/** A chip that shows its value and opens a small menu to pick another one (arrow keys, Enter and Escape work). */
function ChipSelect({ className, label, title, heading, icon, value, onChange, options }: {
  className: string;
  heading?: string;
  label: string;
  title: string;
  icon?: IconName;
  value: string;
  onChange: (v: string) => void;
  options: ChipOption[];
}) {
  const [open, setOpen] = useState(false);
  const [up, setUp] = useState(false);
  const wrapRef = useRef<HTMLSpanElement>(null);
  const popRef = useRef<HTMLDivElement>(null);
  const btnRef = useRef<HTMLButtonElement>(null);
  const close = useCallback(() => setOpen(false), []);
  useDismiss(wrapRef, open, close);

  useLayoutEffect(() => {
    if (!open) return setUp(false);
    const pop = popRef.current;
    const r = pop?.getBoundingClientRect();
    if (r && r.bottom > window.innerHeight - 8 && r.height + 60 < r.top) setUp(true);
    (pop?.querySelector<HTMLElement>('[aria-checked="true"]') ?? pop?.querySelector<HTMLElement>('button:not(:disabled)'))?.focus({ preventScroll: true });
  }, [open]);

  const pick = (v: string) => {
    setOpen(false);
    btnRef.current?.focus({ preventScroll: true });
    if (v !== value) onChange(v);
  };
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      setOpen(false);
      btnRef.current?.focus({ preventScroll: true });
      return;
    }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp' && e.key !== 'Home' && e.key !== 'End') return;
    e.preventDefault();
    const items = [...(popRef.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') ?? [])];
    const i = items.indexOf(document.activeElement as HTMLButtonElement);
    const next = e.key === 'Home' ? 0 : e.key === 'End' ? items.length - 1 : e.key === 'ArrowDown' ? Math.min(items.length - 1, i + 1) : Math.max(0, i - 1);
    items[next]?.focus();
  };

  return (
    <span className="mpick" ref={wrapRef}>
      <button
        ref={btnRef}
        type="button"
        className={`mchip ${className}${open ? ' open' : ''}`}
        title={title}
        aria-label={`${title}: ${label}`}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        onKeyDown={(e) => (e.key === 'ArrowDown' || e.key === 'ArrowUp') && (e.preventDefault(), setOpen(true))}
      >
        {icon && <Icon name={icon} size={13} />}
        <span className="mchip-text">{label}</span>
        <Icon name="chevron" size={12} className="mchip-chev" />
      </button>
      {open && (
        <div className={`mmenu mpick-pop${up ? ' up' : ''}`} ref={popRef} role="menu" aria-label={title} onKeyDown={onKey}>
          <div className="mmenu-head">{heading ?? title}</div>
          <div className="mpick-list">
            {options.map((o) => (
              <button
                key={o.value}
                type="button"
                role="menuitemradio"
                aria-checked={o.value === value}
                disabled={o.disabled}
                className={`mmenu-item mpick-opt${o.value === value ? ' on' : ''}`}
                style={o.depth ? ({ paddingLeft: 10 + o.depth * 16 } as CSSProperties) : undefined}
                onClick={() => pick(o.value)}
              >
                {o.icon ? <Icon name={o.icon} size={16} /> : <span className="mpick-noicon" />}
                <span className="mpick-label">{o.label}</span>
                {o.value === value && <Icon name="check" size={15} className="mpick-check" />}
              </button>
            ))}
          </div>
        </div>
      )}
    </span>
  );
}

/** Closes on a click outside `ref` or on Escape. */
function useDismiss(ref: React.RefObject<HTMLElement | null>, open: boolean, close: () => void) {
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && close();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close();
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, ref, close]);
}

/** The row's pop-over menu. Opens downwards, or upwards when there is no room below. */
function RowMenu({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [up, setUp] = useState(false);
  useLayoutEffect(() => {
    const r = ref.current?.getBoundingClientRect();
    if (r && r.bottom > window.innerHeight - 8 && r.height + 60 < r.top) setUp(true);
    ref.current?.querySelector<HTMLElement>('button, input, select')?.focus({ preventScroll: true });
  }, []);
  return (
    <div className={`mmenu${up ? ' up' : ''}`} ref={ref} role="menu" aria-label={title} onKeyDown={(e) => e.key === 'Escape' && onClose()}>
      <div className="mmenu-head">{title}</div>
      {children}
    </div>
  );
}

function MenuItem({ icon, children, danger, onClick }: { icon: IconName; children: ReactNode; danger?: boolean; onClick: () => void }) {
  return (
    <button type="button" role="menuitem" className={`mmenu-item${danger ? ' danger' : ''}`} onClick={onClick}>
      <Icon name={icon} size={16} />
      {children}
    </button>
  );
}

/** Renames on blur or Enter; Escape puts the old name back. */
function NameInput({ value, label, onRename, inputRef }: { value: string; label: string; onRename: (v: string) => void; inputRef?: React.Ref<HTMLInputElement> }) {
  return (
    <input
      key={value}
      ref={inputRef}
      className="mrow-name"
      aria-label={label}
      defaultValue={value}
      spellCheck={false}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur();
        if (e.key === 'Escape') {
          e.currentTarget.value = value;
          e.currentTarget.blur();
        }
      }}
      onBlur={(e) => {
        const v = e.target.value.trim();
        if (!v) e.target.value = value;
        else if (v !== value) onRename(v);
      }}
    />
  );
}

/** A number field that saves on blur or Enter. Empty means "not set" where `allowEmpty`. */
function WeightField({ value, placeholder, onSave, allowEmpty }: { value: number | null; placeholder: string; onSave: (v: number | null) => void; allowEmpty?: boolean }) {
  return (
    <input
      key={String(value)}
      type="number"
      step={0.5}
      inputMode="decimal"
      className="mmenu-num"
      aria-label="Urgency weight"
      placeholder={placeholder}
      defaultValue={value ?? ''}
      onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
      onBlur={(e) => {
        const raw = e.target.value.trim();
        const next = raw === '' ? (allowEmpty ? null : 0) : Number(raw);
        if (next !== null && Number.isNaN(next)) return;
        if (next !== value) onSave(next);
      }}
    />
  );
}

function useOpenCounts() {
  const s = useSnapshot();
  const d = useDerived();
  return useMemo(() => {
    const byProject = new Map<string, number>();
    for (const t of s.tasks) if (t.projectId && isOpen(t)) byProject.set(t.projectId, (byProject.get(t.projectId) ?? 0) + 1);
    const byTag = new Map<string, number>();
    for (const tt of s.taskTags) {
      const t = d.tasks.get(tt.taskId);
      if (t && isOpen(t)) byTag.set(tt.tagId, (byTag.get(tt.tagId) ?? 0) + 1);
    }
    return { byProject, byTag };
  }, [s, d]);
}

/* ------------------------------------------------------------------------------------------ */

export function ProjectsView({ onOpen }: { onOpen: (id: string) => void }) {
  const store = useStore();
  const { tree } = useDerived();
  const { byProject } = useOpenCounts();
  const flat = useMemo(() => tree.flatten(), [tree]);
  const [name, setName] = useState('');
  const [parent, setParent] = useState('');
  const parentName = flat.find((x) => x.project.id === parent)?.project.name;

  const add = async () => {
    if (!name.trim()) return;
    await store.createProject(name.trim(), parent || null);
    setName('');
  };

  return (
    <div className="settings manage mpage">
      <div className="viewhead">
        <h1>Projects</h1>
      </div>
      <p className="mpage-lead">Click a name to rename it. Sub-projects use their parent's context and weight until you give them their own.</p>
      <div className="card mlist">
        <form className="madd" onSubmit={(e) => (e.preventDefault(), add())}>
          <Icon name="plus" size={18} className="madd-icon" />
          <input className="madd-name" placeholder="New project" aria-label="New project name" value={name} onChange={(e) => setName(e.target.value)} />
          <ChipSelect
            className="madd-parent"
            label={parentName ? `in ${parentName}` : 'Top level'}
            title="Parent project"
            heading="Add to"
            value={parent}
            onChange={setParent}
            options={[
              { value: '', label: 'Top level', icon: 'grid' },
              ...flat.map(({ project, depth }) => ({ value: project.id, label: project.name, icon: 'folder' as IconName, depth })),
            ]}
          />
          <button className="btn primary small" disabled={!name.trim()}>Add</button>
        </form>
        {flat.map(({ project, depth }) => (
          <ProjectRow key={project.id} project={project} depth={depth} count={byProject.get(project.id) ?? 0} onOpen={onOpen} />
        ))}
        {flat.length === 0 && <p className="mempty">No projects yet. Add one above, or type @Name in quick add.</p>}
      </div>
    </div>
  );
}

function ProjectRow({ project: p, depth, count, onOpen }: { project: Project; depth: number; count: number; onOpen: (id: string) => void }) {
  const store = useStore();
  const { tree } = useDerived();
  const { notify, ask } = useActions();
  const [menu, setMenu] = useState(false);
  const rowRef = useRef<HTMLDivElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const close = () => setMenu(false);
  useDismiss(rowRef, menu, close);

  const parent = p.parentId ? tree.byId.get(p.parentId) : undefined;
  const inheritedCtx = tree.effectiveContext(p.parentId);
  const ctx = p.context ?? inheritedCtx;
  const inheritedWeight = tree.effectiveWeight(p.parentId);
  const ctxTitle = p.context
    ? `Context: ${CONTEXT_LABEL[p.context]}`
    : parent && inheritedCtx !== 'any'
      ? `Context: ${CONTEXT_LABEL[inheritedCtx]}, from ${parent.name}`
      : 'Context: not set';
  const update = (patch: Parameters<typeof store.updateProject>[1]) => store.updateProject(p.id, patch).catch((err: Error) => notify(err.message));

  return (
    <div className={`mrow${menu ? ' menu-open' : ''}${depth ? ' sub' : ''}`} ref={rowRef} style={{ '--depth': depth } as CSSProperties}>
      {depth > 0 && <span className="mrow-indent" aria-hidden="true" />}
      <Icon name="folder" size={18} className="mrow-icon" />
      <NameInput value={p.name} label="Project name" inputRef={nameRef} onRename={(v) => update({ name: v })} />
      <span className="mrow-chips">
        {p.urgencyWeight !== null && (
          <button type="button" className="mchip weight" title={`Urgency weight ${weightText(p.urgencyWeight)}`} onClick={() => setMenu(!menu)}>
            <Icon name="sliders" size={13} />
            {weightText(p.urgencyWeight)}
          </button>
        )}
        <ChipSelect
          className={`ctxchip ${p.context ? 'set' : ctx !== 'any' ? 'inherited' : 'unset'}`}
          label={p.context || ctx !== 'any' ? CONTEXT_LABEL[ctx] : 'Context'}
          icon={CONTEXT_ICON[ctx] ?? (p.context || ctx !== 'any' ? undefined : 'plus')}
          title={ctxTitle}
          heading="Context"
          value={p.context ?? ''}
          onChange={(v) => update({ context: (v || null) as Context | null })}
          options={[
            { value: '', label: parent ? `Same as ${parent.name} (${CONTEXT_LABEL[inheritedCtx]})` : 'Not set', icon: parent ? 'folder' : undefined },
            { value: 'office', label: 'Office', icon: 'office' },
            { value: 'home', label: 'Home', icon: 'home' },
            { value: 'any', label: 'Anywhere' },
          ]}
        />
      </span>
      <span className="mrow-count" title={count ? `${count} open task${count === 1 ? '' : 's'}` : undefined}>{count || ''}</span>
      <span className="mrow-tools">
        <button type="button" className="iconbtn" title="Open project" aria-label={`Open ${p.name}`} onClick={() => onOpen(p.id)}>
          <Icon name="next" size={17} />
        </button>
        <button type="button" className="iconbtn" title="More" aria-label={`More for ${p.name}`} aria-haspopup="menu" aria-expanded={menu} onClick={() => setMenu(!menu)}>
          <Icon name="more" size={18} />
        </button>
      </span>
      {menu && (
        <RowMenu title={p.name} onClose={close}>
          <MenuItem icon="next" onClick={() => (close(), onOpen(p.id))}>Open project</MenuItem>
          <MenuItem icon="edit" onClick={() => (close(), nameRef.current?.focus(), nameRef.current?.select())}>Rename</MenuItem>
          <div className="mmenu-sep" />
          <label className="mmenu-field">
            <span>Move to</span>
            <select value={p.parentId ?? ''} onChange={(e) => update({ parentId: e.target.value || null })}>
              <option value="">Top level</option>
              {tree.flatten().filter((x) => x.project.id !== p.id).map(({ project, depth: dd }) => (
                <option key={project.id} value={project.id} disabled={!tree.canMove(p.id, project.id)}>{'  '.repeat(dd) + project.name}</option>
              ))}
            </select>
          </label>
          <label className="mmenu-field">
            <span>Urgency weight</span>
            <WeightField value={p.urgencyWeight} allowEmpty placeholder={parent ? `${weightText(inheritedWeight)} from ${parent.name}` : 'Not set (0)'} onSave={(v) => update({ urgencyWeight: v })} />
            <small>Added to the urgency of every task in this project. Leave empty to use the parent's.</small>
          </label>
          <div className="mmenu-sep" />
          <MenuItem
            icon="trash"
            danger
            onClick={() => {
              close();
              void ask({ title: `Delete "${p.name}"?`, body: 'Its tasks and sub-projects move up one level.', confirm: 'Delete project', danger: true }).then((yes) => { if (yes) void store.deleteProject(p.id); });
            }}
          >
            Delete project
          </MenuItem>
        </RowMenu>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------------------------------ */

export function TagsView({ onOpen }: { onOpen: (id: string) => void }) {
  const store = useStore();
  const s = useSnapshot();
  const { notify } = useActions();
  const { byTag } = useOpenCounts();
  const [name, setName] = useState('');
  const tags = useMemo(() => [...s.tags].sort((a, b) => a.name.localeCompare(b.name)), [s.tags]);

  const add = async () => {
    if (!name.trim()) return;
    try {
      await store.createTag(name.trim().replace(/^#/, ''), 0);
      setName('');
    } catch (err) {
      notify((err as Error).message);
    }
  };

  return (
    <div className="settings manage mpage">
      <div className="viewhead">
        <h1>Tags</h1>
      </div>
      <p className="mpage-lead">A tag's weight is added to the urgency of every task that has it, for example {'−'}5 for #waiting. Click a name to rename it.</p>
      <div className="card mlist">
        <form className="madd" onSubmit={(e) => (e.preventDefault(), add())}>
          <Icon name="plus" size={18} className="madd-icon" />
          <input className="madd-name" placeholder="New tag" aria-label="New tag name" value={name} onChange={(e) => setName(e.target.value)} />
          <button className="btn primary small" disabled={!name.trim()}>Add</button>
        </form>
        {tags.map((t) => (
          <TagRow key={t.id} tag={t} count={byTag.get(t.id) ?? 0} onOpen={onOpen} />
        ))}
        {tags.length === 0 && <p className="mempty">No tags yet. Add one above, or type #name in quick add.</p>}
      </div>
    </div>
  );
}

function TagRow({ tag: t, count, onOpen }: { tag: Tag; count: number; onOpen: (id: string) => void }) {
  const store = useStore();
  const { notify, ask } = useActions();
  const [menu, setMenu] = useState(false);
  const rowRef = useRef<HTMLDivElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const close = () => setMenu(false);
  useDismiss(rowRef, menu, close);
  const update = (patch: Parameters<typeof store.updateTag>[1]) => store.updateTag(t.id, patch).catch((err: Error) => notify(err.message));

  return (
    <div className={`mrow${menu ? ' menu-open' : ''}`} ref={rowRef}>
      <Icon name="tag" size={17} className="mrow-icon" />
      <NameInput value={t.name} label="Tag name" inputRef={nameRef} onRename={(v) => update({ name: v.replace(/^#/, '') })} />
      <span className="mrow-chips">
        <button
          type="button"
          className={`mchip weight${t.urgencyWeight ? '' : ' unset'}`}
          title={t.urgencyWeight ? `Urgency weight ${weightText(t.urgencyWeight)}` : 'Set an urgency weight'}
          onClick={() => setMenu(!menu)}
        >
          <Icon name="sliders" size={13} />
          {t.urgencyWeight ? weightText(t.urgencyWeight) : 'Weight'}
        </button>
      </span>
      <span className="mrow-count" title={count ? `${count} open task${count === 1 ? '' : 's'}` : undefined}>{count || ''}</span>
      <span className="mrow-tools">
        <button type="button" className="iconbtn" title="Open tag" aria-label={`Open ${t.name}`} onClick={() => onOpen(t.id)}>
          <Icon name="next" size={17} />
        </button>
        <button type="button" className="iconbtn" title="More" aria-label={`More for ${t.name}`} aria-haspopup="menu" aria-expanded={menu} onClick={() => setMenu(!menu)}>
          <Icon name="more" size={18} />
        </button>
      </span>
      {menu && (
        <RowMenu title={`#${t.name}`} onClose={close}>
          <label className="mmenu-field">
            <span>Urgency weight</span>
            <WeightField value={t.urgencyWeight} placeholder="0" onSave={(v) => update({ urgencyWeight: v ?? 0 })} />
            <small>Added to the urgency of every task with this tag. Negative pushes them down.</small>
          </label>
          <div className="mmenu-sep" />
          <MenuItem icon="next" onClick={() => (close(), onOpen(t.id))}>Show tasks</MenuItem>
          <MenuItem icon="edit" onClick={() => (close(), nameRef.current?.focus(), nameRef.current?.select())}>Rename</MenuItem>
          <div className="mmenu-sep" />
          <MenuItem
            icon="trash"
            danger
            onClick={() => {
              close();
              void ask({ title: `Delete #${t.name}?`, body: 'It is removed from its tasks.', confirm: 'Delete tag', danger: true }).then((yes) => { if (yes) void store.deleteTag(t.id); });
            }}
          >
            Delete tag
          </MenuItem>
        </RowMenu>
      )}
    </div>
  );
}
