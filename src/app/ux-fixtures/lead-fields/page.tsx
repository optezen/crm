import { Frame } from '../fixture';
import { LeadFieldsEditor } from '../../../components/crm/LeadFieldsEditor';
import type { OwnField } from '../../../lib/crm/lead-details';
import { validateOwnFields } from '../../../lib/crm/lead-details';
async function save(fields: OwnField[]) { 'use server'; const r = validateOwnFields(fields); return r.ok ? { ok: true as const, fields: r.value } : r; }
// Sample data only: the settings screen for a business's own lead fields. Nothing is stored.
export default function Page() {
  return <Frame><div className="stack form-page"><h1>Lead fields</h1><LeadFieldsEditor save={save} initial={[{ key: 'budget', label: 'Budget', kind: 'currency', section: 'lead' }, { key: 'city_branch', label: 'Branch', kind: 'choice', section: 'lead', options: ['North', 'South'] }]} /></div></Frame>;
}
