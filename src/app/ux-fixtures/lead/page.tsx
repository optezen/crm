import { Frame } from '../fixture';
import { LeadValue, type LeadValueEdit } from '../../../components/crm/LeadValue';
import { LeadNotes, LeadRelated, LeadTabs, LeadTimeline, LeadView } from '../../../components/crm/LeadView';
import { NextStage, StageStepper } from '../../../components/crm/StageStepper';
import { LeadActions } from '../../../components/crm/LeadActions';
import { ConvertLeadButton } from '../../../components/crm/ConvertLeadButton';
import { LeadLayoutShell } from '../../../components/crm/LeadLayoutShell';
import { Card } from '../../../components/ui/Card';
import { Icon } from '../../../components/ui/Icon';
import { TaskDone } from '../../../components/ux/TaskDone';
import { LeadFields } from '../../(app)/work/leads/LeadFields';
import { LEAD_FIELD_SETS } from '../../../lib/crm/lead-details';
import type { LeadRow } from '../../../lib/crm/types';
import { DEFAULT_LEAD_LAYOUT } from '../../../lib/crm/lead-layout';
// Sample data only: the lead page with its real layout, stage arrows and history. The id is the second lead of the sample lead list, so stepping through that list can be tried here.
const sample = { fullName: 'Asha Patel', phone: '+10000000001', email: 'asha.patel@example.test', source: 'website', company: 'Patel Interiors', rating: 'Warm', city: 'Pune', summary: 'Asked for a price for two rooms.' } as LeadRow;
const at = '2030-01-01T09:00:00Z', stages = ['New', 'Contacted', 'Qualified', 'Quote sent', 'Won'];
const fact = (label: string, value: string, wide?: boolean, edit?: LeadValueEdit) => <div key={label} className={wide ? 'wide' : undefined}><dt>{label}</dt><dd>{edit ? <LeadValue leadId="a2" label={label} edit={edit}>{value}</LeadValue> : value}</dd></div>;
const task = (id: string, title: string, due: string, tone: string) => <li key={id}><span className={`due-chip ${tone}`}>{due}</span><span className="grow"><strong>{title}</strong><small className="muted">You</small></span><TaskDone taskId={id} title={title} compact /></li>;
const open = (rows: React.ReactNode, badge: string) => <section id="open-activities" className="card"><h2 className="row">Open activities <span className="badge accent">{badge}</span></h2><ul className="ld-tasks">{rows}</ul><details className="ld-more"><summary>Add task</summary><div className="field"><label htmlFor="title">What needs doing?</label><input id="title" className="input" /></div></details></section>;
export default function Page() {
  const first = task('t1', 'Call about the quote', 'Late, 1 Jan 2030', 'late'), second = task('t2', 'Send the price list', '4 Jan 2030', 'later');
  return <Frame><LeadView id="a2" name="Asha Patel" sub="Website, looked after by you, added 1 Jan 2030" tags={['VIP']} prevId="l0" nextId="l2" stage={<StageStepper leadId="a2" stages={stages} current="Qualified" />}
    actions={<><a className="btn" href="tel:+10000000001"><Icon name="phone" size={17} />Call</a><a className="btn" href="https://wa.me/10000000001"><Icon name="message" size={17} />WhatsApp</a><a className="btn" href="mailto:asha@example.test"><Icon name="mail" size={17} />Email</a><ConvertLeadButton leadId="a2" leadName="Asha Patel" /><LeadActions leadId="a2" history={false} canEdit canBook canLog canDelete name="Asha Patel" phone="+10000000001" /><NextStage leadId="a2" stages={stages} current="Qualified" /></>}>
    <LeadLayoutShell tabs={<LeadTabs id="a2" history={false} />} initialLayout={DEFAULT_LEAD_LAYOUT} besideNext={open(second, '1 more')} updated="1 Jan 2030" groupActions={{ 'Address information': <a href="https://www.google.com/maps/search/?api=1&query=Pune">View on map</a> }}
      aboutFields={[{ key: 'stage', node: fact('Lead status', 'Qualified') }, { key: 'phone', node: fact('Phone', '+10000000001') }, { key: 'email', node: fact('Email', 'asha.patel@example.test') }, { key: 'owner', node: fact('Owner', 'You') }, { key: 'last_call', node: fact('Last call', '1 Jan 2030') }, { key: 'campaign', node: fact('Campaign', 'New year offer') }, { key: 'company', node: fact('Company', 'Patel Interiors', false, { name: 'company', kind: 'text', value: 'Patel Interiors' }) }, { key: 'rating', node: fact('Rating', 'Warm', false, { name: 'rating', kind: 'choice', value: 'Warm', options: [['Hot', 'Hot'], ['Warm', 'Warm']] }) }, { key: 'website', empty: true, node: fact('Website', '–') }, { key: 'industry', empty: true, node: fact('Industry', '–') }, { key: 'own:paid', node: fact('Amount paid', '₹1,200.00') }, { key: 'address', group: 'Address information', node: fact('City', 'Pune') }, { key: 'summary', group: 'Description information', node: fact('Description', 'Asked for a price for two rooms.', true) }]}
      aboutEditor={<details id="details" className="ld-more"><summary>Edit details</summary><LeadFields lead={sample} own={LEAD_FIELD_SETS[0]!.fields} values={{ amount_paid: 1200 }} /></details>}
      sections={{
        related: <LeadRelated links={[{ key: 'notes', label: 'Notes', count: 2 }, { key: 'open-activities', label: 'Open activities', count: 2, strong: true }, { key: 'closed-activities', label: 'Closed activities', count: 1 }]} />,
        summary_card: <section className="card ld-glance" aria-label="At a glance"><dl className="ld-facts">{fact('Lead owner', 'You')}{fact('Email', 'asha.patel@example.test')}{fact('Phone', '+10000000001')}{fact('Lead status', 'Qualified')}</dl></section>,
        next_action: <section className="card ld-next" aria-label="Next action"><h2>Next action</h2><ul className="ld-tasks">{first}</ul></section>,
        ai: <section className="card ld-ai"><h2><Icon name="sparkle" size={16} />Not sure what to do next?</h2><p className="muted">Ask AI to read this lead and suggest a next step.</p><button type="button" className="btn">Ask AI</button></section>,
        notes: <section id="notes" className="card ld-note"><h2 className="row">Notes <span className="badge">2</span></h2><textarea id="note" className="input" rows={2} aria-label="Note" placeholder="Add a note" /><LeadNotes items={[{ id: 'n1', kind: 'note', text: 'Called them, answered, 4 min. Wants the price by Friday.', who: 'You', at }, { id: 'n2', kind: 'note', text: 'Prefers a call in the evening.', who: 'You', at }]} /></section>,
        open_activities: open(<>{first}{second}</>, '2'),
        closed_activities: <section id="closed-activities" className="card"><h2 className="row">Closed activities <span className="badge">1</span></h2><ul className="ld-closed"><li><span className="closed-ic call"><Icon name="phone" size={14} /></span><div className="grow"><strong>Called them, answered, 4 min</strong><p className="muted small">Wants the price by Friday.</p></div></li></ul></section>,
        timeline: <Card title="Recent timeline"><LeadTimeline items={[{ id: '2', kind: 'stage_changed', text: 'Stage changed from Contacted to Qualified', who: 'You', at }, { id: '4', kind: 'created', text: 'Lead created (New, Website)', who: 'System', at }]} /></Card>,
      }} />
  </LeadView></Frame>;
}
