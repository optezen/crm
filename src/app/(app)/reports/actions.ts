'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { getCrmContext } from '../../../lib/crm/context';
import type { FormState } from '../../../components/ui/ActionForm';

const str = (f: FormData, k: string) => (typeof f.get(k) === 'string' ? (f.get(k) as string).trim() : '');

export async function saveReportAction(_: FormState, f: FormData): Promise<FormState> {
  const c = await getCrmContext();
  if (!c) return { error: 'Your session has ended. Please sign in again.' };

  const name = str(f, 'name');
  const folder = str(f, 'folder') || 'Custom Reports';
  const description = str(f, 'description') || null;
  const chartType = str(f, 'chartType') || 'bar';
  const source = str(f, 'source') || 'leads';
  const groupField = str(f, 'groupBy');
  const metricOp = str(f, 'metricOp') || 'count';
  const metricField = str(f, 'metricField') || undefined;
  const dateField = f.has('dateField') ? str(f, 'dateField') : 'created_at'; // blank: this kind of record has no date to filter on
  const range = str(f, 'range') || 'this_month';
  const isShared = f.get('isShared') === 'on';

  if (!name) return { error: 'Enter a report name.' };

  const query: Record<string, unknown> = {
    source,
    metric: { agg: metricOp, ...(metricField && metricOp !== 'count' ? { field: metricField } : {}) },
    ...(groupField ? { group_by: [{ field: groupField }] } : {}),
    ...(dateField && range ? { date: { field: dateField, range } } : {}),
  };

  const { data, error } = await c.db.rpc('crm_save_report', {
    p_org: c.organizationId,
    p_name: name,
    p_folder: folder,
    p_description: description,
    p_chart_type: chartType,
    p_query: query,
    p_shared: isShared,
  });
  if (error) return { error: error.message };
  revalidatePath('/reports');
  redirect(`/reports?custom=${data as string}`);
}

export async function toggleReportFavoriteAction(reportId: string): Promise<void> {
  const c = await getCrmContext();
  if (!c) return;
  await c.db.rpc('crm_toggle_report_favorite', { p_org: c.organizationId, p_report: reportId });
  revalidatePath('/reports');
}

export async function deleteReportAction(reportId: string): Promise<void> {
  const c = await getCrmContext();
  if (!c) return;
  await c.db.rpc('crm_delete_report', { p_org: c.organizationId, p_report: reportId });
  revalidatePath('/reports');
  redirect('/reports');
}
