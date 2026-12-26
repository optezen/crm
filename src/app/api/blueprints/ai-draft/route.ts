import { NextResponse } from 'next/server';
import { getWorkspaceState } from '../../../../lib/workspace/service';
import type { BlueprintDefinition, BlueprintTransition } from '../../../../lib/blueprints/types';
import { DEFAULT_MODEL, modelOptions } from '../../../../lib/ai/anthropic';
import { validateBlueprint } from '../../../../lib/blueprints/validate';

export const maxDuration = 30;

function applyIncrementalEdit(prompt: string, current: BlueprintDefinition): { definition: BlueprintDefinition; reply: string } | null {
  const def: BlueprintDefinition = {
    states: [...current.states],
    transitions: current.transitions.map((t) => ({ ...t })),
    slas: [...(current.slas ?? [])],
  };
  const lower = prompt.toLowerCase().trim();
  const findState = (raw: string) => {
    const clean = raw.trim().replace(/^["']|["']$/g, '');
    return def.states.find((s) => s.toLowerCase() === clean.toLowerCase()) ?? clean;
  };

  // 1. "add stage X after Y" or "add stage X"
  const addStage = prompt.match(/add\s+(?:a\s+)?(?:stage|state)\s+(?:called\s+)?["']?([A-Za-z0-9 /&]+?)["']?(?:\s+after\s+["']?([A-Za-z0-9 /&]+?)["']?)?[.!]?$/i);
  if (addStage) {
    const newState = addStage[1].trim();
    const afterState = addStage[2] ? findState(addStage[2]) : null;
    if (!def.states.some((s) => s.toLowerCase() === newState.toLowerCase())) {
      if (afterState && def.states.includes(afterState)) {
        const idx = def.states.indexOf(afterState);
        def.states.splice(idx + 1, 0, newState);
      } else {
        def.states.push(newState);
      }
    }
    if (afterState && def.states.includes(afterState) && afterState !== newState) {
      def.transitions.push({
        id: `tr_${Date.now().toString(36)}`,
        name: `Move to ${newState}`,
        from: afterState,
        to: newState,
        before: { roles: ['owner', 'admin', 'manager', 'employee'] },
        during: {},
        after: {},
      });
      return { definition: def, reply: `Added stage "${newState}" and connected ${afterState} → ${newState}.` };
    }
    return { definition: def, reply: `Added stage "${newState}".` };
  }

  // 2. "connect A to B"
  const conn = prompt.match(/connect\s+["']?([A-Za-z0-9 /&]+?)["']?\s+(?:to|->|→)\s+["']?([A-Za-z0-9 /&]+?)["']?[.!]?$/i);
  if (conn) {
    const from = findState(conn[1]);
    const to = findState(conn[2]);
    if (!def.states.includes(from)) def.states.push(from);
    if (!def.states.includes(to)) def.states.push(to);
    if (from !== to) {
      def.transitions.push({
        id: `tr_${Date.now().toString(36)}`,
        name: `Move to ${to}`,
        from,
        to,
        before: { roles: ['owner', 'admin', 'manager', 'employee'] },
        during: {},
        after: {},
      });
      return { definition: def, reply: `Connected ${from} → ${to}.` };
    }
  }

  // 3. "remove stage X" / "delete stage X"
  const rem = prompt.match(/(?:remove|delete)\s+(?:stage|state)\s+["']?([A-Za-z0-9 /&]+?)["']?[.!]?$/i);
  if (rem) {
    const target = findState(rem[1]);
    if (def.states.includes(target) && def.states.length > 2) {
      def.states = def.states.filter((s) => s !== target);
      def.transitions = def.transitions.filter((t) => t.from !== target && t.to !== target);
      def.slas = (def.slas ?? []).filter((s) => s.state !== target);
      return { definition: def, reply: `Removed stage "${target}" and its transitions.` };
    }
  }

  // 4. "add Xh SLA on Y" / "escalate Y after X hours"
  const slaM = prompt.match(/(?:escalate|sla)\s+["']?([A-Za-z0-9 /&]+?)["']?\s+(?:after|in|for)?\s*(\d+)\s*(?:h|hr|hrs|hour|hours)/i);
  if (slaM) {
    const st = findState(slaM[1]);
    const hours = Math.max(1, Math.min(720, Number(slaM[2])));
    if (def.states.includes(st)) {
      def.slas = [...(def.slas ?? []).filter((s) => s.state !== st), { state: st, hours, escalate_role: 'manager', message: `Stayed in ${st} past ${hours}h.` }];
      return { definition: def, reply: `Set a ${hours}h SLA escalation on "${st}".` };
    }
  }

  // 5. "require note before X" / "manager approve X"
  if (lower.includes('require note') || lower.includes('manager')) {
    const matchedState = def.states.find((s) => lower.includes(s.toLowerCase()));
    if (matchedState) {
      let touched = 0;
      def.transitions = def.transitions.map((t) => {
        if (t.to !== matchedState) return t;
        touched++;
        return {
          ...t,
          before: lower.includes('manager') ? { ...t.before, roles: ['owner', 'admin', 'manager'] } : t.before,
          during: lower.includes('note') ? { ...t.during, require_note: true } : t.during,
        };
      });
      if (touched > 0) return { definition: def, reply: `Updated transition rule(s) entering "${matchedState}".` };
    }
  }

  return null;
}

function fallbackDraftFromPrompt(prompt: string, existingStates: string[]): { name: string; definition: BlueprintDefinition; reply: string } {
  const arrowMatch = prompt.match(/([A-Za-z][A-Za-z0-9 /&]+(?:\s*(?:->|→)\s*[A-Za-z][A-Za-z0-9 /&]+)+)/);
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
    reply: `Drafted ${states.length} stages (${states.join(' → ')}) and ${transitions.length} transitions.`,
  };
}

export async function POST(req: Request) {
  const s = await getWorkspaceState();
  if (s.status !== 'ready') return NextResponse.json({ error: 'Not authenticated.' }, { status: 401 });
  if (s.role !== 'owner' && s.role !== 'admin') return NextResponse.json({ error: 'Only owners and admins can draft blueprints.' }, { status: 403 });

  const body = await req.json().catch(() => null);
  const prompt = typeof body?.prompt === 'string' ? body.prompt.trim() : '';
  const states: string[] = Array.isArray(body?.states) ? body.states : [];
  const currentDefinition: BlueprintDefinition | null = body?.currentDefinition ?? null;
  if (!prompt || prompt.length > 2000) return NextResponse.json({ error: 'Describe your process (1–2000 characters).' }, { status: 400 });

  const systemPrompt =
    'You are Optezen CRM Blueprint AI. Return ONLY valid JSON (no markdown fences) with shape {"name": string, "reply": string, "definition": {"states": string[], "transitions": [{"id": string, "name": string, "from"?: string, "to": string, "common"?: boolean, "before"?: {"roles"?: ("owner"|"admin"|"manager"|"employee")[], "only_owner"?: boolean}, "during"?: {"mandatory_fields"?: string[], "require_note"?: boolean, "checklist"?: string[], "message"?: string}, "after"?: {"create_task"?: {"title": string, "due_in_days": number}, "notify"?: {"title": string, "body"?: string}}}], "slas"?: [{"state": string, "hours": number, "escalate_role"?: "owner"|"admin"|"manager", "message"?: string}]}}. Every transition id must match ^[a-z0-9_-]{1,40}$. Every transition from/to must be in states (except common transitions omit from). A transition may have the same from and to when the record should stay in its state. If currentDefinition is provided, modify it according to the user request while keeping existing stages/transitions unless asked to remove them.';
  const userMessage = currentDefinition
    ? `Current Blueprint: ${JSON.stringify(currentDefinition)}\n\nUser request: ${prompt}`
    : `Create an Optezen Process Blueprint for: ${prompt}`;

  // 1. Gemini API (free tier supported via GEMINI_API_KEY)
  const geminiKey = process.env.GEMINI_API_KEY;
  if (geminiKey) {
    try {
      const model = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
      const resp = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(geminiKey)}`,
        {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: systemPrompt }] },
            contents: [{ role: 'user', parts: [{ text: userMessage }] }],
            generationConfig: { responseMimeType: 'application/json', temperature: 0.2 },
          }),
        },
      );
      if (!resp.ok) {
        const errBody = await resp.text().catch(() => '');
        return NextResponse.json({ error: `Gemini API error (${resp.status}): ${errBody.slice(0, 200)}` }, { status: 502 });
      }
      const data = await resp.json();
      const raw = data?.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
      const cleaned = raw.replace(/^```json\s*|\s*```$/g, '').trim();
      const parsed = JSON.parse(cleaned);
      if (parsed?.definition) {
        // Normalize transition IDs so Gemini's camelCase/spaces always pass validation
        const seen = new Set<string>();
        const normDef: BlueprintDefinition = {
          states: Array.isArray(parsed.definition.states) ? parsed.definition.states.map((x: unknown) => String(x).trim()).filter(Boolean) : [],
          transitions: Array.isArray(parsed.definition.transitions)
            ? parsed.definition.transitions.map((t: Record<string, unknown>, idx: number) => {
                let id = String(t.id || t.name || `tr_${idx + 1}`).toLowerCase().replace(/[^a-z0-9_-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 36) || `tr_${idx + 1}`;
                while (seen.has(id)) id = `${id}_${idx + 1}`.slice(0, 40);
                seen.add(id);
                return { ...t, id } as BlueprintTransition;
              })
            : [],
          slas: Array.isArray(parsed.definition.slas) ? parsed.definition.slas : [],
        };
        const v = validateBlueprint(normDef);
        if (v.ok) {
          return NextResponse.json({
            name: parsed.name,
            reply: parsed.reply || 'Updated Blueprint with Gemini AI.',
            definition: normDef,
            source: 'gemini',
          });
        }
        return NextResponse.json({ error: `Gemini draft invalid: ${v.errors[0]}` }, { status: 422 });
      }
    } catch (err) {
      return NextResponse.json({ error: `Gemini parse error: ${err instanceof Error ? err.message : 'unknown'}` }, { status: 502 });
    }
  }

  // 2. Anthropic API (ANTHROPIC_API_KEY)
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (apiKey) {
    try {
      const model = process.env.OPTIZEN_AI_MODEL || DEFAULT_MODEL;
      const resp = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-api-key': apiKey,
          'anthropic-version': '2023-06-01',
        },
        body: JSON.stringify({
          model,
          max_tokens: 8192,
          ...modelOptions(model),
          system: systemPrompt,
          messages: [{ role: 'user', content: userMessage }],
        }),
      });
      if (resp.ok) {
        const data = await resp.json();
        const text: string = (data?.content ?? []).find((b: { type?: string }) => b.type === 'text')?.text ?? '';
        const parsed = JSON.parse(text.replace(/^\s*```(?:json)?\s*|\s*```\s*$/g, ''));
        if (parsed?.definition && validateBlueprint(parsed.definition).ok) {
          return NextResponse.json({ name: parsed.name, reply: parsed.reply || 'Updated Blueprint.', definition: parsed.definition, source: 'anthropic' });
        }
      }
    } catch {
      // fall through
    }
  }

  // Try incremental conversational edit first if we have a current Blueprint
  if (currentDefinition) {
    const edited = applyIncrementalEdit(prompt, currentDefinition);
    if (edited && validateBlueprint(edited.definition).ok) {
      return NextResponse.json({ definition: edited.definition, reply: edited.reply, source: 'incremental' });
    }
  }

  const draft = fallbackDraftFromPrompt(prompt, states);
  const check = validateBlueprint(draft.definition);
  if (!check.ok) return NextResponse.json({ error: check.errors[0] }, { status: 400 });
  return NextResponse.json({ ...draft, source: 'structured_parser' });
}
