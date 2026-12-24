import Link from 'next/link';
import { getCrmContext } from '../../../../../lib/crm/context';
import { getWorkspaceState } from '../../../../../lib/workspace/service';
import { listMembers, stageCounts } from '../../../../../lib/crm/service';
import { KanbanBoard, type BoardCard } from '../../../../../components/studio/KanbanBoard';
import { ModuleBar } from '../../../../../components/crm/ModuleBar';
import { SOURCE_LABEL, type LeadSource } from '../../../../../lib/crm/types';
import { localDay } from '../../../../../lib/crm/validate';
import { moveLeadAction } from './actions';
import { Icon } from '../../../../../components/ui/Icon';
import { Notice } from '../../../../../components/ui/Notice';

export default async function LeadBoard() {
  const c = await getCrmContext(); const s = await getWorkspaceState(); if (!c || s.status !== 'ready') return null;
  // Only non-personal columns are read: the board never needs phone or email.
  const [rows, counts, members, deals] = await Promise.all([
    c.db.from('crm_lead_list').select('id, stage, full_name, source, summary, assigned_to, next_due').eq('organization_id', c.organizationId).order('updated_at', { ascending: false }).limit(300),
    stageCounts(c), listMembers(c),
    c.db.from('deals').select('lead_id, amount, currency').eq('organization_id', c.organizationId).not('lead_id', 'is', null).order('updated_at', { ascending: false }).limit(500)]);
  if (rows.error) return <Notice title="The board could not load">Something went wrong. Please try again.</Notice>;
  const who = new Map((members.ok ? members.value : []).map(m => [m.userId, m.email.split('@')[0]!]));
  const today = localDay(new Date(), c.timeZone), worth = new Map((deals.data ?? []).map(d => [d.lead_id as string, { amount: Number(d.amount) || 0, currency: String(d.currency) }]));
  const when = (d: string): BoardCard['due'] => d < today ? { text: 'Late', tone: 'late' } : d === today ? { text: 'Today', tone: 'today' } : { text: new Date(`${d}T00:00:00Z`).toLocaleDateString('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'short' }), tone: 'plain' };
  const cards: BoardCard[] = rows.data.map(r => { const owner = r.assigned_to ? (r.assigned_to === c.userId ? 'Me' : who.get(r.assigned_to) ?? 'A colleague') : 'Unassigned';
    return { id: r.id, stage: r.stage, title: r.full_name, meta: owner, owner, tag: SOURCE_LABEL[r.source as LeadSource] ?? String(r.source), summary: r.summary, href: `/work/leads/${r.id}`, amount: worth.get(r.id), due: r.next_due ? when(r.next_due) : undefined }; });
  const all = counts.ok ? Object.values(counts.value).reduce((a, b) => a + b, 0) : null;
  return <div className="stack">
    <ModuleBar title="Leads" view="board" meta={all === null ? undefined : `${all.toLocaleString('en-IN')} in total`} actions={<Link className="btn primary" href="/work/leads/new"><Icon name="plus" />New lead</Link>} />
    <KanbanBoard stages={s.config.pipeline.stages} settings={s.config.pipeline.stageSettings ?? {}} cards={cards} totals={counts.ok ? counts.value : {}} move={moveLeadAction} addHref="/work/leads/new" />
  </div>;
}
