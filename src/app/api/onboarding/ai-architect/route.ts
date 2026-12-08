import { NextResponse } from 'next/server';
import type { BlueprintDefinition, BlueprintTransition } from '../../../../lib/blueprints/types';

export const maxDuration = 30;

export interface AiWorkspacePlan {
  businessName: string;
  summary: string;
  pipelineStages: string[];
  customModules: {
    key: string;
    label: string;
    fields: { key: string; label: string; kind: 'text' | 'number' | 'date' | 'choice' | 'phone' | 'email' | 'currency' | 'yes_no'; options?: string[]; required?: boolean }[];
  }[];
  blueprint: BlueprintDefinition;
  recommendedAutomations: { name: string; description: string }[];
  recommendedDashboards: { name: string; metrics: string[] }[];
}

function slugKey(raw: string, fallback: string): string {
  const s = raw.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 32);
  return s && !['overview', 'leads'].includes(s) ? s : fallback;
}

function fieldKey(raw: string, idx: number): string {
  const s = raw.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^[^a-z]+|_+$/g, '').slice(0, 32);
  return s || `field_${idx + 1}`;
}

function fallbackPlan(businessName: string, paragraph: string): AiWorkspacePlan {
  const lower = paragraph.toLowerCase();
  const isClinic = lower.includes('clinic') || lower.includes('patient') || lower.includes('doctor') || lower.includes('health') || lower.includes('dental');
  const isSalon = lower.includes('salon') || lower.includes('spa') || lower.includes('hair') || lower.includes('beauty') || lower.includes('massage');
  const isRealEstate = lower.includes('property') || lower.includes('real estate') || lower.includes('flat') || lower.includes('villa');

  const pipelineStages = isClinic
    ? ['New Inquiry', 'Consultation Booked', 'Treatment Plan', 'Active Patient', 'Completed', 'Lost']
    : isSalon
      ? ['New Inquiry', 'Appointment Booked', 'Visited', 'Package Member', 'Lost']
      : isRealEstate
        ? ['New Lead', 'Site Visit Scheduled', 'Site Visited', 'Negotiation', 'Closed Won', 'Lost']
        : ['New', 'Qualified', 'Demo / Discovery', 'Proposal', 'Won', 'Lost'];

  const customModules: AiWorkspacePlan['customModules'] = isClinic
    ? [
        {
          key: 'patients',
          label: 'Patients',
          fields: [
            { key: 'patient_name', label: 'Patient Name', kind: 'text', required: true },
            { key: 'phone', label: 'Phone', kind: 'phone' },
            { key: 'treatment_type', label: 'Treatment Type', kind: 'choice', options: ['Consultation', 'Dental', 'Dermatology', 'Physio', 'Follow-up'] },
            { key: 'next_visit', label: 'Next Visit Date', kind: 'date' },
          ],
        },
      ]
    : isSalon
      ? [
          {
            key: 'appointments',
            label: 'Bookings & Packages',
            fields: [
              { key: 'client_name', label: 'Client Name', kind: 'text', required: true },
              { key: 'service', label: 'Service', kind: 'choice', options: ['Haircut & Styling', 'Spa Therapy', 'Facial', 'Bridal Package', 'Membership'] },
              { key: 'stylist', label: 'Stylist / Therapist', kind: 'text' },
              { key: 'package_value', label: 'Package Value', kind: 'currency' },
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
      during: { require_note: i === 0, mandatory_fields: i === 0 ? ['summary'] : [] },
      after: { create_task: { title: `Follow up on ${to}`, due_in_days: 1 } },
    });
  }
  transitions.push({
    id: 'mark_lost',
    name: 'Mark Lost',
    to: pipelineStages[pipelineStages.length - 1],
    common: true,
    before: { roles: ['owner', 'admin', 'manager', 'employee'] },
    during: { require_note: true, message: 'Record why this lead did not convert.' },
  });

  return {
    businessName,
    summary: `Tailored Optezen CRM for ${businessName} with ${pipelineStages.length} pipeline stages, ${customModules.length} custom module(s), an automated Process Blueprint, and SLA tracking.`,
    pipelineStages,
    customModules,
    blueprint: {
      states: pipelineStages,
      transitions,
      slas: [{ state: pipelineStages[0], hours: 24, escalate_role: 'manager', message: `New lead untouched for 24 hours.` }],
    },
    recommendedAutomations: [
      { name: 'Instant Round-Robin Assignment', description: 'Automatically assign incoming leads evenly across active team members.' },
      { name: '24-Hour Follow-Up Reminder', description: 'Create a follow-up task whenever a new lead enters the pipeline.' },
    ],
    recommendedDashboards: [
      { name: 'Executive Overview', metrics: ['Leads by Stage', 'Conversion Rate', 'Weighted Deal Forecast', 'Overdue Follow-ups'] },
    ],
  };
}

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const businessName = typeof body?.businessName === 'string' ? body.businessName.trim() : '';
  const paragraph = typeof body?.paragraph === 'string' ? body.paragraph.trim() : '';
  if (businessName.length < 2 || businessName.length > 80) {
    return NextResponse.json({ error: 'Enter a business name (2–80 characters).' }, { status: 400 });
  }
  if (paragraph.length < 20 || paragraph.length > 5000) {
    return NextResponse.json({ error: 'Describe your business in 20–5,000 characters (~700 words max).' }, { status: 400 });
  }

  const geminiKey = process.env.GEMINI_API_KEY;
  if (geminiKey) {
    try {
      const model = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
      const systemPrompt =
        'You are Optezen CRM Architect AI. Read the enterprise business description and design a complete CRM workspace. Return ONLY valid JSON (no markdown fences) with shape: {"summary": string, "pipelineStages": string[] (4 to 7 stages ending with "Lost"), "customModules": [{"key": string, "label": string, "fields": [{"key": string, "label": string, "kind": "text"|"number"|"date"|"choice"|"phone"|"email"|"currency"|"yes_no", "options"?: string[], "required"?: boolean}]}] (1 to 3 modules), "blueprint": {"states": string[], "transitions": [{"id": string, "name": string, "from"?: string, "to": string, "common"?: boolean, "before"?: {"roles": ("owner"|"admin"|"manager"|"employee")[]}, "during"?: {"mandatory_fields"?: string[], "require_note"?: boolean, "checklist"?: string[], "message"?: string}, "after"?: {"create_task"?: {"title": string, "due_in_days": number}}}], "slas": [{"state": string, "hours": number, "escalate_role": "manager", "message": string}]}, "recommendedAutomations": [{"name": string, "description": string}], "recommendedDashboards": [{"name": string, "metrics": string[]}]}.';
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
        const stages: string[] = Array.isArray(parsed.pipelineStages) && parsed.pipelineStages.length >= 2
          ? parsed.pipelineStages.map((s: unknown) => String(s).trim()).filter(Boolean).slice(0, 10)
          : fallbackPlan(businessName, paragraph).pipelineStages;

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
                      ...(kind === 'choice' ? { options: Array.isArray(f.options) && f.options.length > 0 ? f.options.map(String).slice(0, 10) : ['Option 1', 'Option 2'] } : {}),
                    };
                  })
                : [],
            }))
          : [];

        const seen = new Set<string>();
        const bpStates = stages;
        const bpTransitions: BlueprintTransition[] = Array.isArray(parsed.blueprint?.transitions)
          ? parsed.blueprint.transitions
              .filter((t: Record<string, unknown>) => bpStates.includes(String(t.to)) && (t.common || bpStates.includes(String(t.from))))
              .map((t: Record<string, unknown>, idx: number) => {
                let id = String(t.id || t.name || `tr_${idx + 1}`).toLowerCase().replace(/[^a-z0-9_-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 36) || `tr_${idx + 1}`;
                while (seen.has(id)) id = `${id}_${idx + 1}`.slice(0, 40);
                seen.add(id);
                return { ...t, id } as BlueprintTransition;
              })
          : fallbackPlan(businessName, paragraph).blueprint.transitions;

        const plan: AiWorkspacePlan = {
          businessName,
          summary: String(parsed.summary || `AI-architected Optezen CRM for ${businessName}.`),
          pipelineStages: stages,
          customModules,
          blueprint: {
            states: bpStates,
            transitions: bpTransitions.length > 0 ? bpTransitions : fallbackPlan(businessName, paragraph).blueprint.transitions,
            slas: Array.isArray(parsed.blueprint?.slas)
              ? parsed.blueprint.slas.filter((s: Record<string, unknown>) => bpStates.includes(String(s.state)))
              : [],
          },
          recommendedAutomations: Array.isArray(parsed.recommendedAutomations) ? parsed.recommendedAutomations.slice(0, 4) : [],
          recommendedDashboards: Array.isArray(parsed.recommendedDashboards) ? parsed.recommendedDashboards.slice(0, 3) : [],
        };
        return NextResponse.json({ plan, source: 'gemini' });
      }
    } catch {
      // fall through to smart fallback
    }
  }

  return NextResponse.json({ plan: fallbackPlan(businessName, paragraph), source: 'smart_architect' });
}
