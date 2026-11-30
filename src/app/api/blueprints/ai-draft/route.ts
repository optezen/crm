import { NextResponse } from 'next/server';
import { getWorkspaceState } from '../../../../lib/workspace/service';
import type { BlueprintDefinition, BlueprintTransition } from '../../../../lib/blueprints/types';
import { validateBlueprint } from '../../../../lib/blueprints/validate';

function fallbackDraftFromPrompt(prompt: string, existingStates: string[]): { name: string; definition: BlueprintDefinition } {
  const arrowMatch = prompt.match(/([A-Za-z][A-Za-z0-9 /&-]+(?:\s*(?:->|→)\s*[A-Za-z][A-Za-z0-9 /&-]+)+)/);
  const states = arrowMatch
    ? arrowMatch[1].split(/\s*(?:->|→)\s*/).map((s) => s.trim()).filter(Boolean).slice(0, 12)
    : existingStates.length >= 2
      ? existingStates
      : ['New', 'Qualified', 'Proposal', 'Won', 'Lost'];

  const lower = prompt.toLowerCase();
  const requireManagerOnLast = lower.includes('manager') || lower.includes('approve');
  const requireNote = lower.includes('note') || lower.includes('reason');
  const requireSummary = lower.includes('summary') || lower.includes('budget');

  const transitions: BlueprintTransition[] = [];
  for (let i = 0; i < states.length - 1; i++) {
    const from = states[i];
    const to = states[i + 1];
    if (to.toLowerCase() === 'lost') continue;
    transitions.push({
      id: `tr_${i + 1}`,
      name: `Move to ${to}`,
      from,
      to,
      before: {
        roles: requireManagerOnLast && i === states.length - 2
          ? ['owner', 'admin', 'manager']
          : ['owner', 'admin', 'manager', 'employee'],
      },
      during: {
        mandatory_fields: requireSummary && i === 0 ? ['summary'] : [],
        require_note: requireNote || i === 0,
        checklist: lower.includes('checklist') || lower.includes('budget') ? ['Verified requirement', 'Confirmed timeline'] : [],
      },
      after: lower.includes('task') || lower.includes('follow')
        ? { create_task: { title: `Follow up on ${to}`, due_in_days: 1 } }
        : {},
    });
  }

  const lostState = states.find((s) => s.toLowerCase().includes('lost'));
  if (lostState) {
    transitions.push({
      id: 'mark_lost',
      name: `Mark ${lostState}`,
      to: lostState,
      common: true,
      before: { roles: ['owner', 'admin', 'manager', 'employee'] },
      during: { require_note: true, message: 'Capture the reason this record was lost.' },
    });
  }

  const slaMatch = prompt.match(/(\d+)\s*(?:h|hr|hrs|hour|hours)/i);
  const slas = slaMatch
    ? [{ state: states[0], hours: Math.max(1, Math.min(720, Number(slaMatch[1]))), escalate_role: 'manager' as const, message: `Record stayed in ${states[0]} past SLA.` }]
    : [];

  return {
    name: 'AI Drafted Blueprint',
    definition: { states, transitions, slas },
  };
}

export async function POST(req: Request) {
  const s = await getWorkspaceState();
  if (s.status !== 'ready') return NextResponse.json({ error: 'Not authenticated.' }, { status: 401 });
  if (s.role !== 'owner' && s.role !== 'admin') return NextResponse.json({ error: 'Only owners and admins can draft blueprints.' }, { status: 403 });

  const body = await req.json().catch(() => null);
  const prompt = typeof body?.prompt === 'string' ? body.prompt.trim() : '';
  const states: string[] = Array.isArray(body?.states) ? body.states : [];
  if (!prompt || prompt.length > 2000) return NextResponse.json({ error: 'Describe your process (1–2000 characters).' }, { status: 400 });

  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (apiKey) {
    try {
      const model = process.env.OPTIZEN_AI_MODEL || 'claude-3-5-sonnet-latest';
      const resp = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-api-key': apiKey,
          'anthropic-version': '2023-06-01',
        },
        body: JSON.stringify({
          model,
          max_tokens: 2048,
          system: 'Return ONLY valid JSON with shape {"name": string, "definition": {"states": string[], "transitions": [{"id": string, "name": string, "from"?: string, "to": string, "common"?: boolean, "before"?: {"roles"?: ("owner"|"admin"|"manager"|"employee")[], "only_owner"?: boolean}, "during"?: {"mandatory_fields"?: string[], "require_note"?: boolean, "checklist"?: string[], "message"?: string}, "after"?: {"create_task"?: {"title": string, "due_in_days": number}, "notify"?: {"title": string, "body"?: string}}}], "slas"?: [{"state": string, "hours": number, "escalate_role"?: "owner"|"admin"|"manager", "message"?: string}]}}. No markdown fences.',
          messages: [{ role: 'user', content: `Create an Optezen Process Blueprint for: ${prompt}` }],
        }),
      });
      if (resp.ok) {
        const data = await resp.json();
        const text = data?.content?.[0]?.text ?? '';
        const parsed = JSON.parse(text);
        if (parsed?.definition && validateBlueprint(parsed.definition).ok) {
          return NextResponse.json({ name: parsed.name || 'AI Drafted Blueprint', definition: parsed.definition, source: 'anthropic' });
        }
      }
    } catch {
      // fall through to deterministic parser
    }
  }

  const draft = fallbackDraftFromPrompt(prompt, states);
  const check = validateBlueprint(draft.definition);
  if (!check.ok) return NextResponse.json({ error: check.errors[0] }, { status: 400 });
  return NextResponse.json({ ...draft, source: 'structured_parser' });
}
