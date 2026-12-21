'use client';

import { useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import type { BlueprintDefinition, BlueprintRole, BlueprintTransition } from '../../lib/blueprints/types';
import { simulateTransition, summarizeBlueprint, validateBlueprint } from '../../lib/blueprints/validate';
import { Icon } from '../ui/Icon';
import { publishBlueprintAction, saveBlueprintAction, toggleBlueprintAction } from '../../app/(app)/builder/blueprints/actions';

const ALL_ROLES: BlueprintRole[] = ['owner', 'admin', 'manager', 'employee'];
const NODE_W = 220;
const NODE_H = 84;

function autoLayout(states: string[]): Record<string, { x: number; y: number }> {
  const pos: Record<string, { x: number; y: number }> = {};
  const cols = 3;
  states.forEach((s, i) => {
    const col = i % cols;
    const row = Math.floor(i / cols);
    pos[s] = { x: 48 + col * 372, y: 48 + row * 170 };
  });
  return pos;
}

export function BlueprintStudio({
  initialId,
  initialName,
  initialModuleKey,
  initialStageField,
  initialEnabled,
  publishedVersion,
  initialDefinition,
  availableFields,
}: {
  initialId: string | null;
  initialName: string;
  initialModuleKey: string;
  initialStageField: string;
  initialEnabled: boolean;
  publishedVersion: number | null;
  initialDefinition: BlueprintDefinition;
  availableFields: { key: string; label: string }[];
}) {
  const router = useRouter();
  const [bpId, setBpId] = useState<string | null>(initialId);
  const [name, setName] = useState(initialName);
  const [moduleKey] = useState(initialModuleKey);
  const [stageField] = useState(initialStageField);
  const [enabled, setEnabled] = useState(initialEnabled);
  const [def, setDef] = useState<BlueprintDefinition>(initialDefinition);
  const [positions, setPositions] = useState<Record<string, { x: number; y: number }>>(() => autoLayout(initialDefinition.states));
  const [zoom, setZoom] = useState(1);
  const [newState, setNewState] = useState('');
  const [selectedTransitionId, setSelectedTransitionId] = useState<string | null>(initialDefinition.transitions[0]?.id ?? null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [inspectorTab, setInspectorTab] = useState<'before' | 'during' | 'after' | 'simulate' | 'ai'>('ai');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  // Dragging state nodes & drag-to-connect from port
  const dragRef = useRef<{ state: string; startX: number; startY: number; origX: number; origY: number } | null>(null);
  const [connectDrag, setConnectDrag] = useState<{ from: string; x: number; y: number } | null>(null);
  const canvasInnerRef = useRef<HTMLDivElement | null>(null);

  // Simulator state
  const [simState, setSimState] = useState(initialDefinition.states[0] ?? 'New');
  const [simRole, setSimRole] = useState<BlueprintRole>('employee');
  const [simOwner, setSimOwner] = useState(true);
  const [simNote, setSimNote] = useState('');
  const [simFields, setSimFields] = useState<Record<string, string>>({});
  const [simChecks, setSimChecks] = useState<string[]>([]);

  // Conversational AI state
  const [aiPrompt, setAiPrompt] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiHistory, setAiHistory] = useState<{ role: 'user' | 'ai'; text: string }[]>([]);

  const validation = validateBlueprint(def);
  const selectedTr = def.transitions.find((t) => t.id === selectedTransitionId) ?? null;

  function getPos(st: string, idx: number) {
    return positions[st] ?? { x: 48 + (idx % 3) * 372, y: 48 + Math.floor(idx / 3) * 170 };
  }

  function onNodePointerDown(e: React.PointerEvent, st: string, idx: number) {
    if ((e.target as HTMLElement).closest('button')) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const p = getPos(st, idx);
    dragRef.current = { state: st, startX: e.clientX, startY: e.clientY, origX: p.x, origY: p.y };
  }

  function onNodePointerMove(e: React.PointerEvent) {
    const d = dragRef.current;
    if (!d) return;
    const dx = (e.clientX - d.startX) / zoom;
    const dy = (e.clientY - d.startY) / zoom;
    setPositions((prev) => ({
      ...prev,
      [d.state]: { x: Math.max(12, Math.round(d.origX + dx)), y: Math.max(12, Math.round(d.origY + dy)) },
    }));
  }

  function onNodePointerUp() {
    dragRef.current = null;
  }

  function updateTransition(id: string, patch: Partial<BlueprintTransition>) {
    setDef((prev) => ({
      ...prev,
      transitions: prev.transitions.map((t) => (t.id === id ? { ...t, ...patch } : t)),
    }));
  }

  function addState(label: string) {
    if (!label.trim()) return;
    const trimmed = label.trim();
    if (def.states.includes(trimmed)) return;
    const nextStates = [...def.states, trimmed];
    setDef((prev) => ({ ...prev, states: nextStates }));
    setPositions((prev) => ({
      ...prev,
      [trimmed]: { x: 48 + ((nextStates.length - 1) % 3) * 372, y: 48 + Math.floor((nextStates.length - 1) / 3) * 170 },
    }));
  }

  function addTransition(fromState?: string, toStateOverride?: string) {
    const toState = toStateOverride ?? def.states.find((s) => s !== fromState) ?? def.states[0];
    if (fromState && fromState === toState) return;
    const id = `tr_${Date.now().toString(36)}`;
    const next: BlueprintTransition = {
      id,
      name: fromState ? `Move to ${toState}` : `Mark ${toState}`,
      from: fromState,
      to: toState,
      common: !fromState,
      before: { roles: ['owner', 'admin', 'manager', 'employee'] },
      during: {},
      after: {},
    };
    setDef((prev) => ({ ...prev, transitions: [...prev.transitions, next] }));
    setSelectedTransitionId(id);
    setInspectorTab('before');
  }

  function removeTransition(id: string) {
    setDef((prev) => ({ ...prev, transitions: prev.transitions.filter((t) => t.id !== id) }));
    if (selectedTransitionId === id) setSelectedTransitionId(null);
  }

  function handleSave() {
    setErrorMsg(null);
    setStatusMsg(null);
    startTransition(async () => {
      const res = await saveBlueprintAction({ blueprintId: bpId, name, moduleKey, stageField, definition: def });
      if (!res.ok) { setErrorMsg(res.error); return; }
      setBpId(res.id);
      setStatusMsg('Draft saved.');
      if (!initialId) router.replace(`/builder/blueprints/${res.id}`);
    });
  }

  function handlePublish() {
    setErrorMsg(null);
    setStatusMsg(null);
    startTransition(async () => {
      let id = bpId;
      const saved = await saveBlueprintAction({ blueprintId: id, name, moduleKey, stageField, definition: def });
      if (!saved.ok) { setErrorMsg(saved.error); return; }
      id = saved.id;
      setBpId(id);
      const pub = await publishBlueprintAction(id, true);
      if (!pub.ok) { setErrorMsg(pub.error); return; }
      setEnabled(true);
      setStatusMsg(`Published version ${pub.version}.`);
      if (!initialId) router.replace(`/builder/blueprints/${id}`);
    });
  }

  function handleToggle() {
    if (!bpId) return;
    setErrorMsg(null);
    startTransition(async () => {
      const res = await toggleBlueprintAction(bpId, !enabled);
      if (!res.ok) { setErrorMsg(res.error); return; }
      setEnabled(!enabled);
      setStatusMsg(!enabled ? 'Blueprint turned on.' : 'Blueprint paused.');
    });
  }

  async function handleAiDraft() {
    const text = aiPrompt.trim();
    if (!text) return;
    setAiLoading(true);
    setErrorMsg(null);
    setStatusMsg(null);
    setAiHistory((h) => [...h, { role: 'user', text }]);
    setAiPrompt('');
    try {
      const res = await fetch('/api/blueprints/ai-draft', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: text, moduleKey, states: def.states, fields: availableFields, currentDefinition: def }),
      });
      const rawText = await res.text();
      let json: { definition?: BlueprintDefinition; name?: string; reply?: string; error?: string } = {};
      try { json = JSON.parse(rawText); } catch { json = { error: `Server returned HTTP ${res.status}` }; }
      if (!res.ok || !json.definition) {
        const err = json.error || 'Could not update blueprint.';
        setErrorMsg(err);
        setAiHistory((h) => [...h, { role: 'ai', text: `Error: ${err}` }]);
      } else {
        const nextDef = json.definition;
        setDef(nextDef);
        setPositions((prev) => {
          const next = { ...prev };
          const layout = autoLayout(nextDef.states);
          for (const st of nextDef.states) {
            if (!next[st]) next[st] = layout[st];
          }
          return next;
        });
        if (json.name && !bpId) setName(json.name);
        setSelectedTransitionId(nextDef.transitions?.[nextDef.transitions.length - 1]?.id ?? null);
        const reply = json.reply || 'Updated.';
        setAiHistory((h) => [...h, { role: 'ai', text: reply }]);
        setStatusMsg(reply);
      }
    } catch {
      setErrorMsg('The assistant could not be reached.');
    } finally {
      setAiLoading(false);
    }
  }

  const simResult = selectedTr
    ? simulateTransition(def, {
        currentState: simState,
        transitionId: selectedTr.id,
        role: simRole,
        isOwner: simOwner,
        fields: simFields,
        note: simNote,
        checkedItems: simChecks,
      })
    : null;

  // Compute canvas dimensions
  const allCoords = def.states.map((s, i) => getPos(s, i));
  const canvasW = Math.max(920, ...allCoords.map((p) => p.x + NODE_W + 120));
  const canvasH = Math.max(480, ...allCoords.map((p) => p.y + NODE_H + 140));
  const directedTransitions = def.transitions.filter((t) => !t.common && t.from);

  const stageOptions = def.states.map(x => <option key={x} value={x}>{x}</option>);
  const openRules = (id: string) => { setSelectedTransitionId(id); setInspectorTab('before'); setDrawerOpen(true); };
  const common = def.transitions.filter(t => t.common);
  const stateTone = (st: string) => { const l = st.toLowerCase(); return l.includes('lost') || l.includes('not paid') ? 'bad' : l.includes('won') || l.includes('paid') ? 'good' : ''; };

  return <div className="stack" style={{ gap: 12 }}>
    <div className="studio-bar">
      <input className="input title-input" value={name} onChange={e => setName(e.target.value)} aria-label="Blueprint name" />
      <span className={`badge ${enabled ? 'ok' : ''}`}>{publishedVersion ? (enabled ? 'Live' : 'Paused') : 'Draft'}</span>
      <span className="end row">
        <button type="button" className="btn quiet" onClick={() => { setInspectorTab('ai'); setDrawerOpen(true); }}>Assistant</button>
        <button type="button" className="btn quiet" onClick={() => { setInspectorTab('simulate'); setDrawerOpen(true); }}>Test</button>
        {bpId && publishedVersion && <button type="button" className="btn" disabled={isPending} onClick={handleToggle}>{enabled ? 'Pause' : 'Turn on'}</button>}
        <button type="button" className="btn" disabled={isPending || !validation.ok} onClick={handleSave}>Save draft</button>
        <button type="button" className="btn primary" disabled={isPending || !validation.ok} onClick={handlePublish}>Publish</button>
      </span>
    </div>
    <p className="muted">{summarizeBlueprint(def)}</p>
    {errorMsg && <p className="err" role="alert">{errorMsg}</p>}
    {statusMsg && <p className="ok" role="status">{statusMsg}</p>}
    {!validation.ok && <div className="notice" role="alert"><strong>Fix before saving</strong><ul>{validation.errors.map(e => <li key={e}>{e}</li>)}</ul></div>}

    <div className={drawerOpen ? 'studio two' : undefined}>
      <div className="bp">
        <div className="bp-bar">
          <form className="row" onSubmit={e => { e.preventDefault(); addState(newState); setNewState(''); }}><input className="input" aria-label="New stage name" placeholder="New stage" value={newState} maxLength={60} onChange={e => setNewState(e.target.value)} /><button className="btn" disabled={!newState.trim()}>Add stage</button></form>
          <button type="button" className="btn" disabled={def.states.length < 2} onClick={() => { addTransition(def.states[0]); setDrawerOpen(true); }}>Add move</button>
          <span className="end row">
            <button type="button" className="btn quiet" onClick={() => setPositions(autoLayout(def.states))}>Tidy up</button>
            <button type="button" className="btn quiet icon-only" aria-label="Zoom out" onClick={() => setZoom(z => Math.max(0.6, +(z - 0.1).toFixed(2)))}><Icon name="minus" size={16} /></button>
            <button type="button" className="btn quiet num" aria-label="Reset zoom" onClick={() => setZoom(1)}>{Math.round(zoom * 100)}%</button>
            <button type="button" className="btn quiet icon-only" aria-label="Zoom in" onClick={() => setZoom(z => Math.min(1.4, +(z + 0.1).toFixed(2)))}><Icon name="plus" size={16} /></button>
          </span>
        </div>
        <div className="bp-canvas" role="region" aria-label="Stages and moves" tabIndex={0}
          onPointerMove={e => { if (!connectDrag || !canvasInnerRef.current) return; const rect = canvasInnerRef.current.getBoundingClientRect(); setConnectDrag(c => (c ? { ...c, x: (e.clientX - rect.left) / zoom, y: (e.clientY - rect.top) / zoom } : null)); }}
          onPointerUp={() => {
            if (!connectDrag) return;
            const target = def.states.find((st, i) => { if (st === connectDrag.from) return false; const q = getPos(st, i); return connectDrag.x >= q.x && connectDrag.x <= q.x + NODE_W && connectDrag.y >= q.y && connectDrag.y <= q.y + NODE_H; });
            if (target) addTransition(connectDrag.from, target);
            setConnectDrag(null);
          }}>
          <div style={{ position: 'relative', width: canvasW * zoom, height: canvasH * zoom }}>
            <div ref={canvasInnerRef} style={{ position: 'absolute', inset: 0, width: canvasW, height: canvasH, transform: `scale(${zoom})`, transformOrigin: '0 0' }}>
              <svg width={canvasW} height={canvasH} style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }} aria-hidden>
                <defs>
                  <marker id="bp-arrow" markerWidth="10" markerHeight="8" refX="9" refY="4" orient="auto"><path d="M0,0 L10,4 L0,8 Z" fill="var(--control)" /></marker>
                  <marker id="bp-arrow-active" markerWidth="10" markerHeight="8" refX="9" refY="4" orient="auto"><path d="M0,0 L10,4 L0,8 Z" fill="var(--accent)" /></marker>
                </defs>
                {directedTransitions.map(tr => {
                  const fi = def.states.indexOf(tr.from!), ti = def.states.indexOf(tr.to); if (fi === -1 || ti === -1) return null;
                  const p1 = getPos(tr.from!, fi), p2 = getPos(tr.to, ti); const x1 = p1.x + NODE_W, y1 = p1.y + NODE_H / 2, x2 = p2.x, y2 = p2.y + NODE_H / 2; const dx = Math.max(60, Math.abs(x2 - x1) * 0.45); const active = selectedTransitionId === tr.id;
                  const wraps = x2 <= x1 && Math.abs(p2.y - p1.y) > NODE_H; const down = p2.y > p1.y; const sy = down ? p1.y + NODE_H : p1.y, ty = down ? p2.y : p2.y + NODE_H, my = (sy + ty) / 2;
                  const path = wraps ? `M ${p1.x + NODE_W / 2} ${sy} C ${p1.x + NODE_W / 2} ${my}, ${p2.x + NODE_W / 2} ${my}, ${p2.x + NODE_W / 2} ${ty}` : `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`;
                  return <path key={tr.id} d={path} fill="none" stroke={active ? 'var(--accent)' : 'var(--control)'} strokeWidth={active ? 2 : 1.5} markerEnd={active ? 'url(#bp-arrow-active)' : 'url(#bp-arrow)'} />;
                })}
                {connectDrag && (() => { const fi = def.states.indexOf(connectDrag.from); if (fi === -1) return null; const p1 = getPos(connectDrag.from, fi);
                  return <line x1={p1.x + NODE_W} y1={p1.y + NODE_H / 2} x2={connectDrag.x} y2={connectDrag.y} stroke="var(--accent)" strokeWidth={2} strokeDasharray="6 4" markerEnd="url(#bp-arrow-active)" />; })()}
              </svg>
              {directedTransitions.map(tr => {
                const fi = def.states.indexOf(tr.from!), ti = def.states.indexOf(tr.to); if (fi === -1 || ti === -1) return null; const p1 = getPos(tr.from!, fi), p2 = getPos(tr.to, ti);
                return <button key={tr.id} type="button" className="bp-move" aria-pressed={selectedTransitionId === tr.id} style={{ left: (p1.x + NODE_W + p2.x) / 2, top: (p1.y + p2.y) / 2 + NODE_H / 2 }} onClick={() => openRules(tr.id)}>{tr.name}</button>;
              })}
              {def.states.map((st, idx) => {
                const pos = getPos(st, idx); const sla = def.slas?.find(x => x.state === st);
                return <div key={st} className={`bp-state ${stateTone(st)}${connectDrag && connectDrag.from !== st ? ' target' : ''}`} style={{ left: pos.x, top: pos.y, width: NODE_W, minHeight: NODE_H }}
                  onPointerDown={e => onNodePointerDown(e, st, idx)} onPointerMove={onNodePointerMove} onPointerUp={onNodePointerUp}>
                  <strong>{st}</strong><span className="muted small">{sla ? `Escalates after ${sla.hours} hours` : `Stage ${idx + 1}`}</span>
                  <button type="button" className="bp-port" tabIndex={-1} aria-label={`Connect ${st} to another stage`} title="Drag to another stage" onPointerDown={e => { e.stopPropagation(); setConnectDrag({ from: st, x: pos.x + NODE_W, y: pos.y + NODE_H / 2 }); }} />
                </div>;
              })}
            </div>
          </div>
        </div>
        <div className="bp-bar foot"><span className="muted small">From any stage</span>
          {common.map(tr => <button key={tr.id} type="button" className="btn sm" aria-pressed={selectedTransitionId === tr.id} onClick={() => openRules(tr.id)}>{tr.name}</button>)}
          <button type="button" className="btn quiet sm" onClick={() => { addTransition(undefined); setDrawerOpen(true); }}>Add</button></div>
      </div>

      {drawerOpen && <aside className="studio-pane" aria-label="Blueprint details">
        <div className="row between"><h2>{inspectorTab === 'ai' ? 'Assistant' : inspectorTab === 'simulate' ? 'Test a move' : selectedTr?.name ?? 'Move rules'}</h2><button type="button" className="btn quiet icon-only sm" aria-label="Close details" onClick={() => setDrawerOpen(false)}><Icon name="close" size={16} /></button></div>
        {['before', 'during', 'after'].includes(inspectorTab) && <div className="seg" role="group" aria-label="Rules">{([['before', 'Who'], ['during', 'Required'], ['after', 'Then']] as const).map(([k, l]) => <button key={k} type="button" aria-pressed={inspectorTab === k} onClick={() => setInspectorTab(k)}>{l}</button>)}</div>}

        {inspectorTab === 'ai' && <>
          <p className="muted">Describe a change, such as “Add stage Paid after Won” or “Managers approve Won”. Nothing is saved until you save the draft.</p>
          {aiHistory.length > 0 && <div className="stack" style={{ gap: 10, maxHeight: 240, overflowY: 'auto' }} aria-live="polite">{aiHistory.map((m, i) => <div key={i} className={`ai-msg ${m.role === 'user' ? 'user' : ''}`}><div className="ai-bubble">{m.text}</div></div>)}</div>}
          <div className="field"><label htmlFor="bp-ai">Change</label><textarea id="bp-ai" className="input" rows={3} value={aiPrompt} onChange={e => setAiPrompt(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) handleAiDraft(); }} /></div>
          <button type="button" className="btn primary" disabled={aiLoading || !aiPrompt.trim()} onClick={handleAiDraft}>{aiLoading ? 'Working…' : 'Apply'}</button>
        </>}

        {inspectorTab !== 'ai' && !selectedTr && <p className="muted">Select a move on the canvas to see its rules.</p>}

        {inspectorTab === 'simulate' && selectedTr && <>
          <p className="muted">No records are changed.</p>
          <div className="field"><label htmlFor="sim-tr">Move</label><select id="sim-tr" className="input" value={selectedTr.id} onChange={e => setSelectedTransitionId(e.target.value)}>{def.transitions.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}</select></div>
          <div className="field"><label htmlFor="sim-st">Current stage</label><select id="sim-st" className="input" value={simState} onChange={e => setSimState(e.target.value)}>{stageOptions}</select></div>
          <div className="field"><label htmlFor="sim-role">Role</label><select id="sim-role" className="input" value={simRole} onChange={e => setSimRole(e.target.value as BlueprintRole)}>{ALL_ROLES.map(r => <option key={r} value={r}>{r}</option>)}</select></div>
          <label className="row"><input type="checkbox" checked={simOwner} onChange={e => setSimOwner(e.target.checked)} /> Record is assigned to this person</label>
          {(selectedTr.during?.mandatory_fields ?? []).map(f => <div className="field" key={f}><label htmlFor={`sim-${f}`}>{availableFields.find(x => x.key === f)?.label ?? f}</label><input id={`sim-${f}`} className="input" value={simFields[f] ?? ''} onChange={e => setSimFields(x => ({ ...x, [f]: e.target.value }))} /></div>)}
          {selectedTr.during?.require_note && <div className="field"><label htmlFor="sim-note">Note</label><input id="sim-note" className="input" value={simNote} onChange={e => setSimNote(e.target.value)} /></div>}
          {(selectedTr.during?.checklist ?? []).map(item => <label key={item} className="row"><input type="checkbox" checked={simChecks.includes(item)} onChange={e => setSimChecks(x => (e.target.checked ? [...x, item] : x.filter(y => y !== item)))} /> {item}</label>)}
          {simResult && <div className={`notice ${simResult.ok ? 'good' : 'bad'}`} role="status"><strong>{simResult.ok ? `Allowed. Moves to ${simResult.nextState}.` : 'Blocked'}</strong>{simResult.reasons.length > 0 && <ul>{simResult.reasons.map((r, i) => <li key={i}>{r}</li>)}</ul>}{simResult.ok && simResult.afterSummary.length > 0 && <><span>Then:</span><ul>{simResult.afterSummary.map((x, i) => <li key={i}>{x}</li>)}</ul></>}</div>}
        </>}

        {selectedTr && inspectorTab === 'before' && <>
          <div className="field"><label htmlFor="tr-name">Name</label><input id="tr-name" className="input" value={selectedTr.name} onChange={e => updateTransition(selectedTr.id, { name: e.target.value })} /></div>
          {!selectedTr.common && <div className="field"><label htmlFor="tr-from">From</label><select id="tr-from" className="input" value={selectedTr.from ?? ''} onChange={e => updateTransition(selectedTr.id, { from: e.target.value })}>{stageOptions}</select></div>}
          <div className="field"><label htmlFor="tr-to">To</label><select id="tr-to" className="input" value={selectedTr.to} onChange={e => updateTransition(selectedTr.id, { to: e.target.value })}>{stageOptions}</select></div>
          <label className="row"><input type="checkbox" checked={!!selectedTr.common} onChange={e => updateTransition(selectedTr.id, { common: e.target.checked, from: e.target.checked ? undefined : def.states[0] })} /> Available from any stage</label>
          <fieldset><legend>Who can do this</legend>{ALL_ROLES.map(role => { const roles = selectedTr.before?.roles ?? ALL_ROLES; return <label key={role} className="row"><input type="checkbox" checked={roles.includes(role)} onChange={e => updateTransition(selectedTr.id, { before: { ...selectedTr.before, roles: e.target.checked ? [...roles, role] : roles.filter(r => r !== role) } })} /> {role[0]!.toUpperCase() + role.slice(1)}</label>; })}</fieldset>
          <label className="row"><input type="checkbox" checked={!!selectedTr.before?.only_owner} onChange={e => updateTransition(selectedTr.id, { before: { ...selectedTr.before, only_owner: e.target.checked } })} /> Only the assigned person, admins and the owner</label>
          <button type="button" className="btn danger" onClick={() => removeTransition(selectedTr.id)}>Delete move</button>
        </>}

        {selectedTr && inspectorTab === 'during' && <>
          <div className="field"><label htmlFor="tr-msg">Instructions</label><input id="tr-msg" className="input" value={selectedTr.during?.message ?? ''} onChange={e => updateTransition(selectedTr.id, { during: { ...selectedTr.during, message: e.target.value } })} /></div>
          <label className="row"><input type="checkbox" checked={!!selectedTr.during?.require_note} onChange={e => updateTransition(selectedTr.id, { during: { ...selectedTr.during, require_note: e.target.checked } })} /> Require a note</label>
          <fieldset><legend>Required fields</legend>{availableFields.map(f => { const list = selectedTr.during?.mandatory_fields ?? []; return <label key={f.key} className="row"><input type="checkbox" checked={list.includes(f.key)} onChange={e => updateTransition(selectedTr.id, { during: { ...selectedTr.during, mandatory_fields: e.target.checked ? [...list, f.key] : list.filter(x => x !== f.key) } })} /> {f.label}</label>; })}</fieldset>
          <div className="field"><label htmlFor="tr-check">Checklist, one item per line</label><textarea id="tr-check" className="input" rows={3} value={(selectedTr.during?.checklist ?? []).join('\n')} onChange={e => updateTransition(selectedTr.id, { during: { ...selectedTr.during, checklist: e.target.value.split('\n').map(x => x.trim()).filter(Boolean) } })} /></div>
        </>}

        {selectedTr && inspectorTab === 'after' && <>
          <div className="field"><label htmlFor="tr-task">Create a follow-up</label><input id="tr-task" className="input" placeholder="Follow-up title" value={selectedTr.after?.create_task?.title ?? ''} onChange={e => updateTransition(selectedTr.id, { after: { ...selectedTr.after, create_task: e.target.value ? { title: e.target.value, due_in_days: selectedTr.after?.create_task?.due_in_days ?? 1 } : undefined } })} /></div>
          {selectedTr.after?.create_task && <div className="field"><label htmlFor="tr-due">Due in days</label><input id="tr-due" className="input" type="number" min={0} max={365} value={selectedTr.after.create_task.due_in_days} onChange={e => updateTransition(selectedTr.id, { after: { ...selectedTr.after, create_task: { title: selectedTr.after!.create_task!.title, due_in_days: Number(e.target.value) || 0 } } })} /></div>}
          <div className="field"><label htmlFor="tr-notify">Send a notification</label><input id="tr-notify" className="input" placeholder="Notification title" value={selectedTr.after?.notify?.title ?? ''} onChange={e => updateTransition(selectedTr.id, { after: { ...selectedTr.after, notify: e.target.value ? { title: e.target.value, body: selectedTr.after?.notify?.body ?? '' } : undefined } })} /></div>
        </>}
      </aside>}
    </div>
  </div>;
}
