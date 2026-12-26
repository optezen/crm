import { Frame } from '../fixture';
import { LeadTimeline, LeadView } from '../../../components/crm/LeadView';
import { NextStage, StageStepper } from '../../../components/crm/StageStepper';
import { LeadQuick } from '../../../components/crm/LeadQuick';
import { Card } from '../../../components/ui/Card';
import { Icon } from '../../../components/ui/Icon';
import { TaskDone } from '../../../components/ux/TaskDone';
// Sample data only: the lead page with its real layout, stage arrows and history.
const at = '2030-01-01T09:00:00Z', stages = ['New', 'Contacted', 'Qualified', 'Quote sent', 'Won'];
export default function Page() {
  return <Frame><LeadView id="l1" name="Asha Patel" sub="Website, looked after by you" tags={['VIP']} prevId="l0" nextId="l2" history={false} stage={<><StageStepper leadId="l1" stages={stages} current="Qualified" /><LeadQuick leadId="l1" email="asha@example.test" canBook /></>}
    actions={<><a className="btn" href="tel:+10000000001"><Icon name="phone" size={17} />Call</a><a className="btn" href="mailto:asha@example.test"><Icon name="mail" size={17} />Email</a><NextStage leadId="l1" stages={stages} current="Qualified" /></>}
    about={<dl className="ld-facts"><div><dt>Phone</dt><dd>+10000000001</dd></div><div><dt>Email</dt><dd>asha.patel@example.test</dd></div><div><dt>Owner</dt><dd>You</dd></div><div className="wide"><dt>What they need</dt><dd>Asked for a price for two rooms.</dd></div></dl>}
    aside={<section className="card ld-ai"><h2><Icon name="sparkle" size={16} />Not sure what to do next?</h2><p className="muted">Ask AI to read this lead and suggest a next step.</p><button type="button" className="btn">Ask AI</button></section>}>
    <section className="card ld-note"><h2>Add a note</h2><textarea id="note" className="input" rows={2} aria-label="Note" placeholder="Add a note" /></section>
    <Card title="Next to-do"><ul className="ld-tasks"><li><span className="due-chip late">Late, 1 Jan 2030</span><span className="grow"><strong>Call about the quote</strong><small className="muted">You</small></span><TaskDone taskId="t1" title="Call about the quote" compact /></li></ul></Card>
    <Card title="What has happened"><LeadTimeline items={[{ id: '1', kind: 'note', text: 'Called them, answered, 4 min. Wants the price by Friday.', who: 'You', at }, { id: '2', kind: 'stage_changed', text: 'Stage changed from Contacted to Qualified', who: 'You', at }, { id: '3', kind: 'task_completed', text: 'To-do finished: First call. Outcome: Completed', who: 'You', at }, { id: '4', kind: 'created', text: 'Lead created (New, Website)', who: 'System', at }]} /></Card>
  </LeadView></Frame>;
}
