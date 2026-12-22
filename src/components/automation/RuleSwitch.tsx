'use client';
import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { setEnabledAction } from '../../app/(app)/automations/actions';

/** Turns one published rule on or off from the list. Turning off cancels its waiting work, so it asks first. */
export function RuleSwitch({ id, name, on }: { id: string; name: string; on: boolean }) {
  const router = useRouter(); const [pending, start] = useTransition(); const [err, setErr] = useState<string | null>(null);
  const flip = () => { if (on && !confirm(`Turn off "${name}"? Anything it is waiting to do is cancelled.`)) return; start(async () => { const r = await setEnabledAction(id, !on); setErr(r.ok ? null : r.error); router.refresh(); }); };
  return <span className="sw-cell"><button type="button" role="switch" aria-checked={on} aria-label={`${name} is ${on ? 'on' : 'off'}`} className="switch" disabled={pending} onClick={flip}><i /></button><span>{on ? 'On' : 'Off'}</span>{err && <span className="err" role="alert">{err}</span>}</span>;
}
