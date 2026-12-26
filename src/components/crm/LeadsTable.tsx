'use client';
import Link from 'next/link';
import { useEffect, useState, useTransition, type ReactNode } from 'react';
import { bulkLeadsAction } from '../../app/(app)/work/leads/actions';
import { Icon } from '../ui/Icon';
import { Menu } from '../ui/Menu';
import { LEAD_SOURCES, SOURCE_LABEL } from '../../lib/crm/types';
import { saveTrail } from '../../lib/crm/record-trail';
import { DEFAULT_LEAD_COLUMNS, LEAD_OPTIONAL_COLUMNS, parseLeadColumnPreferences } from '../../lib/crm/lead-columns';

export type LeadRowView = { id: string; name: string; summary: string | null; phone: string | null; email: string | null; hidden: boolean; stage: string; source: string; owner: string; ago: string; tasks: number; due: { text: string; tone: string } | null;
  tags?: string[]; calls?: number; lastCall?: string | null; campaign?: string | null; ad?: string | null; created?: string; company?: string | null; rating?: string | null; mobile?: string | null; industry?: string | null; city?: string | null };
const wa = (p: string) => `https://wa.me/${p.replace(/\D/g, '')}`;
const none = null;
/** One optional column's cell. */
function cell(r: LeadRowView, k: string): ReactNode {
  switch (k) {
    case 'tags': return r.tags?.length ? <span className="tags" title={r.tags.join(', ')}>{r.tags.slice(0, 2).map(t => <span key={t} className="tag-chip">{t}</span>)}{r.tags.length > 2 && <span className="muted small">+{r.tags.length - 2}</span>}</span> : none;
    case 'email': return r.hidden ? <span className="muted">Hidden</span> : r.email ? <a href={`mailto:${r.email}`}>{r.email}</a> : none;
    case 'owner': return r.owner; case 'source': return r.source; case 'notes': return r.summary ?? '';
    case 'calls': return r.calls ?? 0; case 'lastCall': return r.lastCall ?? none;
    case 'campaign': return r.campaign || none; case 'ad': return r.ad || none;
    case 'created': return r.created ?? none; case 'updated': return r.ago;
    case 'company': return r.company || none; case 'industry': return r.industry || none; case 'city': return r.city || none;
    case 'rating': return r.rating ? <span className="badge">{r.rating}</span> : none;
    case 'mobile': return r.hidden ? <span className="muted">Hidden</span> : r.mobile ? <a href={`tel:${r.mobile}`}>{r.mobile}</a> : none;
    default: return null;
  }
}

type SortKey = 'name' | 'due' | 'created' | 'updated';
/** The working list: tabs and filters live on the page; this handles selection, in-place stage change and bulk actions. */
export function LeadsTable({ rows, stages, owners, manager, sort, tools, total, range, prev, next, lead, empty }: { total: number; range: string; prev?: string; next?: string; tools?: ReactNode; lead?: ReactNode; empty?: ReactNode; rows: LeadRowView[]; stages: string[]; owners: { id: string; label: string }[]; manager: boolean; sort: { by: string; dir: string; href: Record<SortKey, string> } }) {
  const [sel, setSel] = useState<Set<string>>(new Set()); const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null); const [pending, start] = useTransition();
  const COLS = LEAD_OPTIONAL_COLUMNS;
  const [cols, setCols] = useState<string[]>([...DEFAULT_LEAD_COLUMNS]);
  useEffect(() => { try { setCols(parseLeadColumnPreferences(localStorage.getItem('lead-cols'))); } catch {} }, []);
  // a lead opened from here steps through these same leads
  useEffect(() => { saveTrail('leads', { href: location.pathname + location.search, ids: rows.map(r => r.id) }); }, [rows]);
  const flip = (k: string) => setCols(c => { const n = c.includes(k) ? c.filter(x => x !== k) : [...c, k]; try { localStorage.setItem('lead-cols', JSON.stringify(n)); } catch {} return n; });
  const on = (k: string) => cols.includes(k);
  const all = rows.length > 0 && sel.size === rows.length;
  const toggle = (id: string) => setSel(s => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const [tag, setTag] = useState('');
  const run = (ids: string[], op: { stage?: string; assignee?: string | null; tag?: string; removeTag?: string; source?: string; delete?: boolean }) => start(async () => {
    const r = await bulkLeadsAction(ids, op); setMsg({ ok: !r?.error, text: r?.error ?? r?.ok ?? '' }); if (!r?.error) setSel(new Set());
  });
  const showDue = rows.some(r => r.due);
  /** A column heading. The ones the database can sort by are links. */
  const head = (k: string, label: string, cls?: string) => <th key={k} scope="col" className={cls} aria-sort={sort.by === k ? (sort.dir === 'asc' ? 'ascending' : 'descending') : undefined}>
    {k in sort.href ? <Link href={sort.href[k as SortKey]} className="srt">{label}{sort.by === k && <Icon name={sort.dir === 'asc' ? 'up' : 'down'} size={13} />}</Link> : label}</th>;
  const page = (label: string, icon: 'back' | 'next', href?: string) => href ? <Link className="btn quiet icon-only sm" href={href} aria-label={label} title={label}><Icon name={icon} size={16} /></Link> : <button type="button" className="btn quiet icon-only sm" disabled aria-label={label}><Icon name={icon} size={16} /></button>;
  const columns = <Menu panel buttonClass="btn quiet sm" summary={<><Icon name="columns" size={16} />Columns</>}>{COLS.map(([k, l]) => <label key={k} className="chk"><input type="checkbox" checked={on(k)} onChange={() => flip(k)} />{l}</label>)}</Menu>;
  return <div className="lt-card">
    {sel.size > 0
      ? <div className="lt-bar bulk" role="region" aria-label="Bulk actions"><strong>{sel.size} selected</strong>
        <select className="input sm" aria-label="Move selected to stage" defaultValue="" disabled={pending} onChange={e => { if (e.target.value) { run([...sel], { stage: e.target.value }); e.target.value = ''; } }}><option value="">Move to stage</option>{stages.map(s => <option key={s}>{s}</option>)}</select>
        {manager && <select className="input sm" aria-label="Assign selected to" defaultValue="" disabled={pending} onChange={e => { if (e.target.value) { run([...sel], { assignee: e.target.value === '__none' ? null : e.target.value }); e.target.value = ''; } }}><option value="">Assign to</option><option value="__none">Unassigned</option>{owners.map(o => <option key={o.id} value={o.id}>{o.label}</option>)}</select>}
        <select className="input sm" aria-label="Set source for selected" defaultValue="" disabled={pending} onChange={e => { if (e.target.value) { run([...sel], { source: e.target.value }); e.target.value = ''; } }}><option value="">Set source</option>{LEAD_SOURCES.map(s => <option key={s} value={s}>{SOURCE_LABEL[s]}</option>)}</select>
        <form className="lt-tag" onSubmit={e => { e.preventDefault(); if (tag.trim()) { run([...sel], { tag }); setTag(''); } }}><label className="sr-only" htmlFor="bulk-tag">Tag to add</label><input id="bulk-tag" className="input sm" placeholder="Tag" maxLength={30} value={tag} onChange={e => setTag(e.target.value)} /><button className="btn sm" disabled={pending || !tag.trim()}>Add tag</button><button type="button" className="btn quiet sm" disabled={pending || !tag.trim()} onClick={() => { if (tag.trim()) { run([...sel], { removeTag: tag }); setTag(''); } }}>Remove</button></form>
        {manager && <button className="btn sm" style={{ color: 'var(--red)' }} disabled={pending} onClick={() => { if (confirm(`Delete ${sel.size} lead(s)? This cannot be undone.`)) run([...sel], { delete: true }); }}>Delete</button>}
        <button className="btn quiet sm push" onClick={() => setSel(new Set())}>Cancel</button></div>
      : <div className="lt-bar">{lead}<span className="push" />{tools}{rows.length > 0 && columns}</div>}
    {msg && <p className={`lt-msg ${msg.ok ? 'ok' : 'err'}`} role="status">{msg.text}</p>}
    {rows.length === 0 ? empty : <>
    <div className="table-wrap" role="region" aria-label="Leads" tabIndex={0}><table className="lt-table">
      <thead><tr><th className="lt-chk" scope="col"><input type="checkbox" aria-label="Select all leads on this page" checked={all} onChange={() => setSel(all ? new Set() : new Set(rows.map(r => r.id)))} /></th>{head('name', 'Lead name', 'lt-stick')}{showDue && head('due', 'Next to-do')}{head('stage', 'Stage')}{head('phone', 'Phone')}
        {COLS.filter(([k]) => on(k)).map(([k, l]) => head(k, l, k === 'calls' ? 'right' : undefined))}</tr></thead>
      <tbody>{rows.map(r => <tr key={r.id} className={sel.has(r.id) ? 'sel' : undefined}>
        <td className="lt-chk"><input type="checkbox" aria-label={`Select ${r.name}`} checked={sel.has(r.id)} onChange={() => toggle(r.id)} /></td>
        <td className="lt-stick" title={r.summary ?? undefined}><Link href={`/work/leads/${r.id}`} className="lt-name">{r.name}</Link></td>
        {showDue && <td>{r.due ? <span className={`due-chip ${r.due.tone}`}>{r.due.text}</span> : null}</td>}
        <td><select className="input lt-stage" aria-label={`Stage of ${r.name}`} value={r.stage} disabled={pending} onChange={e => run([r.id], { stage: e.target.value })}>{[...new Set([r.stage, ...stages])].map(s => <option key={s}>{s}</option>)}</select></td>
        <td>{r.hidden ? <span className="muted">Hidden</span> : <span className="lt-act">
          {r.phone ? <><span className="lt-ph">{r.phone}</span><a className="ic call" href={`tel:${r.phone}`} aria-label={`Call ${r.name}`} title="Call"><Icon name="phone" size={15} /></a>
            <a className="ic" href={wa(r.phone)} target="_blank" rel="noopener noreferrer" aria-label={`WhatsApp ${r.name}`} title="WhatsApp"><Icon name="message" size={16} /></a></> : null}</span>}</td>
        {COLS.filter(([k]) => on(k)).map(([k]) => <td key={k} className={k === 'notes' ? 'lt-notes' : k === 'calls' ? 'right' : k === 'updated' || k === 'created' || k === 'lastCall' ? 'muted' : undefined}>{cell(r, k)}</td>)}</tr>)}</tbody></table></div>
    <div className="lt-foot"><span>Total records <strong>{total.toLocaleString('en-IN')}</strong></span><nav className="zl-pager" aria-label="Pages"><span>{range}</span>{page('Previous page', 'back', prev)}{page('Next page', 'next', next)}</nav></div></>}
  </div>;
}
