'use client';
import Link from 'next/link';
import { useState, useTransition, type FormEvent } from 'react';
import { deleteViewAction, saveViewAction } from '../../app/(app)/work/contacts/actions';
import { Menu } from '../ui/Menu';
import { Icon } from '../ui/Icon';

export type SavedViewItem = { id: string; name: string; query_string: string; is_shared: boolean; created_by: string };
export type PresetView = { label: string; href: string; active: boolean };

type SaveProps = { module: 'leads' | 'contacts' | 'tasks'; customViews: SavedViewItem[]; currentQuery: string; currentUserId: string; manager: boolean };

/** The button that saves the filters in use as a view, and removes views saved earlier. */
export function SaveViewMenu({ module, customViews, currentQuery, currentUserId, manager }: SaveProps) {
  const [name, setName] = useState(''); const [shared, setShared] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null); const [pending, start] = useTransition();
  const save = (e: FormEvent) => { e.preventDefault(); if (!name.trim()) return; start(async () => {
    const r = await saveViewAction(module, name.trim(), currentQuery, shared);
    if (r?.error) setMsg({ ok: false, text: r.error }); else { setName(''); setShared(false); setMsg({ ok: true, text: r?.ok ?? 'Saved.' }); }
  }); };
  const remove = (v: SavedViewItem) => { if (!confirm(`Remove the view "${v.name}"? Your records stay as they are.`)) return; start(async () => { const r = await deleteViewAction(module, v.id); setMsg(r?.error ? { ok: false, text: r.error } : null); }); };
  const mine = customViews.filter(v => v.created_by === currentUserId || manager);
  return <Menu panel buttonClass="btn quiet sm" summary={<><Icon name="plus" size={15} />Save view</>}>
      <form onSubmit={save} className="stack view-save">
        <div className="field"><label htmlFor={`view-${module}`}>Name this view</label><input id={`view-${module}`} className="input" value={name} onChange={e => setName(e.target.value)} maxLength={60} required /></div>
        {manager && <label className="chk"><input type="checkbox" checked={shared} onChange={e => setShared(e.target.checked)} />Let everyone use it</label>}
        <button className="btn primary sm" disabled={pending || !name.trim()}>Save these filters</button>
        {msg && <p className={msg.ok ? 'ok' : 'err'} role="status">{msg.text}</p>}
      </form>
      {mine.length > 0 && <div className="view-list"><strong>Saved views</strong>{mine.map(v => <div key={v.id}><span>{v.name}</span><button type="button" className="btn quiet icon-only sm" aria-label={`Remove view ${v.name}`} disabled={pending} onClick={() => remove(v)}><Icon name="close" size={15} /></button></div>)}</div>}
    </Menu>;
}

/** One row of underlined views: the ready-made ones, then the ones people saved, then the save button. */
export function SavedViewsBar({ basePath, presets, ...save }: SaveProps & { basePath: string; presets: PresetView[] }) {
  const { customViews, currentQuery } = save;
  const isOn = (v: SavedViewItem) => currentQuery !== '' && currentQuery === v.query_string;
  return <div className="views-bar">
    <nav className="views" aria-label="Saved views">
      {presets.map(p => <Link key={p.label} href={p.href} aria-current={p.active && !customViews.some(isOn) ? 'page' : undefined}>{p.label}</Link>)}
      {customViews.map(v => <Link key={v.id} href={v.query_string ? `${basePath}?${v.query_string}` : basePath} aria-current={isOn(v) ? 'page' : undefined} title={v.is_shared ? 'Everyone can use this view' : 'Only you can see this view'}>{v.name}</Link>)}
    </nav>
    <SaveViewMenu {...save} />
  </div>;
}
