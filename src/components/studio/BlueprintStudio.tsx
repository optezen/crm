'use client';

import { useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import type { BlueprintDefinition, BlueprintRole, BlueprintTransition } from '../../lib/blueprints/types';
import { simulateTransition, summarizeBlueprint, validateBlueprint } from '../../lib/blueprints/validate';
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
    pos[s] = { x: 48 + col * 290, y: 48 + row * 170 };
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
    return positions[st] ?? { x: 48 + (idx % 3) * 290, y: 48 + Math.floor(idx / 3) * 170 };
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

  function addState() {
    const label = prompt('New state name:');
    if (!label?.trim()) return;
    const trimmed = label.trim();
    if (def.states.includes(trimmed)) return;
    const nextStates = [...def.states, trimmed];
    setDef((prev) => ({ ...prev, states: nextStates }));
    setPositions((prev) => ({
      ...prev,
      [trimmed]: { x: 48 + ((nextStates.length - 1) % 3) * 290, y: 48 + Math.floor((nextStates.length - 1) / 3) * 170 },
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
      setStatusMsg(`Published v${pub.version} and enabled for ${moduleKey}.`);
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
      setStatusMsg(!enabled ? 'Blueprint enabled.' : 'Blueprint paused.');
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
        const reply = json.reply || 'Updated Blueprint on canvas.';
        setAiHistory((h) => [...h, { role: 'ai', text: reply }]);
        setStatusMsg(reply);
      }
    } catch {
      setErrorMsg('Failed to reach AI Blueprint generator.');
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

  return (
    <div className="stack">
      {/* Top Toolbar */}
      <div className="card" style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'center', justifyContent: 'space-between' }}>
        <div className="row" style={{ gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
          <input value={name} onChange={(e) => setName(e.target.value)} aria-label="Blueprint name" style={{ fontWeight: 600, fontSize: 16, minWidth: 220 }} />
          <span className="badge">{moduleKey} · {stageField}</span>
          {publishedVersion && <span className={`badge ${enabled ? 'done' : ''}`}>{enabled ? `Live v${publishedVersion}` : `Paused v${publishedVersion}`}</span>}
        </div>
        <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
          <button type="button" className="btn" onClick={() => { setInspectorTab('ai'); setDrawerOpen(true); }}>✨ AI Builder</button>
          <button type="button" className="btn" onClick={() => { setInspectorTab('simulate'); setDrawerOpen(true); }}>▶ Simulate</button>
          <button type="button" className="btn" disabled={isPending || !validation.ok} onClick={handleSave}>Save draft</button>
          <button type="button" className="btn primary" disabled={isPending || !validation.ok} onClick={handlePublish}>Publish & Enable</button>
          {bpId && publishedVersion && (
            <button type="button" className="btn" disabled={isPending} onClick={handleToggle}>
              {enabled ? 'Pause' : 'Enable'}
            </button>
          )}
        </div>
      </div>

      {/* Plain-English Summary & Status */}
      <div className="muted" style={{ fontSize: 13 }}>{summarizeBlueprint(def)}</div>
      {errorMsg && <div className="notice" role="alert"><strong>Error:</strong> {errorMsg}</div>}
      {statusMsg && <div className="notice" role="status">{statusMsg}</div>}
      {!validation.ok && <div className="notice" role="alert"><strong>Fix before saving:</strong> {validation.errors.join(' · ')}</div>}

      {/* Main Studio: Full-Width Canvas + Collapsible Right Inspector */}
      <div style={{ display: 'grid', gridTemplateColumns: drawerOpen ? 'minmax(0, 1fr) 360px' : 'minmax(0, 1fr)', gap: 16, alignItems: 'start' }}>
        {/* Left: Interactive Drag-and-Drop Canvas */}
        <div className="card stack" style={{ padding: 0, overflow: 'hidden' }}>
          {/* Canvas Controls Bar */}
          <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center', padding: '10px 14px', borderBottom: '1px solid var(--border, #d8dee6)', flexWrap: 'wrap', gap: 8 }}>
            <div className="row" style={{ gap: 8 }}>
              <button type="button" className="btn" onClick={addState}>+ Add State</button>
              <button type="button" className="btn" onClick={() => addTransition(undefined)}>+ Common Transition</button>
              <button type="button" className="btn" onClick={() => setPositions(autoLayout(def.states))}>Auto-arrange</button>
            </div>
            <div className="row" style={{ gap: 6, alignItems: 'center' }}>
              <span className="muted" style={{ fontSize: 12 }}>Drag cards to move · Drag ● to connect</span>
              <button type="button" className="btn" style={{ padding: '4px 8px' }} onClick={() => setZoom((z) => Math.max(0.6, +(z - 0.1).toFixed(2)))}>−</button>
              <span className="muted" style={{ fontSize: 12, minWidth: 38, textAlign: 'center' }}>{Math.round(zoom * 100)}%</span>
              <button type="button" className="btn" style={{ padding: '4px 8px' }} onClick={() => setZoom((z) => Math.min(1.4, +(z + 0.1).toFixed(2)))}>+</button>
              <button type="button" className="btn" style={{ padding: '4px 8px', fontSize: 12 }} onClick={() => setZoom(1)}>Fit</button>
            </div>
          </div>

          {/* Dotted Canva-Style Infinite Grid */}
          <div
            onPointerMove={(e) => {
              if (!connectDrag || !canvasInnerRef.current) return;
              const rect = canvasInnerRef.current.getBoundingClientRect();
              setConnectDrag((c) => (c ? { ...c, x: (e.clientX - rect.left) / zoom, y: (e.clientY - rect.top) / zoom } : null));
            }}
            onPointerUp={() => {
              if (!connectDrag) return;
              // Check if dropped inside any target state card
              const target = def.states.find((st, i) => {
                if (st === connectDrag.from) return false;
                const p = getPos(st, i);
                return connectDrag.x >= p.x && connectDrag.x <= p.x + NODE_W && connectDrag.y >= p.y && connectDrag.y <= p.y + NODE_H;
              });
              if (target) addTransition(connectDrag.from, target);
              setConnectDrag(null);
            }}
            style={{
              position: 'relative',
              height: 'calc(100vh - 230px)',
              minHeight: 620,
              overflow: 'auto',
              backgroundColor: '#f8fafc',
              backgroundImage: 'radial-gradient(#cbd5e1 1.2px, transparent 1.2px)',
              backgroundSize: '20px 20px',
            }}
          >
            <div style={{ position: 'relative', width: canvasW * zoom, height: canvasH * zoom, transformOrigin: '0 0' }}>
              <div ref={canvasInnerRef} style={{ position: 'absolute', inset: 0, width: canvasW, height: canvasH, transform: `scale(${zoom})`, transformOrigin: '0 0' }}>
                {/* Curved SVG Arrows */}
                <svg width={canvasW} height={canvasH} style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}>
                  <defs>
                    <marker id="bp-arrow" markerWidth="10" markerHeight="8" refX="9" refY="4" orient="auto">
                      <path d="M0,0 L10,4 L0,8 Z" fill="#64748b" />
                    </marker>
                    <marker id="bp-arrow-active" markerWidth="10" markerHeight="8" refX="9" refY="4" orient="auto">
                      <path d="M0,0 L10,4 L0,8 Z" fill="#2563eb" />
                    </marker>
                  </defs>
                  {directedTransitions.map((tr) => {
                    const fi = def.states.indexOf(tr.from!);
                    const ti = def.states.indexOf(tr.to);
                    if (fi === -1 || ti === -1) return null;
                    const p1 = getPos(tr.from!, fi);
                    const p2 = getPos(tr.to, ti);
                    const x1 = p1.x + NODE_W;
                    const y1 = p1.y + NODE_H / 2;
                    const x2 = p2.x;
                    const y2 = p2.y + NODE_H / 2;
                    const dx = Math.max(60, Math.abs(x2 - x1) * 0.45);
                    const d = `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`;
                    const active = selectedTransitionId === tr.id;
                    return (
                      <path
                        key={tr.id}
                        d={d}
                        fill="none"
                        stroke={active ? '#2563eb' : '#94a3b8'}
                        strokeWidth={active ? 2.5 : 1.8}
                        markerEnd={active ? 'url(#bp-arrow-active)' : 'url(#bp-arrow)'}
                      />
                    );
                  })}
                  {connectDrag && (() => {
                    const fi = def.states.indexOf(connectDrag.from);
                    if (fi === -1) return null;
                    const p1 = getPos(connectDrag.from, fi);
                    const x1 = p1.x + NODE_W;
                    const y1 = p1.y + NODE_H / 2;
                    return (
                      <line
                        x1={x1}
                        y1={y1}
                        x2={connectDrag.x}
                        y2={connectDrag.y}
                        stroke="#2563eb"
                        strokeWidth={2.2}
                        strokeDasharray="6 4"
                        markerEnd="url(#bp-arrow-active)"
                      />
                    );
                  })()}
                </svg>

                {/* Clickable Transition Pills at Curve Midpoints */}
                {directedTransitions.map((tr) => {
                  const fi = def.states.indexOf(tr.from!);
                  const ti = def.states.indexOf(tr.to);
                  if (fi === -1 || ti === -1) return null;
                  const p1 = getPos(tr.from!, fi);
                  const p2 = getPos(tr.to, ti);
                  const mx = (p1.x + NODE_W + p2.x) / 2;
                  const my = (p1.y + p2.y) / 2 + NODE_H / 2;
                  const active = selectedTransitionId === tr.id;
                  return (
                    <button
                      key={`pill-${tr.id}`}
                      type="button"
                      onClick={() => { setSelectedTransitionId(tr.id); setInspectorTab('before'); setDrawerOpen(true); }}
                      style={{
                        position: 'absolute',
                        left: mx,
                        top: my,
                        transform: 'translate(-50%, -50%)',
                        padding: '4px 10px',
                        borderRadius: 999,
                        fontSize: 12,
                        fontWeight: 600,
                        cursor: 'pointer',
                        border: active ? '2px solid #2563eb' : '1px solid #cbd5e1',
                        background: active ? '#2563eb' : '#ffffff',
                        color: active ? '#ffffff' : '#1e293b',
                        boxShadow: '0 2px 6px rgba(15,23,42,0.08)',
                        whiteSpace: 'nowrap',
                        zIndex: active ? 20 : 10,
                      }}
                    >
                      {tr.name}
                    </button>
                  );
                })}

                {/* Draggable State Cards */}
                {def.states.map((st, idx) => {
                  const pos = getPos(st, idx);
                  const sla = def.slas?.find((s) => s.state === st);
                  const isDropTarget = Boolean(connectDrag && connectDrag.from !== st);
                  const lowerSt = st.toLowerCase();
                  const accent = lowerSt.includes('won') || lowerSt.includes('paid') && !lowerSt.includes('not') ? '#16a34a' : lowerSt.includes('lost') || lowerSt.includes('not paid') ? '#dc2626' : idx === 0 ? '#2563eb' : '#6366f1';
                  return (
                    <div
                      key={st}
                      onPointerDown={(e) => onNodePointerDown(e, st, idx)}
                      onPointerMove={onNodePointerMove}
                      onPointerUp={onNodePointerUp}
                      style={{
                        position: 'absolute',
                        left: pos.x,
                        top: pos.y,
                        width: NODE_W,
                        minHeight: NODE_H,
                        padding: '12px 14px',
                        borderRadius: 12,
                        background: '#ffffff',
                        border: isDropTarget ? '2px dashed #2563eb' : '1px solid #e2e8f0',
                        borderLeft: `4px solid ${accent}`,
                        boxShadow: '0 4px 14px rgba(15,23,42,0.06)',
                        cursor: 'grab',
                        userSelect: 'none',
                        zIndex: 5,
                      }}
                    >
                      <div style={{ fontSize: 10, fontWeight: 700, letterSpacing: '0.06em', color: '#94a3b8', textTransform: 'uppercase' }}>
                        STAGE {idx + 1}
                      </div>
                      <div style={{ fontSize: 15, fontWeight: 700, color: '#0f172a', marginTop: 3 }}>{st}</div>
                      {sla && (
                        <div style={{ marginTop: 8 }}>
                          <span className="badge" style={{ fontSize: 11 }}>⏱ {sla.hours}h SLA</span>
                        </div>
                      )}
                      {/* Right-edge Blue Connection Port — drag to any other stage to connect */}
                      <button
                        type="button"
                        title="Drag to another stage to connect"
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          setConnectDrag({ from: st, x: pos.x + NODE_W, y: pos.y + NODE_H / 2 });
                        }}
                        style={{
                          position: 'absolute',
                          right: -9,
                          top: '50%',
                          transform: 'translateY(-50%)',
                          width: 18,
                          height: 18,
                          borderRadius: '50%',
                          border: '2px solid #ffffff',
                          background: '#2563eb',
                          boxShadow: '0 1px 4px rgba(37,99,235,0.45)',
                          cursor: 'crosshair',
                          padding: 0,
                        }}
                      />
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Common Transitions Tray */}
          <div style={{ padding: '10px 14px', borderTop: '1px solid var(--border, #d8dee6)', background: '#fff' }}>
            <div className="muted" style={{ fontSize: 11, fontWeight: 600, marginBottom: 6 }}>COMMON TRANSITIONS (available from any stage)</div>
            <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
              {def.transitions.filter((t) => t.common).length === 0 ? (
                <span className="muted" style={{ fontSize: 12 }}>None yet — click “+ Common Transition” to add one (e.g. Mark Lost).</span>
              ) : (
                def.transitions.filter((t) => t.common).map((tr) => (
                  <button
                    key={tr.id}
                    type="button"
                    className={`btn ${selectedTransitionId === tr.id ? 'primary' : ''}`}
                    style={{ fontSize: 12 }}
                    onClick={() => setSelectedTransitionId(tr.id)}
                  >
                    ★ {tr.name} → {tr.to}
                  </button>
                ))
              )}
            </div>
          </div>
        </div>

        {/* Right: Collapsible Inspector / Simulator / AI */}
        {drawerOpen && (
        <div className="card stack">
          <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
            <div className="row" style={{ gap: 4, flexWrap: 'wrap' }}>
              {(['before', 'during', 'after', 'simulate', 'ai'] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  className={`btn ${inspectorTab === tab ? 'primary' : ''}`}
                  style={{ fontSize: 11, padding: '5px 8px', textTransform: 'capitalize' }}
                  onClick={() => setInspectorTab(tab)}
                >
                  {tab === 'ai' ? '✨ AI' : tab}
                </button>
              ))}
            </div>
            <button type="button" className="btn" style={{ padding: '4px 8px', fontSize: 12 }} onClick={() => setDrawerOpen(false)} aria-label="Close inspector">✕</button>
          </div>

          {inspectorTab === 'ai' && (
            <div className="stack">
              <p className="muted" style={{ margin: 0, fontSize: 13 }}>
                Talk to Optezen AI to build or edit your Blueprint live — add stages, connect them, remove stages, or set approvals and SLAs.
              </p>
              {aiHistory.length > 0 && (
                <div className="stack" style={{ gap: 6, maxHeight: 180, overflowY: 'auto', padding: 8, background: '#f8fafc', borderRadius: 8, border: '1px solid #e2e8f0' }}>
                  {aiHistory.map((m, i) => (
                    <div key={i} style={{ fontSize: 12, color: m.role === 'user' ? '#1e293b' : '#2563eb', fontWeight: m.role === 'user' ? 600 : 400 }}>
                      {m.role === 'user' ? `You: ${m.text}` : `✨ AI: ${m.text}`}
                    </div>
                  ))}
                </div>
              )}
              <textarea
                rows={3}
                placeholder={'Try:\n• "Add stage Paid after Won"\n• "Connect Proposal to Not Paid"\n• "Manager approve Won"\n• "Escalate Proposal after 12 hours"'}
                value={aiPrompt}
                onChange={(e) => setAiPrompt(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) handleAiDraft(); }}
              />
              <button type="button" className="btn primary" disabled={aiLoading || !aiPrompt.trim()} onClick={handleAiDraft}>
                {aiLoading ? 'Updating Blueprint…' : '✨ Send to AI'}
              </button>
            </div>
          )}

          {inspectorTab === 'simulate' && selectedTr && (
            <div className="stack">
              <p className="muted" style={{ margin: 0, fontSize: 13 }}>Dry-run <strong>{selectedTr.name}</strong> without touching real data.</p>
              <label>Current state
                <select value={simState} onChange={(e) => setSimState(e.target.value)}>
                  {def.states.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </label>
              <label>Acting role
                <select value={simRole} onChange={(e) => setSimRole(e.target.value as BlueprintRole)}>
                  {ALL_ROLES.map((r) => <option key={r} value={r}>{r}</option>)}
                </select>
              </label>
              <label className="row" style={{ gap: 8 }}>
                <input type="checkbox" checked={simOwner} onChange={(e) => setSimOwner(e.target.checked)} />
                Acting user is record owner
              </label>
              {(selectedTr.during?.mandatory_fields ?? []).map((f) => (
                <label key={f}>Sample {f}
                  <input value={simFields[f] ?? ''} onChange={(e) => setSimFields((p) => ({ ...p, [f]: e.target.value }))} />
                </label>
              ))}
              {selectedTr.during?.require_note && (
                <label>Sample note
                  <input value={simNote} onChange={(e) => setSimNote(e.target.value)} />
                </label>
              )}
              {(selectedTr.during?.checklist ?? []).map((item) => (
                <label key={item} className="row" style={{ gap: 8 }}>
                  <input
                    type="checkbox"
                    checked={simChecks.includes(item)}
                    onChange={(e) => setSimChecks((p) => (e.target.checked ? [...p, item] : p.filter((x) => x !== item)))}
                  />
                  {item}
                </label>
              ))}
              {simResult && (
                <div className="notice" role="status">
                  <strong>{simResult.ok ? `✓ Allowed → ${simResult.nextState}` : '✗ Blocked'}</strong>
                  {simResult.reasons.map((r, i) => <div key={i}>• {r}</div>)}
                  {simResult.ok && simResult.afterSummary.length > 0 && (
                    <div style={{ marginTop: 6 }}>
                      <strong>After actions:</strong>
                      {simResult.afterSummary.map((a, i) => <div key={i}>• {a}</div>)}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {inspectorTab !== 'ai' && inspectorTab !== 'simulate' && !selectedTr && (
            <p className="muted">Click any transition pill on the canvas to configure its Before, During, and After rules.</p>
          )}

          {selectedTr && inspectorTab === 'before' && (
            <div className="stack">
              <label>Transition name
                <input value={selectedTr.name} onChange={(e) => updateTransition(selectedTr.id, { name: e.target.value })} />
              </label>
              <div className="row" style={{ gap: 8 }}>
                <label style={{ flex: 1 }}>From state
                  <select
                    disabled={!!selectedTr.common}
                    value={selectedTr.from ?? ''}
                    onChange={(e) => updateTransition(selectedTr.id, { from: e.target.value })}
                  >
                    {def.states.map((s) => <option key={s} value={s}>{s}</option>)}
                  </select>
                </label>
                <label style={{ flex: 1 }}>To state
                  <select value={selectedTr.to} onChange={(e) => updateTransition(selectedTr.id, { to: e.target.value })}>
                    {def.states.map((s) => <option key={s} value={s}>{s}</option>)}
                  </select>
                </label>
              </div>
              <label className="row" style={{ gap: 8 }}>
                <input
                  type="checkbox"
                  checked={!!selectedTr.common}
                  onChange={(e) => updateTransition(selectedTr.id, { common: e.target.checked, from: e.target.checked ? undefined : def.states[0] })}
                />
                Common transition (available from any state)
              </label>
              <div>
                <div style={{ fontSize: 13, fontWeight: 500, marginBottom: 4 }}>Allowed roles</div>
                <div className="row" style={{ gap: 10, flexWrap: 'wrap' }}>
                  {ALL_ROLES.map((role) => {
                    const roles = selectedTr.before?.roles ?? ALL_ROLES;
                    const checked = roles.includes(role);
                    return (
                      <label key={role} className="row" style={{ gap: 4 }}>
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) => {
                            const next = e.target.checked ? [...roles, role] : roles.filter((r) => r !== role);
                            updateTransition(selectedTr.id, { before: { ...selectedTr.before, roles: next } });
                          }}
                        />
                        {role}
                      </label>
                    );
                  })}
                </div>
              </div>
              <label className="row" style={{ gap: 8 }}>
                <input
                  type="checkbox"
                  checked={!!selectedTr.before?.only_owner}
                  onChange={(e) => updateTransition(selectedTr.id, { before: { ...selectedTr.before, only_owner: e.target.checked } })}
                />
                Only assigned record owner (or admin/owner)
              </label>
              <button type="button" className="btn" onClick={() => removeTransition(selectedTr.id)}>Delete transition</button>
            </div>
          )}

          {selectedTr && inspectorTab === 'during' && (
            <div className="stack">
              <label>Guidance message for rep
                <input
                  value={selectedTr.during?.message ?? ''}
                  placeholder="Instructions shown in the transition drawer"
                  onChange={(e) => updateTransition(selectedTr.id, { during: { ...selectedTr.during, message: e.target.value } })}
                />
              </label>
              <label className="row" style={{ gap: 8 }}>
                <input
                  type="checkbox"
                  checked={!!selectedTr.during?.require_note}
                  onChange={(e) => updateTransition(selectedTr.id, { during: { ...selectedTr.during, require_note: e.target.checked } })}
                />
                Require a transition note
              </label>
              <div>
                <div style={{ fontSize: 13, fontWeight: 500, marginBottom: 4 }}>Mandatory fields</div>
                <div className="row" style={{ gap: 10, flexWrap: 'wrap' }}>
                  {availableFields.map((f) => {
                    const list = selectedTr.during?.mandatory_fields ?? [];
                    const checked = list.includes(f.key);
                    return (
                      <label key={f.key} className="row" style={{ gap: 4 }}>
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) => {
                            const next = e.target.checked ? [...list, f.key] : list.filter((x) => x !== f.key);
                            updateTransition(selectedTr.id, { during: { ...selectedTr.during, mandatory_fields: next } });
                          }}
                        />
                        {f.label}
                      </label>
                    );
                  })}
                </div>
              </div>
              <label>Checklist items (one per line)
                <textarea
                  rows={3}
                  value={(selectedTr.during?.checklist ?? []).join('\n')}
                  onChange={(e) =>
                    updateTransition(selectedTr.id, {
                      during: { ...selectedTr.during, checklist: e.target.value.split('\n').map((s) => s.trim()).filter(Boolean) },
                    })
                  }
                />
              </label>
            </div>
          )}

          {selectedTr && inspectorTab === 'after' && (
            <div className="stack">
              <label>Auto-create follow-up task title
                <input
                  value={selectedTr.after?.create_task?.title ?? ''}
                  placeholder="e.g. Follow up on proposal"
                  onChange={(e) =>
                    updateTransition(selectedTr.id, {
                      after: {
                        ...selectedTr.after,
                        create_task: e.target.value
                          ? { title: e.target.value, due_in_days: selectedTr.after?.create_task?.due_in_days ?? 1 }
                          : undefined,
                      },
                    })
                  }
                />
              </label>
              {selectedTr.after?.create_task && (
                <label>Task due in (days)
                  <input
                    type="number"
                    min={0}
                    max={365}
                    value={selectedTr.after.create_task.due_in_days}
                    onChange={(e) =>
                      updateTransition(selectedTr.id, {
                        after: {
                          ...selectedTr.after,
                          create_task: { title: selectedTr.after!.create_task!.title, due_in_days: Number(e.target.value) || 0 },
                        },
                      })
                    }
                  />
                </label>
              )}
              <label>In-app notification title
                <input
                  value={selectedTr.after?.notify?.title ?? ''}
                  placeholder="e.g. Deal moved to Proposal"
                  onChange={(e) =>
                    updateTransition(selectedTr.id, {
                      after: {
                        ...selectedTr.after,
                        notify: e.target.value ? { title: e.target.value, body: selectedTr.after?.notify?.body ?? '' } : undefined,
                      },
                    })
                  }
                />
              </label>
            </div>
          )}
        </div>
        )}
      </div>
    </div>
  );
}
