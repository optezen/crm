import test from 'node:test';
import assert from 'node:assert/strict';
import { axis, billingMetrics, change, dayKey, itemTrend, stockFlow, stockValue, topSellers } from '../src/lib/operations/metrics.ts';

const TZ = 'Asia/Kolkata', now = new Date('2026-12-26T06:00:00Z');
const bill = (id, over = {}) => ({ invoice_id: id, status: 'issued', currency: 'INR', total: '100', due_date: '2026-12-31', contact_id: 'a', balance_due: '100', overdue: false, ...over });

test('a payment late in the evening UTC belongs to the next day in India', () => { assert.equal(dayKey('2026-11-30T19:00:00Z', TZ), '2026-12-01'); });

test('billing totals: open bills only, by how late, one currency', () => {
  const m = billingMetrics({ timeZone: TZ, now, currency: 'INR', payments: [], issued: [], balances: [
    bill('1'), bill('2', { due_date: '2026-12-26' }), bill('3', { due_date: '2026-12-25', contact_id: 'b', balance_due: '500.50' }), bill('4', { due_date: '2026-11-20', balance_due: '40' }), bill('5', { due_date: '2026-01-01', balance_due: '60' }),
    bill('6', { currency: 'USD', balance_due: '999' }), bill('7', { status: 'draft', balance_due: '999' }), bill('8', { status: 'cancelled', balance_due: '999' }), bill('9', { balance_due: '0' }), bill('10', { due_date: null, balance_due: '1' })] });
  assert.equal(m.toCollect, 801.5); assert.equal(m.unpaid, 6); assert.equal(m.overdue, 600.5); assert.equal(m.late, 3); assert.equal(m.otherCurrencies, 1);
  assert.deepEqual(m.ageing.map(a => a.amount), [201, 500.5, 40, 60]);
  assert.equal(m.ageing.reduce((s, a) => s + a.amount, 0), m.toCollect, 'the bar adds up to the tile');
  assert.deepEqual(m.owing.map(o => [o.contactId, o.amount]), [['b', 500.5], ['a', 301]]);
});

test('billed and collected: six months, refunds taken off, compared with the same days last month', () => {
  const m = billingMetrics({ timeZone: TZ, now, currency: 'INR', balances: [], issued: [
    { id: 'x', currency: 'INR', total: '300', issue_date: '2026-12-02' }, { id: 'y', currency: 'INR', total: '200', issue_date: '2026-11-10' }, { id: 'z', currency: 'INR', total: '700', issue_date: '2026-11-29' }, { id: 'u', currency: 'USD', total: '50', issue_date: '2026-12-02' }, { id: 'old', currency: 'INR', total: '9', issue_date: '2026-05-01' }],
    payments: [{ invoice_id: 'x', kind: 'payment', amount: '250', received_at: '2026-12-03T05:00:00Z' }, { invoice_id: 'x', kind: 'refund', amount: '50', received_at: '2026-12-04T05:00:00Z' }, { invoice_id: 'y', kind: 'payment', amount: '100', received_at: '2026-11-12T05:00:00Z' }, { invoice_id: 'u', kind: 'payment', amount: '50', received_at: '2026-12-03T05:00:00Z' }] });
  assert.deepEqual(m.months.map(x => x.key), ['2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12']);
  assert.equal(m.billed, 300); assert.equal(m.billedChange, 50, 'bills after the 26th of last month are not part of the comparison'); assert.equal(m.months[4].billed, 900);
  assert.equal(m.collected, 200); assert.equal(m.collectedChange, 100);
  assert.equal(change(5, 0), null);
});

test('stock: transfers are not ins or outs, value leaves unpriced items out', () => {
  const mv = (kind, q, at) => ({ product_id: 'p', kind, quantity_delta: String(q), created_at: at });
  const f = stockFlow([mv('receipt', 10, '2026-12-26T01:00:00Z'), mv('consumption', -3, '2026-12-26T02:00:00Z'), mv('transfer_out', -5, '2026-12-26T02:00:00Z'), mv('transfer_in', 5, '2026-12-26T02:00:00Z'), mv('receipt', 9, '2026-11-01T02:00:00Z')], TZ, now);
  assert.equal(f.length, 14); assert.deepEqual([f[13].in, f[13].out], [10, 3]); assert.equal(f.reduce((s, d) => s + d.in, 0), 10);
  const p = (o) => ({ active: true, track_stock: true, on_hand: '2', price: '50', ...o });
  assert.deepEqual(stockValue([p(), p({ price: null }), p({ active: false }), p({ track_stock: false }), p({ on_hand: '-4' })]), { value: 100, unpriced: 1 });
});

test('best sellers compare with the thirty days before; free-text lines are skipped', () => {
  const issued = [{ id: 'a', issue_date: '2026-12-20' }, { id: 'b', issue_date: '2026-11-10' }, { id: 'c', issue_date: '2026-09-01' }], l = (invoice_id, product_id, quantity) => ({ invoice_id, product_id, quantity, description: '' });
  assert.deepEqual(topSellers([l('a', 'p', '6'), l('b', 'p', '4'), l('a', 'q', '9'), l('a', null, '50'), l('c', 'p', '50')], issued, TZ, now), [{ productId: 'q', sold: 9, change: null }, { productId: 'p', sold: 6, change: 50 }]);
});

test('an item: past levels are worked back from what is left now, and the pace gives the days left', () => {
  const t = itemTrend([{ product_id: 'p', kind: 'consumption', quantity_delta: '-6', created_at: '2026-12-25T05:00:00Z' }, { product_id: 'p', kind: 'receipt', quantity_delta: '10', created_at: '2026-12-20T05:00:00Z' }], 4, TZ, now);
  assert.equal(t.points.length, 30); assert.equal(t.points[29].left, 4); assert.equal(t.points.find(p => p.key === '2026-12-24').left, 10); assert.equal(t.points.find(p => p.key === '2026-12-19').left, 0);
  assert.equal(t.came, 10); assert.equal(t.went, 6); assert.equal(t.daysLeft, 20);
});

test('axis tops are round and never below the highest value', () => { for (const v of [1, 7, 99, 101, 12345, 0.4]) { const a = axis(v); assert.ok(a.at(-1) >= v && a.length <= 6, `${v}: ${a}`); } assert.deepEqual(axis(0), [0, 1]); });
