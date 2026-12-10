export const LEAD_MACROS = [
  {
    name: 'No Answer — Retry in 2d',
    note: 'Called lead — no answer. Scheduled callback in 2 days.',
    taskTitle: 'Retry call (no answer)',
    taskDueDays: 2,
  },
  {
    name: 'Left Voicemail — Follow up Tomorrow',
    note: 'Left voicemail with callback details.',
    taskTitle: 'Follow up after voicemail',
    taskDueDays: 1,
  },
  {
    name: 'Send Pricing — Check-in 3d',
    note: 'Shared pricing details with lead.',
    taskTitle: 'Follow up on pricing quote',
    taskDueDays: 3,
  },
] as const;

export type LeadMacro = (typeof LEAD_MACROS)[number];
