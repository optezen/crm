export const LEAD_MACROS = [
  {
    name: 'No Answer — Retry in 2d',
    label: 'No answer, retry in 2 days',
    note: 'Called, no answer. Scheduled callback in 2 days.',
    taskTitle: 'Retry call (no answer)',
    taskDueDays: 2,
  },
  {
    name: 'Left Voicemail — Follow up Tomorrow',
    label: 'Left voicemail, follow up tomorrow',
    note: 'Left voicemail with callback details.',
    taskTitle: 'Follow up after voicemail',
    taskDueDays: 1,
  },
  {
    name: 'Send Pricing — Check-in 3d',
    label: 'Sent pricing, check in after 3 days',
    note: 'Shared pricing details with lead.',
    taskTitle: 'Follow up on pricing quote',
    taskDueDays: 3,
  },
] as const;

export type LeadMacro = (typeof LEAD_MACROS)[number];
