import { NextResponse } from 'next/server';
import { getWorkspaceState } from '../../../../lib/workspace/service';
import type { ScheduleCronConfig, ScheduleKind, WorkflowBranch } from '../../../../lib/schedules/types';
import { validateSchedule } from '../../../../lib/schedules/evaluate';

function fallbackScheduleDraft(prompt: string): {
  name: string;
  schedule_kind: ScheduleKind;
  cron_config: ScheduleCronConfig;
  branches: WorkflowBranch[];
} {
  const lower = prompt.toLowerCase();
  const schedule_kind: ScheduleKind = lower.includes('hour')
    ? 'hourly'
    : lower.includes('week') || lower.includes('monday')
      ? 'weekly'
      : lower.includes('before') || lower.includes('renewal') || lower.includes('date')
        ? 'date_field'
        : 'daily';

  const hourMatch = prompt.match(/(\d{1,2})\s*(am|pm)/i);
  let hour = 9;
  if (hourMatch) {
    hour = Number(hourMatch[1]) % 12;
    if (hourMatch[2].toLowerCase() === 'pm') hour += 12;
  }

  const cron_config: ScheduleCronConfig =
    schedule_kind === 'date_field'
      ? { date_field: 'renewal_date', offset_days: -3 }
      : { hour, minute: 0 };

  const branches: WorkflowBranch[] = [
    {
      id: 'if_branch',
      label: 'IF Primary Condition Matches',
      match_op: 'and',
      conditions: [
        { field: 'stage', op: 'eq', value: lower.includes('proposal') ? 'Proposal' : 'New' },
      ],
      actions: [
        lower.includes('task') || lower.includes('follow')
          ? { type: 'create_task', title: 'Scheduled follow-up task', due_in_days: 0 }
          : { type: 'notify', title: 'Scheduled workflow alert', body: prompt.slice(0, 140) },
      ],
    },
    {
      id: 'else_branch',
      label: 'ELSE (Fallback)',
      is_else: true,
      conditions: [],
      actions: [{ type: 'notify', title: 'Fallback notification', body: 'No primary branch matched.' }],
    },
  ];

  return { name: 'AI Drafted Schedule', schedule_kind, cron_config, branches };
}

export async function POST(req: Request) {
  const s = await getWorkspaceState();
  if (s.status !== 'ready') return NextResponse.json({ error: 'Not authenticated.' }, { status: 401 });
  if (s.role !== 'owner' && s.role !== 'admin') return NextResponse.json({ error: 'Only owners and admins can draft schedules.' }, { status: 403 });

  const body = await req.json().catch(() => null);
  const prompt = typeof body?.prompt === 'string' ? body.prompt.trim() : '';
  if (!prompt || prompt.length > 2000) return NextResponse.json({ error: 'Describe your schedule (1–2000 characters).' }, { status: 400 });

  const draft = fallbackScheduleDraft(prompt);
  const check = validateSchedule(draft);
  if (!check.ok) return NextResponse.json({ error: check.errors[0] }, { status: 400 });
  return NextResponse.json(draft);
}
