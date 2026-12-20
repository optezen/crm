'use client';
import { useState, useTransition, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { convertLeadAction } from '../../app/(app)/work/deals/actions';
import { Dialog } from '../ui/Dialog';

/** Turns a qualified lead into an account with its first deal. */
export function ConvertLeadButton({ leadId, leadName }: { leadId: string; leadName: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [accountName, setAccountName] = useState('');
  const [dealTitle, setDealTitle] = useState(`${leadName} deal`);
  const [dealAmount, setDealAmount] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function handleConvert(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMsg(null);
    startTransition(async () => {
      const res = await convertLeadAction({ leadId, accountName, dealTitle, dealAmount });
      if (!res.ok) { setMsg(res.error); return; }
      setOpen(false);
      router.push(`/work/deals/${res.dealId}`);
    });
  }

  return <><button type="button" className="btn primary" onClick={() => setOpen(true)}>Convert to deal</button>
    <Dialog open={open} onClose={() => setOpen(false)} label="Convert lead to deal"><form className="stack" onSubmit={handleConvert}>
      <div><h2>Convert {leadName}</h2><p className="muted">Creates an account and its first deal. The lead stays on record.</p></div>
      <div className="field"><label htmlFor="cv-account">Company name</label><input id="cv-account" className="input" value={accountName} maxLength={120} required onChange={e => setAccountName(e.target.value)} /></div>
      <div className="field"><label htmlFor="cv-title">Deal name</label><input id="cv-title" className="input" value={dealTitle} maxLength={140} required onChange={e => setDealTitle(e.target.value)} /></div>
      <div className="field"><label htmlFor="cv-amount">Amount (INR)</label><input id="cv-amount" className="input" type="number" min={0} max="999999999999.99" step="0.01" inputMode="decimal" value={dealAmount} required onChange={e => setDealAmount(e.target.value)} /></div>
      {msg && <p className="err" role="alert">{msg}</p>}
      <div className="row"><button type="submit" className="btn primary" disabled={isPending}>{isPending ? 'Converting…' : 'Convert'}</button><button type="button" className="btn" disabled={isPending} onClick={() => setOpen(false)}>Cancel</button></div>
    </form></Dialog></>;
}
