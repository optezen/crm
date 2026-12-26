'use client';
import { useState, useTransition } from 'react';
import Link from 'next/link';
import { IMPORT_TARGETS, MAX_IMPORT_ROWS, parseCsv, suggestMapping, type ImportTarget } from '../../lib/crm/csv';
import { importLeadsAction, readSheetAction } from '../../app/(app)/work/leads/actions';

/** Pick a file or paste a Google Sheet link, check which column goes where, import. */
export function ImportLeads() {
  const [csv, setCsv] = useState(''), [name, setName] = useState(''), [rows, setRows] = useState<string[][]>([]), [map, setMap] = useState<ImportTarget[]>([]);
  const [link, setLink] = useState(''), [err, setErr] = useState<string | null>(null), [done, setDone] = useState<string | null>(null); const [busy, start] = useTransition();
  const load = (text: string, from: string) => {
    setDone(null); const r = parseCsv(text);
    if (text.length > 2_000_000) return setErr('That file is too large (2 MB maximum).');
    if (r.length < 2) return setErr('The file needs a header row and at least one lead.');
    if (r.length - 1 > MAX_IMPORT_ROWS) return setErr(`Import up to ${MAX_IMPORT_ROWS} leads at a time. This file has ${r.length - 1}.`);
    setErr(null); setCsv(text); setName(from); setRows(r); setMap(suggestMapping(r[0]));
  };
  const reset = () => { setCsv(''); setRows([]); setMap([]); setErr(null); };
  const pickFile = async (f?: File) => { if (!f) return; if (/\.xlsx?$/i.test(f.name)) return setErr('This is an Excel file. In Excel use File, Save As, CSV UTF-8, then choose that file.'); load(await f.text(), f.name); };
  const send = () => start(async () => { const f = new FormData(); f.set('csv', csv); f.set('mapping', JSON.stringify(map)); const r = await importLeadsAction({}, f); if (r?.error) setErr(r.error); else { reset(); setDone(r?.ok ?? 'Imported.'); } });
  const count = rows.length - 1;
  if (rows.length === 0) return <div className="stack">
    {done && <p className="ok" role="status">{done} <Link href="/work/leads">Open leads</Link></p>}
    <label className="imp-drop" onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); void pickFile(e.dataTransfer.files[0]); }}><strong>Choose your CSV file</strong><span className="muted">Up to {MAX_IMPORT_ROWS} leads, 2 MB</span><input type="file" accept=".csv,text/csv" onChange={e => { void pickFile(e.target.files?.[0]); e.target.value = ''; }} /></label>
    <form className="field" onSubmit={e => { e.preventDefault(); start(async () => { const r = await readSheetAction(link); if (r.ok) load(r.csv, 'Google Sheet'); else setErr(r.error); }); }}>
      <label htmlFor="imp-link">Or paste a Google Sheet link</label>
      <div className="imp-link"><input id="imp-link" type="url" className="input" placeholder="https://docs.google.com/spreadsheets/d/..." value={link} onChange={e => setLink(e.target.value)} required /><button className="btn" disabled={busy}>{busy ? 'Reading' : 'Read sheet'}</button></div>
      <span className="muted small">The sheet must be shared as &ldquo;Anyone with the link&rdquo;. You can turn that off again after the import.</span></form>
    {err && <p className="err" role="alert">{err}</p>}
  </div>;
  return <div className="stack">
    <div><h2>Match your columns</h2><p className="muted">{name}: {count} {count === 1 ? 'lead' : 'leads'}. We guessed where each column goes. Change any that are wrong.</p></div>
    <ul className="imp-map">{rows[0].map((h, j) => { const eg = rows.slice(1).map(r => (r[j] ?? '').trim()).filter(Boolean).slice(0, 2).join(', '); return <li key={j}>
      <div><strong>{h.trim() || `Column ${j + 1}`}</strong><span className="muted small">{eg || 'Empty'}</span></div>
      <select className="input" aria-label={`Where ${h.trim() || `column ${j + 1}`} goes`} value={map[j]} onChange={e => setMap(map.map((x, i) => (i === j ? (e.target.value as ImportTarget) : x)))}>{IMPORT_TARGETS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></li>; })}</ul>
    {!map.includes('fullName') && <p className="notice" role="status">Choose which column holds the name.</p>}
    {err && <p className="err" role="alert">{err}</p>}
    <div className="row"><button type="button" className="btn primary" disabled={busy || !map.includes('fullName')} onClick={send}>{busy ? 'Importing' : `Import ${count} ${count === 1 ? 'lead' : 'leads'}`}</button><button type="button" className="btn quiet" disabled={busy} onClick={reset}>Choose another file</button></div>
  </div>;
}
