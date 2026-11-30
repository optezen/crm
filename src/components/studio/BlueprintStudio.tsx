'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import type { BlueprintDefinition, BlueprintRole, BlueprintTransition } from '../../lib/blueprints/types';
import { simulateTransition, summarizeBlueprint, validateBlueprint } from '../../lib/blueprints/validate';
import { publishBlueprintAction, saveBlueprintAction, toggleBlueprintAction } from '../../app/(app)/builder/blueprints/actions';

const ALL_ROLES: BlueprintRole[] = ['owner', 'admin', 'manager', 'employee'];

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
  const [moduleKey, setModuleKey] = useState(initialModuleKey);
  const [stageField, setStageField] = useState(initialStageField);
  const [enabled, setEnabled] = useState(initialEnabled);
  const [def, setDef] = useState<BlueprintDefinition>(initialDefinition);
  const [selectedTransitionId, setSelectedTransitionId] = useState<string | null>(initialDefinition.transitions[0]?.id ?? null);
  const [inspectorTab, setInspectorTab] = useState<'before' | 'during' | 'after' | 'simulate' | 'ai'>('before');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  // Simulator state
  const [simState, setSimState] = useState(initialDefinition.states[0] ?? 'New');
  const [simRole, setSimRole] = useState<BlueprintRole>('employee');
  const [simOwner, setSimOwner] = useState(true);
  const [simNote, setSimNote] = useState('');
  const [simFields, setSimFields] = useState<Record<string, string>>({});
  const [simChecks, setSimChecks] = useState<string[]>([]);

  // AI prompt state
  const [aiPrompt, setAiPrompt] = useState('');
  const [aiLoading, setAiLoading] = useState(false);

  const validation = validateBlueprint(def);
  const selectedTr = def.transitions.find((t) => t.id === selectedTransitionId) ?? null;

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
    setDef((prev) => ({ ...prev, states: [...prev.states, trimmed] }));
  }

  function addTransition(fromState?: string) {
    const toState = def.states.find((s) => s !== fromState) ?? def.states[0];
    const id = `tr_${Date.now().toString(36)}`;
    const next: BlueprintTransition = {
      id,
      name: fromState ? `Move to ${toState}` : `Jump to ${toState}`,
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
    if (!aiPrompt.trim()) return;
    setAiLoading(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const res = await fetch('/api/blueprints/ai-draft', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: aiPrompt, moduleKey, states: def.states, fields: availableFields }),
      });
      const json = await res.json();
      if (!res.ok || !json.definition) {
        setErrorMsg(json.error || 'Could not generate blueprint.');
      } else {
        setDef(json.definition);
        if (json.name) setName(json.name);
        setSelectedTransitionId(json.definition.transitions?.[0]?.id ?? null);
        setStatusMsg('AI draft loaded onto canvas. Review and click Publish when ready.');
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

  return (
    <div className="stack">
      {/* Toolbar */}
      <div className="card" style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'center', justifyContent: 'space-between' }}>
        <div className="row" style={{ gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            aria-label="Blueprint name"
            style={{ fontWeight: 600, fontSize: 16, minWidth: 220 }}
          />
          <span className="badge">{moduleKey} · {stageField}</span>
          {publishedVersion && <span className={`badge ${enabled ? 'done' : ''}`}>{enabled ? `Live v${publishedVersion}` : `Paused v${publishedVersion}`}</span>}
        </div>
        <div className="row" style={{ gap: 8 }}>
          <button type="button" className="btn" onClick={() => setInspectorTab('ai')}>✨ AI Draft</button>
          <button type="button" className="btn" onClick={() => setInspectorTab('simulate')}>▶ Simulate</button>
          <button type="button" className="btn" disabled={isPending || !validation.ok} onClick={handleSave}>Save draft</button>
          <button type="button" className="btn primary" disabled={isPending || !validation.ok} onClick={handlePublish}>Publish & Enable</button>
          {bpId && publishedVersion && (
            <button type="button" className="btn" disabled={isPending} onClick={handleToggle}>
              {enabled ? 'Pause' : 'Enable'}
            </button>
          )}
        </div>
      </div>

      {/* Plain-English summary & alerts */}
      <div className="muted" style={{ fontSize: 14 }}>{summarizeBlueprint(def)}</div>
      {errorMsg && <div className="notice" role="alert"><strong>Error:</strong> {errorMsg}</div>}
      {statusMsg && <div className="notice" role="status">{statusMsg}</div>}
      {!validation.ok && (
        <div className="notice" role="alert">
          <strong>Fix before saving:</strong> {validation.errors.join(' · ')}
        </div>
      )}

      {/* Main 2-column Studio: State Machine Canvas + Inspector */}
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1.35fr) minmax(320px, 1fr)', gap: 16, alignItems: 'start' }}>
        {/* Left: Visual State-Machine Canvas */}
        <div className="card stack">
          <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
            <h2 style={{ margin: 0, fontSize: 16 }}>State Machine</h2>
            <div className="row" style={{ gap: 8 }}>
              <button type="button" className="btn" onClick={addState}>+ Add State</button>
              <button type="button" className="btn" onClick={() => addTransition(undefined)}>+ Common Transition</button>
            </div>
          </div>

          <div className="stack" style={{ gap: 12 }}>
            {def.states.map((st) => {
              const outgoing = def.transitions.filter((t) => !t.common && t.from === st);
              const sla = def.slas?.find((s) => s.state === st);
              return (
                <div key={st} style={{ border: '1px solid var(--border, #d8dee6)', borderRadius: 10, padding: 12, background: 'var(--surface, #fff)' }}>
                  <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                    <div className="row" style={{ gap: 8, alignItems: 'center' }}>
                      <strong>{st}</strong>
                      {sla && <span className="badge">⏱ SLA {sla.hours}h → {sla.escalate_role ?? 'manager'}</span>}
                    </div>
                    <button type="button" className="btn" style={{ padding: '4px 8px', fontSize: 12 }} onClick={() => addTransition(st)}>
                      + Transition
                    </button>
                  </div>
                  <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
                    {outgoing.length === 0 ? (
                      <span className="muted" style={{ fontSize: 12 }}>Terminal state (no outgoing transitions)</span>
                    ) : (
                      outgoing.map((tr) => (
                        <button
                          key={tr.id}
                          type="button"
                          className={`btn ${selectedTransitionId === tr.id ? 'primary' : ''}`}
                          style={{ fontSize: 13 }}
                          onClick={() => setSelectedTransitionId(tr.id)}
                        >
                          {tr.name} → {tr.to}
                        </button>
                      ))
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Common Transitions Tray */}
          <div style={{ borderTop: '1px solid var(--border, #d8dee6)', paddingTop: 12 }}>
            <div className="muted" style={{ fontSize: 12, marginBottom: 6 }}>COMMON TRANSITIONS (available from any state)</div>
            <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
              {def.transitions.filter((t) => t.common).map((tr) => (
                <button
                  key={tr.id}
                  type="button"
                  className={`btn ${selectedTransitionId === tr.id ? 'primary' : ''}`}
                  style={{ fontSize: 13 }}
                  onClick={() => setSelectedTransitionId(tr.id)}
                >
                  ★ {tr.name} → {tr.to}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Right: Inspector / Simulator / AI */}
        <div className="card stack">
          <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
            {(['before', 'during', 'after', 'simulate', 'ai'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                className={`btn ${inspectorTab === tab ? 'primary' : ''}`}
                style={{ fontSize: 12, padding: '6px 10px', textTransform: 'capitalize' }}
                onClick={() => setInspectorTab(tab)}
              >
                {tab === 'ai' ? '✨ AI Builder' : tab}
              </button>
            ))}
          </div>

          {inspectorTab === 'ai' && (
            <div className="stack">
              <p className="muted" style={{ margin: 0, fontSize: 13 }}>
                Describe your process in plain English. Optezen AI will draft states, Before/During/After rules, checklists, and SLAs onto the canvas.
              </p>
              <textarea
                rows={4}
                placeholder="e.g. B2B sales process: New → Qualified → Demo → Proposal → Won/Lost. Require summary and budget checklist before Demo. Manager must approve Won. Escalate New leads after 24h."
                value={aiPrompt}
                onChange={(e) => setAiPrompt(e.target.value)}
              />
              <button type="button" className="btn primary" disabled={aiLoading || !aiPrompt.trim()} onClick={handleAiDraft}>
                {aiLoading ? 'Drafting Blueprint…' : '✨ Generate Blueprint Draft'}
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
            <p className="muted">Select a transition on the left to configure its Before, During, and After rules.</p>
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
      </div>
    </div>
  );
}
