'use client';
import Link from 'next/link';
import { useState, useTransition } from 'react';
import { deleteViewAction, saveViewAction } from '../../app/(app)/work/contacts/actions';
import { Menu } from '../ui/Menu';
import { Icon } from '../ui/Icon';

export type SavedViewItem = { id: string; name: string; query_string: string; is_shared: boolean; created_by: string };
export type PresetView = { label: string; href: string; active: boolean };

/** Zoho-style view tab bar: built-in presets + user/org custom saved views + "+ Save view" popover. */
export function SavedViewsBar({
  module, basePath, presets, customViews, currentQuery, currentUserId, manager,
}: {
  module: 'leads' | 'contacts' | 'tasks';
  basePath: string;
  presets: PresetView[];
  customViews: SavedViewItem[];
  currentQuery: string;
  currentUserId: string;
  manager: boolean;
}) {
  const [name, setName] = useState('');
  const [shared, setShared] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const onSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    start(async () => {
      const r = await saveViewAction(module, name.trim(), currentQuery, shared);
      if (r?.error) setMsg(r.error);
      else { setName(''); setShared(false); setMsg(r?.ok ?? 'Saved.'); }
    });
  };

  const onDelete = (id: string) => start(async () => {
    const r = await deleteViewAction(module, id);
    if (r?.error) setMsg(r.error);
  });

  return (
    <div className="row" style={{ alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
      <nav className="tabs" aria-label="Saved views" style={{ flex: '1 1 auto' }}>
        {presets.map(p => (
          <Link key={p.label} href={p.href} aria-current={p.active ? 'page' : undefined}>{p.label}</Link>
        ))}
        {customViews.map(v => {
          const href = v.query_string ? `${basePath}?${v.query_string}` : basePath;
          const active = currentQuery === v.query_string && currentQuery !== '';
          const canDel = v.created_by === currentUserId || manager;
          return (
            <span key={v.id} className="row" style={{ gap: 2, alignItems: 'center' }}>
              <Link href={href} aria-current={active ? 'page' : undefined} title={v.is_shared ? 'Shared view' : 'Personal view'}>
                {v.name}
              </Link>
              {canDel && (
                <button type="button" className="btn quiet sm" style={{ padding: '0 4px', minHeight: 22 }} aria-label={`Delete view ${v.name}`} disabled={pending} onClick={() => onDelete(v.id)}>
                  ×
                </button>
              )}
            </span>
          );
        })}
      </nav>
      <Menu panel buttonClass="btn quiet sm" summary={<><Icon name="plus" size={14} />Save view</>}>
        <form onSubmit={onSave} className="stack" style={{ minWidth: 220, gap: 8 }}>
          <label className="small" style={{ display: 'grid', gap: 4 }}>
            <span>View name</span>
            <input className="input sm" value={name} onChange={e => setName(e.target.value)} maxLength={60} placeholder="e.g. Hot WhatsApp Leads" required />
          </label>
          {manager && (
            <label className="chk small">
              <input type="checkbox" checked={shared} onChange={e => setShared(e.target.checked)} />
              Share with everyone
            </label>
          )}
          <button className="btn primary sm" disabled={pending || !name.trim()}>Save current filters</button>
          {msg && <p className="hint" style={{ margin: 0 }}>{msg}</p>}
        </form>
      </Menu>
    </div>
  );
}
