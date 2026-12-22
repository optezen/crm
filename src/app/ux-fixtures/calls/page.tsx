import { Frame } from '../fixture';
import { CallingQueue } from '../../../components/crm/CallingQueue';
import { PageHeader } from '../../../components/ui/PageHeader';
// Sample data only (this route exists only when OPTIZEN_UX_FIXTURES=1). Saving an outcome calls the real server action, which refuses without a session.
const lead = (n: number, full_name: string, stage: string, call_attempts: number) => ({ id: `00000000-0000-4000-8000-00000000000${n}`, full_name, phone: '+15550100', email: 'sample@example.test', stage, source: 'website', summary: 'Asked for a price for two rooms.', lead_score: 60, call_attempts, last_called_at: null });
export default function Page() {
  return <Frame><div className="stack"><PageHeader title="Call list" description="Call the person, then tap what happened. The next person comes up by itself." /><CallingQueue initialLeads={[lead(1, 'Asha Patel (sample)', 'New', 0), lead(2, 'Ravi Kumar (sample)', 'Call Attempt 1', 1)]} /></div></Frame>;
}
