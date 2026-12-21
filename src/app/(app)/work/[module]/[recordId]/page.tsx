import { notFound } from 'next/navigation';
import { getRecordsContext } from '../../../../../lib/records/context';
import { canEditRecord, getRecord } from '../../../../../lib/records/service';
import { activeFields, findModule, formatValue } from '../../../../../lib/records/validate';
import { ActionForm } from '../../../../../components/ui/ActionForm';
import { Card } from '../../../../../components/ui/Card';
import { FormFields } from '../../../../../components/ui/FormFields';
import { LocalTime } from '../../../../../components/ui/LocalTime';
import { updateRecordAction } from '../actions';
import { PageHeader } from '../../../../../components/ui/PageHeader';

export default async function RecordDetail({ params }: { params: Promise<{ module: string; recordId: string }> }) {
  const { module, recordId } = await params;
  const ctx = await getRecordsContext(); if (!ctx) return null;
  const m = findModule(ctx.config, module); if (!m) notFound();
  const res = await getRecord(ctx, module, recordId); if (!res.ok) notFound();
  const rec = res.value, fields = activeFields(m.object), hidden = m.object.fields.filter(f => f.archived && f.key in rec.data);
  const editable = canEditRecord(ctx, rec);
  return <div className="stack">
    <PageHeader title={formatValue(fields[0] ?? m.object.fields[0]!, rec.data[(fields[0] ?? m.object.fields[0]!).key]) || m.module.label} back={{ href: `/work/${module}`, label: m.module.label }} description={<>Added <LocalTime iso={rec.createdAt} />, updated <LocalTime iso={rec.updatedAt} /></>} />
    <Card title="Details" description={editable ? undefined : 'Only the creator, managers, admins and the owner can edit this record.'}>
      {editable
        ? <ActionForm action={updateRecordAction} submit="Save changes"><input type="hidden" name="module" value={module} /><input type="hidden" name="recordId" value={rec.id} />
            <FormFields fields={fields} values={rec.data} /></ActionForm>
        : <dl className="kv">{fields.map(f => <><dt key={`t${f.key}`}>{f.label}</dt><dd key={`d${f.key}`}>{formatValue(f, rec.data[f.key]) || 'Not set'}</dd></>)}</dl>}
    </Card>
    {hidden.length > 0 && <Card title="Hidden fields" description="Their values are kept and return if the field is shown again.">
      <dl className="kv">{hidden.map(f => <><dt key={`t${f.key}`}>{f.label}</dt><dd key={`d${f.key}`}>{formatValue(f, rec.data[f.key])}</dd></>)}</dl></Card>}
  </div>;
}
