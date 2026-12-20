import { NextResponse } from 'next/server';
import type { BlueprintDefinition, BlueprintTransition } from '../../../../lib/blueprints/types';
import type { AutomationDefinition } from '../../../../lib/automation/types';
import { validateAutomation } from '../../../../lib/automation/validate';

export const maxDuration = 30;

export interface AiWorkflowSpec {
  name: string;
  description: string;
  definition: AutomationDefinition;
}

export interface AiWorkspacePlan {
  businessName: string;
  summary: string;
  pipelineStages: string[];
  customModules: {
    key: string;
    label: string;
    fields: {
      key: string;
      label: string;
      kind: 'text' | 'number' | 'date' | 'choice' | 'phone' | 'email' | 'currency' | 'yes_no';
      options?: string[];
      required?: boolean;
    }[];
  }[];
  blueprint: BlueprintDefinition;
  automations: AiWorkflowSpec[];
  recommendedDashboards: { name: string; metrics: string[] }[];
}

function slugKey(raw: string, fallback: string): string {
  const s = raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
  return s && !['overview', 'leads'].includes(s) ? s : fallback;
}

function fieldKey(raw: string, idx: number): string {
  const s = raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^[^a-z]+|_+$/g, '')
    .slice(0, 32);
  return s || `field_${idx + 1}`;
}

function defaultAutomations(businessName: string, connectedStage: string): AiWorkflowSpec[] {
  return [
    {
      name: 'Auto-Assign New Leads & Create First Call Task',
      description: 'Instantly distributes every incoming lead round-robin to active reps and schedules an immediate first call task.',
      definition: {
        trigger: { event: 'lead.created' },
        actions: [
          { type: 'assign_round_robin', roles: ['employee', 'manager'], only_if_unassigned: true },
          { type: 'create_task', title: 'First Call Attempt — {{lead.full_name}}', due_in_days: 0, owner: 'lead_assignee' },
          { type: 'notify', recipient: 'lead_assignee', title: 'New lead assigned: {{lead.full_name}}', body: 'Source: {{lead.source}}. Reach out promptly.' },
        ],
      },
    },
    {
      name: `2-Day Follow-Up After ${connectedStage}`,
      description: `When a lead transitions through the Blueprint into ${connectedStage}, waits 2 days (2880 min) then sends a WhatsApp check-in and schedules a follow-up call.`,
      definition: {
        trigger: { event: 'blueprint.transitioned' },
        match: {
          op: 'and',
          conditions: [{ field: 'lead.stage', op: 'eq', value: connectedStage }],
        },
        actions: [
          { type: 'wait', minutes: 2880 },
          {
            type: 'request_integration',
            channel: 'whatsapp',
            to: 'lead_contact',
            message: `Hi {{lead.full_name}}, checking in from ${businessName} following our recent conversation. Would you like to book your next step?`,
          },
          { type: 'create_task', title: `2-Day Check-In Call — {{lead.full_name}}`, due_in_days: 0, owner: 'lead_assignee' },
        ],
      },
    },
    {
      name: 'High-Priority Referral & Walk-in Alert',
      description: 'Immediately alerts the assigned rep whenever a high-intent referral or walk-in lead enters the CRM.',
      definition: {
        trigger: { event: 'lead.created' },
        match: {
          op: 'or',
          conditions: [
            { field: 'lead.source', op: 'eq', value: 'referral' },
            { field: 'lead.source', op: 'eq', value: 'walk_in' },
          ],
        },
        actions: [
          { type: 'notify', recipient: 'lead_assignee', title: 'Priority Lead: {{lead.full_name}}', body: 'High-intent {{lead.source}} lead requires priority follow-up.' },
        ],
      },
    },
  ];
}

function fallbackPlan(businessName: string, paragraph: string): AiWorkspacePlan {
  const lower = paragraph.toLowerCase();
  const isClinic =
    lower.includes('clinic') || lower.includes('patient') || lower.includes('doctor') || lower.includes('health') || lower.includes('dental');
  const isSalon =
    lower.includes('salon') || lower.includes('spa') || lower.includes('hair') || lower.includes('beauty') || lower.includes('massage');
  const isRealEstate =
    lower.includes('property') || lower.includes('real estate') || lower.includes('flat') || lower.includes('villa');
  const isHighVolumeCall =
    lower.includes('call attempt') || lower.includes('meta') || lower.includes('6000') || lower.includes('7000') || lower.includes('calling');

  const pipelineStages = isHighVolumeCall
    ? ['New', 'Call Attempt 1', 'Call Attempt 2', 'Call Attempt 3', 'Connected', 'Interested', 'Won', 'Lost']
    : isClinic
      ? ['New Inquiry', 'Call Attempt 1', 'Connected', 'Consultation Booked', 'Treatment Plan', 'Won', 'Lost']
      : isSalon
        ? ['New Inquiry', 'Connected', 'Appointment Booked', 'Visited', 'Package Member', 'Lost']
        : isRealEstate
          ? ['New Lead', 'Connected', 'Site Visit Scheduled', 'Site Visited', 'Negotiation', 'Won', 'Lost']
          : ['New', 'Contacted', 'Qualified', 'Demo', 'Proposal', 'Won', 'Lost'];

  const customModules: AiWorkspacePlan['customModules'] = isClinic
    ? [
        {
          key: 'patients',
          label: 'Patients',
          fields: [
            { key: 'patient_name', label: 'Patient Name', kind: 'text', required: true },
            { key: 'phone', label: 'Phone', kind: 'phone' },
            { key: 'treatment_type', label: 'Treatment Type', kind: 'choice', options: ['Consultation', 'Weight Loss', 'Gut Health', 'Dental', 'Follow-up'] },
            { key: 'next_visit', label: 'Next Visit Date', kind: 'date' },
          ],
        },
      ]
    : isSalon
      ? [
          {
            key: 'bookings',
            label: 'Bookings & Packages',
            fields: [
              { key: 'client_name', label: 'Client Name', kind: 'text', required: true },
              { key: 'service', label: 'Service', kind: 'choice', options: ['Haircut & Styling', 'Spa Therapy', 'Facial', 'Bridal Package', 'Membership'] },
              { key: 'stylist', label: 'Stylist / Therapist', kind: 'text' },
              { key: 'package_value', label: 'Package Value', kind: 'currency' },
            ],
          },
        ]
      : isRealEstate
        ? [
            {
              key: 'properties',
              label: 'Properties',
              fields: [
                { key: 'property_name', label: 'Property / Project', kind: 'text', required: true },
                { key: 'unit_type', label: 'Unit Type', kind: 'choice', options: ['1 BHK', '2 BHK', '3 BHK', 'Villa', 'Commercial'] },
                { key: 'budget', label: 'Budget', kind: 'currency' },
                { key: 'visit_date', label: 'Site Visit Date', kind: 'date' },
              ],
            },
          ]
        : [
            {
              key: 'projects',
              label: 'Client Projects',
              fields: [
                { key: 'project_name', label: 'Project Name', kind: 'text', required: true },
                { key: 'status', label: 'Status', kind: 'choice', options: ['Onboarding', 'In Progress', 'Review', 'Delivered'] },
                { key: 'budget', label: 'Budget', kind: 'currency' },
              ],
            },
          ];

  const transitions: BlueprintTransition[] = [];
  for (let i = 0; i < pipelineStages.length - 1; i++) {
    const from = pipelineStages[i];
    const to = pipelineStages[i + 1];
    if (to.toLowerCase() === 'lost') continue;
    transitions.push({
      id: `step_${i + 1}`,
      name: `Move to ${to}`,
      from,
      to,
      before: { roles: i === pipelineStages.length - 2 ? ['owner', 'admin', 'manager'] : ['owner', 'admin', 'manager', 'employee'] },
      during: {
        require_note: i === 0 || to.toLowerCase().includes('connected'),
        mandatory_fields: i === 0 ? ['summary'] : [],
        checklist: to.toLowerCase().includes('connected') ? ['Confirmed client requirement', 'Verified best callback time'] : undefined,
      },
      after: { create_task: { title: `Follow up (${to})`, due_in_days: 1 } },
    });
  }
  transitions.push({
    id: 'mark_lost',
    name: 'Mark Lost / Not Interested',
    to: pipelineStages[pipelineStages.length - 1],
    common: true,
    before: { roles: ['owner', 'admin', 'manager', 'employee'] },
    during: { require_note: true, message: 'Record why this lead did not convert.' },
  });

  const connectedStage =
    pipelineStages.find((s) => ['connected', 'contacted', 'qualified'].includes(s.toLowerCase())) ?? pipelineStages[1] ?? 'Contacted';

  return {
    businessName,
    summary: `Complete AI-architected CRM for ${businessName}: ${pipelineStages.length} pipeline stages, ${customModules.length} custom module(s), a live Process Blueprint with SLA alerts, and 3 pre-built automated workflows.`,
    pipelineStages,
    customModules,
    blueprint: {
      states: pipelineStages,
      transitions,
      slas: [
        { state: pipelineStages[0], hours: 4, escalate_role: 'manager', message: `New lead untouched for 4 hours at ${businessName}` },
        { state: connectedStage, hours: 48, escalate_role: 'manager', message: `Lead stuck in ${connectedStage} for 48 hours` },
      ],
    },
    automations: defaultAutomations(businessName, connectedStage),
    recommendedDashboards: [
      { name: 'Sales & Calling Overview', metrics: ['Leads by Stage', 'Leads by Source', 'Open Follow-ups by Rep'] },
      { name: 'Conversion & Revenue', metrics: ['Won vs Lost Funnel', 'Pipeline Stage Velocity'] },
    ],
  };
}

export async function POST(request: Request) {
  let body: { businessName?: string; paragraph?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
  }

  const businessName = (body.businessName ?? '').trim().slice(0, 80);
  const paragraph = (body.paragraph ?? '').trim();
  const wordCount = paragraph.split(/\s+/).filter(Boolean).length;

  if (!businessName) return NextResponse.json({ error: 'Please enter your business or organization name.' }, { status: 400 });
  if (wordCount < 10) return NextResponse.json({ error: 'Please write at least 10 words describing your business so AI can design your CRM.' }, { status: 400 });
  if (wordCount > 750) return NextResponse.json({ error: 'Please keep your business description within 700 words.' }, { status: 400 });

  const geminiKey = process.env.GEMINI_API_KEY;
  if (geminiKey) {
    try {
      const model = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
      const systemPrompt =
        'You are the Optezen CRM Enterprise Architect. Read the business description and design a complete CRM configuration BEFORE they start using it. Return ONLY valid JSON matching this schema: ' +
        '{"summary": string, "pipelineStages": string[] (5 to 8 stages, first is entry like New or New Inquiry, last is Lost; include Call Attempt 1/2/3 & Connected if they do outbound sales/calling), ' +
        '"customModules": [{"key": string, "label": string, "fields": [{"key": string, "label": string, "kind": "text"|"number"|"date"|"choice"|"phone"|"email"|"currency"|"yes_no", "options"?: string[], "required"?: boolean}]}] (1 to 3 modules), ' +
        '"blueprint": {"states": string[], "transitions": [{"id": string, "name": string, "from"?: string, "to": string, "common"?: boolean, "before"?: {"roles": ("owner"|"admin"|"manager"|"employee")[]}, "during"?: {"mandatory_fields"?: string[], "require_note"?: boolean, "checklist"?: string[], "message"?: string}, "after"?: {"create_task"?: {"title": string, "due_in_days": number}}}], "slas": [{"state": string, "hours": number, "escalate_role": "manager", "message": string}]}, ' +
        '"automations": [{"name": string, "description": string, "definition": {"trigger": {"event": "lead.created"|"lead.assigned"|"blueprint.transitioned"|"task.completed"}, "match"?: {"op": "and"|"or", "conditions": [{"field": "lead.stage"|"lead.source", "op": "eq"|"neq", "value": string}]}, "actions": [{"type": "assign_round_robin", "roles": ["employee","manager"], "only_if_unassigned": true} | {"type": "wait", "minutes": number} | {"type": "create_task", "title": string, "due_in_days": number, "owner": "lead_assignee"} | {"type": "notify", "recipient": "lead_assignee", "title": string, "body": string} | {"type": "request_integration", "channel": "whatsapp"|"email"|"sms", "to": "lead_contact", "message": string}]}}] (2 to 4 real executable workflows including at least one blueprint.transitioned delayed workflow with a wait step), ' +
        '"recommendedDashboards": [{"name": string, "metrics": string[]}]}.';

      const resp = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(geminiKey)}`,
        {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: systemPrompt }] },
            contents: [{ role: 'user', parts: [{ text: `Business Name: ${businessName}\n\nBusiness Description:\n${paragraph}` }] }],
            generationConfig: { responseMimeType: 'application/json', temperature: 0.25 },
          }),
        },
      );

      if (resp.ok) {
        const data = await resp.json();
        const raw = data?.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
        const parsed = JSON.parse(raw.replace(/^```json\s*|\s*```$/g, '').trim());
        const fb = fallbackPlan(businessName, paragraph);

        const stages: string[] =
          Array.isArray(parsed.pipelineStages) && parsed.pipelineStages.length >= 2
            ? parsed.pipelineStages.map((s: unknown) => String(s).trim()).filter(Boolean).slice(0, 10)
            : fb.pipelineStages;

        const customModules = Array.isArray(parsed.customModules)
          ? parsed.customModules.slice(0, 3).map((m: Record<string, unknown>, mi: number) => ({
              key: slugKey(String(m.key || m.label || `module-${mi + 1}`), `module-${mi + 1}`),
              label: String(m.label || `Module ${mi + 1}`).slice(0, 50),
              fields: Array.isArray(m.fields)
                ? m.fields.slice(0, 8).map((f: Record<string, unknown>, fi: number) => {
                    const kind = ['text', 'number', 'date', 'choice', 'phone', 'email', 'currency', 'yes_no'].includes(String(f.kind))
                      ? (String(f.kind) as AiWorkspacePlan['customModules'][0]['fields'][0]['kind'])
                      : 'text';
                    return {
                      key: fieldKey(String(f.key || f.label || ''), fi),
                      label: String(f.label || `Field ${fi + 1}`).slice(0, 50),
                      kind,
                      required: Boolean(f.required),
                      ...(kind === 'choice'
                        ? { options: Array.isArray(f.options) && f.options.length > 0 ? f.options.map(String).slice(0, 10) : ['Option 1', 'Option 2'] }
                        : {}),
                    };
                  })
                : [],
            }))
          : fb.customModules;

        const seen = new Set<string>();
        const bpStates = stages;
        const bpTransitions: BlueprintTransition[] = Array.isArray(parsed.blueprint?.transitions)
          ? parsed.blueprint.transitions
              .filter((t: Record<string, unknown>) => bpStates.includes(String(t.to)) && (t.common || bpStates.includes(String(t.from))))
              .map((t: Record<string, unknown>, idx: number) => {
                let id =
                  String(t.id || t.name || `tr_${idx + 1}`)
                    .toLowerCase()
                    .replace(/[^a-z0-9_-]+/g, '_')
                    .replace(/^_+|_+$/g, '')
                    .slice(0, 36) || `tr_${idx + 1}`;
                while (seen.has(id)) id = `${id}_${idx + 1}`.slice(0, 40);
                seen.add(id);
                return { ...t, id } as BlueprintTransition;
              })
          : fb.blueprint.transitions;

        // Validate every AI-generated automation against the real Automation Engine validator
        const validAutomations: AiWorkflowSpec[] = [];
        if (Array.isArray(parsed.automations)) {
          for (const a of parsed.automations.slice(0, 5)) {
            if (!a || typeof a !== 'object') continue;
            const check = validateAutomation((a as { definition?: unknown }).definition);
            if (check.ok) {
              validAutomations.push({
                name: String((a as { name?: unknown }).name || 'Automated Workflow').slice(0, 80),
                description: String((a as { description?: unknown }).description || 'Auto-generated from your business description.').slice(0, 240),
                definition: check.value,
              });
            }
          }
        }
        const connectedStage =
          stages.find((s) => ['connected', 'contacted', 'qualified'].includes(s.toLowerCase())) ?? stages[1] ?? stages[0];
        const automations = validAutomations.length > 0 ? validAutomations : defaultAutomations(businessName, connectedStage);

        const plan: AiWorkspacePlan = {
          businessName,
          summary: String(parsed.summary || fb.summary),
          pipelineStages: stages,
          customModules,
          blueprint: {
            states: bpStates,
            transitions: bpTransitions.length > 0 ? bpTransitions : fb.blueprint.transitions,
            slas: Array.isArray(parsed.blueprint?.slas)
              ? parsed.blueprint.slas.filter((s: Record<string, unknown>) => bpStates.includes(String(s.state)))
              : fb.blueprint.slas,
          },
          automations,
          recommendedDashboards:
            Array.isArray(parsed.recommendedDashboards) && parsed.recommendedDashboards.length > 0
              ? parsed.recommendedDashboards.slice(0, 3)
              : fb.recommendedDashboards,
        };
        return NextResponse.json({ plan, source: 'gemini' });
      }
    } catch {
      // fall through to smart architect fallback
    }
  }

  return NextResponse.json({ plan: fallbackPlan(businessName, paragraph), source: 'smart_architect' });
}
