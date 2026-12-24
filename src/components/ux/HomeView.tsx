import Link from 'next/link';
import type { ReactNode } from 'react';
import type { Home } from '../../lib/ux/service';
import type { HomeWork, WorkList } from '../../lib/ux/work';
import { totalByCurrency } from '../../lib/crm/money';
import { day } from '../../lib/crm/money';
import { Avatar } from '../ui/Avatar';
import { Card } from '../ui/Card';
import { Icon, Tile, type IconName, type Tone } from '../ui/Icon';
import { LocalTime } from '../ui/LocalTime';
import { PageHeader } from '../ui/PageHeader';
import { AskBar } from './AskBar';
import { Greeting } from './Greeting';
import { TaskDone } from './TaskDone';

const fmtTime = (iso: string, tz: string) => new Date(iso).toLocaleTimeString('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit' });

export type HomeProps = { ask?: boolean; sources?: { key: string; label: string; n: number }[] | null; d: Home; work: HomeWork; everyone: boolean; userId: string; names: Record<string, string>; me: string | undefined; manager: boolean; builder: boolean; leadsOn: boolean; tz: string; apptOn: boolean; custom: { key: string; label: string }[]; stages: string[]; counts: Record<string, number> | null };

const Num = ({ href, icon, tone, label, value, note, alert }: { href: string; icon: IconName; tone: Tone; label: string; value: ReactNode; note: ReactNode; alert?: boolean }) => <Link className="num-tile" href={href}><Tile icon={icon} tone={tone} /><span className="nt-l">{label}</span><strong className={alert ? 'danger-text' : undefined}>{value}</strong><small>{note}</small></Link>;
const All = ({ href, children }: { href: string; children: ReactNode }) => <Link href={href}>{children}</Link>;

/** One table for "today" and "late": who and what, and the button to press. */
function WorkTable({ title, note, list, empty, href, late, everyone, manager, userId, names }: { title: string; note: string; list: WorkList | null; empty: string; href: string; late?: boolean } & Pick<HomeProps, 'everyone' | 'manager' | 'userId' | 'names'>) {
  return <Card title={list ? `${title} (${list.total})` : title} description={note} action={list && list.total > list.rows.length ? <All href={href}>See all {list.total}</All> : undefined}>
    {!list ? <p className="err" role="alert">This list could not be loaded. Refresh the page to try again.</p>
      : list.rows.length === 0 ? <p className="muted">{empty}</p>
      : <div className="table-wrap" role="region" aria-label={title} tabIndex={0}><table className="lt-table work-table"><thead><tr><th scope="col">Person</th><th scope="col">Stage</th>{late && <th scope="col">Late by</th>}<th scope="col">Contact</th><th scope="col">Finished?</th></tr></thead>
        <tbody>{list.rows.map(t => <tr key={t.id}>
          <td><span className="who"><Avatar name={t.person} /><span><Link href={`/work/leads/${t.leadId}`}>{t.person}</Link><small className="wt-what" title={t.title}>{t.title}{everyone && `, ${t.ownerId === userId ? 'you' : names[t.ownerId] ?? 'a colleague'}`}</small></span></span></td>
          <td>{t.stage ? <span className="badge">{t.stage}</span> : <span className="muted">None</span>}</td>
          {late && <td><span className="due-chip late">{t.daysLate} {t.daysLate === 1 ? 'day' : 'days'}</span></td>}
          <td>{t.phone ? <span className="lt-act"><a className="btn sm" href={`tel:${t.phone}`} aria-label={`Call ${t.person}`}><Icon name="phone" size={16} />Call</a><a className="ic" href={`https://wa.me/${t.phone.replace(/\D/g, '')}`} target="_blank" rel="noopener noreferrer" aria-label={`WhatsApp ${t.person}`} title="WhatsApp"><Icon name="message" size={18} /></a></span> : <span className="muted">No phone</span>}</td>
          <td>{manager || t.ownerId === userId ? <TaskDone taskId={t.id} title={t.title} compact /> : <span className="muted">Open</span>}</td>
        </tr>)}</tbody></table></div>}
  </Card>;
}

/** Home: four numbers, then the people to contact today, then what is late. Everything else comes after. */
export function HomeView({ ask, sources, d, work, everyone, userId, names, me, manager, builder, leadsOn, tz, apptOn, custom, stages, counts }: HomeProps) {
  const steps = builder ? [
    { done: d.leads_total > 0, label: 'Add your first lead', href: '/work/leads/new', icon: 'lead' as const, tone: 'sky' as const, show: leadsOn },
    { done: d.members > 1, label: 'Invite your team', href: '/team', icon: 'team' as const, tone: 'cyan' as const, show: true },
    { done: custom.length > 0, label: 'Choose what you want to keep track of', href: '/builder/home', icon: 'table' as const, tone: 'steel' as const, show: true },
  ].filter(x => x.show) : [], finished = steps.filter(x => x.done).length;
  const top = Math.max(1, ...(sources ?? []).map(x => x.n)), first = me ? me.split('@')[0]!.split(' ')[0]! : '';
  const visits = d.appointments_enabled && apptOn ? d.appointments.length : 0;
  const line = [day(d.today), work.today && `${work.today.total} to do today`, visits > 0 && `${visits} ${visits === 1 ? 'appointment' : 'appointments'}`].filter(Boolean).join(', ');
  const most = Math.max(1, ...stages.map(st => counts?.[st] ?? 0)), scope = everyone ? 'all' : 'mine', shared = { everyone, manager, userId, names };
  const won = work.won, sum = (rows: { amount: number; currency: string }[]) => totalByCurrency(rows, r => r.amount);
  const count = (l: WorkList | null) => l ? l.total.toLocaleString('en-IN') : 'Not available';

  return <div className="stack" style={{ gap: 18 }}>
    <PageHeader description={line} title={<Greeting name={first} />} actions={<>
      {manager && <nav className="seg" aria-label="Whose work to show"><Link href="/work" aria-current={everyone ? 'page' : undefined}>Everyone</Link><Link href="/work?who=me" aria-current={everyone ? undefined : 'page'}>Only me</Link></nav>}
      <nav className="row quick" aria-label="Quick actions">
        {apptOn && <Link className="btn" href="/work/appointments/new"><Icon name="calendar" />Book appointment</Link>}
        {leadsOn && <Link className="btn" href="/work/leads/queue"><Icon name="phone" />Start calling</Link>}
        {leadsOn && <Link className="btn primary" href="/work/leads/new"><Icon name="plus" />New lead</Link>}
      </nav></>} />
    {ask && <AskBar />}

    {custom.length > 0 && <nav aria-label="Business records" className="row">
      {custom.map(m => <Link className="btn" key={m.key} href={`/work/${m.key}`}>{m.label}</Link>)}
    </nav>}
    <div className="num-tiles">
      <Num href={`/tasks?view=overdue&scope=${scope}`} icon="clock" tone="bad" label="Late to-dos" value={count(work.late)} note={work.late?.total === 0 ? 'Nothing is late' : 'Do these first'} alert={!!work.late?.total} />
      <Num href={`/tasks?view=today&scope=${scope}`} icon="check" tone="blue" label="To do today" value={count(work.today)} note={work.today?.total === 0 ? 'Nothing left for today' : 'Due today'} />
      <Num href="/work/calls" icon="phone" tone="cyan" label="Calls made today" value={work.callsMade ?? 'Not available'} note={everyone ? 'By the whole team' : 'By you'} />
      <Num href="/work/deals" icon="deal" tone="good" label="Won this month" value={won ? sum(won.now) : 'Not available'} note={won ? won.before.length ? `Last month: ${sum(won.before)}` : 'Nothing last month' : 'Refresh to try again'} />
    </div>

    <div className="home">
      <div className="stack">
        <WorkTable title="Contact today" note="People with a to-do for today" list={work.today} empty="Nobody to contact today. Add a to-do from any lead." href={`/tasks?view=today&scope=${scope}`} {...shared} />
        <WorkTable title="Late" note="Overdue to-dos, the oldest first" list={work.late} empty="Nothing is late. Well done." href={`/tasks?view=overdue&scope=${scope}`} late {...shared} />
        {manager && counts && stages.length > 0 && <Card title="Where your leads are" action={<All href="/work/leads/board">Open board</All>}>
          <div className="stages">{stages.map(st => { const c = counts[st] ?? 0; return <Link key={st} href={`/work/leads?stage=${encodeURIComponent(st)}`}><span>{st}</span><span className="track"><span className="bar" style={{ width: `${(c / most) * 100}%` }} /></span><span className="n">{c}</span></Link>; })}</div>
        </Card>}
        {leadsOn && d.leads.length > 0 && <Card title="Your newest leads" action={<All href="/work/leads?assignee=me">See all</All>}>
          <ul className="list">{d.leads.map(l => <li key={l.id} className="row between"><Link href={`/work/leads/${l.id}`}><strong>{l.name}</strong></Link><span className="badge">{l.stage}</span></li>)}</ul>
        </Card>}
      </div>
      <div className="stack">
        {finished < steps.length && <Card title="Finish setting up" action={<span className="muted small">{finished} of {steps.length} done</span>}>
          <div className="track-line" aria-hidden="true"><i style={{ width: `${(finished / steps.length) * 100}%` }} /></div>
          <ul className="setup-list">{steps.map(x => <li key={x.label} className={x.done ? 'done' : undefined}><span className="tickbox">{x.done && <Icon name="tick" size={13} />}</span>{x.done ? <span>{x.label}<span className="sr-only"> (done)</span></span> : <Link href={x.href}>{x.label}<b>Set up</b></Link>}</li>)}</ul></Card>}
        {leadsOn && manager && d.unassigned_leads > 0 && <Card title="Leads with nobody"><div className="glance"><Link href="/work/leads?assignee=unassigned"><Tile icon="team" tone="steel" /><span>Give these to someone</span><b>{d.unassigned_leads}</b></Link></div></Card>}
        {manager && sources && sources.length > 0 && <Card title="Where leads come from"><div className="sources">{sources.slice(0, 5).map(x => <Link key={x.key} href={`/work/leads?source=${x.key}`}><span>{x.label}</span><b>{x.n.toLocaleString('en-IN')}</b><i style={{ width: `${(x.n / top) * 100}%` }} /></Link>)}</div></Card>}
        {d.appointments_enabled && apptOn && <Card title="Today's appointments" action={<All href="/work/appointments">Calendar</All>}>
          {d.appointments.length === 0 ? <p className="muted">None today.</p>
            : <ul className="list">{d.appointments.map(a => <li key={a.id} className="row between"><Link href={`/work/appointments/${a.id}`}><strong className="num">{fmtTime(a.starts_at, tz)}</strong> {a.type}{a.contact ? ` with ${a.contact}` : ''}</Link><span className="badge">{a.status}</span></li>)}</ul>}
        </Card>}
        <Card title={d.unread ? `What's new (${d.unread})` : "What's new"} description="In-app only" action={<All href="/notifications">See all</All>}>
          {d.notifications.length === 0 ? <p className="muted">Nothing new.</p>
            : <ul className="list">{d.notifications.map(x => <li key={x.id}>{x.link ? <Link href={x.link}><strong>{x.title}</strong></Link> : <strong>{x.title}</strong>}<div className="muted small">{x.body && `${x.body}, `}<LocalTime iso={x.created_at} /></div></li>)}</ul>}
        </Card>
      </div>
    </div>
  </div>;
}
