type Opportunity = { amount: number; currency: string; stage: string; win_probability: number };
type Measure = 'total' | 'pipeline' | 'weighted' | 'won';

// Aggregate each currency separately. Probability is a percentage, applied only to open deals.
export function forecastTotals(deals: Opportunity[], measure: Measure) {
  const totals = new Map<string, number>();
  for (const deal of deals) {
    const won = deal.stage === 'Closed Won';
    const closed = won || deal.stage === 'Closed Lost';
    if (measure === 'won' && !won) continue;
    if ((measure === 'pipeline' || measure === 'weighted') && closed) continue;
    const cents = Math.round(Number(deal.amount) * 100);
    const weight = measure === 'weighted' ? Number(deal.win_probability) : 100;
    totals.set(deal.currency, (totals.get(deal.currency) ?? 0) + cents * weight);
  }
  return [...totals].sort(([a], [b]) => a.localeCompare(b)).map(([currency, value]) =>
    ({ currency, amount: Math.round(value / 100) / 100 }));
}

export function formatDeal(deal: Pick<Opportunity, 'amount' | 'currency'>) {
  return new Intl.NumberFormat('en-IN', { style: 'currency', currency: deal.currency, currencyDisplay: 'code',
    minimumFractionDigits: 0, maximumFractionDigits: 2 }).format(deal.amount);
}

export function forecastLabel(deals: Opportunity[], measure: Measure) {
  return forecastTotals(deals, measure).map(formatDeal).join(' · ') || '—';
}
