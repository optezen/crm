import { Frame } from '../fixture';
import { ContactView } from '../../../components/crm/ContactView';
// Sample data only: one contact with everything linked to them. The id is the second contact of the sample list, so stepping through that list can be tried here.
const at = '2030-01-01T09:00:00Z';
export default function Page() {
  return <Frame><ContactView id="c2" name="Ben Joseph" sub="Owner at Joseph Homes, looked after by you, added 1 Jan 2030" tags={['VIP']} prevId="l0" nextId="l2" phone="+10000000001" email="ben@example.test" history={false} today="2030-01-02" timeline={[]}
    facts={[{ label: 'Phone', value: '+10000000001' }, { label: 'Email', value: 'ben@example.test' }, { label: 'Account', value: 'Joseph Homes' }, { label: 'Job title', value: 'Owner' }, { label: 'Contact owner', value: 'You' }, { label: 'City', value: 'Bengaluru, India' }, { label: 'Notes', value: 'Prefers a call in the evening.', wide: true }]}
    tasks={[{ id: 't1', title: 'Call about the quote', due: '2030-01-01' }]} done={[{ id: 't0', title: 'First call', outcome: 'Completed', at }]}
    deals={[{ id: 'd1', title: 'Two rooms', stage: 'Quote sent', amount: '₹1,20,000' }]} leads={[{ id: 'a2', name: 'Ben Joseph', stage: 'Qualified', at }]} calls={[{ id: 'k1', text: 'Called them, answered, 4 min', notes: 'Wants the price by Friday.', at }]}
    edit={<button type="button" className="btn">Edit</button>} tagForm={<p>The form for tags.</p>} addTask={<p>The form for a new task.</p>} /></Frame>;
}
