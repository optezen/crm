import { Frame } from '../fixture';
import { BlueprintStudio } from '../../../components/studio/BlueprintStudio';
import type { BlueprintDefinition } from '../../../lib/blueprints/types';
// Sample data only (this route exists only when OPTIZEN_UX_FIXTURES=1). It renders the REAL editor; saving calls the real server action, which refuses without a session.
const ALL = ['owner', 'admin', 'manager', 'employee'] as const;
const DEF: BlueprintDefinition = {
  states: ['New', 'Contacted', 'Visit booked', 'Won', 'Lost'],
  transitions: [
    { id: 't1', name: 'Called them', from: 'New', to: 'Contacted', before: { roles: [...ALL] }, during: { require_note: true }, after: { create_task: { title: 'Call them back', due_in_days: 1 } } },
    { id: 't2', name: 'Book a visit', from: 'Contacted', to: 'Visit booked', before: { roles: [...ALL] }, during: { checklist: ['Checked the budget'] }, after: {} },
    { id: 't3', name: 'Won', from: 'Visit booked', to: 'Won', before: { roles: ['owner', 'admin', 'manager'] }, during: {}, after: {} },
    { id: 't4', name: 'Lost', to: 'Lost', common: true, before: { roles: [...ALL] }, during: { require_note: true }, after: {} },
  ],
  slas: [{ state: 'New', hours: 24, escalate_role: 'manager' }],
};
export default function Page() {
  return <Frame><BlueprintStudio initialId={null} initialName="How we sell (sample)" initialModuleKey="leads" initialStageField="stage" initialEnabled={false} publishedVersion={null} initialDefinition={DEF} availableFields={[{ key: 'summary', label: 'What they need' }, { key: 'email', label: 'Email' }]} /></Frame>;
}
