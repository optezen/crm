'use client';
// The questions each automation step asks, in everyday words. They edit the same validated action and condition shapes the engine runs.
import { useId, useState, type ReactNode } from 'react';
import { Icon } from '../ui/Icon';
import { APPOINTMENT_FIELDS, CHANNELS, CONDITION_OPS, INVENTORY_FIELDS, INVOICE_FIELDS, LEAD_FIELDS, OP_LABEL, PAYMENT_FIELDS, RR_ROLES, TASK_FIELDS, type Action, type Condition, type Scope } from '../../lib/automation/types';

export type ModuleOption = { key: string; label: string; fields: { key: string; label: string }[] };
export type MemberOption = { id: string; email: string; role: string; active: boolean };
type Opt = readonly (readonly [string, string])[];

/** Fields a trigger exposes to conditions, templates and "wait until". */
export function fieldOptionsFor(scope: Scope, object: string | undefined, modules: ModuleOption[]): Opt {
  return scope === 'record' ? (modules.find(m => m.key === object)?.fields ?? modules.flatMap(m => m.fields)).map(f => [`record.${f.key}`, f.label] as const)
    : scope === 'task' ? [...TASK_FIELDS, ...LEAD_FIELDS] : scope === 'lead' ? [...LEAD_FIELDS] : scope === 'appointment' ? [...APPOINTMENT_FIELDS] : scope === 'inventory' ? [...INVENTORY_FIELDS]
    : scope === 'invoice' ? [...INVOICE_FIELDS] : scope === 'payment' ? [...PAYMENT_FIELDS, ...INVOICE_FIELDS] : [];
}

const CHANNEL_LABEL: Record<string, string> = { whatsapp: 'WhatsApp', sms: 'SMS', email: 'Email', webhook: 'Webhook' };
const ROLE_LABEL: Record<string, string> = { employee: 'Employees', manager: 'Managers', admin: 'Admins' };

export function ConditionsEditor({ op, conditions, onChange, fieldOptions, errors = {} }: { op: 'and' | 'or'; conditions: Condition[]; onChange: (op: 'and' | 'or', c: Condition[]) => void; fieldOptions: Opt; errors?: Record<number, string> }) {
  const setCond = (i: number, c: Partial<Condition>) => onChange(op, conditions.map((x, j) => (j === i ? { ...x, ...c } : x)));
  return <div className="stack" style={{ gap: 14 }}>
    {conditions.length > 1 && <div className="field" style={{ maxWidth: 320 }}><label htmlFor="mop">How many must be true?</label><select id="mop" className="input" value={op} onChange={e => onChange(e.target.value as 'and' | 'or', conditions)}><option value="and">All of these</option><option value="or">Any one of these</option></select></div>}
    {conditions.map((c, i) => <div key={i} className="stack" style={{ gap: 6 }}><div className="inline">
      <select className="input" aria-label={`Condition ${i + 1} field`} value={c.field} onChange={e => setCond(i, { field: e.target.value })}>{!fieldOptions.some(([k]) => k === c.field) && <option value={c.field}>{c.field || 'Choose…'}</option>}{fieldOptions.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
      <select className="input" aria-label={`Condition ${i + 1} comparison`} value={c.op} onChange={e => { const o = e.target.value as Condition['op']; const { value, ...rest } = c; onChange(op, conditions.map((x, j) => (j === i ? (o === 'empty' || o === 'not_empty' ? { ...rest, op: o } : { ...rest, op: o, value: value ?? '' }) : x))); }}>{CONDITION_OPS.map(o => <option key={o} value={o}>{OP_LABEL[o]}</option>)}</select>
      {c.op !== 'empty' && c.op !== 'not_empty' && <input className="input" aria-label={`Condition ${i + 1} value`} value={String(c.value ?? '')} placeholder={c.op === 'before' || c.op === 'after' ? 'YYYY-MM-DD or today' : 'Type here'} aria-invalid={!!errors[i]} aria-describedby={errors[i] ? `cond-err-${i}` : undefined} onChange={e => setCond(i, { value: e.target.value })} />}
      <button type="button" className="btn quiet icon-only" aria-label={`Remove condition ${i + 1}`} title="Remove" onClick={() => onChange(op, conditions.filter((_, j) => j !== i))}><Icon name="close" /></button>
    </div>{errors[i] && <span id={`cond-err-${i}`} className="err" role="alert">{errors[i]}</span>}</div>)}
    <div><button type="button" className="btn sm" disabled={conditions.length >= 20 || fieldOptions.length === 0} onClick={() => onChange(op, [...conditions, { field: fieldOptions[0]![0], op: 'eq', value: '' }])}><Icon name="plus" size={16} />Add another check</button></div>
  </div>;
}

const UNITS = [['Minutes', 1], ['Hours', 60], ['Days', 1440]] as const;
/** "2 days" rather than "2880 minutes". The engine still stores minutes. */
function WaitFor({ minutes, onChange }: { minutes: number; onChange: (m: number) => void }) {
  const id = useId(); const [unit, setUnit] = useState<number>(() => (minutes && minutes % 1440 === 0 ? 1440 : minutes && minutes % 60 === 0 ? 60 : 1));
  return <><div className="field"><label htmlFor={`${id}n`}>How long?</label><input id={`${id}n`} className="input" type="number" min={1} max={Math.floor(525600 / unit)} value={minutes ? Math.round(minutes / unit) : ''} onChange={e => onChange(Math.round(Number(e.target.value) * unit))} /></div>
    <div className="field"><label htmlFor={`${id}u`}>Minutes, hours or days</label><select id={`${id}u`} className="input" value={unit} onChange={e => { const u = Number(e.target.value); setUnit(u); onChange(Math.min(525600, Math.round(minutes / unit) * u)); }}>{UNITS.map(([l, v]) => <option key={v} value={v}>{l}</option>)}</select></div></>;
}

export function ActionFields({ a, onChange, scope, object, modules, members, fieldOptions }: { a: Action; onChange: (a: Action) => void; scope: Scope; object?: string; modules: ModuleOption[]; members: MemberOption[]; fieldOptions: Opt }) {
  const id = useId(); const leadish = scope === 'lead' || scope === 'task'; const memberChoices = members.filter(m => m.active);
  const f = (k: string, label: string, control: (id: string) => ReactNode, wide = false, hint?: string) => <div className={`field${wide ? ' wide' : ''}`}><label htmlFor={id + k}>{label}</label>{control(id + k)}{hint && <span className="hint">{hint}</span>}</div>;
  const text = (k: string, label: string, v: string, on: (v: string) => void, max: number, hint?: string) => f(k, label, i => <input id={i} className="input" value={v} maxLength={max} onChange={e => on(e.target.value)} />, true, hint);
  const person = (k: string, label: string, v: string, on: (v: string) => void, extra: [string, string][] = []) => f(k, label, i => <select id={i} className="input" value={v} onChange={e => on(e.target.value)}>
    {v === '' && <option value="">Choose…</option>}{extra.map(([x, l]) => <option key={x} value={x}>{l}</option>)}{memberChoices.map(m => <option key={m.id} value={m.id}>{m.email} ({m.role})</option>)}</select>);
  const names = 'Words in {{ }} are filled in for you, like the person’s name.';
  return <div className="form-grid">
    {a.type === 'assign_round_robin' && <><fieldset className="wide" style={{ border: 0, padding: 0 }}><legend className="lbl-top" style={{ padding: 0 }}>Who takes turns?</legend><div className="ticks">{RR_ROLES.map(r => <label key={r} className="tick"><input type="checkbox" checked={(a.roles ?? ['employee']).includes(r)} onChange={e => { const cur = a.roles ?? ['employee']; const roles = e.target.checked ? [...cur, r] : cur.filter(x => x !== r); onChange({ ...a, roles: roles.length ? roles : cur }); }} />{ROLE_LABEL[r]}</label>)}</div></fieldset>
      <label className="tick wide"><input type="checkbox" checked={a.only_if_unassigned !== false} onChange={e => onChange({ ...a, only_if_unassigned: e.target.checked })} />Leave it alone if someone already has this lead</label></>}
    {a.type === 'assign_lead' && person('u', 'Who gets the lead?', a.user_id, v => onChange({ ...a, user_id: v }))}
    {a.type === 'create_task' && <>{text('t', 'What needs doing?', a.title, v => onChange({ ...a, title: v }), 200, names)}
      {person('o', 'Who does it?', a.owner, v => onChange({ ...a, owner: v }), [['lead_assignee', 'Whoever has the lead']])}
      {f('d', 'In how many days?', i => <input id={i} className="input" type="number" min={0} max={365} value={a.due_in_days ?? ''} onChange={e => onChange({ ...a, due_in_days: Number(e.target.value) })} />, false, '0 means today')}</>}
    {a.type === 'update_task_status' && <>{f('s', 'Make the to-do…', i => <select id={i} className="input" value={a.status} onChange={e => onChange(e.target.value === 'done' ? { type: 'update_task_status', status: 'done', outcome: a.outcome ?? 'Completed automatically' } : { type: 'update_task_status', status: 'open' })}><option value="done">Done</option><option value="open">Open again</option></select>)}
      {a.status === 'done' && text('oc', 'What should the note say?', a.outcome ?? '', v => onChange({ ...a, outcome: v }), 200)}</>}
    {a.type === 'update_record' && <>{f('f', 'Which field?', i => <select id={i} className="input" value={a.field} onChange={e => onChange({ ...a, field: e.target.value })}><option value="">Choose…</option>{(modules.find(m => m.key === object)?.fields ?? []).map(x => <option key={x.key} value={x.key}>{x.label}</option>)}</select>)}
      {f('v', 'Change it to', i => <input id={i} className="input" value={String(a.value)} onChange={e => onChange({ ...a, value: e.target.value })} />)}</>}
    {a.type === 'notify' && <>{person('r', 'Who should know?', a.recipient, v => onChange({ ...a, recipient: v }), [['event_actor', 'The person who did it'], ...(leadish ? [['lead_assignee', 'Whoever has the lead'] as [string, string]] : []), ...(scope === 'task' ? [['task_owner', 'Whoever has the to-do'] as [string, string]] : [])])}
      {text('nt', 'What should it say?', a.title, v => onChange({ ...a, title: v }), 120, names)}{text('nb', 'Anything more? (optional)', a.body ?? '', v => onChange({ ...a, body: v || undefined }), 500)}</>}
    {a.type === 'wait' && <>{fieldOptions.length > 0 && f('w', 'Wait for…', i => <select id={i} className="input" value={a.minutes !== undefined ? 'minutes' : 'field'} onChange={e => onChange(e.target.value === 'minutes' ? { type: 'wait', minutes: 60 } : { type: 'wait', until_field: fieldOptions[0]?.[0] ?? '' })}><option value="minutes">Some time</option><option value="field">A date on the record</option></select>)}
      {a.minutes !== undefined ? <WaitFor minutes={a.minutes} onChange={m => onChange({ ...a, minutes: m })} /> : f('wf', 'Which date?', i => <select id={i} className="input" value={a.until_field} onChange={e => onChange({ type: 'wait', until_field: e.target.value })}>{fieldOptions.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>)}</>}
    {a.type === 'request_integration' && <>{f('c', 'How?', i => <select id={i} className="input" value={a.channel} onChange={e => onChange({ ...a, channel: e.target.value, ...(e.target.value === 'webhook' ? {} : { to: 'lead_contact' as const }) })}>{CHANNELS.map(c => <option key={c} value={c}>{CHANNEL_LABEL[c] ?? c}</option>)}</select>)}
      {text('m', 'What should it say?', a.message, v => onChange({ ...a, message: v }), 1000, names)}
      <p className="muted wide">This is only written down until the channel is connected in Settings. Nothing is sent before that.</p></>}
  </div>;
}
