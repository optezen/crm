'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { convertLeadAction } from '../../app/(app)/work/deals/actions';

export function ConvertLeadButton({ leadId, leadName }: { leadId: string; leadName: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [accountName, setAccountName] = useState(`${leadName} Co.`);
  const [dealTitle, setDealTitle] = useState(`${leadName} — Deal`);
  const [dealAmount, setDealAmount] = useState('25000');
  const [msg, setMsg] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function handleConvert() {
    setMsg(null);
    startTransition(async () => {
      const res = await convertLeadAction({
        leadId,
        accountName,
        dealTitle,
        dealAmount: Number(dealAmount) || 0,
      });
      if (!res.ok) { setMsg(res.error); return; }
      setOpen(false);
      router.push('/work/deals');
    });
  }

  return (
    <div>
      <button type="button" className="btn primary" onClick={() => setOpen((o) => !o)}>
        Convert to Deal
      </button>
      {open && (
        <div className="card stack" style={{ marginTop: 10, maxWidth: 420 }}>
          <strong>Convert Lead → Account + Deal</strong>
          <label className="field">
            <span>Account (Company) Name</span>
            <input className="input" value={accountName} onChange={(e) => setAccountName(e.target.value)} />
          </label>
          <label className="field">
            <span>Deal Title</span>
            <input className="input" value={dealTitle} onChange={(e) => setDealTitle(e.target.value)} />
          </label>
          <label className="field">
            <span>Deal Amount (₹)</span>
            <input className="input" type="number" min={0} value={dealAmount} onChange={(e) => setDealAmount(e.target.value)} />
          </label>
          {msg && <div className="notice" role="alert">{msg}</div>}
          <div className="row" style={{ gap: 8 }}>
            <button type="button" className="btn primary" disabled={isPending} onClick={handleConvert}>
              {isPending ? 'Converting…' : 'Confirm Convert'}
            </button>
            <button type="button" className="btn" onClick={() => setOpen(false)}>Cancel</button>
          </div>
        </div>
      )}
    </div>
  );
}
