import { Frame } from '../fixture';
import { HomeView } from '../../../components/ux/HomeView';
// Sample data only: Home as an owner sees it, with the setup list, the ask bar and both charts.
const task = (n: number, person: string, title: string, stage: string, daysLate = 0) => ({ id: `t${n}`, title, due: '2030-01-02', daysLate, stage, ownerId: n % 2 ? 'u1' : 'u2', leadId: `l${n}`, person, phone: n === 3 ? null : `+1000000000${n}` });
export default function Page() {
  return <Frame><HomeView ask sources={[{ key: 'meta_ads', label: 'Meta ads', n: 18 }, { key: 'website', label: 'Website', n: 11 }, { key: 'referral', label: 'Referral', n: 5 }]} everyone userId="u1" names={{ u1: 'Test User', u2: 'Priya' }} me="Test User" manager builder leadsOn tz="UTC" apptOn custom={[]} stages={['New', 'Qualified', 'Won']} counts={{ New: 14, Qualified: 8, Won: 3 }}
    work={{ today: { total: 3, rows: [task(1, 'Asha Patel', 'Call about the quote', 'New'), task(2, 'Ravi Kumar', 'Send the brochure', 'Qualified'), task(3, 'Meera Iyer', 'Confirm the visit', 'New')] }, late: { total: 1, rows: [task(4, 'Karan Shah', 'Ask for the documents', 'New', 2)] }, callsMade: 7, won: { now: [{ amount: 480000, currency: 'INR' }], before: [{ amount: 310000, currency: 'INR' }] } }}
    d={{ role: 'owner', today: '2030-01-02', tasks: [], open_tasks: 4, overdue_tasks: 1, leads: [], my_leads: 2, unassigned_leads: 4, appointments_enabled: true, appointments: [{ id: 'a1', starts_at: '2030-01-02T09:00:00Z', status: 'scheduled', type: 'Visit', contact: 'Asha Patel' }], unread: 0, notifications: [], members: 1, leads_total: 25 }} /></Frame>;
}
