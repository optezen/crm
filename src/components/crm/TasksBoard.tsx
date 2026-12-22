'use client';
import Link from 'next/link';
import { Fragment, useState, useTransition, type ReactNode } from 'react';
import { bulkTasksAction } from '../../app/(app)/tasks/actions';
import { DUE_BUCKETS, TASK_PRIORITIES, TASK_STATUSES, taskPriorityLabel, type DueBucket } from '../../lib/crm/task-labels';
import { TaskDone } from '../ux/TaskDone';

export type TaskRowView = {
  id: string; title: string; dueDate: string; dueLabel: string; bucket: DueBucket; status: string; taskStatus: string; priority: string; outcome: string | null; ownerName: string;
  relatedHref: string | null; relatedName: string | null; relatedType: string | null; tags: string[];
};

const chipTone = (b: DueBucket) => b === 'late' ? 'late' : b === 'today' ? 'today' : b === 'done' ? 'plain' : 'later';
const Priority = ({ p }: { p: string }) => <span className={`prio p-${p}`}>{taskPriorityLabel(p)}</span>;
const STAGE_COLOR: Record<string, string> = { not_started: 'var(--steel)', in_progress: 'var(--blue)', waiting: 'var(--wait)', deferred: 'var(--line-strong)', completed: 'var(--good)' };

/** To-dos as a list under date headings (Late, Today, Tomorrow...), or as a board with one column per status. */
export function TasksBoard({ rows, mode, owners, manager, showOwner, lead, range, footer }: {
  rows: TaskRowView[]; mode: 'list' | 'kanban'; owners: { id: string; label: string }[]; manager: boolean; showOwner: boolean; lead?: ReactNode; range?: string; footer?: ReactNode;
}) {
  const [drag, setDrag] = useState<string | null>(null), [over, setOver] = useState<string | null>(null);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();

  const all = rows.length > 0 && sel.size === rows.length;
  const toggle = (id: string) => setSel(s => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });

  const run = (ids: string[], op: { taskStatus?: string; priority?: string; ownerId?: string; delete?: boolean }) => start(async () => {
    const r = await bulkTasksAction(ids, op);
    setMsg({ ok: !r?.error, text: r?.error ?? r?.ok ?? '' });
    if (!r?.error) setSel(new Set());
  });

  const move = (id: string, taskStatus: string) => { if (rows.find(r => r.id === id)?.taskStatus !== taskStatus) run([id], { taskStatus }); };
  const message = msg && <p className={`lt-msg ${msg.ok ? 'ok' : 'err'}`} role="status">{msg.text}</p>;
  const nothing = <div className="empty-state"><strong>Nothing here</strong><p>You have no to-dos in this view.</p></div>;

  if (mode === 'kanban') return <div className="lt-card">
    <div className="lt-bar">{lead}</div>{message}
    {rows.length === 0 ? nothing : <div className="kanban tk-board">{TASK_STATUSES.map(([key, label]) => { const items = rows.filter(r => r.taskStatus === key); return <section key={key} className={`kanban-col${over === key ? ' over' : ''}`} style={{ ['--stage' as string]: STAGE_COLOR[key] }} aria-label={`${label}, ${items.length} to-dos`}
      onDragOver={e => { e.preventDefault(); setOver(key); }} onDragLeave={() => setOver(o => (o === key ? null : o))} onDrop={e => { e.preventDefault(); setOver(null); if (drag) move(drag, key); setDrag(null); }}>
      <div className="row between"><strong>{label}</strong><span className="tag">{items.length}</span></div>
      {items.map(t => <article key={t.id} className="kanban-card" draggable onDragStart={e => { setDrag(t.id); e.dataTransfer.setData('text/plain', t.id); e.dataTransfer.effectAllowed = 'move'; }} onDragEnd={() => { setDrag(null); setOver(null); }}>
        <Link href={`/tasks/${t.id}`}>{t.title}</Link>
        {t.relatedHref && t.relatedName && <Link href={t.relatedHref} className="tk-for">{t.relatedName}</Link>}
        <div className="row between"><span className={`due-chip ${chipTone(t.bucket)}`}>{t.dueLabel}</span><Priority p={t.priority} /></div>
        {showOwner && <span className="muted small">{t.ownerName}</span>}
        <select aria-label={`Status of ${t.title}`} value={key} disabled={pending} onChange={e => move(t.id, e.target.value)}>{TASK_STATUSES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
      </article>)}
      {items.length === 0 && <span className="muted small">Nothing here</span>}
    </section>; })}</div>}
    {range && <div className="lt-foot"><span>{range}</span></div>}
  </div>;

  const picker = (label: string, options: readonly (readonly [string, string])[], use: (v: string) => void) => <select className="input sm" value="" disabled={pending} aria-label={label} onChange={e => { if (e.target.value) use(e.target.value); }}><option value="">{label}</option>{options.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>;
  const span = showOwner ? 7 : 6;
  return <div className="lt-card">
    {sel.size > 0 ? <div className="lt-bar bulk" role="region" aria-label="Change the chosen to-dos">
      <strong>{sel.size} selected</strong>
      {picker('Set status', TASK_STATUSES, v => run([...sel], { taskStatus: v }))}
      {picker('Set priority', TASK_PRIORITIES, v => run([...sel], { priority: v }))}
      {manager && picker('Give to', owners.map(o => [o.id, o.label] as const), v => run([...sel], { ownerId: v }))}
      <button type="button" className="btn sm danger" disabled={pending} onClick={() => { if (confirm(`Delete ${sel.size} ${sel.size === 1 ? 'to-do' : 'to-dos'}? This cannot be undone.`)) run([...sel], { delete: true }); }}>Delete</button>
      <button type="button" className="btn quiet sm push" onClick={() => setSel(new Set())}>Cancel</button>
    </div> : <div className="lt-bar">{lead}</div>}
    {message}
    {rows.length === 0 ? nothing : <>
      <div className="table-wrap" role="region" aria-label="To-dos" tabIndex={0}><table className="lt-table tk-table">
        <thead><tr>
          <th className="lt-chk" scope="col"><input type="checkbox" aria-label="Select all to-dos on this page" checked={all} onChange={() => setSel(all ? new Set() : new Set(rows.map(r => r.id)))} /></th>
          <th scope="col">To-do</th><th scope="col">When</th><th scope="col">Priority</th><th scope="col">Status</th>{showOwner && <th scope="col">Owner</th>}<th scope="col"><span className="sr-only">Finish</span></th>
        </tr></thead>
        <tbody>{DUE_BUCKETS.map(([bucket, title]) => { const items = rows.filter(r => r.bucket === bucket); if (!items.length) return null; return <Fragment key={bucket}>
          <tr className={`tk-group ${bucket}`}><th colSpan={span} scope="colgroup">{title}<span>{items.length}</span></th></tr>
          {items.map(t => <tr key={t.id} className={sel.has(t.id) ? 'sel' : undefined}>
            <td className="lt-chk"><input type="checkbox" aria-label={`Select ${t.title}`} checked={sel.has(t.id)} onChange={() => toggle(t.id)} /></td>
            <td className="tk-what"><Link href={`/tasks/${t.id}`} className="lt-name">{t.title}</Link>{t.relatedHref && t.relatedName && <Link href={t.relatedHref} className="tk-for">{t.relatedName}</Link>}{t.tags.length > 0 && <span className="tags">{t.tags.slice(0, 2).map(x => <span key={x} className="tag-chip">{x}</span>)}</span>}</td>
            <td><span className={`due-chip ${chipTone(t.bucket)}`}>{t.dueLabel}</span></td>
            <td><Priority p={t.priority} /></td>
            <td><select className="input lt-stage" aria-label={`Status of ${t.title}`} value={t.taskStatus} disabled={pending} onChange={e => move(t.id, e.target.value)}>{TASK_STATUSES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></td>
            {showOwner && <td>{t.ownerName}</td>}
            <td className="tk-end">{t.status === 'open' ? <TaskDone taskId={t.id} title={t.title} compact /> : <span className="muted">{t.outcome || 'Done'}</span>}</td>
          </tr>)}</Fragment>; })}</tbody>
      </table></div>
      <div className="lt-foot"><span>{range}</span>{footer}</div>
    </>}
  </div>;
}
