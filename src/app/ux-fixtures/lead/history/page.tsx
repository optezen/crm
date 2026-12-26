import { Frame } from '../../fixture';
import { LeadHistory } from '../../../../components/crm/LeadHistory';
import { LeadRelated, LeadTabs, LeadView } from '../../../../components/crm/LeadView';
// Sample data only: the Timeline tab of a lead.
const day = '1 Jan 2030', items = [['1', 'stage_changed', 'Stage changed from New to Contacted', 'You', day, '10:15 AM'], ['2', 'call', 'Called them, answered, 4 min', 'Call log', day, '10:10 AM'], ['3', 'appointment', 'Appointment booked for 4 Jan 2030, 11:00 AM (booked)', 'You', day, '10:05 AM'], ['4', 'note', 'Prefers a call in the evening.', 'You', '31 Dec 2029', '09:50 PM'], ['5', 'created', 'Lead created (New, Website)', 'Via website form', '31 Dec 2029', '09:47 PM']] as const;
export default function Page() {
  return <Frame><LeadView id="a2" name="Asha Patel" sub="Website, looked after by you" prevId="l0" nextId="l2" actions={<a className="btn" href="tel:+10000000001">Call</a>}>
    <div className="stack"><div className="ll-bar"><LeadTabs id="a2" history /><span className="muted small ll-upd">Last update: 1 Jan 2030</span></div><div className="ld-body ld-slim"><div className="stack"><LeadRelated base="/work/leads/a2" links={[{ key: 'notes', label: 'Notes', count: 1 }, { key: 'open-activities', label: 'Open activities', count: 0 }]} /></div>
      <LeadHistory items={items.map(([id, kind, text, who, d, time]) => ({ id, kind, text, who, day: d, time }))} /></div></div></LeadView></Frame>;
}
