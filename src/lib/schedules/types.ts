export type ScheduleKind = 'hourly' | 'daily' | 'weekly' | 'date_field';

export interface ScheduleCronConfig {
  hour?: number;          // 0-23
  minute?: number;        // 0-59
  days_of_week?: number[]; // 0=Sun .. 6=Sat
  timezone?: string;
  module_key?: string;
  date_field?: string;    // for date_field trigger
  offset_days?: number;   // e.g. -3 = 3 days before, +2 = 2 days after
}

export interface BranchCondition {
  field: string;
  op: 'eq' | 'neq' | 'contains' | 'gt' | 'lt' | 'empty' | 'not_empty';
  value?: string;
}

export interface BranchAction {
  type: 'notify' | 'create_task' | 'assign_round_robin' | 'update_stage' | 'request_whatsapp';
  title?: string;
  body?: string;
  stage?: string;
  due_in_days?: number;
}

export interface WorkflowBranch {
  id: string;
  label: string;
  is_else?: boolean;
  match_op?: 'and' | 'or';
  conditions: BranchCondition[];
  actions: BranchAction[];
}

export interface ScheduledWorkflowRecord {
  id: string;
  organization_id: string;
  name: string;
  description: string | null;
  schedule_kind: ScheduleKind;
  cron_config: ScheduleCronConfig;
  branches: WorkflowBranch[];
  enabled: boolean;
  next_run_at: string | null;
  last_run_at: string | null;
  last_status: 'succeeded' | 'failed' | 'skipped' | null;
  created_at: string;
  updated_at: string;
}

export const DEFAULT_SCHEDULE_BRANCHES: WorkflowBranch[] = [
  {
    id: 'branch_hot',
    label: 'IF Lead is New & Website',
    match_op: 'and',
    conditions: [
      { field: 'stage', op: 'eq', value: 'New' },
      { field: 'source', op: 'eq', value: 'website' },
    ],
    actions: [
      { type: 'create_task', title: 'Priority follow-up on website lead', due_in_days: 0 },
      { type: 'notify', title: 'Stale website lead alert', body: 'A website lead needs immediate attention.' },
    ],
  },
  {
    id: 'branch_else',
    label: 'ELSE (All other matching records)',
    is_else: true,
    conditions: [],
    actions: [
      { type: 'notify', title: 'Daily pipeline check-in', body: 'Review open leads in your queue.' },
    ],
  },
];
