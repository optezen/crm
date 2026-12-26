'use client';
import Link from 'next/link';
import { useEffect, useState, useTransition, type ReactNode } from 'react';
import { bulkContactsAction } from '../../app/(app)/work/contacts/actions';
import { Icon } from '../ui/Icon';
import { Menu } from '../ui/Menu';
import { saveTrail } from '../../lib/crm/record-trail';

export type ContactRowView = {
  id: string;
  name: string;
  title: string | null;
  accountName: string | null;
  accountId: string | null;
  phone: string | null;
  email: string | null;
  hidden: boolean;
  owner: string;
  source: string | null;
  city: string | null;
  country: string | null;
  tags: string[];
  leadCount: number;
  dealCount: number;
  wonAmount: number;
  created: string;
};

const COLS = [
  ['account', 'Account'],
  ['title', 'Job title'],
  ['tags', 'Tags'],
  ['owner', 'Contact owner'],
  ['source', 'Source'],
  ['location', 'City'],
  ['deals', 'Deals'],
  ['won', 'Won'],
  ['created', 'Added'],
] as const;

const DEFAULT_COLS = ['account', 'owner', 'tags', 'deals'];
const wa = (p: string) => `https://wa.me/${p.replace(/\D/g, '')}`;

export function ContactsTable({
  rows, manager, sort, tools, total, range, prev, next, lead, empty,
}: {
  rows: ContactRowView[];
  manager: boolean;
  sort: { by: string; dir: string; name: string; created: string };
  tools?: ReactNode;
  total: number;
  range: string;
  prev?: string;
  next?: string;
  lead?: ReactNode;
  empty?: ReactNode;
}) {
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [tag, setTag] = useState('');
  const [pending, start] = useTransition();
  const [cols, setCols] = useState<string[]>(DEFAULT_COLS);

  useEffect(() => {
    try {
      const saved = localStorage.getItem('contact-cols');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) setCols(parsed.filter(x => typeof x === 'string'));
      }
    } catch {}
  }, []);

  // a contact opened from here steps through these same contacts
  useEffect(() => { saveTrail('contacts', { href: location.pathname + location.search, ids: rows.map(r => r.id) }); }, [rows]);

  const flip = (k: string) => setCols(c => {
    const n = c.includes(k) ? c.filter(x => x !== k) : [...c, k];
    try { localStorage.setItem('contact-cols', JSON.stringify(n)); } catch {}
    return n;
  });
  const on = (k: string) => cols.includes(k);
  const all = rows.length > 0 && sel.size === rows.length;
  const toggle = (id: string) => setSel(s => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });

  const run = (ids: string[], op: { tag?: string; removeTag?: string; delete?: boolean }) => start(async () => {
    const r = await bulkContactsAction(ids, op);
    setMsg({ ok: !r?.error, text: r?.error ?? r?.ok ?? '' });
    if (!r?.error) setSel(new Set());
  });

  const rest = COLS.filter(([k]) => k !== 'account' && on(k)); // the account sits next to the name
  const order = (k: string) => sort.by === k ? (sort.dir === 'asc' ? 'ascending' as const : 'descending' as const) : undefined;
  const page = (label: string, icon: 'back' | 'next', href?: string) => href ? <Link className="btn quiet icon-only sm" href={href} aria-label={label} title={label}><Icon name={icon} size={16} /></Link> : <button type="button" className="btn quiet icon-only sm" disabled aria-label={label}><Icon name={icon} size={16} /></button>;
  const arrow = (k: string) => sort.by === k && <Icon name={sort.dir === 'asc' ? 'up' : 'down'} size={13} />;
  const columns = (
    <Menu panel buttonClass="btn quiet sm" summary={<><Icon name="columns" size={16} />Columns</>}>
      {COLS.map(([k, l]) => <label key={k} className="chk"><input type="checkbox" checked={on(k)} onChange={() => flip(k)} />{l}</label>)}
    </Menu>
  );

  const cell = (r: ContactRowView, k: string): ReactNode => {
    switch (k) {
      case 'account': return r.accountId && r.accountName ? <Link href={`/work/accounts/${r.accountId}`}>{r.accountName}</Link> : null;
      case 'title': return r.title || null;
      case 'tags': return r.tags.length ? <span className="tags" title={r.tags.join(', ')}>{r.tags.slice(0, 2).map(t => <span key={t} className="tag-chip">{t}</span>)}{r.tags.length > 2 && <span className="muted small">+{r.tags.length - 2}</span>}</span> : null;
      case 'owner': return r.owner;
      case 'source': return r.source || null;
      case 'location': return [r.city, r.country].filter(Boolean).join(', ') || null;
      case 'deals': return r.dealCount || null;
      case 'won': return r.wonAmount > 0 ? r.wonAmount.toLocaleString('en-IN') : null;
      case 'created': return r.created;
      default: return null;
    }
  };

  return (
    <div className="lt-card">
      {sel.size > 0 ? (
        <div className="lt-bar bulk" role="region" aria-label="Bulk contact actions">
          <strong>{sel.size} selected</strong>
          <form className="lt-tag" onSubmit={e => { e.preventDefault(); if (tag.trim()) { run([...sel], { tag }); setTag(''); } }}>
            <input className="input sm" aria-label="Tag to add or remove" placeholder="Tag" maxLength={30} value={tag} onChange={e => setTag(e.target.value)} />
            <button className="btn sm" disabled={pending || !tag.trim()}>Add tag</button>
            <button type="button" className="btn quiet sm" disabled={pending || !tag.trim()} onClick={() => { if (tag.trim()) { run([...sel], { removeTag: tag }); setTag(''); } }}>Remove tag</button>
          </form>
          {manager && (
            <button className="btn sm danger" disabled={pending} onClick={() => { if (confirm(`Delete ${sel.size} ${sel.size === 1 ? 'contact' : 'contacts'}? This cannot be undone. Contacts linked to leads or deals are skipped.`)) run([...sel], { delete: true }); }}>
              Delete
            </button>
          )}
          <button className="btn quiet sm push" onClick={() => setSel(new Set())}>Cancel</button>
        </div>
      ) : (
        <div className="lt-bar">{lead}<span className="push" />{tools}{rows.length > 0 && columns}</div>
      )}
      {msg && <p className={`lt-msg ${msg.ok ? 'ok' : 'err'}`} role="status">{msg.text}</p>}
      {rows.length === 0 ? empty : (
        <>
          <div className="table-wrap" role="region" aria-label="Contacts" tabIndex={0}>
            <table className="lt-table">
              <thead>
                <tr>
                  <th className="lt-chk" scope="col"><input type="checkbox" aria-label="Select all contacts on this page" checked={all} onChange={() => setSel(all ? new Set() : new Set(rows.map(r => r.id)))} /></th>
                  <th scope="col" className="lt-stick" aria-sort={order('name')}><Link href={sort.name} className="srt">Contact name{arrow('name')}</Link></th>
                  {on('account') && <th scope="col">Account</th>}
                  <th scope="col">Phone</th>
                  <th scope="col">Email</th>
                  {rest.map(([k, l]) => (
                    <th key={k} scope="col" aria-sort={order(k)} className={k === 'deals' || k === 'won' ? 'right' : undefined}>
                      {k === 'created' ? <Link href={sort.created} className="srt">{l}{arrow('created')}</Link> : l}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map(r => (
                  <tr key={r.id} className={sel.has(r.id) ? 'sel' : undefined}>
                    <td className="lt-chk"><input type="checkbox" aria-label={`Select ${r.name}`} checked={sel.has(r.id)} onChange={() => toggle(r.id)} /></td>
                    <td className="lt-stick"><Link href={`/work/contacts/${r.id}`} className="lt-name">{r.name}</Link></td>
                    {on('account') && <td>{cell(r, 'account')}</td>}
                    <td>
                      {r.hidden ? <span className="muted">Hidden</span> : (
                        <span className="lt-act">
                          {r.phone ? (
                            <>
                              <span className="lt-ph">{r.phone}</span>
                              <a className="ic call" href={`tel:${r.phone}`} aria-label={`Call ${r.name}`} title="Call"><Icon name="phone" size={15} /></a>
                              <a className="ic" href={wa(r.phone)} target="_blank" rel="noopener noreferrer" aria-label={`WhatsApp ${r.name}`} title="WhatsApp"><Icon name="message" size={16} /></a>
                            </>
                          ) : null}
                        </span>
                      )}
                    </td>
                    <td>{r.hidden ? <span className="muted">Hidden</span> : r.email ? <a href={`mailto:${r.email}`}>{r.email}</a> : null}</td>
                    {rest.map(([k]) => (
                      <td key={k} className={k === 'deals' || k === 'won' ? 'right num' : k === 'created' ? 'muted' : undefined}>{cell(r, k)}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="lt-foot"><span>Total records <strong>{total.toLocaleString('en-IN')}</strong></span><nav className="zl-pager" aria-label="Pages"><span>{range}</span>{page('Previous page', 'back', prev)}{page('Next page', 'next', next)}</nav></div>
        </>
      )}
    </div>
  );
}
