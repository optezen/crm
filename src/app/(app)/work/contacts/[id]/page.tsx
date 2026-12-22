import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getCrmContext } from '../../../../../lib/crm/context';
import { listMembers } from '../../../../../lib/crm/service';
import { ActionForm } from '../../../../../components/ui/ActionForm';
import { Icon } from '../../../../../components/ui/Icon';
import { TaskDone } from '../../../../../components/ux/TaskDone';
import { setContactTagsAction, updateContactAction } from '../actions';
import { createTaskV2Action } from '../../../tasks/actions';

const fmt = (iso: string) => new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: '2-digit', hour: '2-digit', minute: '2-digit' });
const fmtDate = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'short' });
const initials = (n: string) => n.trim().split(/\s+/).slice(0, 2).map(w => w[0]?.toUpperCase() ?? '').join('') || '?';

export default async function ContactDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ tab?: string }>;
}) {
  const ctx = await getCrmContext();
  if (!ctx) return null;
  const { id } = await params;
  const { tab } = await searchParams;
  const activeTab = tab === 'timeline' ? 'timeline' : 'overview';

  const [{ data: contact }, membersRes, accountsRes, leadsRes, dealsRes, tasksRes, callsRes] = await Promise.all([
    ctx.db.from('crm_contact_list').select('*').eq('organization_id', ctx.organizationId).eq('id', id).maybeSingle(),
    listMembers(ctx),
    ctx.db.from('accounts').select('id, name').eq('organization_id', ctx.organizationId).order('name').limit(200),
    ctx.db.from('crm_lead_list').select('id, full_name, stage, source, created_at').eq('organization_id', ctx.organizationId).eq('contact_id', id).order('created_at', { ascending: false }).limit(20),
    ctx.db.from('deals').select('id, title, stage, amount, currency, status, expected_close_date, created_at').eq('organization_id', ctx.organizationId).eq('contact_id', id).order('created_at', { ascending: false }).limit(20),
    ctx.db.from('tasks').select('id, title, due_date, status, task_status, priority, outcome, lead_id, completed_at, created_at').eq('organization_id', ctx.organizationId).eq('contact_id', id).order('due_date', { ascending: true }).limit(50),
    ctx.db.from('calls').select('id, direction, outcome, duration_sec, notes, created_at').eq('organization_id', ctx.organizationId).eq('contact_id', id).order('created_at', { ascending: false }).limit(30),
  ]);

  if (!contact) notFound();

  const members = membersRes.ok ? membersRes.value : [];
  const ownerMap = new Map(members.map(m => [m.userId, m.email.split('@')[0]]));
  const accounts = (accountsRes.data ?? []) as { id: string; name: string }[];
  const leads = (leadsRes.data ?? []) as { id: string; full_name: string; stage: string; source: string | null; created_at: string }[];
  const deals = (dealsRes.data ?? []) as { id: string; title: string; stage: string; amount: number; currency: string; status: string; expected_close_date: string | null; created_at: string }[];
  const tasks = (tasksRes.data ?? []) as { id: string; title: string; due_date: string; status: string; task_status: string; priority: string; outcome: string | null; completed_at: string | null; created_at: string }[];
  const calls = (callsRes.data ?? []) as { id: string; direction: string; outcome: string | null; duration_sec: number | null; notes: string | null; created_at: string }[];

  const openTasks = tasks.filter(t => t.status === 'open');
  const closedTasks = tasks.filter(t => t.status === 'done');
  const tags: string[] = Array.isArray(contact.tags) ? contact.tags : [];
  const ownerLabel = contact.owner_id ? (ownerMap.get(contact.owner_id) ?? 'Member') : 'Unassigned';
  const today = new Date().toISOString().slice(0, 10);

  const timeline = [
    ...deals.map(d => ({ at: d.created_at, kind: 'Deal', text: `${d.title} · ${d.currency} ${Number(d.amount ?? 0).toLocaleString()} (${d.stage})` })),
    ...leads.map(l => ({ at: l.created_at, kind: 'Lead', text: `Lead created (${l.stage}${l.source ? ` · ${l.source}` : ''})` })),
    ...tasks.map(t => ({ at: t.completed_at ?? t.created_at, kind: t.status === 'done' ? 'Task completed' : 'Task', text: `${t.title}${t.outcome ? ` — ${t.outcome}` : ''}` })),
    ...calls.map(c => ({ at: c.created_at, kind: 'Call', text: `${c.direction} call${c.outcome ? ` · ${c.outcome}` : ''}${c.notes ? ` — ${c.notes}` : ''}` })),
  ].sort((a, b) => b.at.localeCompare(a.at));

  return (
    <div className="stack">
      <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
        <div className="ld-head">
          <Link href="/work/contacts" className="btn quiet sm" aria-label="Back to Contacts">← Contacts</Link>
          <div className="lt-av" aria-hidden="true">{initials(contact.full_name)}</div>
          <div>
            <h1 style={{ margin: 0, fontSize: 22 }}>{contact.full_name}</h1>
            <div className="row small muted" style={{ gap: 8, marginTop: 2 }}>
              {contact.title && <span>{contact.title}</span>}
              {contact.account_id && contact.account_name && (
                <Link href={`/work/accounts/${contact.account_id}`}>{contact.account_name}</Link>
              )}
              <span>Owner: {ownerLabel}</span>
            </div>
            {tags.length > 0 && (
              <div className="tags" style={{ marginTop: 6 }}>
                {tags.map(t => <span key={t} className="tag-chip">{t}</span>)}
              </div>
            )}
          </div>
        </div>
        <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
          {!contact.contact_hidden && contact.phone && (
            <>
              <a className="btn primary" href={`tel:${contact.phone}`}><Icon name="phone" size={15} />Call</a>
              <a className="btn" href={`https://wa.me/${String(contact.phone).replace(/\D/g, '')}`} target="_blank" rel="noopener noreferrer"><Icon name="message" size={15} />WhatsApp</a>
            </>
          )}
          {!contact.contact_hidden && contact.email && (
            <a className="btn" href={`mailto:${contact.email}`}><Icon name="mail" size={15} />Email</a>
          )}
          <Link className="btn" href="/work/deals">Deals</Link>
        </div>
      </div>

      <nav className="tabs" aria-label="Contact views">
        <Link href={`/work/contacts/${id}`} aria-current={activeTab === 'overview' ? 'page' : undefined}>Overview</Link>
        <Link href={`/work/contacts/${id}?tab=timeline`} aria-current={activeTab === 'timeline' ? 'page' : undefined}>Timeline ({timeline.length})</Link>
      </nav>

      {activeTab === 'timeline' ? (
        <div className="card stack">
          <strong>Activity Timeline</strong>
          {timeline.length === 0 ? <p className="muted">No activity recorded for this contact yet.</p> : (
            <ul className="ld-notes">
              {timeline.map((item, i) => (
                <li key={i} style={{ padding: '8px 0', borderBottom: '1px solid var(--line)' }}>
                  <div className="row" style={{ justifyContent: 'space-between' }}>
                    <span className="badge">{item.kind}</span>
                    <span className="small muted">{fmt(item.at)}</span>
                  </div>
                  <p style={{ margin: '4px 0 0' }}>{item.text}</p>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : (
        <div className="rec" style={{ gridTemplateColumns: '200px minmax(0, 1fr) 320px' }}>
          <aside className="card stack" style={{ padding: 12, gap: 6, position: 'sticky', top: 16 }} aria-label="Related lists">
            <strong className="small muted">RELATED LISTS</strong>
            <a href="#details" className="small">Contact Information</a>
            <a href="#deals" className="small">Deals ({deals.length})</a>
            <a href="#leads" className="small">Leads ({leads.length})</a>
            <a href="#open-tasks" className="small">Open Activities ({openTasks.length})</a>
            <a href="#closed-tasks" className="small">Closed Activities ({closedTasks.length})</a>
            <a href="#calls" className="small">Calls ({calls.length})</a>
          </aside>

          <div className="stack">
            <section id="details" className="card stack">
              <strong>Business Card & Contact Information</strong>
              <dl className="grid2 small" style={{ margin: 0, gap: '8px 16px' }}>
                <div><dt className="muted">Phone</dt><dd style={{ margin: 0 }}>{contact.contact_hidden ? 'Hidden' : contact.phone || '—'}</dd></div>
                <div><dt className="muted">Secondary Phone</dt><dd style={{ margin: 0 }}>{contact.contact_hidden ? 'Hidden' : contact.secondary_phone || '—'}</dd></div>
                <div><dt className="muted">Email</dt><dd style={{ margin: 0 }}>{contact.contact_hidden ? 'Hidden' : contact.email || '—'}</dd></div>
                <div><dt className="muted">Lead Source</dt><dd style={{ margin: 0 }}>{contact.lead_source || '—'}</dd></div>
                <div><dt className="muted">Mailing City</dt><dd style={{ margin: 0 }}>{contact.mailing_city || '—'}</dd></div>
                <div><dt className="muted">Mailing Country</dt><dd style={{ margin: 0 }}>{contact.mailing_country || '—'}</dd></div>
              </dl>
              {contact.notes && <p style={{ margin: 0, whiteSpace: 'pre-wrap' }}>{contact.notes}</p>}

              <details>
                <summary className="btn sm" style={{ width: 'fit-content' }}>Edit contact details</summary>
                <div style={{ marginTop: 12 }}>
                  <ActionForm action={updateContactAction} submit="Save changes">
                    <input type="hidden" name="contactId" value={id} />
                    <div className="grid2">
                      <label className="field"><span>Full name</span><input className="input" name="fullName" defaultValue={contact.full_name} required /></label>
                      <label className="field"><span>Title</span><input className="input" name="title" defaultValue={contact.title ?? ''} /></label>
                      {!contact.contact_hidden && (
                        <>
                          <label className="field"><span>Phone</span><input className="input" name="phone" defaultValue={contact.phone ?? ''} /></label>
                          <label className="field"><span>Secondary phone</span><input className="input" name="secondaryPhone" defaultValue={contact.secondary_phone ?? ''} /></label>
                          <label className="field"><span>Email</span><input className="input" name="email" defaultValue={contact.email ?? ''} /></label>
                        </>
                      )}
                      <label className="field">
                        <span>Account</span>
                        <select className="input" name="accountId" defaultValue={contact.account_id ?? ''}>
                          <option value="">None</option>
                          {accounts.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
                        </select>
                      </label>
                      <label className="field"><span>Lead source</span><input className="input" name="leadSource" defaultValue={contact.lead_source ?? ''} /></label>
                      {ctx.role !== 'employee' && (
                        <label className="field">
                          <span>Owner</span>
                          <select className="input" name="ownerId" defaultValue={contact.owner_id ?? ''}>
                            <option value="">Unassigned</option>
                            {members.map(m => <option key={m.userId} value={m.userId}>{m.email.split('@')[0]}</option>)}
                          </select>
                        </label>
                      )}
                      <label className="field"><span>City</span><input className="input" name="mailingCity" defaultValue={contact.mailing_city ?? ''} /></label>
                      <label className="field"><span>Country</span><input className="input" name="mailingCountry" defaultValue={contact.mailing_country ?? ''} /></label>
                    </div>
                    <label className="field"><span>Notes</span><textarea className="input" name="notes" rows={3} defaultValue={contact.notes ?? ''} /></label>
                  </ActionForm>
                </div>
              </details>
            </section>

            <section id="deals" className="card stack">
              <div className="row" style={{ justifyContent: 'space-between' }}>
                <strong>Deals ({deals.length})</strong>
                <Link href="/work/deals" className="btn sm">View pipeline</Link>
              </div>
              {deals.length === 0 ? <p className="muted small">No deals linked to this contact yet.</p> : (
                <ul className="ld-tasks">
                  {deals.map(d => (
                    <li key={d.id}>
                      <Link href={`/work/deals/${d.id}`} style={{ fontWeight: 600 }}>{d.title}</Link>
                      <span className="badge">{d.stage}</span>
                      <span className="num">{d.currency} {Number(d.amount ?? 0).toLocaleString()}</span>
                      {d.expected_close_date && <span className="small muted">Close: {fmtDate(d.expected_close_date)}</span>}
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section id="leads" className="card stack">
              <strong>Linked Leads ({leads.length})</strong>
              {leads.length === 0 ? <p className="muted small">No leads linked to this contact.</p> : (
                <ul className="ld-tasks">
                  {leads.map(l => (
                    <li key={l.id}>
                      <Link href={`/work/leads/${l.id}`} style={{ fontWeight: 600 }}>{l.full_name}</Link>
                      <span className="badge">{l.stage}</span>
                      {l.source && <span className="small muted">{l.source}</span>}
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section id="open-tasks" className="card stack">
              <strong>Open Activities ({openTasks.length})</strong>
              {openTasks.length === 0 ? <p className="muted small">No open tasks for this contact.</p> : (
                <ul className="ld-tasks">
                  {openTasks.map(t => (
                    <li key={t.id}>
                      <Link href={`/tasks/${t.id}`} style={{ fontWeight: 600 }}>{t.title}</Link>
                      <span className="badge">{t.priority}</span>
                      <span className="small muted">Due {fmtDate(t.due_date)}</span>
                      <TaskDone taskId={t.id} title={t.title} />
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section id="closed-tasks" className="card stack">
              <strong>Closed Activities ({closedTasks.length})</strong>
              {closedTasks.length === 0 ? <p className="muted small">No closed tasks yet.</p> : (
                <ul className="ld-tasks">
                  {closedTasks.map(t => (
                    <li key={t.id}>
                      <Link href={`/tasks/${t.id}`}>{t.title}</Link>
                      <span className="small muted">{t.outcome || 'Completed'}</span>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section id="calls" className="card stack">
              <strong>Calls ({calls.length})</strong>
              {calls.length === 0 ? <p className="muted small">No calls logged for this contact.</p> : (
                <ul className="ld-notes">
                  {calls.map(c => (
                    <li key={c.id} style={{ padding: '6px 0', borderBottom: '1px solid var(--line)' }}>
                      <div className="row" style={{ justifyContent: 'space-between' }}>
                        <strong>{c.direction} · {c.outcome ?? 'Logged'}</strong>
                        <span className="small muted">{fmt(c.created_at)}</span>
                      </div>
                      {c.notes && <p className="small" style={{ margin: '2px 0 0' }}>{c.notes}</p>}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>

          <aside className="stack">
            <div className="card stack">
              <strong>Tags</strong>
              <ActionForm action={setContactTagsAction} submit="Save tags">
                <input type="hidden" name="contactId" value={id} />
                <input className="input sm" name="tags" defaultValue={tags.join(', ')} placeholder="VIP, Paid, Follow-up" />
              </ActionForm>
            </div>

            <div className="card stack">
              <strong>Add Task for Contact</strong>
              <ActionForm action={createTaskV2Action} submit="Add task" resetOnSuccess>
                <input type="hidden" name="contactId" value={id} />
                <label className="field small"><span>Subject</span><input className="input sm" name="title" required maxLength={200} placeholder="Follow up call" /></label>
                <label className="field small"><span>Due date</span><input className="input sm" name="dueDate" type="date" defaultValue={today} required /></label>
                <label className="field small">
                  <span>Priority</span>
                  <select className="input sm" name="priority" defaultValue="normal">
                    <option value="highest">Highest</option>
                    <option value="high">High</option>
                    <option value="normal">Normal</option>
                    <option value="low">Low</option>
                  </select>
                </label>
              </ActionForm>
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}
