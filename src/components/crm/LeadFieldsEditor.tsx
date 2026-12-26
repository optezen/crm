'use client';
import { useRef, useState, useTransition } from 'react';
import { LEAD_FORM_SECTIONS, MAX_OWN_FIELDS, OWN_FIELD_KINDS, OWN_FIELD_KIND_LABEL, LEAD_FIELD_SETS, missingFields, type LeadFormSection, type OwnField, type OwnFieldKind } from '../../lib/crm/lead-details';
import { Icon } from '../ui/Icon';

type Row = OwnField & { uid: number; choices: string };
/** Add, rename, reorder and hide the business's own lead fields. A saved field can be hidden but not removed, so nothing that was filled in is lost. */
export function LeadFieldsEditor({ initial, save }: { initial: OwnField[]; save: (fields: OwnField[]) => Promise<{ ok: true; fields: OwnField[] } | { ok: false; error: string }> }) {
  const n = useRef(0); const row = (f: OwnField): Row => ({ ...f, uid: n.current++, choices: (f.options ?? []).join('\n') });
  const [rows, setRows] = useState<Row[]>(() => initial.map((f, i) => ({ ...f, uid: -1 - i, choices: (f.options ?? []).join('\n') }))); const [saved, setSaved] = useState(() => new Set(initial.map(f => f.key)));
  const [open, setOpen] = useState<number | null>(null); const [dirty, setDirty] = useState(false); const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null); const [busy, start] = useTransition();
  const edit = (f: (r: Row[]) => Row[]) => { setRows(f); setDirty(true); setMsg(null); };
  const set = (uid: number, change: Partial<Row>) => edit(rs => rs.map(r => r.uid === uid ? { ...r, ...change } : r));
  const move = (uid: number, by: -1 | 1) => edit(rs => { const at = rs.findIndex(r => r.uid === uid), same = rs.map((r, i) => r.section === rs[at]!.section ? i : -1).filter(i => i >= 0), to = same[same.indexOf(at) + by]; if (to === undefined) return rs; const out = [...rs]; [out[at], out[to]] = [out[to]!, out[at]!]; return out; });
  const add = (section: LeadFormSection) => { const r = row({ key: '', label: '', kind: 'text', section }); edit(rs => [...rs, r]); setOpen(r.uid); };
  const noChoices = rows.filter(r => r.kind === 'choice' && !r.archived && !r.choices.trim()).length;
  const submit = () => start(async () => {
    const r = await save(rows.map(({ uid: _, choices, ...f }) => ({ ...f, options: f.kind === 'choice' ? choices.split('\n') : undefined })));
    if (!r.ok) return setMsg({ ok: false, text: r.error });
    setRows(rs => rs.map((x, i) => ({ ...x, ...r.fields[i]!, choices: (r.fields[i]!.options ?? []).join('\n') }))); setSaved(new Set(r.fields.map(f => f.key))); setDirty(false); setMsg({ ok: true, text: 'Saved. The lead form shows these fields now.' });
  });
  return <div className="stack">
    {LEAD_FIELD_SETS.map(s => { const more = missingFields(s, rows); return more.length > 0 && rows.length + more.length <= MAX_OWN_FIELDS && <section key={s.key} className="card row between"><div><h2>{s.question}</h2><p className="muted">Add {more.length} ready-made fields: {s.summary}.</p></div>
      <button type="button" className="btn" onClick={() => edit(rs => [...rs, ...more.map(row)])}>{s.button}</button></section>; })}
    {noChoices > 0 && <p className="notice">{noChoices === 1 ? '1 dropdown has' : `${noChoices} dropdowns have`} no choices yet. Open {noChoices === 1 ? 'it' : 'each one'} below and type the choices.</p>}
    {LEAD_FORM_SECTIONS.map(([key, title]) => { const list = rows.filter(r => r.section === key); return <section key={key} className="card"><h2>{title}</h2>
      {list.length > 0 && <ul className="plain lfe">{list.map((r, i) => <li key={r.uid} data-off={r.archived || undefined}>
        <div className="row between"><button type="button" className="lfe-name" aria-expanded={open === r.uid} onClick={() => setOpen(open === r.uid ? null : r.uid)}><Icon name={open === r.uid ? 'down' : 'next'} size={15} /><strong>{r.label || 'New field'}</strong><small className="muted">{OWN_FIELD_KIND_LABEL[r.kind]}{r.kind === 'choice' && !r.choices.trim() ? ', no choices yet' : ''}{r.archived ? ', hidden' : ''}</small></button>
          <span className="lfe-do"><button type="button" className="btn quiet sm icon-only" disabled={i === 0} aria-label={`Move ${r.label || 'new field'} up`} onClick={() => move(r.uid, -1)}><Icon name="up" size={15} /></button><button type="button" className="btn quiet sm icon-only" disabled={i === list.length - 1} aria-label={`Move ${r.label || 'new field'} down`} onClick={() => move(r.uid, 1)}><Icon name="down" size={15} /></button>
            {saved.has(r.key) ? <button type="button" className="btn quiet sm" onClick={() => set(r.uid, { archived: !r.archived })}>{r.archived ? 'Show' : 'Hide'}<span className="sr-only"> {r.label}</span></button> : <button type="button" className="btn quiet sm" onClick={() => edit(rs => rs.filter(x => x.uid !== r.uid))}>Remove<span className="sr-only"> {r.label || 'new field'}</span></button>}</span></div>
        {open === r.uid && <div className="form-grid lfe-open">
          <div className="field"><label htmlFor={`n${r.uid}`}>Name</label><input id={`n${r.uid}`} className="input" value={r.label} maxLength={60} autoFocus={!r.label} onChange={e => set(r.uid, { label: e.target.value })} /></div>
          <div className="field"><label htmlFor={`k${r.uid}`}>Type</label><select id={`k${r.uid}`} className="input" value={r.kind} onChange={e => set(r.uid, { kind: e.target.value as OwnFieldKind })}>{OWN_FIELD_KINDS.map(k => <option key={k} value={k}>{OWN_FIELD_KIND_LABEL[k]}</option>)}</select></div>
          <div className="field"><label htmlFor={`s${r.uid}`}>Section</label><select id={`s${r.uid}`} className="input" value={r.section} onChange={e => set(r.uid, { section: e.target.value as LeadFormSection })}>{LEAD_FORM_SECTIONS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div>
          {r.kind === 'choice' && <div className="field wide"><label htmlFor={`c${r.uid}`}>Choices, one on each line</label><textarea id={`c${r.uid}`} className="input" rows={5} value={r.choices} onChange={e => set(r.uid, { choices: e.target.value })} /></div>}
          {r.kind !== 'yes_no' && <label className="chk wide"><input type="checkbox" checked={!!r.required} onChange={e => set(r.uid, { required: e.target.checked })} />Must be filled in</label>}
        </div>}
      </li>)}</ul>}
      <button type="button" className="btn sm" disabled={rows.length >= MAX_OWN_FIELDS} onClick={() => add(key)}><Icon name="plus" size={15} />Add field<span className="sr-only"> to {title}</span></button></section>; })}
    <div className="lfe-save"><button type="button" className="btn primary" disabled={busy || !dirty} onClick={submit}>{busy ? 'Saving…' : 'Save fields'}</button>{msg ? <p role={msg.ok ? 'status' : 'alert'} className={msg.ok ? 'ok' : 'err'}>{msg.text}</p> : dirty && <span className="muted">Not saved yet</span>}</div>
  </div>;
}
