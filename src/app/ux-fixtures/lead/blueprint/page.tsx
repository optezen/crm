import { Frame } from '../../fixture';
import { BlueprintTransitionBar } from '../../../../components/crm/BlueprintTransitionBar';
import { LeadLayoutShell } from '../../../../components/crm/LeadLayoutShell';
import { LeadTabs, LeadTimeline, LeadView } from '../../../../components/crm/LeadView';
import { Card } from '../../../../components/ui/Card';
import { Icon } from '../../../../components/ui/Icon';
import { TaskDone } from '../../../../components/ux/TaskDone';
import { DEFAULT_LEAD_BLUEPRINT } from '../../../../lib/blueprints/types';
import { DEFAULT_LEAD_LAYOUT } from '../../../../lib/crm/lead-layout';
// Sample data only: a lead that follows a blueprint, with the page layout people can change for themselves.
const at = '2030-01-01T09:00:00Z', fact = (label: string, value: string) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>;
const DEF = { ...DEFAULT_LEAD_BLUEPRINT, transitions: [...DEFAULT_LEAD_BLUEPRINT.transitions, { id: 'thinking', name: 'Still thinking', from: 'New', to: 'New' }] };
export default function Page() {
  return <Frame><LeadView id="l1" name="Asha Patel" sub="Website, looked after by you" tags={['VIP']} prevId="l0" nextId="l2" actions={<a className="btn" href="tel:+10000000001"><Icon name="phone" size={17} />Call</a>}
    stage={<BlueprintTransitionBar blueprintId="b1" blueprintName="How we sell (sample)" definition={DEF} recordId="l1" currentState="New" userRole="owner" isOwner existingFields={{}} allowedStates={DEFAULT_LEAD_BLUEPRINT.states} />}>
    <LeadLayoutShell tabs={<LeadTabs id="l1" history={false} />} initialLayout={DEFAULT_LEAD_LAYOUT} aboutFields={[{ key: 'stage', node: fact('Lead status', 'New') }, { key: 'phone', node: fact('Phone', '+10000000001') }, { key: 'email', node: fact('Email', 'asha.patel@example.test') }, { key: 'owner', node: fact('Owner', 'You') }, { key: 'summary', node: fact('What they need', 'Asked for a price for two rooms.') }]} sections={{
      related: <nav className="card ld-related" aria-label="Related list"><h2>Related list</h2><ul className="plain"><li><a href="#open-activities"><span>Open activities</span><span className="badge accent">1</span></a></li><li><a href="#closed-activities"><span>Closed activities</span><span className="badge">1</span></a></li></ul></nav>,
      next_action: <section className="card ld-next" aria-label="Next action"><h2>Next action</h2><div className="row between"><div className="row"><span className="due-chip late">Late, 1 Jan 2030</span><strong>Call about the quote</strong><small className="muted">You</small></div><TaskDone taskId="t1" title="Call about the quote" compact /></div></section>,
      open_activities: <section id="open-activities" className="card"><h2 className="row">Open activities <span className="badge accent">1</span></h2><ul className="ld-tasks"><li><span className="due-chip late">Late, 1 Jan 2030</span><span className="grow"><strong>Send the price list</strong><small className="muted">You</small></span><TaskDone taskId="t2" title="Send the price list" compact /></li></ul></section>,
      closed_activities: <section id="closed-activities" className="card"><h2 className="row">Closed activities <span className="badge">1</span></h2><ul className="ld-closed"><li><span className="closed-ic call"><Icon name="phone" size={14} /></span><div className="grow"><strong>Called them, answered, 4 min</strong><p className="muted small">Wants the price by Friday.</p></div></li></ul></section>,
      notes: <section className="card ld-note"><h2>Notes</h2><textarea className="input" rows={2} aria-label="Note" placeholder="Add a note" /></section>,
      timeline: <Card title="Recent timeline"><LeadTimeline items={[{ id: '2', kind: 'stage_changed', text: 'Still thinking: stayed in New', who: 'You', at }, { id: '1', kind: 'note', text: 'Wants the price by Friday.', who: 'You', at }, { id: '4', kind: 'created', text: 'Lead created (New, Website)', who: 'System', at }]} /></Card>,
    }} /></LeadView></Frame>;
}
