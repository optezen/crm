// Pure live-extraction and transcript-highlighting helpers for Optezen's voice/text onboarding.
// Zero framework imports so it runs identically in browser, server routes, and node:test.

export type ChecklistKey =
  | 'leadSources'
  | 'teamAssignment'
  | 'stages'
  | 'followUps'
  | 'billingPayment'
  | 'offeringsAndStock'
  | 'reports';

export interface LiveExtraction {
  businessName: string;
  stages: string[];
  leadSources: string[];
  teamAssignment: string[];
  followUps: string[];
  billingPayment: string | null;
  inventoryItems: string[];
  offerings: string[];
  reports: string[];
  highlights: string[];
  covered: Record<ChecklistKey, boolean>;
  missingPrompt: { key: ChecklistKey; question: string } | null;
  operationsHints: {
    appointments: boolean;
    billing: boolean;
    inventory: boolean;
  };
}

export const CHECKLIST_ITEMS: { key: ChecklistKey; label: string; optional?: boolean }[] = [
  { key: 'leadSources', label: 'Where leads come from' },
  { key: 'teamAssignment', label: 'Who handles them' },
  { key: 'stages', label: 'Your steps' },
  { key: 'followUps', label: 'Follow-ups' },
  { key: 'billingPayment', label: 'How you take payment' },
  { key: 'offeringsAndStock', label: 'What you sell' },
  { key: 'reports', label: 'Reports you want (optional)', optional: true },
];

export interface TranscriptSegment {
  text: string;
  highlighted: boolean;
}

/** Splits a transcript into plain and highlighted segments using longest-match, non-overlapping case-insensitive matching. */
export function highlightTranscript(transcript: string, highlights: readonly string[]): TranscriptSegment[] {
  if (!transcript) return [];
  const terms = [...new Set(highlights.map((h) => h.trim()).filter((h) => h.length >= 2))]
    .sort((a, b) => b.length - a.length);
  if (terms.length === 0) return [{ text: transcript, highlighted: false }];

  const lower = transcript.toLowerCase();
  const spans: { start: number; end: number }[] = [];
  const isWordChar = (ch: string | undefined) => Boolean(ch && /[a-z0-9]/i.test(ch));

  for (const term of terms) {
    const needle = term.toLowerCase();
    const needLeftBoundary = isWordChar(needle[0]);
    const needRightBoundary = isWordChar(needle[needle.length - 1]);
    let idx = lower.indexOf(needle);
    while (idx !== -1) {
      const end = idx + needle.length;
      const leftOk = !needLeftBoundary || !isWordChar(lower[idx - 1]);
      const rightOk = !needRightBoundary || !isWordChar(lower[end]);
      const overlaps = spans.some((s) => idx < s.end && end > s.start);
      if (leftOk && rightOk && !overlaps) {
        spans.push({ start: idx, end });
      }
      idx = lower.indexOf(needle, idx + needle.length);
    }
  }

  if (spans.length === 0) return [{ text: transcript, highlighted: false }];
  spans.sort((a, b) => a.start - b.start);

  const out: TranscriptSegment[] = [];
  let cursor = 0;
  for (const s of spans) {
    if (s.start > cursor) out.push({ text: transcript.slice(cursor, s.start), highlighted: false });
    out.push({ text: transcript.slice(s.start, s.end), highlighted: true });
    cursor = s.end;
  }
  if (cursor < transcript.length) out.push({ text: transcript.slice(cursor), highlighted: false });
  return out;
}

function isHinglish(text: string): boolean {
  return /\b(hamara|humara|mera|hum|aate|hain|hai|hota|karte|chahiye|pehle|phir|baad|agar|kaise|lete|bechte|bhejna|aur|mein|se|ke|ko|bhi|dono|baari)\b/i.test(text);
}

const LEAD_SOURCE_RULES: { label: string; pattern: RegExp }[] = [
  { label: 'Instagram', pattern: /\b(instagram(?:\s+ads?)?|insta)\b/i },
  { label: 'Facebook ads', pattern: /\b(facebook(?:\s+ads?)?|fb(?:\s+ads?)?|meta(?:\s+ads?)?)\b/i },
  { label: 'WhatsApp', pattern: /\b(whatsapp(?:\s+(?:enquiry|inquiry|inquiries|leads?|messages?))?)\b/i },
  { label: 'Website form', pattern: /\b(website(?:\s+form)?|web\s+form|landing\s+page|google(?:\s+ads?)?)\b/i },
  { label: 'Walk-in', pattern: /\b(walk[\s-]?ins?)\b/i },
  { label: 'Referrals', pattern: /\b(referrals?|word\s+of\s+mouth|broker\s+referrals?)\b/i },
  { label: 'Phone calls', pattern: /\b(phone\s+calls?|inbound\s+calls?|direct\s+calls?)\b/i },
  { label: 'Portals', pattern: /\b(portals?|justdial|indiamart|practo|magicbricks|99acres)\b/i },
];

const STAGE_RULES: { label: string; pattern: RegExp }[] = [
  { label: 'New enquiry', pattern: /\b(new\s+(?:lead|enquir(?:y|ies)|inquir(?:y|ies))|leads?\s+(?:zyada|aate|come|arrive))\b/i },
  { label: 'Call attempt', pattern: /\b(call\s+attempt|calling\s+team|first\s+call|call\s+back)\b/i },
  { label: 'Consult booked', pattern: /\b(consult(?:ation)?\s*book(?:ed)?|appointment\s*book(?:ed)?|book\s+(?:a\s+)?(?:consult|appointment|slot|demo|visit)|site\s+visit)\b/i },
  { label: 'Quote / Proposal', pattern: /\b(quote|quotation|proposal|estimate)\b/i },
  { label: 'Package offered', pattern: /\b(package\s+offer(?:ed)?|plan\s+offer(?:ed)?|treatment\s+plan|offer\s+karte|membership)\b/i },
  { label: 'Negotiation', pattern: /\b(negotiat(?:ion|e|ing)|follow[\s-]?up\s+meeting)\b/i },
  { label: 'Paid', pattern: /\b(paid|payment|advance|won|closed|booked|converted|invoice)\b/i },
];

const INVENTORY_KEYWORDS = /\b(creams?|serums?|products?|stock|inventory|counter\s+pe|medicines?|supplements?|parts?|bottles?|kits?|merchandise|items?\s+(?:bechte|sell)|retail)\b/i;
const APPOINTMENT_KEYWORDS = /\b(consult(?:ation)?|appointment|booking|slot|visit|schedule|dr\.|doctor|session|demo\s+book)\b/i;
const PAYMENT_KEYWORDS = /\b(advance|emi|installment|upi|card|cash|invoice|billing|bill|payment|per\s+visit|har\s+visit|deposit|50%|full\s+payment|retainer|subscription|monthly\s+fee|paid)\b/i;
const REPORT_KEYWORDS = /\b(report|dashboard|analytics|revenue|conversion|performance|monthly\s+summary|daily\s+report|kpi|metrics?)\b/i;

function extractBusinessName(text: string): string {
  const patterns = [
    /(?:(?:my|our)\s+(?:business|company|brand|store|studio|agency|office|shop)(?:\s+name)?\s+is\s+)([A-Za-z0-9&' -]{2,50}?)(?=[,.!\n]|(?:\s+(?:in|at|from|and|we|which|that)\b)|$)/i,
    /(?:we\s+are|we're|i\s+run|we\s+run|called|named)\s+(?:a\s+|an\s+|the\s+)?([A-Z][A-Za-z0-9&' -]{1,45}?)(?=[,.!\n]|(?:\s+(?:in|at|offering|selling|providing|which|that|and|is|for)\b)|$)/,
    /(?:hamara|humara|mera)\s+([a-zA-Z0-9&' -]{3,40}?)\s+(?:hai|hain)\b/i,
  ];
  for (const re of patterns) {
    const m = text.match(re);
    const raw = m?.[1]?.trim();
    if (raw && raw.length >= 2 && !/^(we|i|a|an|my|our|the|this|that|leads?|team|staff)$/i.test(raw)) {
      return raw.replace(/\s+/g, ' ').slice(0, 60);
    }
  }
  return '';
}

function defaultMissingQuestion(key: ChecklistKey, hinglish: boolean): string {
  if (hinglish) {
    switch (key) {
      case 'leadSources':
        return 'Leads kahan se aate hain? Instagram, WhatsApp, website ya walk-in?';
      case 'teamAssignment':
        return 'Leads kaun handle karta hai? Sabko baari-baari jaani chahiye ya kisi ek ko?';
      case 'stages':
        return 'Enquiry aane ke baad customer banne tak kya steps hote hain?';
      case 'followUps':
        return 'Agar customer reply na kare to kitne din baad WhatsApp ya call follow-up bhejna hai?';
      case 'billingPayment':
        return 'Ek cheez aur: payment kaise lete ho? Package ka advance, ya har visit pe?';
      case 'offeringsAndStock':
        return 'Aap kya services ya products bechte ho? Kya counter pe stock bhi track karna hai?';
      case 'reports':
        return 'Koi khaas report chahiye? Jaise daily leads, conversion ya team performance?';
    }
  }
  switch (key) {
    case 'leadSources':
      return 'Where do most of your leads come from — Instagram, WhatsApp, website, or walk-ins?';
    case 'teamAssignment':
      return 'Who handles incoming leads on your team? Should we assign them round-robin?';
    case 'stages':
      return 'What are the main steps from first enquiry to a paying customer?';
    case 'followUps':
      return 'If a lead does not reply, when should we send a WhatsApp or call follow-up?';
    case 'billingPayment':
      return 'One more thing: how do you take payment — upfront advance, per visit, or invoice?';
    case 'offeringsAndStock':
      return 'What services or products do you sell, and do you want to track inventory?';
    case 'reports':
      return 'Any specific reports you want on your dashboard, like conversion or rep performance?';
  }
}

/** Fast, deterministic local extractor so the Live sidebar, highlights, and checklist react immediately as the user speaks or types. */
export function extractLocally(transcript: string, focusTopic?: ChecklistKey): LiveExtraction {
  const clean = transcript.trim();
  const hinglish = isHinglish(clean);
  const highlights: string[] = [];

  const addHighlight = (m: RegExpMatchArray | null) => {
    if (m?.[0]) highlights.push(m[0].trim());
  };

  // 1. Business name
  const businessName = extractBusinessName(clean);
  if (businessName) highlights.push(businessName);

  // 2. Lead sources
  const leadSources: string[] = [];
  for (const rule of LEAD_SOURCE_RULES) {
    const m = clean.match(rule.pattern);
    if (m) {
      leadSources.push(rule.label);
      addHighlight(m);
    }
  }

  // 3. Stages
  const stages: string[] = [];
  for (const rule of STAGE_RULES) {
    const m = clean.match(rule.pattern);
    if (m) {
      stages.push(rule.label);
      addHighlight(m);
    }
  }
  if (stages.length === 1 && clean.split(/\s+/).length >= 12) {
    if (!stages.includes('New enquiry')) stages.unshift('New enquiry');
    if (!stages.includes('Paid')) stages.push('Paid');
  }

  // 4. Team & assignment
  const teamAssignment: string[] = [];
  const roundRobinMatch = clean.match(/\b(round[\s-]?robin|baari[\s-]?baari|turn\s+by\s+turn|equally|alternate)\b/i);
  const NON_PERSON = /^(instagram|facebook|whatsapp|google|meta|website|walk|leads|creams|serums|sales|monday|tuesday|wednesday|thursday|friday|saturday|sunday|hindi|english)$/i;
  let namedPairMatch: RegExpExecArray | null = null;
  const pairRe = /\b([A-Z][a-z]{2,15})\s+(?:aur|and|&|\+)\s+([A-Z][a-z]{2,15})\b/g;
  let candidate: RegExpExecArray | null;
  while ((candidate = pairRe.exec(clean)) !== null) {
    if (!NON_PERSON.test(candidate[1]!) && !NON_PERSON.test(candidate[2]!)) {
      namedPairMatch = candidate;
      break;
    }
  }
  if (namedPairMatch) {
    addHighlight(namedPairMatch);
    teamAssignment.push(
      roundRobinMatch
        ? `${namedPairMatch[1]} + ${namedPairMatch[2]}, turn by turn`
        : `${namedPairMatch[1]} + ${namedPairMatch[2]}`,
    );
  } else if (roundRobinMatch) {
    addHighlight(roundRobinMatch);
    teamAssignment.push('Team, turn by turn');
  }
  const doctorMatch = clean.match(/\b(Dr\.?\s+[A-Z][a-z]{2,15})\b/);
  if (doctorMatch) {
    addHighlight(doctorMatch);
    teamAssignment.push(`${doctorMatch[1]}: consults`);
  }
  const teamCountMatch = clean.match(/\b(\d+\s+(?:sales\s+)?(?:reps?|staff|people|agents?|executives?|members?)|reception\s+pe|calling\s+team|sales\s+team)\b/i);
  if (teamCountMatch && teamAssignment.length === 0) {
    addHighlight(teamCountMatch);
    teamAssignment.push(teamCountMatch[1].trim());
  }

  // 5. Follow-ups
  const followUps: string[] = [];
  const waDelayMatch = clean.match(/\b((?:do|two|2|teen|three|3|ek|one|1|48\s*h(?:ou)?rs?|\d+)\s*(?:din|days?)\s*(?:na\s+aaye|no\s+reply|baad|later|after)?[^.!?\n]{0,35}whatsapp[^.!?\n]{0,20}|whatsapp[^.!?\n]{0,35}(?:after|baad|reminder|check-in|follow[\s-]?up)[^.!?\n]{0,25})\b/i);
  if (waDelayMatch) {
    addHighlight(waDelayMatch);
    const daysMatch = waDelayMatch[0].match(/\b(do|two|2|teen|three|3|ek|one|1|\d+)\b/i);
    const d = daysMatch?.[1]?.toLowerCase();
    const num = d === 'do' || d === 'two' ? '2' : d === 'teen' || d === 'three' ? '3' : d === 'ek' || d === 'one' ? '1' : d || '2';
    followUps.push(`WhatsApp after ${num} day${num === '1' ? '' : 's'}, no reply`);
  }
  const callFollowMatch = clean.match(/\b(call\s+before\s+consult|follow[\s-]?up\s+call|reminder\s+call|callback|call\s+within\s+\d+\s*(?:hours?|mins?|minutes?))\b/i);
  if (callFollowMatch) {
    addHighlight(callFollowMatch);
    followUps.push(callFollowMatch[1].replace(/^./, (c) => c.toUpperCase()));
  } else if (APPOINTMENT_KEYWORDS.test(clean) && followUps.length > 0) {
    followUps.push('Call before consult');
  }

  // 6. Billing & payment
  let billingPayment: string | null = null;
  const payMatch = clean.match(PAYMENT_KEYWORDS);
  if (payMatch) {
    addHighlight(payMatch);
    if (/advance|deposit|upfront/i.test(clean)) billingPayment = 'Advance / package billing';
    else if (/per\s+visit|har\s+visit/i.test(clean)) billingPayment = 'Per-visit billing';
    else if (/emi|installment/i.test(clean)) billingPayment = 'Installments / EMI';
    else if (/invoice|gst/i.test(clean)) billingPayment = 'Invoices & tax billing';
    else billingPayment = 'Payments & billing';
  }

  // 7. Offerings & inventory
  const inventoryItems: string[] = [];
  const invPairMatch = clean.match(/\b(creams?\s+(?:aur|and|&)\s+serums?|products?\s+(?:aur|and|&)\s+\w+|medicines?|supplements?|parts?|kits?|stock|inventory)\b/i);
  if (invPairMatch) {
    addHighlight(invPairMatch);
    inventoryItems.push(invPairMatch[1].replace(/\s+aur\s+/i, ' & ').replace(/^./, (c) => c.toUpperCase()));
  }
  const offerings: string[] = [];
  const offerMatch = clean.match(/\b(packages?|consult(?:ation)?s?|memberships?|subscriptions?|repairs?|deliver(?:y|ies)|bookings?|projects?|courses?|coaching|treatments?|services?)\b/i);
  if (offerMatch) {
    addHighlight(offerMatch);
    offerings.push(offerMatch[1].replace(/^./, (c) => c.toUpperCase()));
  }

  // 8. Reports
  const reports: string[] = [];
  const reportMatch = clean.match(REPORT_KEYWORDS);
  if (reportMatch) {
    addHighlight(reportMatch);
    reports.push(reportMatch[0].replace(/^./, (c) => c.toUpperCase()));
  }

  const covered: Record<ChecklistKey, boolean> = {
    leadSources: leadSources.length > 0,
    teamAssignment: teamAssignment.length > 0,
    stages: stages.length >= 2,
    followUps: followUps.length > 0,
    billingPayment: Boolean(billingPayment),
    offeringsAndStock: inventoryItems.length > 0 || offerings.length > 0,
    reports: reports.length > 0,
  };

  // Pick the highest-priority missing prompt
  const priorityOrder: ChecklistKey[] = [
    'billingPayment',
    'followUps',
    'teamAssignment',
    'stages',
    'leadSources',
    'offeringsAndStock',
  ];
  let missingKey: ChecklistKey | null = null;
  if (focusTopic && !covered[focusTopic]) {
    missingKey = focusTopic;
  } else if (clean.length > 0) {
    // Ask for the first uncovered required item, preferring natural order when transcript is short
    const ordered: ChecklistKey[] = clean.split(/\s+/).length < 15
      ? ['leadSources', 'stages', 'teamAssignment', 'followUps', 'billingPayment', 'offeringsAndStock']
      : priorityOrder;
    missingKey = ordered.find((k) => !covered[k]) ?? null;
  }

  const missingPrompt = missingKey
    ? { key: missingKey, question: defaultMissingQuestion(missingKey, hinglish) }
    : null;

  return {
    businessName,
    stages,
    leadSources,
    teamAssignment,
    followUps,
    billingPayment,
    inventoryItems,
    offerings,
    reports,
    highlights: [...new Set(highlights)].slice(0, 24),
    covered,
    missingPrompt,
    operationsHints: {
      appointments: APPOINTMENT_KEYWORDS.test(clean),
      billing: Boolean(billingPayment) || /\b(package|paid|invoice|price|fee|revenue)\b/i.test(clean),
      inventory: INVENTORY_KEYWORDS.test(clean) || inventoryItems.length > 0,
    },
  };
}
