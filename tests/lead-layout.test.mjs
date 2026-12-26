import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_LEAD_LAYOUT,
  LEAD_SECTION_KEYS,
  normalizeLeadLayout,
} from '../src/lib/crm/lead-layout.ts';

test('normalizeLeadLayout returns default layout for empty or malformed inputs', () => {
  assert.deepEqual(normalizeLeadLayout(null), DEFAULT_LEAD_LAYOUT);
  assert.deepEqual(normalizeLeadLayout('bad'), DEFAULT_LEAD_LAYOUT);
  assert.deepEqual(normalizeLeadLayout([]), DEFAULT_LEAD_LAYOUT);
});

test('normalizeLeadLayout preserves valid custom ordering, mode, hidden sections, and hidden fields', () => {
  const custom = normalizeLeadLayout({
    mode: 'balanced',
    left: ['about', 'open_activities'],
    main: ['notes', 'closed_activities'],
    hidden: ['ai', 'consent'],
    hiddenFields: ['campaign', 'ad', 'not_a_real_field'],
  });
  assert.equal(custom.mode, 'balanced');
  assert.deepEqual(custom.left.slice(0, 2), ['about', 'open_activities']);
  assert.deepEqual(custom.main.slice(0, 3), ['summary_card', 'notes', 'closed_activities']); // the newer summary goes on top
  assert.deepEqual(custom.hidden, ['ai', 'consent', 'timeline']); // left out of the input, so it goes where it starts
  assert.deepEqual(custom.hiddenFields, ['campaign', 'ad']);

  // Every known section must appear exactly once across left + main + hidden
  const all = [...custom.left, ...custom.main, ...custom.hidden];
  assert.equal(all.length, LEAD_SECTION_KEYS.length);
  assert.equal(new Set(all).size, LEAD_SECTION_KEYS.length);
});

test('normalizeLeadLayout deduplicates repeated sections and ignores unknown keys', () => {
  const custom = normalizeLeadLayout({
    mode: 'invalid_mode',
    left: ['about', 'about', 'bogus'],
    main: ['about', 'timeline'],
    hidden: ['timeline'],
  });
  assert.equal(custom.mode, 'classic');
  assert.equal(custom.left.filter((k) => k === 'about').length, 1);
  assert.equal(custom.main.includes('about'), false);
  assert.equal(custom.hidden.includes('timeline'), false);
});

test('a saved layout is kept as it was, and the timeline starts hidden only for people who never arranged the page', () => {
  const saved = { mode: 'classic', left: ['related', 'about', 'calls', 'consent', 'ai'], main: ['next_action', 'notes', 'open_activities', 'timeline', 'closed_activities'], hidden: [], hiddenFields: [] };
  assert.deepEqual(normalizeLeadLayout(saved), { ...saved, main: ['summary_card', ...saved.main, 'appointments', 'deals'] }); // sections that came later are added around it
  assert.deepEqual(DEFAULT_LEAD_LAYOUT.hidden, ['timeline']);
  assert.deepEqual(normalizeLeadLayout({ left: ['about'] }).hidden, ['timeline']);
});
