import test from 'node:test'; import assert from 'node:assert/strict';
import { parseCsv, leadsFromCsv } from '../src/lib/crm/csv.ts';
test('csv: quotes, commas, newlines, BOM, CRLF', () => {
  assert.deepEqual(parseCsv('﻿a,b\r\n"x, y","he said ""hi""\nthere"\r\n\r\n'), [['a', 'b'], ['x, y', 'he said "hi"\nthere']]);
});
test('leads: header aliases, source normalised, blanks dropped, errors explained', () => {
  const r = leadsFromCsv('Full Name,Mobile,E-mail,Source,Junk\nAsha,+919800000001,,Meta Ads,z\nBen,,b@x.com,TikTok,');
  assert.ok(r.ok); assert.deepEqual(r.rows[0], { line: 2, data: { fullName: 'Asha', phone: '+919800000001', source: 'meta_ads' } });
  assert.deepEqual(r.rows[1].data, { fullName: 'Ben', email: 'b@x.com', source: 'other' });
  assert.equal(leadsFromCsv('Phone\n1').ok, false); assert.equal(leadsFromCsv('Name').ok, false);
});

test('mapping: a clinic tracker is matched by its own headings and nothing is lost', async () => {
  const { suggestMapping } = await import('../src/lib/crm/csv.ts');
  const csv = 'Patient Name,Contact Number,Service Inquired,Appointment Status,Revenue\nAsha,98000 00001,Hair PRP,booked,5000\nBen,+91 98000-00002,,Visited twice,';
  const mapping = suggestMapping(parseCsv(csv)[0]);
  assert.deepEqual(mapping, ['fullName', 'phone', 'extra', 'stage', 'extra']);
  const r = leadsFromCsv(csv, { mapping, stages: ['New', 'Booked'] }); assert.ok(r.ok);
  assert.deepEqual(r.rows[0].data, { fullName: 'Asha', phone: '9800000001', stage: 'Booked', summary: 'Service Inquired: Hair PRP\nRevenue: 5000' });
  assert.deepEqual(r.rows[1].data, { fullName: 'Ben', phone: '+919800000002', summary: 'Status: Visited twice' });
  assert.equal(leadsFromCsv(csv, { mapping: ['', 'phone', '', '', ''] }).ok, false);
  assert.equal(leadsFromCsv(csv, { mapping: ['fullName', 'phone', 'phone', '', ''] }).ok, false);
  assert.deepEqual(suggestMapping(['Phone', 'Mobile', '']), ['phone', 'extra', '']);
});
test('google sheet links: only docs.google.com, rebuilt from the id', async () => {
  const { sheetCsvUrl } = await import('../src/lib/crm/csv.ts'); const id = '1AbCdEfGhIjKlMnOpQrStUvWxYz012345';
  assert.equal(sheetCsvUrl(`https://docs.google.com/spreadsheets/d/${id}/edit?usp=sharing#gid=42`), `https://docs.google.com/spreadsheets/d/${id}/export?format=csv&gid=42`);
  for (const bad of ['http://docs.google.com/spreadsheets/d/' + id, 'https://evil.com/spreadsheets/d/' + id, 'https://docs.google.com.evil.com/spreadsheets/d/' + id, 'https://docs.google.com/document/d/' + id, 'x']) assert.equal(sheetCsvUrl(bad), null);
});
test('consultation: which stages ask for a time, and clock time in a zone', async () => {
  const { isBookingStage, zonedToIso, clock12 } = await import('../src/lib/crm/consult.ts');
  for (const s of ['Consultation booked', 'Consultation set', 'Appointment scheduled', 'Site visit', 'Booked', 'Demo']) assert.equal(isBookingStage(s), true, s);
  for (const s of ['New', 'Consultation done', 'Visited', 'Appointment missed', 'No-show', 'Follow up after visit', 'Not booked', 'Won']) assert.equal(isBookingStage(s), false, s);
  assert.equal(zonedToIso('2026-12-27', '15:30', 'Asia/Kolkata'), '2026-12-27T10:00:00.000Z');
  assert.equal(zonedToIso('2026-03-29', '12:00', 'Europe/London'), '2026-03-29T11:00:00.000Z');
  for (const [d, t] of [['2026-02-30', '10:00'], ['', '10:00'], ['2026-12-27', '25:00']]) assert.equal(zonedToIso(d, t, 'UTC'), null);
  assert.equal(clock12('00:05'), '12:05 am'); assert.equal(clock12('15:30'), '3:30 pm');
});
