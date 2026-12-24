import { Frame } from '../../fixture';
import { BlueprintStudio } from '../../../../components/studio/BlueprintStudio';
import type { BlueprintDefinition } from '../../../../lib/blueprints/types';
// Sample data only (this route exists only when OPTIZEN_UX_FIXTURES=1): a real-sized process, with five tries that share one goal, stages that lead back, and leads that are lost along the way.
const MOVES: [string, string, string][] = [
  ...[1, 2, 3, 4].map((n): [string, string, string] => [`Call Attempt ${n}`, `Call Attempt ${n + 1}`, `No answer ${n}`]), ...[1, 2, 3, 4, 5].map((n): [string, string, string] => [`Call Attempt ${n}`, 'Pre-Qualified', `Connected ${n}`]), ['Call Attempt 5', 'Contact in Future', 'No answer 5'],
  ['Pre-Qualified', 'Free Consultation Scheduled', 'Consultation Time Set'], ['Pre-Qualified', 'Contact in Future', 'Contact later'], ['Pre-Qualified', 'Contact in Future', 'Not ready'], ['Pre-Qualified', 'Lost Lead', 'Not Interested'],
  ['Free Consultation Scheduled', 'Consultation Completed', 'Consultation Done'], ['Free Consultation Scheduled', 'No-Show', 'No-Show'], ['Free Consultation Scheduled', 'Contact in Future', 'Cancelled'], ['Free Consultation Scheduled', 'Pre-Qualified', 'Consultation Not Done'],
  ['No-Show', 'Free Consultation Scheduled', 'Rescheduled'], ['No-Show', 'Lost Lead', 'Not Interested NS'], ['Consultation Completed', 'Payment Received', 'Paid'], ['Consultation Completed', 'Consultation Completed', 'Still Thinking'], ['Consultation Completed', 'Active Nurture', 'Active Nurture'], ['Consultation Completed', 'Lost Lead', 'Not Converting'],
  ['Active Nurture', 'Payment Received', 'Payment Received'], ['Active Nurture', 'Pre-Qualified', 'Re-engaged'], ['Active Nurture', 'Contact in Future', 'Contact Later - CIF'], ['Active Nurture', 'Lost Lead', 'Close - AN'], ['Contact in Future', 'Pre-Qualified', 'Re-engaged CIF'], ['Contact in Future', 'Lost Lead', 'Close - CIF'],
];
const DEF: BlueprintDefinition = {
  states: [...[1, 2, 3, 4, 5].map(n => `Call Attempt ${n}`), 'Pre-Qualified', 'Free Consultation Scheduled', 'No-Show', 'Consultation Completed', 'Active Nurture', 'Contact in Future', 'Payment Received', 'Lost Lead'],
  transitions: MOVES.map(([from, to, name], i) => ({ id: `m${i}`, name, from, to, during: { require_note: true } })),
  slas: [{ state: 'Call Attempt 1', hours: 4, escalate_role: 'manager' }],
};
export default function Page() {
  return <Frame><BlueprintStudio initialId={null} initialName="Lead Nurturing pipeline (sample)" initialModuleKey="leads" initialStageField="stage" initialEnabled={false} publishedVersion={null} initialDefinition={DEF} availableFields={[{ key: 'summary', label: 'What they need' }]} /></Frame>;
}
