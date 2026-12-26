import Link from 'next/link';
import type { ReactNode } from 'react';
import { Avatar } from '../ui/Avatar';
import { Icon, type IconName } from '../ui/Icon';
import { LocalTime } from '../ui/LocalTime';
import { RecordPager } from './RecordPager';

export type LeadLink = { key: string; label: string; count: number; strong?: boolean };
/** What is linked to this lead. On the Timeline tab the links go back to the Overview, where the sections are. */
export function LeadRelated({ links, base = '' }: { links: LeadLink[]; base?: string }) {
  return <nav className="card ld-related" aria-label="Related list"><h2>Related list</h2><ul className="plain">{links.map(l => <li key={l.key}><Link href={`${base}#${l.key}`}><span>{l.label}</span><span className={`badge${l.strong && l.count ? ' accent' : ''}`}>{l.count}</span></Link></li>)}</ul></nav>;
}

export type LeadEvent = { id: string; kind: string; text: string; who: string; at: string };
const ICONS: Record<string, IconName> = { created: 'plus', updated: 'pencil', stage_changed: 'next', assigned: 'team', task_created: 'check', task_completed: 'tick', note: 'message' };

/** What has happened, newest first, with a small picture for each kind of event. */
export function LeadTimeline({ items }: { items: LeadEvent[] }) {
  return items.length === 0 ? <p className="muted">Nothing yet.</p> : <ol className="feed">{items.map(e => <li key={e.id} className={`k-${e.kind}`}><span className="feed-ic"><Icon name={ICONS[e.kind] ?? 'message'} size={15} /></span><div><p>{e.text}</p><small className="muted">{e.who}, <LocalTime iso={e.at} /></small></div></li>)}</ol>;
}

/** The two pages of a lead. On Overview the layout shell shows them, next to its Customize layout button. */
export function LeadTabs({ id, history }: { id: string; history: boolean }) {
  return <nav className="views" aria-label="Lead pages">
    <Link href={`/work/leads/${id}`} aria-current={history ? undefined : 'page'}>Overview</Link>
    <Link href={`/work/leads/${id}?tab=history`} aria-current={history ? 'page' : undefined}>Timeline</Link></nav>;
}

/** Notes, newest first, under the box for a new one. */
export function LeadNotes({ items, more }: { items: LeadEvent[]; more?: ReactNode }) {
  return items.length === 0 ? null : <><ul className="ld-notes">{items.map(n => <li key={n.id}><p>{n.text}</p><small className="muted">{n.who}, <LocalTime iso={n.at} /></small></li>)}</ul>{more}</>;
}

/** One lead (or contact) on one screen, laid out like Zoho CRM: who it is and every button on one line, a lead's stage below, then the page itself. */
export function LeadView({ module = 'leads', id, name, sub, tags, prevId, nextId, actions, stage, children }: { module?: 'leads' | 'contacts'; id: string; name: string; sub: ReactNode; tags?: string[]; prevId?: string | null; nextId?: string | null; actions: ReactNode; stage?: ReactNode; children: ReactNode }) {
  return <div className="stack ld">
    <header className="ld-top"><RecordPager module={module} id={id} prevId={prevId} nextId={nextId}>
      <Avatar name={name} size="lg" />
      <div className="ld-who"><div className="row"><h1>{name}</h1>{tags && tags.length > 0 && <span className="tags">{tags.map(t => <span key={t} className="tag-chip">{t}</span>)}</span>}</div><p className="muted">{sub}</p></div>
      <div className="ld-do">{actions}</div></RecordPager></header>
    {stage}
    {children}
  </div>;
}
