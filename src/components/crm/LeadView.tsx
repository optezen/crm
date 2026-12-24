import Link from 'next/link';
import type { ReactNode } from 'react';
import { Avatar } from '../ui/Avatar';
import { Card } from '../ui/Card';
import { Icon, type IconName } from '../ui/Icon';
import { LocalTime } from '../ui/LocalTime';

export type LeadEvent = { id: string; kind: string; text: string; who: string; at: string };
const ICONS: Record<string, IconName> = { created: 'plus', updated: 'pencil', stage_changed: 'next', assigned: 'team', task_created: 'check', task_completed: 'tick', note: 'message' };

/** What has happened, newest first, with a small picture for each kind of event. */
export function LeadTimeline({ items }: { items: LeadEvent[] }) {
  return items.length === 0 ? <p className="muted">Nothing yet.</p> : <ol className="feed">{items.map(e => <li key={e.id} className={`k-${e.kind}`}><span className="feed-ic"><Icon name={ICONS[e.kind] ?? 'message'} size={15} /></span><div><p>{e.text}</p><small className="muted">{e.who}, <LocalTime iso={e.at} /></small></div></li>)}</ol>;
}

/** One lead on one screen: who and which stage on top, what we know on the left, what to do and what happened on the right. The page fills in the parts. */
export function LeadView({ id, name, sub, tags, prevId, nextId, history, actions, stage, related, about, aside, body, children }: { id: string; name: string; sub: ReactNode; tags?: string[]; prevId?: string | null; nextId?: string | null; history: boolean; actions: ReactNode; stage: ReactNode; related?: ReactNode; about?: ReactNode; aside?: ReactNode; body?: ReactNode; children?: ReactNode }) {
  return <div className="stack ld">
    <div className="row between ld-nav"><Link className="crumb" href="/work/leads"><Icon name="back" size={16} />Leads</Link><span className="row">
      {prevId && <Link className="btn quiet icon-only sm" href={`/work/leads/${prevId}`} aria-label="Previous lead" title="Previous lead"><Icon name="back" size={16} /></Link>}
      {nextId && <Link className="btn quiet icon-only sm" href={`/work/leads/${nextId}`} aria-label="Next lead" title="Next lead"><Icon name="next" size={16} /></Link>}</span></div>
    <header className="ld-top"><Avatar name={name} size="lg" />
      <div className="grow"><div className="row"><h1>{name}</h1>{tags && tags.length > 0 && <span className="tags">{tags.map(t => <span key={t} className="tag-chip">{t}</span>)}</span>}</div><p className="muted">{sub}</p></div>
      <div className="row ld-do">{actions}</div></header>
    {stage}
    <nav className="views" aria-label="Lead pages">
      <Link href={`/work/leads/${id}`} aria-current={history ? undefined : 'page'}>Overview</Link>
      <Link href={`/work/leads/${id}?tab=history`} aria-current={history ? 'page' : undefined}>Timeline</Link></nav>
    {body ?? <div className="ld-body"><div className="stack">{related}{about && <Card title="About">{about}</Card>}{aside}</div><div className="stack">{children}</div></div>}
  </div>;
}
