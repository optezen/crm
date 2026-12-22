'use client';
// Visual pipeline editor on the workspace configuration draft. Renames and removals are recorded as a migration plan that the database applies atomically at publish;
// a stage that still holds leads cannot be removed without choosing where they go.
import { useMemo, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { STAGE_COLORS, type StageColor, type WorkspaceConfig } from '../../lib/workspace/types';
import { diffConfig, validateConfig } from '../../lib/workspace/schema';
import { COLOR_HEX, addRow, modelFromPipeline, moveRow, patchRow, pipelineFromModel, removeRow, setTarget, unplanned, type PipelineModel } from '../../lib/builder/pipeline';
import { commit, history, redo, seal, undo, type History } from '../../lib/builder/history';
import { discardAction, publishAction, saveVisualConfigAction } from '../../app/(app)/builder/actions';
import { Icon } from '../ui/Icon';
import { PublishBar } from '../ui/PublishBar';

export function PipelineStudio({ published, draft, token: initToken, publishedRev: initRev, counts }: { published: WorkspaceConfig; draft: WorkspaceConfig | null; token: string; publishedRev: number | null; counts: Record<string, number> }) {
  const router = useRouter(); const [pending, start] = useTransition();
  const base = draft ?? published;
  const [h, setH] = useState<History<PipelineModel>>(() => history(modelFromPipeline(base.pipeline, published.pipeline)));
  const m = h.present; const set = (n: PipelineModel, key: string | null = null) => setH(c => commit(c, n, key));
  const [token, setToken] = useState(initToken), [rev, setRev] = useState(initRev), [hasDraft, setHasDraft] = useState(!!draft);
  const cfg: WorkspaceConfig = useMemo(() => ({ ...base, pipeline: pipelineFromModel(m) }), [base, m]);
  const [saved, setSaved] = useState(() => JSON.stringify(pipelineFromModel(h.present)));
  const [msg, setMsg] = useState<{ ok: boolean; text: string; conflict?: boolean }>();
  const [name, setName] = useState(''); const [dragFrom, setDragFrom] = useState<number | null>(null), [dragOver, setDragOver] = useState<number | null>(null);
  const valid = useMemo(() => validateConfig(cfg), [cfg]);
  const blockers = useMemo(() => unplanned(m, counts), [m, counts]);
  const changes = useMemo(() => (valid.ok ? diffConfig(published, valid.value) : []), [valid, published]);
  const dirty = JSON.stringify(cfg.pipeline) !== saved;
  const save = () => { if (!valid.ok || blockers.length) return; start(async () => { const r = await saveVisualConfigAction(valid.value, token, rev); setMsg(r.ok ? { ok: true, text: r.message } : { ok: false, text: r.error, conflict: r.conflict }); if (r.ok) { setToken(r.token); setRev(r.published); setSaved(JSON.stringify(cfg.pipeline)); setHasDraft(true); } }); };
  const run = (fn: () => Promise<{ ok: true; message: string } | { ok: false; error: string }>) => start(async () => { const r = await fn(); setMsg(r.ok ? { ok: true, text: r.message } : { ok: false, text: r.error }); if (r.ok) router.refresh(); });
  const canPublish = hasDraft && !dirty && valid.ok && !blockers.length && changes.length > 0 && !pending;
  const dup = (i: number) => m.rows.some((r, j) => j !== i && r.name.trim() === m.rows[i]!.name.trim());

  return <div className="stack" style={{ gap: 12 }}>
    <PublishBar dirty={dirty} hasDraft={hasDraft} errors={[...blockers, ...(valid.ok ? [] : valid.errors)]} changes={changes} pending={pending} canPublish={canPublish} msg={msg} onSave={save}
      onPublish={() => { if (confirm('Publish this pipeline? Leads in renamed or removed stages are moved as planned.')) run(() => publishAction()); }}
      onDiscard={() => { if (!hasDraft) setH(history(modelFromPipeline(published.pipeline, published.pipeline))); else if (confirm('Discard the saved draft?')) run(() => discardAction()); }}>
      <button type="button" className="btn quiet" disabled={!h.past.length} onClick={() => setH(c => undo(seal(c)))}>Undo</button>
      <button type="button" className="btn quiet" disabled={!h.future.length} onClick={() => setH(c => redo(c))}>Redo</button>
    </PublishBar>
      <section aria-label="Stages" className="stack" style={{ gap: 8 }}>
        {m.rows.map((r, i) => <div key={r.key} className={`form-canvas-field stage-row${dragOver === i && dragFrom !== i ? ' drop' : ''}`} draggable
          onDragStart={e => { setDragFrom(i); e.dataTransfer.setData('text/plain', r.key); e.dataTransfer.effectAllowed = 'move'; }} onDragOver={e => { e.preventDefault(); setDragOver(i); }}
          onDrop={e => { e.preventDefault(); if (dragFrom !== null) set({ ...m, rows: moveRow(m.rows, dragFrom, i) }); setDragFrom(null); setDragOver(null); }} onDragEnd={() => { setDragFrom(null); setDragOver(null); }}
          onKeyDown={e => { if (e.altKey && e.key === 'ArrowUp') { e.preventDefault(); set({ ...m, rows: moveRow(m.rows, i, i - 1) }); } else if (e.altKey && e.key === 'ArrowDown') { e.preventDefault(); set({ ...m, rows: moveRow(m.rows, i, i + 1) }); } }}>
          <Icon name="grip" size={16} className="grip" /><span className="swatch" aria-hidden style={{ background: COLOR_HEX[r.color ?? 'gray'] }} />
          <div className="field grow"><label className="sr-only" htmlFor={`st-${r.key}`}>Stage {i + 1} name</label><input id={`st-${r.key}`} className="input" value={r.name} maxLength={80} aria-invalid={!r.name.trim() || dup(i)} onChange={e => set(patchRow(m, r.key, { name: e.target.value }), `n:${r.key}`)} />
            {r.liveName && r.liveName !== r.name.trim() && <span className="hint">Was “{r.liveName}”. {leads(counts[r.liveName] ?? 0)} will move when you publish.</span>}{dup(i) && <span className="err">Stage names must be unique.</span>}</div>
          <select className="input" aria-label={`${r.name} colour`} value={r.color ?? 'gray'} onChange={e => set(patchRow(m, r.key, { color: e.target.value as StageColor }))}>{STAGE_COLORS.map(c => <option key={c} value={c}>{c[0]!.toUpperCase() + c.slice(1)}</option>)}</select>
          <label className="row" style={{ gap: 6 }}><input type="checkbox" checked={!!r.requires_assignee} onChange={e => set(patchRow(m, r.key, { requires_assignee: e.target.checked || undefined }))} /> Needs a person</label>
          <label className="row" style={{ gap: 6 }}><input type="checkbox" checked={!!r.requires_summary} onChange={e => set(patchRow(m, r.key, { requires_summary: e.target.checked || undefined }))} /> Needs a note of what they want</label>
          <span className="muted small num">{r.liveName ? leads(counts[r.liveName] ?? 0) : 'New'}</span>
          <button type="button" className="btn quiet icon-only" aria-label={`Move ${r.name} up`} disabled={i === 0} onClick={() => set({ ...m, rows: moveRow(m.rows, i, i - 1) })}><Icon name="up" size={16} /></button>
          <button type="button" className="btn quiet icon-only" aria-label={`Move ${r.name} down`} disabled={i === m.rows.length - 1} onClick={() => set({ ...m, rows: moveRow(m.rows, i, i + 1) })}><Icon name="down" size={16} /></button>
          <button type="button" className="btn quiet" disabled={m.rows.length <= 2} onClick={() => set(removeRow(m, r.key))}>Remove</button>
        </div>)}
        <div className="inline"><div className="field"><label htmlFor="ns" className="sr-only">New stage</label><input id="ns" className="input" placeholder="New stage" value={name} maxLength={80} onChange={e => setName(e.target.value)} /></div>
          <button type="button" className="btn" disabled={!name.trim() || m.rows.length >= 20} onClick={() => { set(addRow(m, name)); setName(''); }}>Add stage</button></div>
        {m.removed.length > 0 && <div className="studio-pane"><h2>Removed stages</h2>{m.removed.map(x => <div key={x.liveName} className="inline"><span><strong>{x.liveName}</strong> <span className="muted small">{leads(counts[x.liveName] ?? 0)}</span></span>
          <div className="field"><label htmlFor={`rt-${x.liveName}`}>Move its leads to</label><select id={`rt-${x.liveName}`} className="input" value={x.targetKey ?? ''} onChange={e => set(setTarget(m, x.liveName, e.target.value || null))}><option value="">{(counts[x.liveName] ?? 0) > 0 ? 'Choose a stage…' : 'No leads, nothing to move'}</option>{m.rows.map(r => <option key={r.key} value={r.key}>{r.name}</option>)}</select></div></div>)}</div>}
      </section>
    <p className="muted small">Leads are never lost when a stage is renamed or removed. They move to the stage you choose when you publish.</p>
  </div>;
}
const leads = (n: number) => `${n} ${n === 1 ? 'lead' : 'leads'}`;
