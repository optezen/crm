'use client';

import { useState, useTransition, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { convertLeadAction } from '../../app/(app)/work/deals/actions';

export function ConvertLeadButton({ leadId, leadName }: { leadId: string; leadName: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [accountName, setAccountName] = useState('');
  const [dealTitle, setDealTitle] = useState(`${leadName} — Deal`);
  const [dealAmount, setDealAmount] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function handleConvert(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMsg(null);
    startTransition(async () => {
      const res = await convertLeadAction({
        leadId,
        accountName,
        dealTitle,
        dealAmount,
      });
      if (!res.ok) { setMsg(res.error); return; }
      setOpen(false);
      router.push(`/work/deals/${res.dealId}`);
    });
  }

  return (
    <div>
      <button type="button" className="btn primary" onClick={() => setOpen((o) => !o)}>
        Convert to Deal
      </button>
      {open && (
        <form className="card stack" style={{ marginTop: 10, maxWidth: 420 }} onSubmit={handleConvert}>
          <strong>Convert Lead → Account + Deal</strong>
          <label className="field">
            <span>Account (Company) Name</span>
            <input className="input" value={accountName} maxLength={120} required onChange={(e) => setAccountName(e.target.value)} />
          </label>
          <label className="field">
            <span>Deal Title</span>
            <input className="input" value={dealTitle} maxLength={140} required onChange={(e) => setDealTitle(e.target.value)} />
          </label>
          <label className="field">
            <span>Deal Amount (₹)</span>
            <input className="input" type="number" min={0} max="999999999999.99" step="0.01" inputMode="decimal" value={dealAmount} required onChange={(e) => setDealAmount(e.target.value)} />
          </label>
          {msg && <div className="notice" role="alert">{msg}</div>}
          <div className="row" style={{ gap: 8 }}>
            <button type="submit" className="btn primary" disabled={isPending}>
              {isPending ? 'Converting…' : 'Confirm Convert'}
            </button>
            <button type="button" className="btn" disabled={isPending} onClick={() => setOpen(false)}>Cancel</button>
          </div>
        </form>
      )}
    </div>
  );
}
