export type BlueprintRole = 'owner' | 'admin' | 'manager' | 'employee';

export interface BlueprintTransitionBefore {
  roles?: BlueprintRole[];
  only_owner?: boolean;
}

export interface BlueprintTransitionDuring {
  mandatory_fields?: string[];
  require_note?: boolean;
  checklist?: string[];
  message?: string;
}

export interface BlueprintTransitionAfter {
  create_task?: { title: string; due_in_days: number };
  notify?: { title: string; body?: string };
}

export interface BlueprintTransition {
  id: string;
  name: string;
  from?: string;
  to: string;
  common?: boolean;
  before?: BlueprintTransitionBefore;
  during?: BlueprintTransitionDuring;
  after?: BlueprintTransitionAfter;
}

export interface BlueprintSla {
  state: string;
  hours: number;
  escalate_role?: 'owner' | 'admin' | 'manager';
  message?: string;
}

export interface BlueprintDefinition {
  states: string[];
  transitions: BlueprintTransition[];
  slas?: BlueprintSla[];
}

export interface BlueprintRecord {
  id: string;
  organization_id: string;
  name: string;
  module_key: string;
  stage_field: string;
  enabled: boolean;
  published_version: number | null;
  created_at: string;
  updated_at: string;
}

export interface BlueprintVersionRecord {
  id: string;
  blueprint_id: string;
  version: number;
  status: 'draft' | 'published' | 'archived';
  definition: BlueprintDefinition;
  created_at: string;
  published_at: string | null;
}

export const DEFAULT_LEAD_BLUEPRINT: BlueprintDefinition = {
  states: ['New', 'Qualified', 'Proposal', 'Won', 'Lost'],
  transitions: [
    {
      id: 'qualify',
      name: 'Qualify Lead',
      from: 'New',
      to: 'Qualified',
      before: { roles: ['owner', 'admin', 'manager', 'employee'] },
      during: {
        mandatory_fields: ['summary'],
        require_note: true,
        checklist: ['Verified budget', 'Confirmed decision maker'],
        message: 'Capture qualification notes before moving to Qualified.',
      },
      after: {
        create_task: { title: 'Schedule discovery call', due_in_days: 1 },
      },
    },
    {
      id: 'send_proposal',
      name: 'Send Proposal',
      from: 'Qualified',
      to: 'Proposal',
      before: { roles: ['owner', 'admin', 'manager', 'employee'], only_owner: true },
      during: {
        mandatory_fields: ['assigned_to'],
        checklist: ['Proposal pricing reviewed'],
      },
      after: {
        create_task: { title: 'Follow up on proposal', due_in_days: 2 },
        notify: { title: 'Proposal sent', body: 'A lead moved to Proposal stage.' },
      },
    },
    {
      id: 'close_won',
      name: 'Mark Won',
      from: 'Proposal',
      to: 'Won',
      before: { roles: ['owner', 'admin', 'manager'] },
      during: { require_note: true, message: 'Record final deal summary.' },
    },
    {
      id: 'mark_lost',
      name: 'Mark Lost',
      to: 'Lost',
      common: true,
      before: { roles: ['owner', 'admin', 'manager', 'employee'] },
      during: { require_note: true, message: 'Why was this lead lost?' },
    },
  ],
  slas: [
    { state: 'New', hours: 24, escalate_role: 'manager', message: 'New lead untouched for 24 hours.' },
    { state: 'Proposal', hours: 72, escalate_role: 'manager', message: 'Proposal pending for 72 hours.' },
  ],
};
