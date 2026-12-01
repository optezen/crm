'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import type { BranchAction, ScheduleCronConfig, ScheduleKind, WorkflowBranch } from '../../lib/schedules/types';
import { evaluateBranches, summarizeSchedule, validateSchedule } from '../../lib/schedules/evaluate';
import { saveScheduleAction, toggleScheduleAction } from '../../app/(app)/builder/schedules/actions';

export function ScheduleStudio({
  initialId,
  initialName,
  initialDescription,
  initialKind,
  initialCron,
  initialBranches,
  initialEnabled,
}: {
  initialId: string | null;
  initialName: string;
  initialDescription: string;
  initialKind: ScheduleKind;
  initialCron: ScheduleCronConfig;
  initialBranches: WorkflowBranch[];
  initialEnabled: boolean;
}) {
  const router = useRouter();
  const [schedId, setSchedId] = useState<string | null>(initialId);
  const [name, setName] = useState(initialName);
  const [description, setDescription] = useState(initialDescription);
  const [kind, setKind] = useState<ScheduleKind>(initialKind);
  const [cron, setCron] = useState<ScheduleCronConfig>(initialCron);
  const [branches, setBranches] = useState<WorkflowBranch[]>(initialBranches);
  const [enabled, setEnabled] = useState(initialEnabled);
  const [panel, setPanel] = useState<'schedule' | 'simulate' | 'ai'>('schedule');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  // Simulator sample record
  const [simStage, setSimStage] = useState('New');
  const [simSource, setSimSource] = useState('website');

  // AI prompt
  const [aiPrompt, setAiPrompt] = useState('');
  const [aiLoading, setAiLoading] = useState(false);

  const check = validateSchedule({ name, schedule_kind: kind, cron_config: cron, branches });
  const sim = evaluateBranches(branches, { stage: simStage, source: simSource });

  function addBranch(isElse = false) {
    const next: WorkflowBranch = {
      id: `br_${Date.now().toString(36)}`,
      label: isElse ? 'ELSE (Fallback)' : `ELSE IF Branch ${branches.length + 1}`,
      is_else: isElse,
      match_op: 'and',
      conditions: isElse ? [] : [{ field: 'stage', op: 'eq', value: 'New' }],
      actions: [{ type: 'notify', title: 'Scheduled reminder', body: 'Check this record.' }],
    };
    setBranches((prev) => [...prev, next]);
  }

  function updateBranch(id: string, patch: Partial<WorkflowBranch>) {
    setBranches((prev) => prev.map((b) => (b.id === id ? { ...b, ...patch } : b)));
  }

  function removeBranch(id: string) {
    setBranches((prev) => prev.filter((b) => b.id !== id));
  }

  function handleSave(enableNow = enabled) {
    setErrorMsg(null);
    setStatusMsg(null);
    startTransition(async () => {
      const res = await saveScheduleAction({
        id: schedId,
        name,
        description,
        schedule_kind: kind,
        cron_config: cron,
        branches,
        enabled: enableNow,
      });
      if (!res.ok) { setErrorMsg(res.error); return; }
      setSchedId(res.id);
      setEnabled(enableNow);
      setStatusMsg(enableNow ? 'Saved and activated.' : 'Draft saved.');
      if (!initialId) router.replace(`/builder/schedules/${res.id}`);
    });
  }

  function handleToggle() {
    if (!schedId) return;
    setErrorMsg(null);
    startTransition(async () => {
      const res = await toggleScheduleAction(schedId, !enabled);
      if (!res.ok) { setErrorMsg(res.error); return; }
      setEnabled(!enabled);
      setStatusMsg(!enabled ? 'Schedule activated.' : 'Schedule paused.');
    });
  }

  async function handleAiDraft() {
    if (!aiPrompt.trim()) return;
    setAiLoading(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const res = await fetch('/api/schedules/ai-draft', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: aiPrompt }),
      });
      const json = await res.json();
      if (!res.ok || !json.branches) {
        setErrorMsg(json.error || 'Could not generate schedule.');
      } else {
        if (json.name) setName(json.name);
        if (json.schedule_kind) setKind(json.schedule_kind);
        if (json.cron_config) setCron(json.cron_config);
        setBranches(json.branches);
        setStatusMsg('AI drafted your schedule and IF/ELSE branches. Review and click Save & Activate.');
      }
    } catch {
      setErrorMsg('Failed to reach AI Schedule builder.');
    } finally {
      setAiLoading(false);
    }
  }

  return (
    <div className="stack">
      <div className="card" style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'center', justifyContent: 'space-between' }}>
        <div className="row" style={{ gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
          <input value={name} onChange={(e) => setName(e.target.value)} aria-label="Schedule name" style={{ fontWeight: 600, fontSize: 16, minWidth: 220 }} />
          <span className={`badge ${enabled ? 'done' : ''}`}>{enabled ? 'Active' : 'Paused'}</span>
        </div>
        <div className="row" style={{ gap: 8 }}>
          <button type="button" className="btn" onClick={() => setPanel('ai')}>✨ AI Draft</button>
          <button type="button" className="btn" onClick={() => setPanel('simulate')}>▶ Test Branches</button>
          <button type="button" className="btn" disabled={isPending || !check.ok} onClick={() => handleSave(false)}>Save draft</button>
          <button type="button" className="btn primary" disabled={isPending || !check.ok} onClick={() => handleSave(true)}>Save & Activate</button>
          {schedId && (
            <button type="button" className="btn" disabled={isPending} onClick={handleToggle}>
              {enabled ? 'Pause' : 'Activate'}
            </button>
          )}
        </div>
      </div>

      <div className="muted" style={{ fontSize: 14 }}>{summarizeSchedule(kind, cron, branches)}</div>
      {errorMsg && <div className="notice" role="alert"><strong>Error:</strong> {errorMsg}</div>}
      {statusMsg && <div className="notice" role="status">{statusMsg}</div>}
      {!check.ok && <div className="notice" role="alert"><strong>Fix before saving:</strong> {check.errors.join(' · ')}</div>}

      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1.35fr) minmax(300px, 1fr)', gap: 16, alignItems: 'start' }}>
        {/* Left: IF / ELSE IF / ELSE Branches */}
        <div className="card stack">
          <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
            <h2 style={{ margin: 0, fontSize: 16 }}>Conditional Branches (IF / ELSE IF / ELSE)</h2>
            <div className="row" style={{ gap: 8 }}>
              <button type="button" className="btn" onClick={() => addBranch(false)}>+ IF / ELSE IF</button>
              <button type="button" className="btn" onClick={() => addBranch(true)}>+ ELSE</button>
            </div>
          </div>

          <div className="stack" style={{ gap: 12 }}>
            {branches.map((b, idx) => (
              <div key={b.id} style={{ border: '1px solid var(--border, #d8dee6)', borderRadius: 10, padding: 12 }} className="stack">
                <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <input
                    value={b.label}
                    onChange={(e) => updateBranch(b.id, { label: e.target.value })}
                    style={{ fontWeight: 600, flex: 1 }}
                  />
                  <span className="badge">{b.is_else ? 'ELSE' : idx === 0 ? 'IF' : 'ELSE IF'}</span>
                  {branches.length > 1 && (
                    <button type="button" className="btn" style={{ padding: '4px 8px', fontSize: 12 }} onClick={() => removeBranch(b.id)}>
                      Remove
                    </button>
                  )}
                </div>

                {!b.is_else && (
                  <div className="stack" style={{ gap: 6 }}>
                    {b.conditions.map((c, ci) => (
                      <div key={ci} className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
                        <input
                          value={c.field}
                          placeholder="field (e.g. stage)"
                          onChange={(e) => {
                            const next = b.conditions.map((x, j) => (j === ci ? { ...x, field: e.target.value } : x));
                            updateBranch(b.id, { conditions: next });
                          }}
                          style={{ width: 120 }}
                        />
                        <select
                          value={c.op}
                          onChange={(e) => {
                            const next = b.conditions.map((x, j) => (j === ci ? { ...x, op: e.target.value as typeof c.op } : x));
                            updateBranch(b.id, { conditions: next });
                          }}
                        >
                          <option value="eq">equals</option>
                          <option value="neq">not equals</option>
                          <option value="contains">contains</option>
                          <option value="gt">greater than</option>
                          <option value="lt">less than</option>
                          <option value="empty">is empty</option>
                          <option value="not_empty">is not empty</option>
                        </select>
                        {c.op !== 'empty' && c.op !== 'not_empty' && (
                          <input
                            value={c.value ?? ''}
                            placeholder="value"
                            onChange={(e) => {
                              const next = b.conditions.map((x, j) => (j === ci ? { ...x, value: e.target.value } : x));
                              updateBranch(b.id, { conditions: next });
                            }}
                            style={{ flex: 1 }}
                          />
                        )}
                      </div>
                    ))}
                  </div>
                )}

                <div className="stack" style={{ gap: 6 }}>
                  <div className="muted" style={{ fontSize: 12 }}>THEN RUN ACTIONS</div>
                  {b.actions.map((a, ai) => (
                    <div key={ai} className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
                      <select
                        value={a.type}
                        onChange={(e) => {
                          const next = b.actions.map((x, j) => (j === ai ? { ...x, type: e.target.value as BranchAction['type'] } : x));
                          updateBranch(b.id, { actions: next });
                        }}
                      >
                        <option value="notify">Notify team</option>
                        <option value="create_task">Create follow-up task</option>
                        <option value="assign_round_robin">Assign round-robin</option>
                        <option value="update_stage">Update stage</option>
                        <option value="request_whatsapp">Request WhatsApp</option>
                      </select>
                      <input
                        value={a.title ?? a.stage ?? ''}
                        placeholder={a.type === 'update_stage' ? 'Target stage' : 'Title / message'}
                        onChange={(e) => {
                          const next = b.actions.map((x, j) =>
                            j === ai ? (a.type === 'update_stage' ? { ...x, stage: e.target.value } : { ...x, title: e.target.value }) : x,
                          );
                          updateBranch(b.id, { actions: next });
                        }}
                        style={{ flex: 1 }}
                      />
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Right: Schedule / Simulator / AI */}
        <div className="card stack">
          <div className="row" style={{ gap: 6 }}>
            <button type="button" className={`btn ${panel === 'schedule' ? 'primary' : ''}`} onClick={() => setPanel('schedule')}>Schedule</button>
            <button type="button" className={`btn ${panel === 'simulate' ? 'primary' : ''}`} onClick={() => setPanel('simulate')}>▶ Test</button>
            <button type="button" className={`btn ${panel === 'ai' ? 'primary' : ''}`} onClick={() => setPanel('ai')}>✨ AI Builder</button>
          </div>

          {panel === 'schedule' && (
            <div className="stack">
              <label>Schedule Type
                <select value={kind} onChange={(e) => setKind(e.target.value as ScheduleKind)}>
                  <option value="daily">Daily</option>
                  <option value="weekly">Weekly</option>
                  <option value="hourly">Hourly</option>
                  <option value="date_field">Relative to Date Field</option>
                </select>
              </label>
              {(kind === 'daily' || kind === 'weekly') && (
                <div className="row" style={{ gap: 8 }}>
                  <label style={{ flex: 1 }}>Hour (0–23)
                    <input type="number" min={0} max={23} value={cron.hour ?? 9} onChange={(e) => setCron((c) => ({ ...c, hour: Number(e.target.value) }))} />
                  </label>
                  <label style={{ flex: 1 }}>Minute (0–59)
                    <input type="number" min={0} max={59} value={cron.minute ?? 0} onChange={(e) => setCron((c) => ({ ...c, minute: Number(e.target.value) }))} />
                  </label>
                </div>
              )}
              {kind === 'date_field' && (
                <div className="stack">
                  <label>Date Field Key
                    <input value={cron.date_field ?? 'renewal_date'} onChange={(e) => setCron((c) => ({ ...c, date_field: e.target.value }))} />
                  </label>
                  <label>Offset Days (negative = before, positive = after)
                    <input type="number" value={cron.offset_days ?? -3} onChange={(e) => setCron((c) => ({ ...c, offset_days: Number(e.target.value) }))} />
                  </label>
                </div>
              )}
              <label>Description (optional)
                <textarea rows={2} value={description} onChange={(e) => setDescription(e.target.value)} />
              </label>
            </div>
          )}

          {panel === 'simulate' && (
            <div className="stack">
              <p className="muted" style={{ margin: 0, fontSize: 13 }}>Test which IF / ELSE branch fires for a sample lead.</p>
              <label>Sample Stage
                <input value={simStage} onChange={(e) => setSimStage(e.target.value)} />
              </label>
              <label>Sample Source
                <input value={simSource} onChange={(e) => setSimSource(e.target.value)} />
              </label>
              <div className="notice" role="status">
                <strong>{sim.matched ? `✓ Matched: ${sim.matched.label}` : 'No branch matched'}</strong>
                {sim.matched && sim.matched.actions.map((a, i) => (
                  <div key={i}>• {a.type}: {a.title || a.stage || 'execute'}</div>
                ))}
              </div>
            </div>
          )}

          {panel === 'ai' && (
            <div className="stack">
              <p className="muted" style={{ margin: 0, fontSize: 13 }}>
                Describe your schedule & branching rules in plain English. Optezen AI will draft the schedule and IF / ELSE branches.
              </p>
              <textarea
                rows={4}
                placeholder="e.g. Every day at 9am, if lead stage is New and source is website, create a priority follow-up task; else notify the team."
                value={aiPrompt}
                onChange={(e) => setAiPrompt(e.target.value)}
              />
              <button type="button" className="btn primary" disabled={aiLoading || !aiPrompt.trim()} onClick={handleAiDraft}>
                {aiLoading ? 'Drafting Schedule…' : '✨ Generate Scheduled Workflow'}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
