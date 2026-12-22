'use client';
import Link from 'next/link';
import { useState, useTransition } from 'react';
import { bulkTasksAction } from '../../app/(app)/tasks/actions';
import { TaskDone } from '../ux/TaskDone';

export type TaskRowView = {
  id: string;
  title: string;
  dueDate: string;
  dueLabel: string;
  late: boolean;
  status: string;
  taskStatus: string;
  priority: string;
  outcome: string | null;
  ownerName: string;
  relatedHref: string | null;
  relatedName: string | null;
  relatedType: string | null;
  tags: string[];
};

const STATUSES = [
  ['not_started', 'Not Started'],
  ['in_progress', 'In Progress'],
  ['waiting', 'Waiting'],
  ['deferred', 'Deferred'],
  ['completed', 'Completed'],
] as const;

const PRIORITIES = [
  ['highest', 'Highest'],
  ['high', 'High'],
  ['normal', 'Normal'],
  ['low', 'Low'],
] as const;

const PRIO_COLOR: Record<string, string> = {
  highest: 'var(--red)',
  high: 'var(--amber)',
  normal: 'var(--accent-ink)',
  low: 'var(--muted)',
};

export function TasksBoard({
  rows, mode, owners, manager,
}: {
  rows: TaskRowView[];
  mode: 'list' | 'kanban';
  owners: { id: string; label: string }[];
  manager: boolean;
}) {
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

  if (mode === 'kanban') {
    return (
      <div className="stack">
        {msg && <p className={`lt-msg ${msg.ok ? 'ok' : 'err'}`} role="status">{msg.text}</p>}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, minmax(220px, 1fr))', gap: 12, overflowX: 'auto', alignItems: 'start' }}>
          {STATUSES.map(([key, label]) => {
            const items = rows.filter(r => (r.taskStatus || (r.status === 'done' ? 'completed' : 'not_started')) === key);
            return (
              <section key={key} className="card stack" style={{ padding: 12, gap: 10, background: 'var(--sunken)' }} aria-label={label}>
                <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
                  <strong className="small">{label}</strong>
                  <span className="badge">{items.length}</span>
                </div>
                {items.length === 0 ? <p className="small muted" style={{ margin: 0 }}>No tasks</p> : items.map(t => (
                  <article key={t.id} className="card stack" style={{ padding: 10, gap: 6 }}>
                    <div className="row" style={{ justifyContent: 'space-between', gap: 6 }}>
                      <Link href={`/tasks/${t.id}`} style={{ fontWeight: 600, fontSize: 13.5 }}>{t.title}</Link>
                      <span className="small" style={{ color: PRIO_COLOR[t.priority] ?? 'var(--muted)', fontWeight: 600 }}>{t.priority}</span>
                    </div>
                    {t.relatedHref && t.relatedName && (
                      <Link href={t.relatedHref} className="small muted">{t.relatedType}: {t.relatedName}</Link>
                    )}
                    <div className="row small" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
                      <span className={t.late ? 'due late' : 'muted'}>{t.dueLabel}</span>
                      <span className="muted">{t.ownerName}</span>
                    </div>
                    <select
                      className="input sm"
                      aria-label={`Move ${t.title} to status`}
                      value={key}
                      disabled={pending}
                      onChange={e => run([t.id], { taskStatus: e.target.value })}
                    >
                      {STATUSES.map(([sk, sl]) => <option key={sk} value={sk}>{sl}</option>)}
                    </select>
                  </article>
                ))}
              </section>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <div className="lt-card">
      {sel.size > 0 && (
        <div className="lt-bar bulk" role="region" aria-label="Bulk task actions">
          <strong>{sel.size} selected</strong>
          <select className="input sm" defaultValue="" disabled={pending} aria-label="Set status" onChange={e => { if (e.target.value) { run([...sel], { taskStatus: e.target.value }); e.target.value = ''; } }}>
            <option value="">Set status</option>
            {STATUSES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
          <select className="input sm" defaultValue="" disabled={pending} aria-label="Set priority" onChange={e => { if (e.target.value) { run([...sel], { priority: e.target.value }); e.target.value = ''; } }}>
            <option value="">Set priority</option>
            {PRIORITIES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
          {manager && (
            <select className="input sm" defaultValue="" disabled={pending} aria-label="Reassign tasks" onChange={e => { if (e.target.value) { run([...sel], { ownerId: e.target.value }); e.target.value = ''; } }}>
              <option value="">Assign owner</option>
              {owners.map(o => <option key={o.id} value={o.id}>{o.label}</option>)}
            </select>
          )}
          <button className="btn sm" style={{ color: 'var(--red)' }} disabled={pending} onClick={() => { if (confirm(`Delete ${sel.size} task(s)?`)) run([...sel], { delete: true }); }}>
            Delete
          </button>
          <button className="btn quiet sm push" onClick={() => setSel(new Set())}>Cancel</button>
        </div>
      )}
      {msg && <p className={`lt-msg ${msg.ok ? 'ok' : 'err'}`} role="status">{msg.text}</p>}
      <div className="table-wrap" role="region" aria-label="To-dos" tabIndex={0}>
        <table className="lt-table">
          <thead>
            <tr>
              <th className="lt-chk" scope="col"><input type="checkbox" aria-label="Select all tasks" checked={all} onChange={() => setSel(all ? new Set() : new Set(rows.map(r => r.id)))} /></th>
              <th scope="col" className="lt-stick">Subject</th>
              <th scope="col">Due Date</th>
              <th scope="col">Status</th>
              <th scope="col">Priority</th>
              <th scope="col">Related To</th>
              <th scope="col">Owner</th>
              <th scope="col">Action</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(t => (
              <tr key={t.id} className={sel.has(t.id) ? 'sel' : undefined}>
                <td className="lt-chk"><input type="checkbox" aria-label={`Select ${t.title}`} checked={sel.has(t.id)} onChange={() => toggle(t.id)} /></td>
                <td className="lt-stick">
                  <Link href={`/tasks/${t.id}`} className="lt-name">{t.title}</Link>
                  {t.tags.length > 0 && (
                    <span className="tags" style={{ marginLeft: 6 }}>
                      {t.tags.slice(0, 2).map(tg => <span key={tg} className="tag-chip">{tg}</span>)}
                    </span>
                  )}
                </td>
                <td><span className={t.late ? 'due-chip late' : 'muted'}>{t.dueLabel}{t.late ? ' · late' : ''}</span></td>
                <td>
                  <select
                    className="input lt-stage"
                    aria-label={`Status of ${t.title}`}
                    value={t.taskStatus || (t.status === 'done' ? 'completed' : 'not_started')}
                    disabled={pending}
                    onChange={e => run([t.id], { taskStatus: e.target.value })}
                  >
                    {STATUSES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                  </select>
                </td>
                <td><span style={{ color: PRIO_COLOR[t.priority] ?? 'inherit', fontWeight: 600, textTransform: 'capitalize' }}>{t.priority}</span></td>
                <td>{t.relatedHref && t.relatedName ? <Link href={t.relatedHref}>{t.relatedName}</Link> : <span className="muted">—</span>}</td>
                <td className="muted">{t.ownerName}</td>
                <td>{t.status === 'open' ? <TaskDone taskId={t.id} title={t.title} /> : <span className="small muted">{t.outcome || 'Completed'}</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
