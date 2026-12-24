import { Frame } from '../../fixture';
import { BlueprintStudio } from '../../../../components/studio/BlueprintStudio';
import type { BlueprintDefinition } from '../../../../lib/blueprints/types';
// Sample data only (this route exists only when OPTIZEN_UX_FIXTURES=1): five tries that share one goal, so the picture curves around it.
const TRIES = [1, 2, 3, 4, 5].map(n => `Call Attempt ${n}`);
const DEF: BlueprintDefinition = {
  states: [...TRIES, 'Connected', 'Interested', 'Won', 'Lost'],
  transitions: [
    ...TRIES.slice(0, -1).map((from, i) => ({ id: `no${i + 1}`, name: `No Answer ${i + 1}`, from, to: TRIES[i + 1]!, during: { require_note: true } })),
    ...TRIES.map((from, i) => ({ id: `yes${i + 1}`, name: `Connected ${i + 1}`, from, to: 'Connected', during: { require_note: true } })),
    { id: 'keen', name: 'Move to Interested', from: 'Connected', to: 'Interested' }, { id: 'won', name: 'Move to Won', from: 'Interested', to: 'Won' },
    { id: 'lost', name: 'Move to Lost', to: 'Lost', common: true, during: { require_note: true } },
  ],
  slas: [{ state: 'Call Attempt 1', hours: 4, escalate_role: 'manager' }],
};
export default function Page() {
  return <Frame><BlueprintStudio initialId={null} initialName="Lead Nurturing pipeline (sample)" initialModuleKey="leads" initialStageField="stage" initialEnabled={false} publishedVersion={null} initialDefinition={DEF} availableFields={[{ key: 'summary', label: 'What they need' }]} /></Frame>;
}
