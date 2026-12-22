import Link from 'next/link';
import type { ReactNode } from 'react';
import type { Home } from '../../lib/ux/service';
import { Card } from '../ui/Card';
import { Icon } from '../ui/Icon';
import { LocalTime } from '../ui/LocalTime';
import { PageHeader } from '../ui/PageHeader';
import { TaskDone } from './TaskDone';

const fmtDate = (d: string) => new Date(`${d.slice(0, 10)}T00:00:00Z`).toLocaleDateString('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'short' });
const fmtTime = (iso: string, tz: string) => new Date(iso).toLocaleTimeString('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit' });
const n = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;

export type HomeProps = { businessName?: string; d: Home; me: string | undefined; manager: boolean; builder: boolean; leadsOn: boolean; tz: string; apptOn: boolean; custom: { key: string; label: string }[]; stages: string[]; counts: Record<string, number> | null };

const Figure = ({ href, label, value, note, late }: { href: string; label: string; value: number; note: string; late?: boolean }) => <Link href={href}><span className="fl">{label}</span><span className={`fv${late ? ' danger-text' : ''}`}>{value}</span><span className="fs">{note}</span></Link>;
const All = ({ href, children }: { href: string; children: ReactNode }) => <Link href={href}>{children}</Link>;

/** Home: what needs doing today on the left, what is happening on the right. */
export function HomeView({ businessName, d, me, manager, builder, leadsOn, tz, apptOn, custom, stages, counts }: HomeProps) {
  const steps = builder ? [
    { done: d.leads_total > 0, label: 'Add your first lead', href: '/work/leads/new', show: leadsOn },
    { done: d.members > 1, label: 'Invite your team', href: '/team', show: true },
    { done: custom.length > 0, label: 'Set up the records your business tracks', href: '/builder/home', show: true },
  ].filter(x => x.show) : [];
  const todo = steps.filter(x => !x.done);
  const most = Math.max(1, ...stages.map(st => counts?.[st] ?? 0));

  return <div className="stack">
    <PageHeader title={businessName || "Home"} description={me ? `Signed in as ${me}` : undefined} actions={<nav className="row" aria-label="Quick actions">
      {builder && <Link className="btn" href="/builder/connections">Connections</Link>}
      {apptOn && <Link className="btn" href="/work/appointments/new">Book appointment</Link>}
      {leadsOn && <Link className="btn primary" href="/work/leads/new">New lead</Link>}
    </nav>} />

    {custom.length > 0 && <nav aria-label="Business records" className="row">
      {custom.map(m => <Link className="btn" key={m.key} href={`/work/${m.key}`}>{m.label}</Link>)}
    </nav>}
    <div className="figures">
      <Figure href="/tasks?view=overdue" label="Overdue follow-ups" value={d.overdue_tasks} note={d.overdue_tasks > 0 ? 'Past their due date' : 'Nothing overdue'} late={d.overdue_tasks > 0} />
      <Figure href="/tasks" label="Open follow-ups" value={d.open_tasks} note="Assigned to you" />
      {leadsOn && <Figure href="/work/leads?assignee=me" label="My leads" value={d.my_leads} note={`Out of ${d.leads_total}`} />}
      {leadsOn && <Figure href="/work/leads?assignee=unassigned" label="Unassigned leads" value={d.unassigned_leads} note={d.unassigned_leads > 0 ? 'Waiting for an owner' : 'Every lead has an owner'} />}
    </div>

    {todo.length > 0 && <Card title="Finish setting up"><ul className="list">{todo.map(x => <li key={x.label} className="row between"><Link href={x.href}>{x.label}</Link><Icon name="next" size={16} /></li>)}</ul></Card>}

    <div className="home">
      <div className="stack">
        <Card title="Follow-ups" action={<All href="/tasks">{d.open_tasks > d.tasks.length ? `View all ${d.open_tasks}` : 'View all'}</All>}>
          {d.tasks.length === 0 ? <p className="muted">No open follow-ups. Add one from any lead.</p>
            : <ul className="list">{d.tasks.map(t => <li key={t.id} className="task">
              <div className="task-main"><Link href={`/work/leads/${t.lead_id}`}><strong>{t.title}</strong></Link><span className="muted">{t.lead ? `${t.lead}, ` : ''}<span className={t.overdue ? 'due late' : undefined}>{t.overdue ? 'Overdue' : 'due'} {fmtDate(t.due)}</span></span></div>
              <TaskDone taskId={t.id} title={t.title} /></li>)}</ul>}
        </Card>
        {leadsOn && <Card title="My recent leads" action={<All href="/work/leads?assignee=me">View all</All>}>
          {d.leads.length === 0 ? <p className="muted">No leads are assigned to you.{d.unassigned_leads > 0 && <> <Link href="/work/leads?assignee=unassigned">See {n(d.unassigned_leads, 'unassigned lead')}</Link></>}</p>
            : <ul className="list">{d.leads.map(l => <li key={l.id} className="row between"><Link href={`/work/leads/${l.id}`}><strong>{l.name}</strong></Link><span className="badge">{l.stage}</span></li>)}</ul>}
        </Card>}
      </div>
      <div className="stack">
        {d.appointments_enabled && apptOn && <Card title="Appointments today" action={<All href="/work/appointments">Open calendar</All>}>
          {d.appointments.length === 0 ? <p className="muted">No appointments today.</p>
            : <ul className="list">{d.appointments.map(a => <li key={a.id} className="row between"><Link href={`/work/appointments/${a.id}`}><strong className="num">{fmtTime(a.starts_at, tz)}</strong> {a.type}{a.contact ? ` with ${a.contact}` : ''}</Link><span className="badge">{a.status}</span></li>)}</ul>}
        </Card>}
        {manager && counts && stages.length > 0 && <Card title="Leads by stage" action={<All href="/work/leads/board">Open board</All>}>
          <div className="stages">{stages.map(st => { const c = counts[st] ?? 0; return <Link key={st} href={`/work/leads?stage=${encodeURIComponent(st)}`}><span>{st}</span><span className="track"><span className="bar" style={{ width: `${(c / most) * 100}%` }} /></span><span className="n">{c}</span></Link>; })}</div>
        </Card>}
        <Card title={d.unread ? `Notifications (${d.unread} new)` : 'Notifications'} description="In-app only" action={<All href="/notifications">View all</All>}>
          {d.notifications.length === 0 ? <p className="muted">No new notifications.</p>
            : <ul className="list">{d.notifications.map(x => <li key={x.id}>{x.link ? <Link href={x.link}><strong>{x.title}</strong></Link> : <strong>{x.title}</strong>}<div className="muted small">{x.body && `${x.body}, `}<LocalTime iso={x.created_at} /></div></li>)}</ul>}
        </Card>
      </div>
    </div>
  </div>;
}
