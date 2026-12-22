'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { getCrmContext } from '../../../lib/crm/context';
import type { FormState } from '../../../components/ui/ActionForm';

const str = (f: FormData, k: string) => (typeof f.get(k) === 'string' ? (f.get(k) as string).trim() : '');
const parseTags = (raw: string) => raw.split(',').map(t => t.trim()).filter(Boolean).slice(0, 10);

export async function createTaskV2Action(_: FormState, f: FormData): Promise<FormState> {
  const c = await getCrmContext();
  if (!c) return { error: 'Your session has ended. Please sign in again.' };
  const title = str(f, 'title');
  const dueDate = str(f, 'dueDate');
  if (!title) return { error: 'Enter a task subject.' };
  if (!dueDate) return { error: 'Choose a due date.' };

  const reminderRaw = str(f, 'reminderAt');
  const { error } = await c.db.rpc('crm_create_task_v2', {
    p_org: c.organizationId,
    p_title: title,
    p_due: dueDate,
    p_owner: str(f, 'ownerId') || null,
    p_priority: str(f, 'priority') || 'normal',
    p_task_status: str(f, 'taskStatus') || 'not_started',
    p_description: str(f, 'description') || null,
    p_lead_id: str(f, 'leadId') || null,
    p_contact_id: str(f, 'contactId') || null,
    p_deal_id: str(f, 'dealId') || null,
    p_account_id: str(f, 'accountId') || null,
    p_repeat_rule: str(f, 'repeatRule') || null,
    p_reminder_at: reminderRaw ? new Date(reminderRaw).toISOString() : null,
    p_tags: parseTags(str(f, 'tags')),
  });
  if (error) return { error: error.message };
  revalidatePath('/tasks', 'layout');
  revalidatePath('/work', 'layout');
  return { ok: 'Task created.' };
}

export async function updateTaskAction(_: FormState, f: FormData): Promise<FormState> {
  const c = await getCrmContext();
  if (!c) return { error: 'Your session has ended. Please sign in again.' };
  const taskId = str(f, 'taskId');
  const reminderRaw = str(f, 'reminderAt');
  const { error } = await c.db.rpc('crm_update_task', {
    p_org: c.organizationId,
    p_task: taskId,
    p_title: str(f, 'title') || null,
    p_due: str(f, 'dueDate') || null,
    p_owner: str(f, 'ownerId') || null,
    p_priority: str(f, 'priority') || null,
    p_task_status: str(f, 'taskStatus') || null,
    p_description: f.has('description') ? str(f, 'description') : null,
    p_repeat_rule: f.has('repeatRule') ? str(f, 'repeatRule') : null,
    p_reminder_at: reminderRaw ? new Date(reminderRaw).toISOString() : null,
    p_tags: f.has('tags') ? parseTags(str(f, 'tags')) : null,
  });
  if (error) return { error: error.message };
  revalidatePath('/tasks', 'layout');
  revalidatePath(`/tasks/${taskId}`);
  return { ok: 'Task updated.' };
}

export async function addTaskNoteAction(_: FormState, f: FormData): Promise<FormState> {
  const c = await getCrmContext();
  if (!c) return { error: 'Your session has ended. Please sign in again.' };
  const taskId = str(f, 'taskId');
  const { error } = await c.db.rpc('crm_add_task_note', {
    p_org: c.organizationId,
    p_task: taskId,
    p_body: str(f, 'body'),
  });
  if (error) return { error: error.message };
  revalidatePath(`/tasks/${taskId}`);
  return { ok: 'Note added.' };
}

export async function deleteTaskAction(taskId: string): Promise<FormState> {
  const c = await getCrmContext();
  if (!c) return { error: 'Your session has ended. Please sign in again.' };
  const { error } = await c.db.rpc('crm_delete_task', { p_org: c.organizationId, p_task: taskId });
  if (error) return { error: error.message };
  revalidatePath('/tasks', 'layout');
  redirect('/tasks');
}

export async function bulkTasksAction(
  ids: string[],
  op: { taskStatus?: string; priority?: string; ownerId?: string; delete?: boolean }
): Promise<FormState> {
  const c = await getCrmContext();
  if (!c) return { error: 'Your session has ended. Please sign in again.' };
  if (!Array.isArray(ids) || ids.length === 0 || ids.length > 100) return { error: 'Select between 1 and 100 tasks.' };

  let done = 0;
  const bad: string[] = [];
  for (let i = 0; i < ids.length; i += 10) {
    await Promise.all(ids.slice(i, i + 10).map(async id => {
      const { error } = op.delete
        ? await c.db.rpc('crm_delete_task', { p_org: c.organizationId, p_task: id })
        : await c.db.rpc('crm_update_task', {
            p_org: c.organizationId,
            p_task: id,
            p_task_status: op.taskStatus ?? null,
            p_priority: op.priority ?? null,
            p_owner: op.ownerId ?? null,
          });
      if (error) bad.push(error.message); else done++;
    }));
  }
  revalidatePath('/tasks', 'layout');
  revalidatePath('/work', 'layout');
  if (done === 0) return { error: bad[0] ?? 'Nothing changed.' };
  return { ok: `${done} task${done === 1 ? '' : 's'} ${op.delete ? 'deleted' : 'updated'}.${bad.length ? ` ${bad.length} skipped: ${bad[0]}` : ''}` };
}
