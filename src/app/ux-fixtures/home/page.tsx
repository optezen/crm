import { Frame } from '../fixture';
import { HomeView } from '../../../components/ux/HomeView';
const d = { role: 'employee', today: '2030-01-02', tasks: [{ id: 't1', title: 'Call about the quote', due: '2030-01-01', lead_id: 'l1', lead: 'Sample Lead A', overdue: true }, { id: 't2', title: 'Send brochure', due: '2030-01-05', lead_id: 'l2', lead: 'Sample Lead B', overdue: false }], open_tasks: 2, overdue_tasks: 1,
  leads: [{ id: 'l1', name: 'Sample Lead A', stage: 'New', updated_at: '2030-01-01T00:00:00Z' }], my_leads: 1, unassigned_leads: 0, appointments_enabled: true, appointments: [{ id: 'a1', starts_at: '2030-01-02T09:00:00Z', status: 'scheduled', type: 'Visit', contact: 'Sample Lead A' }],
  unread: 2, notifications: [{ id: 'n1', title: 'New follow-up: Send brochure', body: 'Due 05 Jan 2030', link: '/tasks', created_at: '2030-01-01T00:00:00Z', category: 'task_assigned' }], members: 3, leads_total: 4 };
const row = { daysLate: 0, stage: 'New', ownerId: 'u1' };
const work = { today: { total: 1, rows: [{ ...row, id: 't2', title: 'Send brochure', due: '2030-01-02', leadId: 'l2', person: 'Sample Lead B', phone: null }] }, late: { total: 12, rows: [{ ...row, id: 't1', title: 'Call about the quote', due: '2030-01-01', daysLate: 1, leadId: 'l1', person: 'Sample Lead A', phone: '+10000000001' }] },
  callsMade: 4, won: { now: [{ amount: 32500, currency: 'INR' }], before: [] } };
export default function Page() { return <Frame><HomeView d={d} work={work} everyone={false} userId="u1" names={{ u1: 'Test User' }} me="Test User" manager={false} builder={false} leadsOn tz="UTC" apptOn custom={[{ key: 'vehicles', label: 'Vehicles' }]} stages={['New', 'Won']} counts={null} /></Frame>; }
