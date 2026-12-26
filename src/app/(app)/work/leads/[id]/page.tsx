import type { ReactNode } from 'react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getCrmContext, leadsModuleActive } from '../../../../../lib/crm/context';
import { getLead, isManager, listMembers, listOwnFields, ownValues } from '../../../../../lib/crm/service';
import { SOURCE_LABEL, type ActivityRow, type MemberRow } from '../../../../../lib/crm/types';
import { shownFields, type LeadFormSection, type OwnField, type OwnValues } from '../../../../../lib/crm/lead-details';
import { callLine } from '../../../../../lib/crm/calls';
import { isUuid, localDay } from '../../../../../lib/crm/validate';
import { TaskDone } from '../../../../../components/ux/TaskDone';
import { ActionForm } from '../../../../../components/ui/ActionForm';
import { LocalTime } from '../../../../../components/ui/LocalTime';
import { Icon } from '../../../../../components/ui/Icon';
import { LeadNotes, LeadTabs, LeadTimeline, LeadView, type LeadEvent } from '../../../../../components/crm/LeadView';
import { LeadLayoutShell, type LeadAboutFieldItem } from '../../../../../components/crm/LeadLayoutShell';
import { normalizeLeadLayout } from '../../../../../lib/crm/lead-layout';
import { AskButton } from '../../../../../components/ux/AskBar';
import { aiAvailable } from '../../../../../lib/ai/anthropic';
import { money } from '../../../../../lib/crm/money';
import { Card } from '../../../../../components/ui/Card';
import { Field } from '../../../../../components/ui/Field';
import { NextStage, StageStepper } from '../../../../../components/crm/StageStepper';
import { BlueprintTransitionBar } from '../../../../../components/crm/BlueprintTransitionBar';
import { LeadActions } from '../../../../../components/crm/LeadActions';
import { ConvertLeadButton } from '../../../../../components/crm/ConvertLeadButton';
import { getActiveBlueprintForModule } from '../../../../../lib/blueprints/service';
import type { BlueprintRole } from '../../../../../lib/blueprints/types';
import { LeadFields } from '../LeadFields';
import { ConsentCard } from '../../../../../components/crm/ConsentCard';
import { getConsent } from '../../../../../lib/crm/consent';
import { addNoteAction, assignAction, createTaskAction, setConsentAction, setTagsAction, updateLeadAction } from '../actions';

const fmtDate = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' });

export default async function LeadDetail({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ tab?: string | string[] }> }) {
  const { id } = await params; const history = (await searchParams).tab === 'history';
  const ctx = await getCrmContext(); if (!ctx || !(await leadsModuleActive())) notFound();
  const [res, mem, activeBp, conversion, origin, callsRes, neighborsRes, layoutRes, own, ownRes] = await Promise.all([
    getLead(ctx, id),
    listMembers(ctx),
    getActiveBlueprintForModule(ctx.organizationId, 'leads'),
    ctx.db.from('deals').select('id, title, stage, amount, currency').eq('organization_id', ctx.organizationId).eq('lead_id', id).order('created_at').limit(1).maybeSingle(),
    ctx.db.from('lead_attribution').select('page_url, utm').eq('organization_id', ctx.organizationId).eq('lead_id', id).maybeSingle(),
    ctx.db.from('crm_calls').select('id, direction, outcome, duration_sec, notes, called_at').eq('organization_id', ctx.organizationId).eq('lead_id', id).order('called_at', { ascending: false }).limit(20),
    ctx.db.from('crm_lead_list').select('id').eq('organization_id', ctx.organizationId).order('created_at', { ascending: false }).limit(100),
    ctx.db.from('user_page_layouts').select('layout').eq('organization_id', ctx.organizationId).eq('user_id', ctx.userId).eq('page_key', 'lead_detail').maybeSingle(),
    listOwnFields(ctx),
    isUuid(id) ? ownValues(ctx, [id]) : new Map<string, OwnValues>(),
  ]);
  const initialLayout = normalizeLeadLayout(layoutRes.data?.layout);
  if (!res.ok) notFound();
  const { lead, activities, tasks } = res.value;
  const calls = (callsRes.data ?? []) as { id: string; direction: string; outcome: string | null; duration_sec: number | null; notes: string | null; called_at: string }[];
  const navIds = (neighborsRes.data ?? []).map(x => x.id as string);
  const idx = navIds.indexOf(id);
  const prevId = idx > 0 ? navIds[idx - 1] : null;
  const nextId = idx >= 0 && idx < navIds.length - 1 ? navIds[idx + 1] : null;
  const members: MemberRow[] = mem.ok ? mem.value : [];
  const manager = isManager(ctx.role);
  const name = (uid: string | null) => uid === null ? 'Unassigned' : uid === ctx.userId ? 'you' : members.find(m => m.userId === uid)?.email.split('@')[0]!.replace(/^./, c => c.toUpperCase()) ?? 'a former member';
  const values = ownRes.get(id) ?? {}, currency = ctx.currency ?? 'INR';
  const today = localDay(new Date(), ctx.timeZone);
  const describe = (a: ActivityRow) => {
    const m = a.meta as Record<string, string | string[] | null>;
    switch (a.kind) {
      case 'created': return `Lead created (${m.stage}, ${SOURCE_LABEL[m.source as keyof typeof SOURCE_LABEL] ?? m.source})`;
      case 'updated': return `Details updated: ${(m.fields as string[]).join(', ')}`;
      case 'stage_changed': return m.from === m.to ? `${m.transition_name ?? 'Updated'}: stayed in ${m.to}` : `Stage changed from ${m.from} to ${m.to}`;
      case 'assigned': return m.to ? `Assigned to ${name(m.to as string)}` : 'Unassigned';
      case 'task_created': return `To-do added: ${a.body} (due ${fmtDate(m.due_date as string)}, owner ${name(m.owner_id as string)})`;
      case 'task_completed': return `To-do finished: ${m.title}. Outcome: ${a.body}`;
      default: return a.body ?? '';
    }
  };
  const consent = lead.contactHidden ? null : await getConsent(ctx, lead.contactId); // people who cannot see the contact cannot manage consent either
  const isConverted = !conversion.error && Boolean(conversion.data);
  const canClaim = !manager && lead.assignedTo === null;
  const You = (uid: string | null) => name(uid) === 'you' ? 'You' : name(uid);
  const open = tasks.filter(t => t.status === 'open');
  const closedTasks = tasks.filter(t => t.status !== 'open');
  const closedItems = [
    ...closedTasks.map(t => ({
      id: `task-${t.id}`,
      kind: 'task' as const,
      title: t.title,
      detail: t.outcome ? `Outcome: ${t.outcome}` : 'Completed',
      who: You(t.ownerId),
      at: t.completedAt ?? `${t.dueDate}T00:00:00Z`,
    })),
    ...calls.map(c => ({
      id: `call-${c.id}`,
      kind: 'call' as const,
      title: callLine(c),
      detail: c.notes ?? null,
      who: 'Call log',
      at: c.called_at,
    })),
  ].sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime());
  const notes = activities.filter(a => a.kind === 'note'), notesCount = notes.length;
  const phone = lead.contactHidden ? null : lead.phone, email = lead.contactHidden ? null : lead.email;
  const canEdit = manager || lead.assignedTo === null || lead.assignedTo === ctx.userId;
  const next = open[0];
  const chip = (d: string) => <span className={`due-chip ${d < today ? 'late' : d === today ? 'today' : 'later'}`}>{d < today ? `Late, ${fmtDate(d)}` : d === today ? 'Today' : fmtDate(d)}</span>;
  const task = (t: (typeof tasks)[number]) => <li key={t.id}>{chip(t.dueDate)}<span className="grow"><strong>{t.title}</strong><small className="muted">{You(t.ownerId)}</small></span>{(manager || t.ownerId === ctx.userId) && <TaskDone taskId={t.id} title={t.title} compact />}</li>;
  // only what is known is listed, so the card never fills up with dashes
  const src = origin.data; const campaign = lead.utm?.campaign, ad = lead.utm?.content;
  const page = src?.page_url && /^https?:\/\//i.test(src.page_url) ? src.page_url : null;
  const event = (a: ActivityRow): LeadEvent => ({ id: a.id, kind: a.kind, text: describe(a), who: a.actorId ? You(a.actorId) : 'System', at: a.createdAt });
  const stage = <>
    {conversion.error && <p className="err" role="status">Could not check whether this lead is already converted. Refresh before converting it.</p>}
    {isConverted ? (
      <p className="notice" role="status">This lead was converted to a deal, so its stage can no longer change.</p>
    ) : activeBp ? (
      <BlueprintTransitionBar
        blueprintId={activeBp.blueprint.id}
        blueprintName={activeBp.blueprint.name}
        definition={activeBp.definition}
        recordId={lead.id}
        currentState={lead.stage}
        userRole={ctx.role as BlueprintRole}
        isOwner={lead.assignedTo === ctx.userId}
        existingFields={{ summary: lead.summary ?? '', assigned_to: lead.assignedTo ?? '' }}
        allowedStates={ctx.stages}
        owners={members.map(m => ({ id: m.userId, label: m.userId === ctx.userId ? `Me (${m.email})` : m.email }))}
      />
    ) : (
      <StageStepper leadId={lead.id} stages={[...ctx.stages]} current={lead.stage} />
    )}</>;
  const utm = (src?.utm ?? {}) as Record<string, string>, hiddenText = 'Hidden by your role';
  /** One line of the details. Without a value it is only listed when someone asks for the empty fields. */
  const line = (key: LeadAboutFieldItem['key'], label: string, value: ReactNode, group?: string, wide?: boolean): LeadAboutFieldItem => { const empty = value === null || value === undefined || value === ''; return { key, group, empty, node: <div key={`${key}-${label}`} className={wide ? 'wide' : undefined}><dt>{label}</dt><dd>{empty ? <span className="muted">Not added</span> : value}</dd></div> }; };
  const site = lead.website && /^(https?:\/\/)?[a-z0-9.-]+\.[a-z]{2,}([/?#].*)?$/i.test(lead.website) ? (/^https?:/i.test(lead.website) ? lead.website : `https://${lead.website}`) : null;
  const mail = (v?: string | null) => lead.contactHidden ? hiddenText : v ? <a href={`mailto:${v}`}>{v}</a> : null, tel = (v?: string | null) => lead.contactHidden ? hiddenText : v ? <a href={`tel:${v}`}>{v}</a> : null;
  const answer = (f: OwnField): ReactNode => { const v = values[f.key]; return v === undefined ? null : v === true ? 'Yes' : v === false ? 'No' : f.kind === 'currency' ? money(Number(v), f.currency ?? currency) : f.kind === 'date' ? fmtDate(String(v)) : f.kind === 'datetime' ? `${fmtDate(String(v).slice(0, 10))}, ${String(v).slice(11)}` : String(v); };
  const mine = (section: LeadFormSection, group?: string) => shownFields(own, section).map(f => line(`own:${f.key}`, f.label, answer(f), group, f.kind === 'long_text'));
  const aboutFields: LeadAboutFieldItem[] = [
    line('stage', 'Lead status', lead.stage), line('owner', 'Owner', <>{You(lead.assignedTo)}{canClaim && <ActionForm action={assignAction} submit="Assign to me" className="inline"><input type="hidden" name="leadId" value={lead.id} /><input type="hidden" name="assigneeId" value={ctx.userId} /></ActionForm>}</>),
    line('phone', 'Phone', tel(lead.phone) ?? 'Not added'), line('email', 'Email', mail(lead.email) ?? 'Not added'), line('mobile', 'Mobile', tel(lead.mobile)), line('secondary_email', 'Second email', mail(lead.secondaryEmail)),
    line('company', 'Company', lead.company), line('title', 'Job title', lead.title), line('source', 'Lead source', SOURCE_LABEL[lead.source]), line('website', 'Website', site ? <a href={site} target="_blank" rel="noopener noreferrer">{lead.website}</a> : lead.website),
    line('industry', 'Industry', lead.industry), line('rating', 'Rating', lead.rating), line('employees_count', 'No. of employees', lead.employeesCount?.toLocaleString('en-IN')), line('annual_revenue', 'Annual revenue', lead.annualRevenue == null ? null : money(Number(lead.annualRevenue), currency)),
    line('email_opt_out', 'Email opt out', lead.emailOptOut ? 'Yes' : null), ...(conversion.data ? [line('deal', 'Deal', money(Number(conversion.data.amount) || 0, String(conversion.data.currency)))] : []),
    line('last_call', 'Last call', lead.lastCalledAt ? <LocalTime iso={lead.lastCalledAt} /> : 'Not called yet'), line('contact', 'Contact', <Link href={`/work/contacts/${lead.contactId}`}>Open contact</Link>),
    ...(lead.createdBy ? [line('added_by', 'Added by', You(lead.createdBy))] : []), ...(lead.updatedBy ? [line('changed_by', 'Last changed by', You(lead.updatedBy))] : []), ...mine('lead'),
    ...([['Street', lead.street], ['City', lead.city], ['State', lead.state], ['Zip code', lead.zipCode], ['Country', lead.country]] as const).map(([l, v]) => line('address', l, v, 'Address information')), ...mine('address', 'Address information'),
    line('summary', 'Description', lead.summary ?? 'Not added', 'Description information', true), ...mine('description', 'Description information'),
    ...(campaign ? [line('campaign', 'Campaign', campaign, 'Tracking')] : []), ...(ad ? [line('ad', 'Ad', ad, 'Tracking')] : []), ...([['Ad set', utm.utm_adset], ['Source', utm.utm_source], ['Medium', utm.utm_medium]] as const).flatMap(([l, v]) => v ? [line('campaign', l, String(v).slice(0, 200), 'Tracking')] : []),
    ...(page ? [line('landing_page', 'Landing page', <a href={page} target="_blank" rel="noopener noreferrer">{page.replace(/^https?:\/\//i, '').split(/[?#]/)[0]}</a>, 'Tracking')] : []), ...mine('tracking', 'Tracking'),
  ];

  const aboutEditor = canEdit ? <details className="ld-more"><summary>Edit details</summary><div className="stack">
    <ActionForm action={updateLeadAction} submit="Save details">
      <input type="hidden" name="leadId" value={lead.id} />
      <LeadFields lead={lead} own={own} values={values} currency={currency} />
    </ActionForm>
    <div className="form-grid">
      {manager && <ActionForm action={assignAction} submit="Change owner">
        <input type="hidden" name="leadId" value={lead.id} />
        <div className="field"><label htmlFor="assigneeId">Owner</label><select id="assigneeId" name="assigneeId" className="input" defaultValue={lead.assignedTo ?? ''}><option value="">Unassigned</option>{members.map(m => <option key={m.userId} value={m.userId}>{m.userId === ctx.userId ? `Me (${m.email})` : m.email}</option>)}</select></div>
      </ActionForm>}
      <ActionForm action={setTagsAction} submit="Save tags">
        <input type="hidden" name="leadId" value={lead.id} />
        <Field id="tags" name="tags" label="Tags, separated by commas" defaultValue={(lead.tags ?? []).join(', ')} maxLength={330} />
      </ActionForm>
    </div>
  </div></details> : undefined;

  /** The next action has its own box, so beside it this list leaves that one out. */
  const openActivities = (list: typeof open, besideNext: boolean) => <section id="open-activities" className="card">
      <div className="row between" style={{ marginBottom: 12 }}>
        <h2 className="row">Open activities {besideNext ? list.length > 0 && <span className="badge accent">{list.length} more</span> : <span className={`badge${list.length ? ' accent' : ''}`}>{list.length}</span>}</h2>
      </div>
      {list.length > 0 ? <ul className="ld-tasks">{list.map(task)}</ul> : <p className="muted">{besideNext ? 'Nothing else is open. The next action is in its own box.' : 'No open activities.'}</p>}
      <details className="ld-more"><summary>Add task</summary>
        <ActionForm action={createTaskAction} submit="Add task" resetOnSuccess>
          <input type="hidden" name="leadId" value={lead.id} />
          <div className="form-grid">
            <Field id="title" name="title" label="What needs doing?" required maxLength={200} />
            <Field id="dueDate" name="dueDate" label="Due date" type="date" required defaultValue={today} />
            <div className="field"><label htmlFor="ownerId">Owner</label><select id="ownerId" name="ownerId" className="input" defaultValue={ctx.userId}>{members.filter(m => manager || m.userId === ctx.userId).map(m => <option key={m.userId} value={m.userId}>{m.userId === ctx.userId ? `Me (${m.email})` : m.email}</option>)}</select></div>
          </div>
        </ActionForm>
      </details>
    </section>;

  const sections = {
    related: <nav className="card ld-related" aria-label="Related list">
      <h2>Related list</h2>
      <ul className="plain">
        <li><a href="#notes"><span>Notes</span><span className="badge">{notesCount}</span></a></li>
        <li><a href="#open-activities"><span>Open activities</span><span className={`badge${open.length ? ' accent' : ''}`}>{open.length}</span></a></li>
        <li><a href="#closed-activities"><span>Closed activities</span><span className="badge">{closedItems.length}</span></a></li>
        {calls.length > 0 && <li><a href="#calls"><span>Calls</span><span className="badge">{calls.length}</span></a></li>}
      </ul>
    </nav>,
    ai: aiAvailable() ? <section className="card ld-ai"><h2><Icon name="sparkle" size={16} />Not sure what to do next?</h2><p className="muted">Ask AI to read this lead and suggest a next step.</p><AskButton question={`Look at the lead ${lead.fullName} (stage ${lead.stage}). Summarise what has happened and suggest what I should do next.`}>Ask AI</AskButton></section> : undefined,
    calls: calls.length > 0 ? <div id="calls"><Card title="Calls"><ul className="linked">{calls.slice(0, 5).map(c => <li key={c.id}><span className="grow">{callLine(c)}</span><span className="muted"><LocalTime iso={c.called_at} /></span></li>)}</ul></Card></div> : undefined,
    consent: consent?.ok ? <details className="card ld-fold"><summary>WhatsApp permission<span className={`badge ${consent.value.current?.status === 'opted_in' ? 'ok' : 'done'}`}>{consent.value.current?.status === 'opted_in' ? 'Agreed' : consent.value.current ? 'Asked us to stop' : 'Not recorded'}</span><Icon name="down" size={15} /></summary><ConsentCard view={consent.value} contactId={lead.contactId} hasPhone={!!lead.phone} action={setConsentAction} /></details> : undefined,
    next_action: next ? <section className="card ld-next" aria-label="Next action">
      <h2>Next action</h2>
      <div className="row between">
        <div className="row">{chip(next.dueDate)}<strong>{next.title}</strong><small className="muted">{You(next.ownerId)}</small></div>
        {(manager || next.ownerId === ctx.userId) && <TaskDone taskId={next.id} title={next.title} compact />}
      </div>
    </section> : undefined,
    open_activities: openActivities(open, false),
    closed_activities: <section id="closed-activities" className="card">
      <div className="row between" style={{ marginBottom: 12 }}>
        <h2 className="row">Closed activities <span className="badge">{closedItems.length}</span></h2>
      </div>
      {closedItems.length > 0 ? (
        <ul className="ld-closed">
          {closedItems.map(item => (
            <li key={item.id}>
              <span className={`closed-ic ${item.kind}`}><Icon name={item.kind === 'call' ? 'phone' : 'tick'} size={14} /></span>
              <div className="grow">
                <strong>{item.title}</strong>
                {item.detail && <p className="muted small">{item.detail}</p>}
                <small className="muted">{item.who} · <LocalTime iso={item.at} /></small>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="muted">No closed activities yet.</p>
      )}
    </section>,
    notes: <section id="notes" className="card ld-note"><h2 className="row">Notes <span className="badge">{notesCount}</span></h2>
      <ActionForm action={addNoteAction} submit="Save note" resetOnSuccess>
        <input type="hidden" name="leadId" value={lead.id} />
        <textarea id="note" name="note" className="input" required maxLength={4000} rows={2} aria-label="Note" placeholder="Add a note" />
      </ActionForm>
      <LeadNotes items={notes.slice(0, 5).map(event)} more={notesCount > 5 && <Link href={`/work/leads/${lead.id}?tab=history`}>See all {notesCount} notes</Link>} />
    </section>,
    timeline: <Card title="Recent timeline" action={activities.length > 8 ? <Link href={`/work/leads/${lead.id}?tab=history`}>See all</Link> : undefined}><LeadTimeline items={activities.slice(0, 8).map(event)} /></Card>,
  };

  return <LeadView id={lead.id} name={lead.fullName} tags={lead.tags} prevId={prevId} nextId={nextId} stage={stage}
    sub={<>{SOURCE_LABEL[lead.source]}, {lead.assignedTo ? `looked after by ${name(lead.assignedTo)}` : 'nobody looks after this lead yet'}, added <LocalTime iso={lead.createdAt} /></>}
    actions={<>
      {phone && <a className="btn" href={`tel:${phone}`}><Icon name="phone" size={17} />Call</a>}
      {phone && <a className="btn" href={`https://wa.me/${phone.replace(/\D/g, '')}`} target="_blank" rel="noopener noreferrer"><Icon name="message" size={17} />WhatsApp</a>}
      {email && <a className="btn" href={`mailto:${email}`}><Icon name="mail" size={17} />Email</a>}
      {conversion.error ? null : conversion.data
        ? <Link className="btn primary" href={`/work/deals/${conversion.data.id}`}>View deal</Link>
        : <ConvertLeadButton leadId={lead.id} leadName={lead.fullName} />}
      <LeadActions leadId={lead.id} history={history} canEdit={canEdit} canBook={!isConverted} canLog={!isConverted} canDelete={manager} name={lead.fullName} phone={phone ?? lead.mobile ?? null} />
      {!isConverted && !conversion.error && !activeBp && <NextStage leadId={lead.id} stages={[...ctx.stages]} current={lead.stage} />}
    </>}>
    {history ? <><LeadTabs id={lead.id} history /><Card title="Timeline"><LeadTimeline items={activities.map(event)} /></Card></>
      : <LeadLayoutShell tabs={<LeadTabs id={lead.id} history={false} />} initialLayout={initialLayout} sections={sections} besideNext={next && openActivities(open.slice(1), true)} aboutFields={aboutFields} aboutEditor={aboutEditor} />}
  </LeadView>;
}
