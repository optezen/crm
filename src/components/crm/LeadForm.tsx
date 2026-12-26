'use client';
import Link from 'next/link';
import { useEffect, useRef, useState, useTransition, type ReactNode } from 'react';
import type { FormState } from '../ui/ActionForm';

/** The create page: the buttons stay in view above a long form. "Save and new" keeps you here with an empty form. What was typed survives an error. */
export function LeadForm({ action, editFields, children }: { action: (prev: FormState, data: FormData) => Promise<FormState>; editFields?: boolean; children: ReactNode }) {
  const form = useRef<HTMLFormElement>(null); const [state, setState] = useState<FormState>(null); const [busy, start] = useTransition();
  useEffect(() => { if (state?.ok) { form.current?.reset(); form.current?.querySelector<HTMLInputElement>('[name=firstName]')?.focus(); } }, [state]);
  return <form ref={form} className="zf-page" onSubmit={e => { e.preventDefault(); const by = (e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null, data = new FormData(e.currentTarget); if (by?.value) data.set('then', by.value); start(async () => { const r = await action(null, data); setState(r); }); }}>
    <header className="zf-head"><h1>Create lead</h1>{editFields && <Link href="/builder/lead-fields">Edit fields</Link>}
      <div className="zf-do"><Link className="btn" href="/work/leads">Cancel</Link><button className="btn" value="new" disabled={busy}>Save and new</button><button className="btn primary" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button></div>
      {state?.error && <p className="err" role="alert">{state.error}</p>}{state?.ok && <p className="ok" role="status">{state.ok}</p>}
    </header>
    <section className="card">{children}</section>
  </form>;
}
