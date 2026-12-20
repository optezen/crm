import { notFound } from 'next/navigation';
import { getWorkspaceState } from '../../../../../lib/workspace/service';
import { activeFields, findModule } from '../../../../../lib/records/validate';
import { ActionForm } from '../../../../../components/ui/ActionForm';
import { Card } from '../../../../../components/ui/Card';
import { FormFields } from '../../../../../components/ui/FormFields';
import { createRecordAction } from '../actions';
import { PageHeader } from '../../../../../components/ui/PageHeader';

export default async function NewRecord({ params }: { params: Promise<{ module: string }> }) {
  const { module } = await params;
  const s = await getWorkspaceState(); if (s.status !== 'ready') return null;
  const m = findModule(s.config, module); if (!m) notFound();
  const fields = activeFields(m.object);
  return <div className="stack narrow">
    <PageHeader title="New record" back={{ href: `/work/${module}`, label: m.module.label }} />
    <Card title="">
      {fields.length === 0 ? <p className="muted">No fields are defined for this module yet. An owner or admin can add them in Settings, Forms.</p>
        : <ActionForm action={createRecordAction} submit="Save record"><input type="hidden" name="module" value={module} />
            <FormFields fields={fields} /></ActionForm>}
    </Card>
  </div>;
}
