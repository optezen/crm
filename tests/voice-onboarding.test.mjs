import test from 'node:test';
import assert from 'node:assert/strict';
import { extractLocally, highlightTranscript } from '../src/lib/onboarding/live-extract.ts';

test('extractLocally parses Hinglish speech into stages, sources, team, follow-ups, inventory, and asks for missing payment', () => {
  const sample =
    'Hamara skin studio hai Indiranagar mein. Leads zyada tar Instagram aur Facebook ads se aate hain, kuch log walk-in bhi. ' +
    'Reception pe Priya aur Aman hain, dono ko baari baari lead jaani chahiye. Pehle consult book hota hai Dr. Neha ke saath, ' +
    'phir hum package offer karte hain. Agar do din reply na aaye to WhatsApp bhejna hai. Counter pe creams aur serums bhi bechte hain.';

  const res = extractLocally(sample);
  assert.ok(res.leadSources.includes('Instagram'));
  assert.ok(res.leadSources.includes('Facebook ads'));
  assert.ok(res.leadSources.includes('Walk-in'));
  assert.ok(res.teamAssignment.some((t) => /Priya \+ Aman, turn by turn/.test(t)));
  assert.ok(res.teamAssignment.some((t) => /Dr\. Neha: consults/.test(t)));
  assert.ok(res.stages.includes('Consult booked'));
  assert.ok(res.stages.includes('Package offered'));
  assert.ok(res.followUps.some((f) => /WhatsApp after 2 days/i.test(f)));
  assert.ok(res.inventoryItems.some((i) => /Creams & serums/i.test(i)));
  assert.equal(res.covered.billingPayment, false);
  assert.equal(res.missingPrompt?.key, 'billingPayment');
  assert.match(res.missingPrompt?.question ?? '', /payment kaise lete ho/i);
  assert.equal(res.operationsHints.appointments, true);
  assert.equal(res.operationsHints.inventory, true);
});

test('extractLocally parses English business details including payment and reports', () => {
  const sample =
    'Our company name is Apex Solar. Leads come from Google ads, website form, and referrals. ' +
    'Our 4 sales reps handle leads round-robin through New enquiry, Quote, Negotiation, and Paid. ' +
    'We take 50% advance payment and want monthly revenue reports.';

  const res = extractLocally(sample);
  assert.equal(res.businessName, 'Apex Solar');
  assert.equal(res.covered.leadSources, true);
  assert.equal(res.covered.teamAssignment, true);
  assert.equal(res.covered.stages, true);
  assert.equal(res.covered.billingPayment, true);
  assert.equal(res.covered.reports, true);
  assert.equal(res.operationsHints.billing, true);
});

test('highlightTranscript produces non-overlapping exact substrings', () => {
  const text = 'Leads come from Instagram and Facebook ads, plus walk-in customers.';
  const segs = highlightTranscript(text, ['Instagram', 'Facebook ads', 'ads', 'walk-in']);
  assert.equal(segs.map((s) => s.text).join(''), text);
  const highlighted = segs.filter((s) => s.highlighted).map((s) => s.text);
  assert.deepEqual(highlighted, ['Instagram', 'Facebook ads', 'walk-in']);
});
