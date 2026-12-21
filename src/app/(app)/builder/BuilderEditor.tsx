'use client';
import { useMemo, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { CORE_MODULES, DEFAULT_CURRENCY, FIELD_KINDS, FIELD_KIND_LABEL, type FieldConfig, type FieldKind, type ModuleStatus, type ObjectConfig, type WorkspaceConfig } from '../../../lib/workspace/types';
import { diffConfig, fieldSlug, slug, uniqueKey, validateConfig } from '../../../lib/workspace/schema';
import type { VersionRow } from '../../../lib/workspace/builder';
import { Card } from '../../../components/ui/Card';
import { FieldInput } from '../../../components/ui/FieldInput';
import { LocalTime } from '../../../components/ui/LocalTime';
import { OperationsSettings } from './OperationsSettings';
import { aiDraftBuilderAction, discardAction, publishAction, restoreAction, saveDraftAction, saveVisualConfigAction, type BuilderResult } from './actions';
import { PublishBar } from '../../../components/ui/PublishBar';

const isCore = (key: string) => CORE_MODULES.some(c => c.key === key);
const norm = (c: WorkspaceConfig) => { const v = validateConfig(c); return v.ok ? JSON.stringify(v.value) : JSON.stringify(c); };
const STATUS_LABEL: Record<ModuleStatus, string> = { active: 'Active', planned: 'Planned', archived: 'Hidden' };
const newObject = (key: string, label: string): ObjectConfig => ({ key, label, fields: [{ key: 'name', label: 'Name', kind: 'text', required: true }] });

/** Field list for one record type. Published fields keep their type (records may use it) and can be hidden but not removed. */
export function FieldsEditor({ obj, pub, onChange }: { obj: ObjectConfig; pub?: ObjectConfig; onChange: (o: ObjectConfig) => void }) {
  const [name, setName] = useState(''), [kind, setKind] = useState<FieldKind>('text');
  const setField = (i: number, patch: Partial<FieldConfig>) => onChange({ ...obj, fields: obj.fields.map((f, j) => (j === i ? { ...f, ...patch } : f)) });
  const clean = (f: FieldConfig): FieldConfig => { const { options, currency, ...rest } = f; return { ...rest, ...(f.kind === 'choice' ? { options: options?.length ? options : ['Option 1'] } : {}), ...(f.kind === 'currency' ? { currency: currency ?? DEFAULT_CURRENCY } : {}) }; };
  return <div className="stack" style={{ gap: 10 }}>
    {obj.fields.map((f, i) => { const locked = pub?.fields.some(p => p.key === f.key); return <div className="inline" key={f.key} style={f.archived ? { opacity: .6 } : undefined}>
      <div className="field"><input className="input" aria-label={`${obj.label} field ${i + 1} name`} value={f.label} maxLength={60} onChange={e => setField(i, { label: e.target.value })} /></div>
      <select className="input" aria-label={`${f.label} type`} value={f.kind} disabled={locked} title={locked ? 'Records may use this field. To change the type, hide it and add a new one.' : undefined}
        onChange={e => setObjField(i, e.target.value as FieldKind)}>{FIELD_KINDS.map(k => <option key={k} value={k}>{FIELD_KIND_LABEL[k]}</option>)}</select>
      {f.kind === 'choice' && <div className="field"><input className="input" aria-label={`${f.label} dropdown options, comma separated`} placeholder="Options, comma separated" defaultValue={(f.options ?? []).join(', ')} onBlur={e => setField(i, { options: e.target.value.split(',').map(t => t.trim()).filter(Boolean) })} /></div>}
      {f.kind === 'currency' && <div className="field"><input className="input" style={{ width: 90 }} aria-label={`${f.label} currency code`} value={f.currency ?? DEFAULT_CURRENCY} maxLength={3} onChange={e => setField(i, { currency: e.target.value.toUpperCase() })} /></div>}
      <label className="row" style={{ gap: 6 }}><input type="checkbox" checked={!!f.required} disabled={!!f.archived} onChange={e => setField(i, { required: e.target.checked || undefined })} /> Required</label>
      <button type="button" className="btn quiet" onClick={() => setField(i, { archived: f.archived ? undefined : true })}>{f.archived ? 'Show' : 'Hide'}</button>
      {!locked && <button type="button" className="btn quiet" onClick={() => onChange({ ...obj, fields: obj.fields.filter((_, j) => j !== i) })}>Remove</button>}
    </div>; })}
    <div className="inline"><div className="field"><input className="input" aria-label={`New field name for ${obj.label}`} placeholder="New field" value={name} maxLength={60} onChange={e => setName(e.target.value)} /></div>
      <select className="input" aria-label="New field type" value={kind} onChange={e => setKind(e.target.value as FieldKind)}>{FIELD_KINDS.map(k => <option key={k} value={k}>{FIELD_KIND_LABEL[k]}</option>)}</select>
      <button type="button" className="btn" disabled={!name.trim() || obj.fields.length >= 30} onClick={() => { const label = name.trim().replace(/\s+/g, ' '); onChange({ ...obj, fields: [...obj.fields, clean({ key: uniqueKey(fieldSlug(label), obj.fields.map(f => f.key), '_'), label, kind })] }); setName(''); }}>Add field</button></div>
    <details><summary>Preview</summary>
      {obj.fields.some(f => !f.archived) ? <div className="form-grid" style={{ marginTop: 8 }}>{obj.fields.filter(f => !f.archived).map(f => <FieldInput key={f.key} field={f} disabled idPrefix={`pv-${obj.key}-`} />)}</div> : <p className="muted">No visible fields.</p>}</details>
  </div>;
  function setObjField(i: number, k: FieldKind) { onChange({ ...obj, fields: obj.fields.map((f, j) => (j === i ? clean({ ...f, kind: k }) : f)) }); }
}

export function BuilderEditor({ published, draft, aiAvailable, versions, token: initToken = null, publishedRev: initRev = null }: { published: WorkspaceConfig; draft: WorkspaceConfig | null; aiAvailable: boolean; versions: VersionRow[]; token?: string | null; publishedRev?: number | null }) {
  const router = useRouter();
  const [cfg, setCfg] = useState<WorkspaceConfig>(draft ?? published);
  const [msg, setMsg] = useState<{ ok: boolean; text: string; conflict?: boolean }>();
  const [token, setToken] = useState(initToken), [rev, setRev] = useState(initRev);
  const [pending, start] = useTransition();
  const [newModule, setNewModule] = useState(''), [tab, setTab] = useState('modules'), [aiText, setAiText] = useState(published.description ?? '');

  const valid = useMemo(() => validateConfig(cfg), [cfg]);
  const changes = useMemo(() => (valid.ok ? diffConfig(published, valid.value) : []), [valid, published]);
  const savedKey = draft ? norm(draft) : null;
  const dirty = norm(cfg) !== (savedKey ?? norm(published));
  const canPublish = !!draft && !dirty && valid.ok && changes.length > 0;
  const pubModules = new Set(published.modules.map(m => m.key));
  const moduleKeys = new Set(cfg.modules.map(m => m.key));
  const orphans = cfg.objects.filter(o => !moduleKeys.has(o.key));

  const set = (patch: Partial<WorkspaceConfig>) => setCfg(c => ({ ...c, ...patch }));
  const setObject = (o: ObjectConfig) => set({ objects: cfg.objects.some(x => x.key === o.key) ? cfg.objects.map(x => (x.key === o.key ? o : x)) : [...cfg.objects, o] });
  const setStatus = (i: number, status: ModuleStatus) => {
    const m = cfg.modules[i]!;
    const objects = status === 'active' && !cfg.objects.some(o => o.key === m.key) ? [...cfg.objects, newObject(m.key, m.label)] : cfg.objects; // an active module needs a record type to hold data
    set({ modules: cfg.modules.map((x, j) => (j === i ? { ...x, status } : x)), objects });
  };
  const run = (fn: () => Promise<BuilderResult>, after?: () => void) => start(async () => { const r = await fn(); setMsg({ ok: r.ok, text: r.ok ? r.message : r.error }); if (r.ok) { after?.(); router.refresh(); } });
  // Saved with a conflict check: refused when the draft or the live version changed since this page loaded (another tab, another admin, an AI plan), and nothing is overwritten.
  const saveChecked = () => start(async () => {
    if (!valid.ok) return;
    if (token === null) { const r = await saveDraftAction(valid.value); setMsg({ ok: r.ok, text: r.ok ? r.message : r.error }); if (r.ok) router.refresh(); return; }
    const r = await saveVisualConfigAction(valid.value, token, rev);
    if (r.ok) { setToken(r.token); setRev(r.published); setMsg({ ok: true, text: r.message }); router.refresh(); } else setMsg({ ok: false, text: r.error, conflict: r.conflict });
  });
  const askAi = () => start(async () => {
    const r = await aiDraftBuilderAction(aiText);
    if (!r.ok) return setMsg({ ok: false, text: r.error });
    setCfg({ ...r.value, businessName: published.businessName }); setTab('modules'); setMsg({ ok: true, text: 'Draft loaded. Review the modules, then save.' });
  });

  const status = draft ? 'draft' : 'live';
  return <div className="stack">
    <PublishBar dirty={dirty} hasDraft={!!draft} errors={valid.ok ? [] : valid.errors} changes={changes} pending={pending} canPublish={canPublish} msg={msg} onSave={saveChecked}
      onPublish={() => { if (confirm('Publish this version? It becomes the live workspace configuration for everyone.')) run(publishAction, () => setMsg(undefined)); }}
      onDiscard={() => { if (draft) { if (confirm('Discard the saved draft?')) run(discardAction, () => setCfg(published)); } else setCfg(published); }} />
    <nav className="tabs" aria-label="Module settings">{([['modules', 'Modules'], ['business', 'Appointments, stock and billing'], ['versions', 'Versions'], ...(aiAvailable ? [['ai', 'Assistant']] : [])] as [string, string][]).map(([k, l]) => <button key={k} type="button" aria-current={tab === k ? 'page' : undefined} onClick={() => setTab(k)}>{l}</button>)}</nav>

    {tab === 'modules' && <>
      <form className="toolbar" onSubmit={e => { e.preventDefault(); if (!newModule.trim() || cfg.modules.length >= 40) return; const label = newModule.trim().replace(/\s+/g, ' '); const key = uniqueKey(slug(label), [...cfg.modules.map(m => m.key), ...cfg.objects.map(o => o.key)]); set({ modules: [...cfg.modules, { key, label, status: 'active' }], objects: [...cfg.objects, newObject(key, label)] }); setNewModule(''); }}>
        <input className="input" aria-label="New module name" placeholder="New module, such as Vehicles" style={{ width: 260 }} value={newModule} maxLength={60} onChange={e => setNewModule(e.target.value)} /><button className="btn" disabled={!newModule.trim() || cfg.modules.length >= 40}>Add module</button></form>
      {cfg.modules.filter(m => !isCore(m.key)).length === 0 && <div className="card empty-state"><strong>No custom modules</strong><p>Leads, contacts, accounts and deals are built in. Add a module for anything else you track.</p></div>}
      {cfg.modules.map((m, i) => { if (isCore(m.key)) return null; const o = cfg.objects.find(x => x.key === m.key); return <section key={`${status}-${m.key}`} className="card" aria-label={m.label}>
        <div className="inline">
          <div className="field"><label htmlFor={`mn-${m.key}`}>Name</label><input id={`mn-${m.key}`} className="input" value={m.label} maxLength={60} onChange={e => set({ modules: cfg.modules.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)) })} /></div>
          <div className="field"><label htmlFor={`ms-${m.key}`}>Status</label><select id={`ms-${m.key}`} className="input" value={m.status} onChange={e => setStatus(i, e.target.value as ModuleStatus)}>{(Object.keys(STATUS_LABEL) as ModuleStatus[]).map(x => <option key={x} value={x}>{STATUS_LABEL[x]}</option>)}</select></div>
          {!pubModules.has(m.key) && <button type="button" className="btn quiet" onClick={() => set({ modules: cfg.modules.filter((_, j) => j !== i), objects: cfg.objects.filter(x => x.key !== m.key || pubModules.has(x.key)) })}>Remove</button>}
        </div>
        {o ? <details><summary>Fields ({o.fields.filter(f => !f.archived).length})</summary><div style={{ paddingTop: 12 }}><FieldsEditor obj={o} pub={published.objects.find(x => x.key === m.key)} onChange={setObject} /></div></details>
          : <div><button type="button" className="btn" onClick={() => setObject(newObject(m.key, m.label))}>Add fields</button></div>}
      </section>; })}
      {orphans.length > 0 && <Card title="Not shown in any module">{orphans.map(o => <div key={o.key} className="stack" style={{ gap: 8 }}>
        <div className="row"><strong>{o.label}</strong>
          <button type="button" className="btn sm" onClick={() => set({ modules: [...cfg.modules, { key: o.key, label: o.label, status: 'active' }] })}>Create module</button>
          {!published.objects.some(x => x.key === o.key) && <button type="button" className="btn quiet sm" onClick={() => set({ objects: cfg.objects.filter(x => x.key !== o.key) })}>Remove</button>}</div>
        <details><summary>Fields ({o.fields.length})</summary><FieldsEditor obj={o} pub={published.objects.find(x => x.key === o.key)} onChange={setObject} /></details></div>)}</Card>}
    </>}

    {tab === 'business' && <OperationsSettings cfg={cfg} published={published} onChange={operations => set({ operations })} />}

    {tab === 'versions' && <Card title="Versions" description="Restoring a version loads it as a draft for you to review.">
      {versions.map(v => <div key={v.revision} className="listrow"><div className="row"><strong>Version {v.revision}</strong><span className={`badge ${v.status === 'published' ? 'ok' : ''}`}>{v.status === 'published' ? 'Live' : v.status === 'draft' ? 'Draft' : 'Past'}</span><span className="muted small"><LocalTime iso={v.createdAt} /></span></div>
        {v.status === 'archived' && <button type="button" className="btn sm" disabled={pending} onClick={() => { if (confirm(`Load version ${v.revision} as your draft? Your current draft, if any, is replaced.`)) run(() => restoreAction(v.revision)); }}>Restore</button>}</div>)}</Card>}

    {tab === 'ai' && <Card title="Draft from a description" description="Fills this editor with suggested modules and stages. Nothing is saved until you save it.">
      <div className="field"><label htmlFor="ai-desc">What does your business do?</label><textarea id="ai-desc" className="input" value={aiText} maxLength={1000} onChange={e => setAiText(e.target.value)} /></div>
      <div><button type="button" className="btn" disabled={pending} onClick={askAi}>{pending ? 'Working…' : 'Draft'}</button></div></Card>}
  </div>;
}
