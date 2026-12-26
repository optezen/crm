import { NextResponse } from 'next/server';
import { supabaseServer } from '../../../../lib/supabase/server';
import {
  extractLocally,
  type ChecklistKey,
  type LiveExtraction,
} from '../../../../lib/onboarding/live-extract';
import { DEFAULT_GEMINI_MODEL } from '../../../../lib/ai/gemini';

export const maxDuration = 20;

const VALID_KEYS: ChecklistKey[] = [
  'leadSources',
  'teamAssignment',
  'stages',
  'followUps',
  'billingPayment',
  'offeringsAndStock',
  'reports',
];

function cleanStrings(arr: unknown, max: number, maxLen = 60): string[] {
  if (!Array.isArray(arr)) return [];
  return [...new Set(arr.map((v) => String(v ?? '').trim()).filter(Boolean).map((v) => v.slice(0, maxLen)))].slice(0, max);
}

export async function POST(request: Request) {
  let body: { transcript?: string; focusTopic?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
  }

  const transcript = String(body.transcript ?? '').trim().slice(0, 4000);
  const focusTopic = VALID_KEYS.includes(body.focusTopic as ChecklistKey)
    ? (body.focusTopic as ChecklistKey)
    : undefined;

  const local = extractLocally(transcript, focusTopic);
  if (transcript.split(/\s+/).filter(Boolean).length < 4) {
    return NextResponse.json({ extraction: local, source: 'local' });
  }

  const geminiKey = process.env.GEMINI_API_KEY;
  if (!geminiKey || (process.env.OPTIZEN_AI_PROVIDER && process.env.OPTIZEN_AI_PROVIDER.toLowerCase() !== 'gemini')) {
    return NextResponse.json({ extraction: local, source: 'local' });
  }

  try {
    const db = await supabaseServer();
    const { data: { user } } = await db.auth.getUser();
    if (!user) return NextResponse.json({ error: 'Sign in to continue.' }, { status: 401 });

    const model = process.env.GEMINI_MODEL || DEFAULT_GEMINI_MODEL;
    const systemPrompt =
      'You are Optezen CRM live onboarding listener. The user is speaking or typing naturally about their business in English, Hindi, or Hinglish. ' +
      'Extract what they said into structured CRM building blocks and return ONLY valid JSON matching this schema: ' +
      '{"businessName": string (empty if not mentioned), ' +
      '"stages": string[] (2 to 6 short sales/service steps in order, e.g. ["New enquiry", "Consult booked", "Package offered", "Paid"]), ' +
      '"leadSources": string[] (e.g. ["Instagram", "Facebook ads", "Website form", "Walk-in"]), ' +
      '"teamAssignment": string[] (short rules like ["Priya + Aman, turn by turn", "Dr. Neha: consults"]), ' +
      '"followUps": string[] (short rules like ["WhatsApp after 2 days, no reply", "Call before consult"]), ' +
      '"billingPayment": string | null (short payment rule if mentioned, else null), ' +
      '"inventoryItems": string[] (physical products/stock sold if mentioned), ' +
      '"offerings": string[] (services or packages sold), ' +
      '"reports": string[] (any requested reports/metrics), ' +
      '"highlights": string[] (6 to 18 EXACT verbatim substrings copied from the user transcript that you extracted information from), ' +
      '"operationsHints": {"appointments": boolean, "billing": boolean, "inventory": boolean}, ' +
      '"missingPrompt": {"key": "leadSources"|"teamAssignment"|"stages"|"followUps"|"billingPayment"|"offeringsAndStock"|"reports", "question": string} | null ' +
      '(Ask ONE short, warm, conversational follow-up question ONLY for the most important missing detail — in Hinglish if the user spoke Hinglish/Hindi, or clear English if they spoke English. If all core items are covered, return null)}.';

    const userPrompt = focusTopic
      ? `Transcript:\n${transcript}\n\nFocus the follow-up question on "${focusTopic}" if it is still missing.`
      : `Transcript:\n${transcript}`;

    const resp = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(geminiKey)}`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        signal: AbortSignal.timeout(12_000),
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemPrompt }] },
          contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
          generationConfig: { responseMimeType: 'application/json', temperature: 0.2 },
        }),
      },
    );

    if (!resp.ok) {
      return NextResponse.json({ extraction: local, source: 'local' });
    }

    const data = await resp.json();
    const raw = data?.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
    const parsed = JSON.parse(raw.replace(/^```json\s*|\s*```$/g, '').trim()) as Record<string, unknown>;

    const stages = cleanStrings(parsed.stages, 8, 40);
    const leadSources = cleanStrings(parsed.leadSources, 8, 40);
    const teamAssignment = cleanStrings(parsed.teamAssignment, 6, 55);
    const followUps = cleanStrings(parsed.followUps, 6, 55);
    const inventoryItems = cleanStrings(parsed.inventoryItems, 6, 40);
    const offerings = cleanStrings(parsed.offerings, 6, 40);
    const reports = cleanStrings(parsed.reports, 6, 40);
    const billingPayment =
      typeof parsed.billingPayment === 'string' && parsed.billingPayment.trim()
        ? parsed.billingPayment.trim().slice(0, 60)
        : local.billingPayment;

    const mergedStages = stages.length > 0 ? stages : local.stages;
    const mergedSources = leadSources.length > 0 ? leadSources : local.leadSources;
    const mergedTeam = teamAssignment.length > 0 ? teamAssignment : local.teamAssignment;
    const mergedFollowUps = followUps.length > 0 ? followUps : local.followUps;
    const mergedInventory = inventoryItems.length > 0 ? inventoryItems : local.inventoryItems;
    const mergedOfferings = offerings.length > 0 ? offerings : local.offerings;
    const mergedReports = reports.length > 0 ? reports : local.reports;

    const aiHighlights = cleanStrings(parsed.highlights, 20, 80).filter((h) =>
      transcript.toLowerCase().includes(h.toLowerCase()),
    );
    const highlights = [...new Set([...aiHighlights, ...local.highlights])].slice(0, 24);

    const covered: Record<ChecklistKey, boolean> = {
      leadSources: mergedSources.length > 0,
      teamAssignment: mergedTeam.length > 0,
      stages: mergedStages.length >= 2,
      followUps: mergedFollowUps.length > 0,
      billingPayment: Boolean(billingPayment),
      offeringsAndStock: mergedInventory.length > 0 || mergedOfferings.length > 0,
      reports: mergedReports.length > 0,
    };

    const rawPrompt = parsed.missingPrompt as { key?: unknown; question?: unknown } | null | undefined;
    let missingPrompt: LiveExtraction['missingPrompt'] = null;
    if (
      rawPrompt &&
      typeof rawPrompt === 'object' &&
      VALID_KEYS.includes(rawPrompt.key as ChecklistKey) &&
      typeof rawPrompt.question === 'string' &&
      rawPrompt.question.trim() &&
      !covered[rawPrompt.key as ChecklistKey]
    ) {
      missingPrompt = {
        key: rawPrompt.key as ChecklistKey,
        question: rawPrompt.question.trim().slice(0, 180),
      };
    } else if (local.missingPrompt && !covered[local.missingPrompt.key]) {
      missingPrompt = local.missingPrompt;
    }

    const rawOps = (parsed.operationsHints ?? {}) as Record<string, unknown>;
    const extraction: LiveExtraction = {
      businessName:
        typeof parsed.businessName === 'string' && parsed.businessName.trim()
          ? parsed.businessName.trim().slice(0, 60)
          : local.businessName,
      stages: mergedStages,
      leadSources: mergedSources,
      teamAssignment: mergedTeam,
      followUps: mergedFollowUps,
      billingPayment,
      inventoryItems: mergedInventory,
      offerings: mergedOfferings,
      reports: mergedReports,
      highlights,
      covered,
      missingPrompt,
      operationsHints: {
        appointments: Boolean(rawOps.appointments) || local.operationsHints.appointments,
        billing: Boolean(rawOps.billing) || local.operationsHints.billing,
        inventory: Boolean(rawOps.inventory) || local.operationsHints.inventory,
      },
    };

    return NextResponse.json({ extraction, source: 'gemini' });
  } catch {
    return NextResponse.json({ extraction: local, source: 'local' });
  }
}
