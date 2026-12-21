import test from 'node:test';
import assert from 'node:assert/strict';
import { forecastTotals, forecastLabel } from '../src/lib/crm/forecast.ts';

test('open forecasts separate currencies and exclude both closed outcomes', () => {
  const deal = (amount, currency, stage, win_probability) => ({ amount, currency, stage, win_probability });
  const rows = [deal(100,'INR','Proposal',50), deal(10,'USD','Discovery',20),
    deal(80,'INR','Closed Won',100),deal(50,'USD','Closed Lost',30)];
  assert.deepEqual(forecastTotals(rows,'weighted'), [{currency:'INR',amount:50},{currency:'USD',amount:2}]);
  assert.deepEqual(forecastTotals(rows,'pipeline'), [{currency:'INR',amount:100},{currency:'USD',amount:10}]);
  assert.deepEqual(forecastTotals(rows,'won'), [{currency:'INR',amount:80}]);
  assert.match(forecastLabel(rows,'total'), /INR.*180.*USD.*60/);
  assert.equal(forecastLabel([], 'total'), '—');
});
