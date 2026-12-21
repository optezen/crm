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
      label: isElse ? 'Everything else' : `Rule ${branches.length + 1}`,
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
        setStatusMsg('Draft ready. Review it, then save.');
      }
    } catch {
      setErrorMsg('The assistant could not be reached.');
    } finally {
      setAiLoading(false);
    }
  }

  const ACTIONS: [BranchAction['type'], string][] = [['notify', 'Tell the team'], ['create_task', 'Add a to-do'], ['assign_round_robin', 'Share leads fairly'], ['update_stage', 'Change stage'], ['request_whatsapp', 'Send WhatsApp']];
  return <div className="stack" style={{ gap: 12 }}>
    <div className="studio-bar">
      <input className="input title-input" value={name} onChange={e => setName(e.target.value)} aria-label="Schedule name" />
      <span className={`badge ${enabled ? 'ok' : ''}`}>{enabled ? 'On' : schedId ? 'Paused' : 'Off'}</span>
      <span className="end row">
        {schedId && <button type="button" className="btn" disabled={isPending} onClick={handleToggle}>{enabled ? 'Pause it' : 'Turn on'}</button>}
        <button type="button" className="btn" disabled={isPending || !check.ok} onClick={() => handleSave(false)}>Save for later</button>
        <button type="button" className="btn primary" disabled={isPending || !check.ok} onClick={() => handleSave(true)}>Save and turn on</button>
      </span>
    </div>
    <p className="muted">{summarizeSchedule(kind, cron, branches)}</p>
    {errorMsg && <p className="err" role="alert">{errorMsg}</p>}
    {statusMsg && <p className="ok" role="status">{statusMsg}</p>}
    {!check.ok && <div className="notice" role="alert"><strong>Please fix this first</strong><ul>{check.errors.map(e => <li key={e}>{e}</li>)}</ul></div>}

    <div className="studio two">
      <div className="stack" style={{ gap: 12 }}>
        {branches.map((b, idx) => { const cond = (ci: number, patch: Partial<WorkflowBranch['conditions'][number]>) => updateBranch(b.id, { conditions: b.conditions.map((x, j) => (j === ci ? { ...x, ...patch } : x)) }); const act = (ai: number, patch: Partial<BranchAction>) => updateBranch(b.id, { actions: b.actions.map((x, j) => (j === ai ? { ...x, ...patch } : x)) });
          return <section className="card" key={b.id} aria-label={b.label}>
            <header className="row between"><div className="row grow"><span className="badge">{b.is_else ? 'Otherwise' : idx === 0 ? 'If' : 'Else if'}</span><input className="input grow" aria-label="Rule name" value={b.label} onChange={e => updateBranch(b.id, { label: e.target.value })} /></div>
              {branches.length > 1 && <button type="button" className="btn quiet sm" onClick={() => removeBranch(b.id)}>Remove</button>}</header>
            {b.conditions.map((c, ci) => <div key={ci} className="inline">
              <input className="input" aria-label="Field" placeholder="Field, such as stage" value={c.field} onChange={e => cond(ci, { field: e.target.value })} />
              <select className="input" aria-label="Comparison" value={c.op} onChange={e => cond(ci, { op: e.target.value as typeof c.op })}><option value="eq">is</option><option value="neq">is not</option><option value="contains">contains</option><option value="gt">is more than</option><option value="lt">is less than</option><option value="empty">is empty</option><option value="not_empty">is not empty</option></select>
              {c.op !== 'empty' && c.op !== 'not_empty' && <input className="input" aria-label="Value" placeholder="Value" value={c.value ?? ''} onChange={e => cond(ci, { value: e.target.value })} />}</div>)}
            <div className="stack" style={{ gap: 8 }}><span className="muted small">Then</span>
              {b.actions.map((x, ai) => <div key={ai} className="inline">
                <select className="input" aria-label="Action" value={x.type} onChange={e => act(ai, { type: e.target.value as BranchAction['type'] })}>{ACTIONS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
                <input className="input" aria-label={x.type === 'update_stage' ? 'Stage' : 'Title'} placeholder={x.type === 'update_stage' ? 'Stage' : 'Title'} value={x.title ?? x.stage ?? ''} onChange={e => act(ai, x.type === 'update_stage' ? { stage: e.target.value } : { title: e.target.value })} /></div>)}</div>
          </section>; })}
        <div className="row"><button type="button" className="btn" onClick={() => addBranch(false)}>Add rule</button>{!branches.some(b => b.is_else) && <button type="button" className="btn" onClick={() => addBranch(true)}>Add otherwise</button>}</div>
      </div>

      <aside className="studio-pane" aria-label="Schedule details">
        <div className="seg" role="group" aria-label="Details">{([['schedule', 'When'], ['simulate', 'Try it'], ['ai', 'Ask AI']] as const).map(([k, l]) => <button key={k} type="button" aria-pressed={panel === k} onClick={() => setPanel(k)}>{l}</button>)}</div>
        {panel === 'schedule' && <>
          <div className="field"><label htmlFor="sc-kind">How often?</label><select id="sc-kind" className="input" value={kind} onChange={e => setKind(e.target.value as ScheduleKind)}><option value="daily">Every day</option><option value="weekly">Every week</option><option value="hourly">Every hour</option><option value="date_field">Around a date</option></select></div>
          {(kind === 'daily' || kind === 'weekly') && <div className="field"><label htmlFor="sc-time">Time</label><input id="sc-time" className="input" type="time" value={`${String(cron.hour ?? 9).padStart(2, '0')}:${String(cron.minute ?? 0).padStart(2, '0')}`} onChange={e => { const [h, m] = e.target.value.split(':').map(Number); if (e.target.value) setCron(c => ({ ...c, hour: h, minute: m })); }} /></div>}
          {kind === 'date_field' && <><div className="field"><label htmlFor="sc-field">Which date?</label><input id="sc-field" className="input" value={cron.date_field ?? 'renewal_date'} onChange={e => setCron(c => ({ ...c, date_field: e.target.value }))} /></div>
            <div className="field"><label htmlFor="sc-off">Days from that date</label><input id="sc-off" className="input" type="number" value={cron.offset_days ?? -3} onChange={e => setCron(c => ({ ...c, offset_days: Number(e.target.value) }))} /><span className="hint">Use a negative number for days before.</span></div></>}
          <div className="field"><label htmlFor="sc-desc">Description</label><textarea id="sc-desc" className="input" rows={2} value={description} onChange={e => setDescription(e.target.value)} /></div></>}
        {panel === 'simulate' && <>
          <p className="muted">Just pretend. See what would happen to a lead like this.</p>
          <div className="field"><label htmlFor="sc-st">Stage</label><input id="sc-st" className="input" value={simStage} onChange={e => setSimStage(e.target.value)} /></div>
          <div className="field"><label htmlFor="sc-src">Source</label><input id="sc-src" className="input" value={simSource} onChange={e => setSimSource(e.target.value)} /></div>
          <div className="notice" role="status"><strong>{sim.matched ? `Applies: ${sim.matched.label}` : 'No rule applies'}</strong>{sim.matched && <ul>{sim.matched.actions.map((x, i) => <li key={i}>{ACTIONS.find(([v]) => v === x.type)?.[1] ?? x.type}{x.title || x.stage ? `: ${x.title || x.stage}` : ''}</li>)}</ul>}</div></>}
        {panel === 'ai' && <>
          <div className="field"><label htmlFor="sc-ai">What should happen, and when?</label><textarea id="sc-ai" className="input" rows={4} placeholder="Every day at 9, add a to-do for new website leads" value={aiPrompt} onChange={e => setAiPrompt(e.target.value)} /></div>
          <button type="button" className="btn primary" disabled={aiLoading || !aiPrompt.trim()} onClick={handleAiDraft}>{aiLoading ? 'Thinking…' : 'Make it for me'}</button></>}
      </aside>
    </div>
  </div>;
}
