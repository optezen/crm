import { callTerms, callStages, plans } from '../../../../../config/architect-plans';
import { supabaseServer } from '../../../../lib/supabase/server';
import { NextResponse } from 'next/server';
import type { BlueprintDefinition, BlueprintTransition } from '../../../../lib/blueprints/types';
import type { AutomationDefinition } from '../../../../lib/automation/types';
import type { OperationsConfig } from '../../../../lib/workspace/types';
import { validateOperations } from '../../../../lib/workspace/schema';
import { validateAutomation } from '../../../../lib/automation/validate';
import { extractLocally } from '../../../../lib/onboarding/live-extract';
import { DEFAULT_GEMINI_MODEL } from '../../../../lib/ai/gemini';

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
  leadSources?: string[];
  teamNotes?: string[];
  paymentSummary?: string;
  operations?: OperationsConfig;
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

function buildOperations(hints: { appointments: boolean; billing: boolean; inventory: boolean }): OperationsConfig | undefined {
  const raw: OperationsConfig = {};
  if (hints.appointments) {
    raw.appointments = { enabled: true, timezone: 'Asia/Kolkata', enforce_working_hours: false };
  }
  if (hints.billing) {
    raw.billing = {
      enabled: true,
      currency: 'INR',
      invoice_prefix: 'INV',
      default_due_days: 7,
      taxes: [{ key: 'gst', name: 'GST', rate: '18' }],
    };
  }
  if (hints.inventory) {
    raw.inventory = { enabled: true, allow_negative_stock: false };
  }
  if (Object.keys(raw).length === 0) return undefined;
  const checked = validateOperations(raw);
  return checked.ok ? checked.value : undefined;
}

function fallbackPlan(businessName: string, paragraph: string): AiWorkspacePlan {
  const lower = paragraph.toLowerCase();
  const matches = (term: string) => lower.includes(term);
  const local = extractLocally(paragraph);
  const resolvedName = businessName || local.businessName || 'My Business';
  const preset = plans.find(plan => plan.terms.some(matches)) ?? plans[plans.length - 1]!;
  const pipelineStages = callTerms.some(matches)
    ? callStages
    : local.stages.length >= 3
      ? [...local.stages, ...(local.stages.some((s) => s.toLowerCase() === 'lost') ? [] : ['Lost'])]
      : preset.stages;
  const customModules = preset.modules as AiWorkspacePlan['customModules'];
  const operations = buildOperations(local.operationsHints);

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
    businessName: resolvedName,
    summary: `We set up ${pipelineStages.length} stages${customModules.length ? `, ${customModules.length} ${customModules.length === 1 ? 'list' : 'lists'} of your own` : ''} and automatic follow-ups for ${resolvedName}. Check them below and change anything you like.`,
    pipelineStages,
    leadSources: local.leadSources,
    teamNotes: local.teamAssignment,
    paymentSummary: local.billingPayment ?? undefined,
    operations,
    customModules,
    blueprint: {
      states: pipelineStages,
      transitions,
      slas: [
        { state: pipelineStages[0], hours: 4, escalate_role: 'manager', message: `New lead untouched for 4 hours at ${resolvedName}` },
        { state: connectedStage, hours: 48, escalate_role: 'manager', message: `Lead stuck in ${connectedStage} for 48 hours` },
      ],
    },
    automations: defaultAutomations(resolvedName, connectedStage),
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

  const paragraph = (body.paragraph ?? '').trim();
  const localHint = extractLocally(paragraph);
  const businessName = ((body.businessName ?? '').trim() || localHint.businessName || 'My Business').slice(0, 80);
  const wordCount = paragraph.split(/\s+/).filter(Boolean).length;

  if (wordCount < 5) return NextResponse.json({ error: 'Tell us a little more (at least 5 words) so AI can build your CRM.' }, { status: 400 });
  if (wordCount > 750) return NextResponse.json({ error: 'Please keep your business description within 700 words.' }, { status: 400 });

  const geminiKey = process.env.GEMINI_API_KEY;
  if (geminiKey && (!process.env.OPTIZEN_AI_PROVIDER || process.env.OPTIZEN_AI_PROVIDER.toLowerCase() === 'gemini')) {
    const db = await supabaseServer();
    const { data: { user } } = await db.auth.getUser();
    if (!user) return NextResponse.json({ error: 'Sign in to continue.' }, { status: 401 });
    const { data: gate } = await db.rpc('ai_onboarding_reserve', { p_daily_calls: 30 });
    if (!gate?.allowed || !gate.id) return NextResponse.json({ error: 'AI setup is unavailable. Try again later.' }, { status: 429 });
    let input = 0, output = 0, succeeded = false;
    try {
      const model = process.env.GEMINI_MODEL || DEFAULT_GEMINI_MODEL;
      const systemPrompt =
        'You are the Optezen CRM Enterprise Architect. Read the business description (which may be in English, Hindi, or Hinglish) and design a complete CRM configuration BEFORE they start using it. Return ONLY valid JSON matching this schema: ' +
        '{"businessName": string (extracted or cleaned business name), "summary": string, "pipelineStages": string[] (4 to 8 stages, first is entry like New enquiry, last is Lost; include Call Attempt 1/2/3 & Connected if they do outbound sales/calling), ' +
        '"leadSources": string[], "teamNotes": string[], "paymentSummary": string, ' +
        '"operations": {"appointments": boolean, "billing": boolean, "inventory": boolean} (set true for each module the business needs), ' +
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
            contents: [{ role: 'user', parts: [{ text: `Business Name Hint: ${businessName}\n\nBusiness Description:\n${paragraph}` }] }],
            generationConfig: { responseMimeType: 'application/json', temperature: 0.25 },
          }),
        },
      );

      if (resp.ok) {
        const data = await resp.json();
        input = data.usageMetadata?.promptTokenCount ?? 0;
        output = data.usageMetadata?.candidatesTokenCount ?? 0;
        const raw = data?.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
        const parsed = JSON.parse(raw.replace(/^```json\s*|\s*```$/g, '').trim());
        const fb = fallbackPlan(businessName, paragraph);
        const finalName =
          typeof parsed.businessName === 'string' && parsed.businessName.trim().length >= 2
            ? parsed.businessName.trim().slice(0, 80)
            : fb.businessName;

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
        const automations = validAutomations.length > 0 ? validAutomations : defaultAutomations(finalName, connectedStage);

        const rawOps = parsed.operations as Record<string, unknown> | undefined;
        const operations = buildOperations({
          appointments: Boolean(rawOps?.appointments) || localHint.operationsHints.appointments,
          billing: Boolean(rawOps?.billing) || localHint.operationsHints.billing,
          inventory: Boolean(rawOps?.inventory) || localHint.operationsHints.inventory,
        });

        const plan: AiWorkspacePlan = {
          businessName: finalName,
          summary: String(parsed.summary || fb.summary),
          pipelineStages: stages,
          leadSources: Array.isArray(parsed.leadSources) && parsed.leadSources.length > 0
            ? parsed.leadSources.map(String).slice(0, 8)
            : fb.leadSources,
          teamNotes: Array.isArray(parsed.teamNotes) && parsed.teamNotes.length > 0
            ? parsed.teamNotes.map(String).slice(0, 6)
            : fb.teamNotes,
          paymentSummary: typeof parsed.paymentSummary === 'string' && parsed.paymentSummary.trim()
            ? parsed.paymentSummary.trim().slice(0, 120)
            : fb.paymentSummary,
          operations,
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
        succeeded = true;
        return NextResponse.json({ plan, source: 'gemini' });
      }
    } catch {
      // Provider unavailable. Return the local plan below.
    } finally {
      await db.rpc('ai_onboarding_settle', { p_id: gate.id, p_in: input, p_out: output, p_status: succeeded ? 'ok' : 'error' });
    }
  }

  return NextResponse.json({ plan: fallbackPlan(businessName, paragraph), source: 'smart_architect' });
}
