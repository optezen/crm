'use client';
import { useId, useRef, useState, useTransition, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { saveLeadFieldAction } from '../../app/(app)/work/leads/actions';
import { Icon } from '../ui/Icon';

export type LeadValueEdit = { name: string; kind: 'text' | 'tel' | 'email' | 'number' | 'date' | 'datetime-local' | 'long' | 'choice' | 'tick'; value: string; options?: readonly (readonly [string, string])[]; required?: boolean; max?: number };

/** One value on the lead page with a pencil: change just this one, without opening the whole form. */
export function LeadValue({ leadId, label, edit, children }: { leadId: string; label: string; edit: LeadValueEdit; children: ReactNode }) {
  const router = useRouter(), id = useId(), pencil = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false); const [error, setError] = useState<string | null>(null); const [busy, start] = useTransition();
  const close = () => { setOpen(false); setError(null); requestAnimationFrame(() => pencil.current?.focus()); };
  if (!open) return <span className="lv"><span className="lv-is">{children}</span><button ref={pencil} type="button" className="lv-pen" aria-label={`Change ${label}`} title={`Change ${label}`} onClick={() => setOpen(true)}><Icon name="pencil" size={14} /></button></span>;
  const common = { id, name: 'value', className: 'input', 'aria-label': label, 'aria-invalid': error ? true : undefined, required: edit.required, autoFocus: true, defaultValue: edit.value } as const;
  return <form className="lv-form" onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); close(); } }}
    onSubmit={e => { e.preventDefault(); const f = new FormData(e.currentTarget), value = String(f.get('value') ?? ''); setError(null); start(async () => { const r = await saveLeadFieldAction(leadId, edit.name, value); if (r?.error) return setError(r.error); close(); router.refresh(); }); }}>
    {edit.kind === 'long' ? <textarea {...common} rows={3} maxLength={edit.max ?? 2000} />
      : edit.kind === 'tick' ? <input id={id} name="value" type="checkbox" aria-label={label} defaultChecked={edit.value === 'on'} autoFocus />
        : edit.kind === 'choice' ? <select {...common}>{!edit.required && <option value="">None</option>}{edit.value && !edit.options?.some(([v]) => v === edit.value) && <option value={edit.value}>{edit.value}</option>}{edit.options?.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
          : <input {...common} type={edit.kind} step={edit.kind === 'number' ? 'any' : undefined} maxLength={edit.max} autoComplete="off" />}
    <button className="btn primary sm icon-only" disabled={busy} aria-label={`Save ${label}`} title="Save"><Icon name="tick" size={15} /></button><button type="button" className="btn sm icon-only" disabled={busy} aria-label="Cancel" title="Cancel" onClick={close}><Icon name="close" size={15} /></button>
    {error && <p className="err" role="alert">{error}</p>}
  </form>;
}
