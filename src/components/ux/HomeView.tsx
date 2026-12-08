import Link from 'next/link';
import type { Home } from '../../lib/ux/service';
import { Card } from '../ui/Card';
import { LocalTime } from '../ui/LocalTime';
import { TaskDone } from './TaskDone';

const fmtDate = (d: string) => new Date(`${d.slice(0, 10)}T00:00:00Z`).toLocaleDateString('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'short' });
const fmtTime = (iso: string, tz: string) => new Date(iso).toLocaleTimeString('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit' });
const STAGE_COLORS = ['#4f46e5', '#6366f1', '#7c3aed', '#9333ea', '#0d9488', '#10b981', '#ec4899'];

export type HomeProps = { d: Home; businessName: string; me: string | undefined; manager: boolean; builder: boolean; leadsOn: boolean; tz: string; apptOn: boolean; billingOn: boolean; custom: { key: string; label: string }[]; stages: string[]; counts: Record<string, number> | null };

/** Executive Work Mode home dashboard — Deep Indigo & Electric Violet design system. */
export function HomeView({ d, businessName, me, manager, builder, leadsOn, tz, apptOn, billingOn, custom, stages, counts }: HomeProps) {
  const steps = builder ? [
    { done: d.leads_total > 0, label: 'Add your first lead', href: '/work/leads/new', show: leadsOn },
    { done: d.members > 1, label: 'Invite your team', href: '/team', show: true },
    { done: custom.length > 0, label: 'Track what is special about your business (modules and fields)', href: '/builder/home', show: true },
  ].filter(x => x.show) : [];
  const todo = steps.filter(x => !x.done);

  return (
    <div className="stack" style={{ gap: 20 }}>
      {/* Executive Header */}
      <div className="top" style={{ alignItems: 'center' }}>
        <div>
          <span className="eyebrow">{businessName}</span>
          <h1 style={{ margin: '4px 0 4px', fontSize: 28, letterSpacing: '-0.02em' }}>{me ? `Welcome back, ${me}` : 'Dashboard'}</h1>
          <p className="muted" style={{ margin: 0 }}>
            {d.open_tasks === 0 && d.my_leads === 0
              ? 'Your workspace is clear and ready.'
              : `${d.open_tasks} open follow-up${d.open_tasks === 1 ? '' : 's'}${d.overdue_tasks ? ` · ${d.overdue_tasks} overdue` : ''} · ${d.my_leads} lead${d.my_leads === 1 ? '' : 's'} assigned to you.`}
          </p>
        </div>
        <nav className="quick" aria-label="Quick actions" style={{ margin: 0 }}>
          {leadsOn && <Link className="btn primary" href="/work/leads/new">+ New Lead</Link>}
          <Link className="btn" href="/work/deals">Deals Pipeline</Link>
          {apptOn && <Link className="btn" href="/work/appointments/new">+ Appointment</Link>}
          {billingOn && <Link className="btn" href="/work/billing/new">+ Invoice</Link>}
        </nav>
      </div>

      {/* 4-Card Executive KPI Strip */}
      <div className="kpi-grid">
        <Link href="/work/leads" className="kpi-card">
          <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
            <span className="kpi-label">Total Leads</span>
            <span className="badge done">Active</span>
          </div>
          <div className="kpi-value">{d.leads_total}</div>
          <span className="muted" style={{ fontSize: 12 }}>{d.unassigned_leads} unassigned in queue</span>
        </Link>

        <Link href="/work/leads" className="kpi-card">
          <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
            <span className="kpi-label">My Assigned Leads</span>
            <span className="badge">Owned</span>
          </div>
          <div className="kpi-value">{d.my_leads}</div>
          <span className="muted" style={{ fontSize: 12 }}>View board & follow-ups</span>
        </Link>

        <Link href="/tasks" className="kpi-card">
          <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
            <span className="kpi-label">Open Follow-ups</span>
            <span className="badge">{d.open_tasks === 0 ? 'Clear' : 'Due'}</span>
          </div>
          <div className="kpi-value">{d.open_tasks}</div>
          <span className="muted" style={{ fontSize: 12 }}>Tasks scheduled across leads</span>
        </Link>

        <Link href="/tasks" className="kpi-card">
          <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
            <span className="kpi-label">Overdue Alerts</span>
            <span className={`badge ${d.overdue_tasks > 0 ? 'late' : 'done'}`}>{d.overdue_tasks > 0 ? 'Action needed' : 'On track'}</span>
          </div>
          <div className="kpi-value" style={{ color: d.overdue_tasks > 0 ? '#be185d' : '#059669' }}>{d.overdue_tasks}</div>
          <span className="muted" style={{ fontSize: 12 }}>{d.unread} unread notification{d.unread === 1 ? '' : 's'}</span>
        </Link>
      </div>

      {/* Visual Multi-Stage Active Sales Pipeline */}
      {manager && counts && stages.length > 0 && (
        <Card title="Active Sales Pipeline" description="Click any stage to filter leads in that stage.">
          <div style={{ display: 'grid', gridTemplateColumns: `repeat(${Math.min(stages.length, 6)}, minmax(120px, 1fr))`, gap: 10, overflowX: 'auto' }}>
            {stages.map((st, idx) => {
              const c = STAGE_COLORS[idx % STAGE_COLORS.length];
              return (
                <Link
                  key={st}
                  href={`/work/leads?stage=${encodeURIComponent(st)}`}
                  style={{ textDecoration: 'none', color: 'inherit', border: '1px solid #e9e5f8', borderRadius: 12, overflow: 'hidden', background: '#fff', display: 'flex', flexDirection: 'column' }}
                >
                  <div style={{ background: c, color: '#fff', padding: '7px 10px', fontSize: 12, fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {st}
                  </div>
                  <div style={{ padding: '12px 10px' }}>
                    <div style={{ fontSize: 22, fontWeight: 800, color: '#1e1b4b' }}>{counts[st] ?? 0}</div>
                    <div className="muted" style={{ fontSize: 11 }}>Leads in stage</div>
                  </div>
                </Link>
              );
            })}
          </div>
        </Card>
      )}

      {todo.length > 0 && (
        <Card title="Get started" description="Complete these quick steps to finish setting up your workspace.">
          <ol className="stack" style={{ gap: 8, margin: 0, paddingLeft: 20 }}>
            {steps.map(x => (
              <li key={x.label} style={x.done ? { textDecoration: 'line-through', opacity: 0.55 } : undefined}>
                {x.done ? x.label : <Link href={x.href} style={{ fontWeight: 600 }}>{x.label}</Link>}
              </li>
            ))}
          </ol>
        </Card>
      )}

      {/* Main 2-Column Workspace Grid */}
      <div className="grid">
        <Card title="My Follow-ups" description="Open tasks assigned to you, soonest first.">
          {d.tasks.length === 0 ? (
            <p className="muted">{leadsOn ? 'You are all caught up. New follow-ups from leads appear here.' : 'No tasks.'}</p>
          ) : (
            <ul className="plain stack" style={{ gap: 12 }}>
              {d.tasks.map(t => (
                <li key={t.id} style={{ paddingBottom: 10, borderBottom: '1px solid #f1effa' }}>
                  <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
                    <span>
                      <Link href={`/work/leads/${t.lead_id}`}><strong>{t.title}</strong></Link>
                      {t.lead ? <span className="muted"> · {t.lead}</span> : null}
                    </span>
                    <span className={`badge ${t.overdue ? 'late' : ''}`}>{t.overdue ? 'Overdue ' : 'Due '}{fmtDate(t.due)}</span>
                  </div>
                  <TaskDone taskId={t.id} title={t.title} />
                </li>
              ))}
            </ul>
          )}
          {d.open_tasks > d.tasks.length && <p className="muted" style={{ marginBottom: 0 }}><Link href="/tasks">See all {d.open_tasks}</Link></p>}
        </Card>

        {leadsOn && (
          <Card title="My Leads" description="Leads assigned to you, most recently updated first.">
            {d.leads.length === 0 ? (
              <p className="muted">
                No leads are assigned to you yet.
                {d.unassigned_leads > 0 ? <> There {d.unassigned_leads === 1 ? 'is' : 'are'} {d.unassigned_leads} unassigned lead{d.unassigned_leads === 1 ? '' : 's'}: <Link href="/work/leads?assignee=unassigned">take a look</Link>.</> : null}
              </p>
            ) : (
              <ul className="plain stack" style={{ gap: 10 }}>
                {d.leads.map(l => (
                  <li key={l.id} className="row" style={{ justifyContent: 'space-between', alignItems: 'center', paddingBottom: 8, borderBottom: '1px solid #f1effa' }}>
                    <Link href={`/work/leads/${l.id}`}><strong>{l.name}</strong></Link>
                    <span className="badge">{l.stage}</span>
                  </li>
                ))}
              </ul>
            )}
            <p style={{ marginBottom: 0, marginTop: 12 }}><Link href="/work/leads">All leads</Link> · <Link href="/work/leads/board">Kanban Board</Link></p>
          </Card>
        )}

        {d.appointments_enabled && apptOn && (
          <Card title="Today's Appointments" description={manager ? 'Everyone’s appointments today.' : 'Your appointments today.'}>
            {d.appointments.length === 0 ? (
              <p className="muted">No appointments today.</p>
            ) : (
              <ul className="plain stack" style={{ gap: 8 }}>
                {d.appointments.map(a => (
                  <li key={a.id} className="row" style={{ justifyContent: 'space-between' }}>
                    <Link href={`/work/appointments/${a.id}`}><strong>{fmtTime(a.starts_at, tz)}</strong> {a.type}{a.contact ? ` · ${a.contact}` : ''}</Link>
                    <span className="badge done">{a.status}</span>
                  </li>
                ))}
              </ul>
            )}
            <p style={{ marginBottom: 0 }}><Link href="/work/appointments">Open calendar</Link></p>
          </Card>
        )}

        <Card title={`Real-Time Alerts${d.unread ? ` (${d.unread} new)` : ''}`} description="In-app assignments, overdue follow-ups, and automation triggers.">
          {d.notifications.length === 0 ? (
            <p className="muted">Nothing new right now.</p>
          ) : (
            <ul className="plain stack" style={{ gap: 10 }}>
              {d.notifications.map(n => (
                <li key={n.id} style={{ paddingBottom: 8, borderBottom: '1px solid #f1effa' }}>
                  {n.link ? <Link href={n.link}><strong>{n.title}</strong></Link> : <strong>{n.title}</strong>}
                  {n.body && <span className="muted"> · {n.body}</span>}
                  <div className="muted" style={{ fontSize: 11, marginTop: 2 }}><LocalTime iso={n.created_at} /></div>
                </li>
              ))}
            </ul>
          )}
          <p style={{ marginBottom: 0, marginTop: 12 }}><Link href="/notifications">Open notification center</Link></p>
        </Card>
      </div>
    </div>
  );
}
