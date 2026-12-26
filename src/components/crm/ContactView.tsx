import type { ReactNode } from 'react';
import Link from 'next/link';
import { Card } from '../ui/Card';
import { Icon } from '../ui/Icon';
import { LocalTime } from '../ui/LocalTime';
import { TaskDone } from '../ux/TaskDone';
import { LeadView } from './LeadView';

const fmtDate = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' });
type Props = {
  id: string; name: string; sub: ReactNode; tags: string[]; prevId?: string | null; nextId?: string | null; phone: string | null; email: string | null; history: boolean; today: string;
  facts: { label: string; value: ReactNode; wide?: boolean }[]; timeline: { at: string; text: string }[];
  tasks: { id: string; title: string; due: string }[]; done: { id: string; title: string; outcome: string | null; at: string }[];
  deals: { id: string; title: string; stage: string; amount: string }[]; leads: { id: string; name: string; stage: string; at: string }[]; calls: { id: string; text: string; notes: string | null; at: string }[];
  edit: ReactNode; tagForm: ReactNode; addTask: ReactNode;
};

/** One contact, laid out like the lead page: buttons on the name's line, a slim related list on the left, details first, then everything linked to the person. */
export function ContactView({ id, name, sub, tags, prevId, nextId, phone, email, history, today, facts, timeline, tasks, done, deals, leads, calls, edit, tagForm, addTask }: Props) {
  const section = (key: string, title: string, n: number, body: ReactNode) => <section id={key} className="card"><h2 className="row">{title} <span className={`badge${key === 'open-activities' && n ? ' accent' : ''}`}>{n}</span></h2>{body}</section>;
  const link = (key: string, title: string, n: number) => <li><a href={`#${key}`}><span>{title}</span><span className={`badge${key === 'open-activities' && n ? ' accent' : ''}`}>{n}</span></a></li>;
  const closed = [...done.map(t => ({ id: `t-${t.id}`, icon: 'tick' as const, kind: 'task', title: t.title, note: t.outcome && `Outcome: ${t.outcome}`, at: t.at })), ...calls.map(c => ({ id: `c-${c.id}`, icon: 'phone' as const, kind: 'call', title: c.text, note: c.notes, at: c.at }))].sort((a, b) => b.at.localeCompare(a.at));
  return <LeadView module="contacts" id={id} name={name} sub={sub} tags={tags} prevId={prevId} nextId={nextId} actions={<>
    {phone && <a className="btn primary" href={`tel:${phone}`}><Icon name="phone" size={17} />Call</a>}
    {phone && <a className="btn" href={`https://wa.me/${phone.replace(/\D/g, '')}`} target="_blank" rel="noopener noreferrer"><Icon name="message" size={17} />WhatsApp</a>}
    {email && <a className="btn" href={`mailto:${email}`}><Icon name="mail" size={17} />Email</a>}
    {edit}</>}>
    <div className="ll-bar"><nav className="views" aria-label="Contact pages">
      <Link href={`/work/contacts/${id}`} aria-current={history ? undefined : 'page'}>Overview</Link>
      <Link href={`/work/contacts/${id}?tab=timeline`} aria-current={history ? 'page' : undefined}>Timeline</Link></nav></div>
    {history ? <Card title="Timeline">{timeline.length === 0 ? <p className="muted">Nothing has happened yet.</p> : <ol className="timeline">{timeline.map((x, i) => <li key={i}><p>{x.text}</p><small className="muted"><LocalTime iso={x.at} /></small></li>)}</ol>}</Card>
      : <div className="ld-body ld-slim">
        <div className="stack"><nav className="card ld-related" aria-label="Related list"><h2>Related list</h2><ul className="plain">
          {link('open-activities', 'Open activities', tasks.length)}{link('deals', 'Deals', deals.length)}{link('leads', 'Leads', leads.length)}{link('closed-activities', 'Closed activities', closed.length)}</ul></nav></div>
        <div className="stack">
          <div id="details" className="ld-about"><Card title="Details">
            <dl className="ld-facts">{facts.map(f => <div key={f.label} className={f.wide ? 'wide' : undefined}><dt>{f.label}</dt><dd>{f.value}</dd></div>)}</dl>
            <details className="ld-more"><summary>{tags.length ? 'Change tags' : 'Add tags'}</summary>{tagForm}</details></Card></div>
          {section('open-activities', 'Open activities', tasks.length, <>
            {tasks.length === 0 ? <p className="muted">Nothing planned.</p> : <ul className="ld-tasks">{tasks.map(t => <li key={t.id}><span className={`due-chip ${t.due < today ? 'late' : t.due === today ? 'today' : 'later'}`}>{t.due < today ? `Late, ${fmtDate(t.due)}` : t.due === today ? 'Today' : fmtDate(t.due)}</span><span className="grow"><Link href={`/tasks/${t.id}`}>{t.title}</Link></span><TaskDone taskId={t.id} title={t.title} compact /></li>)}</ul>}
            <details className="ld-more"><summary>Add task</summary>{addTask}</details></>)}
          {section('deals', 'Deals', deals.length, deals.length === 0 ? <p className="muted">No deals with this person yet.</p> : <ul className="linked">{deals.map(d => <li key={d.id}><Link href={`/work/deals/${d.id}`}>{d.title}</Link><span className="badge">{d.stage}</span><strong className="num">{d.amount}</strong></li>)}</ul>)}
          {section('leads', 'Leads', leads.length, leads.length === 0 ? <p className="muted">No leads for this person.</p> : <ul className="linked">{leads.map(l => <li key={l.id}><Link href={`/work/leads/${l.id}`}>{l.name}</Link><span className="badge">{l.stage}</span><span className="muted"><LocalTime iso={l.at} /></span></li>)}</ul>)}
          {section('closed-activities', 'Closed activities', closed.length, closed.length === 0 ? <p className="muted">No finished tasks or calls yet.</p> : <ul className="ld-closed">{closed.slice(0, 10).map(x => <li key={x.id}><span className={`closed-ic ${x.kind}`}><Icon name={x.icon} size={14} /></span><div className="grow"><strong>{x.title}</strong>{x.note && <p className="muted small">{x.note}</p>}<small className="muted"><LocalTime iso={x.at} /></small></div></li>)}</ul>)}
          {closed.length > 10 && <Link href={`/work/contacts/${id}?tab=timeline`}>See all on the timeline</Link>}
        </div></div>}
  </LeadView>;
}
