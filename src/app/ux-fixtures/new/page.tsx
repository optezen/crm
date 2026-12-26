import { Frame } from '../fixture';
import { LeadFields } from '../../(app)/work/leads/LeadFields';
import { ImportLeads } from '../../../components/crm/ImportLeads';
import { WebsiteDemo } from './demo';
// Sample data only: the new-lead form, the import screen and the website key box.
export default function Page() {
  return <Frame><div className="stack"><h1>New lead</h1><section className="card"><LeadFields stage="New" stages={['New', 'Contacted', 'Consultation booked', 'Won']} members={[]} userId="u1" manager /></section>
    <section className="card"><h2>Import</h2><ImportLeads /></section><section className="card"><h2>Website</h2><WebsiteDemo /></section></div></Frame>;
}
