import { beforeEach, describe, expect, it } from 'vitest';
import { createMemoryDriver } from './node-driver';
import { quickAddTask } from './quick-add';
import { Store } from './store';

let store: Store;
beforeEach(async () => {
  store = await Store.open(await createMemoryDriver());
});

const split = (m: string | string[]) => (Array.isArray(m) ? m : m.split(/;\s*$/m).map((x) => x.replace(/--.*$/gm, '').trim()).filter(Boolean));

describe('checklists', () => {
  it('moves "- [ ]" lines out of old descriptions when a version-3 database opens, and syncs both fields', async () => {
    const { MIGRATIONS } = await import('./schema');
    const db = await createMemoryDriver();
    await db.batch([...split(MIGRATIONS[0]!), ...split(MIGRATIONS[1]!), ...split(MIGRATIONS[2]!)].map((sql) => ({ sql })).concat({ sql: 'PRAGMA user_version = 3' }));
    await db.batch([{ sql: "INSERT INTO task (id, title, description, created_at, updated_at) VALUES ('t1', 'Pack', 'For the trip:\n- [ ] Passport\n- [x] Charger\n\nCheck the weather.', 'x', 'x')" }]);
    const s = await Store.open(db);
    const t = s.task('t1');
    expect(t.description).toBe('For the trip:\n\nCheck the weather.');
    expect(t.checklist.map((c) => [c.text, c.done])).toEqual([['Passport', false], ['Charger', true]]);
    expect(t.context).toBeNull();
    const fields = (await s.pendingOps()).filter((p) => p.op.id === 't1').map((p) => p.op.field);
    expect(fields).toEqual(expect.arrayContaining(['description', 'checklist']));
    // Opening again changes nothing.
    expect(await s.moveChecklists()).toBe(0);
  });

  it('edits the checklist as one synced field, and typed "- [ ]" lines in the description become items', async () => {
    const id = await store.createTask({ title: 'Groceries', checklist: ['Milk'] });
    await store.ackOps(Number.MAX_SAFE_INTEGER);
    const [milk] = store.task(id).checklist;
    await store.updateTask(id, { checklist: [{ ...milk!, done: true }] });
    const ops = await store.pendingOps();
    expect(ops.map((o) => o.op.field)).toContain('checklist');
    expect(JSON.parse(JSON.parse(ops.find((o) => o.op.field === 'checklist')!.op.value))).toEqual([{ id: milk!.id, text: 'Milk', done: true }]);
    await store.updateTask(id, { description: 'Shop on the way\n- [ ] Eggs' });
    expect(store.task(id).description).toBe('Shop on the way');
    expect(store.task(id).checklist.map((c) => c.text)).toEqual(['Milk', 'Eggs']);
    // Same list again: nothing to write.
    await store.ackOps(Number.MAX_SAFE_INTEGER);
    await store.updateTask(id, { checklist: store.task(id).checklist });
    expect(await store.pendingCount()).toBe(0);
  });

  it('applies a checklist from another device and converts lines an older app wrote', async () => {
    const id = await store.createTask({ title: 'Trip' });
    await store.applyRemote([{ entity: 'task', id, field: 'checklist', value: JSON.stringify(JSON.stringify([{ id: 'a', text: 'Tickets', done: false }])), hlc: '999999999999999:0000:zzz' }]);
    expect(store.task(id).checklist).toEqual([{ id: 'a', text: 'Tickets', done: false }]);
    await store.applyRemote([{ entity: 'task', id, field: 'description', value: '"- [ ] Hotel"', hlc: '999999999999999:0001:zzz' }]);
    expect(store.task(id).description).toBe('');
    expect(store.task(id).checklist.map((c) => c.text)).toEqual(['Tickets', 'Hotel']);
  });

  it('skips changes for things a newer app version syncs', async () => {
    const id = await store.createTask({ title: 'Keep' });
    const n = await store.applyRemote([
      { entity: 'gizmo' as never, id: 'x', field: 'name', value: '"?"', hlc: '999999999999999:0000:zzz' },
      { entity: 'task', id, field: 'title', value: '"Kept"', hlc: '999999999999999:0001:zzz' },
    ]);
    expect(n).toBe(1);
    expect(store.task(id).title).toBe('Kept');
  });

  it('imports sub-tasks as checklist items', async () => {
    await store.importTasks([{ title: 'Move house', description: 'Notes\n- [ ] Boxes\n  - [x] Van', priority: 0, dueDate: null, dueTime: null, projectPath: null, tags: [], status: 'todo', createdAt: null, completedAt: null, estimateMin: null, recurrence: null, notes: [] }], 'test');
    const t = store.snapshot.tasks[0]!;
    expect(t.description).toBe('Notes');
    expect(t.checklist.map((c) => [c.text, c.done])).toEqual([['Boxes', false], ['Van', true]]);
  });
});

describe('quick add ^words and extras', () => {
  it('sets the task context, puts ^today in Focus, and saves details and a copied checklist', async () => {
    const id = await quickAddTask(store, 'Print slides ^office ^today', undefined, { description: 'Use the A3 printer', checklist: [{ text: 'Slides', done: true }, { text: 'Handouts' }] });
    const t = store.task(id!);
    expect(t).toMatchObject({ title: 'Print slides', context: 'office', focus: true, description: 'Use the A3 printer' });
    expect(t.focusDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(t.checklist.map((c) => [c.text, c.done])).toEqual([['Slides', false], ['Handouts', false]]);
    const plain = store.task((await quickAddTask(store, 'Water plants ^home'))!);
    expect(plain).toMatchObject({ context: 'home', focus: false, focusDate: null });
  });
});
