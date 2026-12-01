'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { saveCadenceAction, type CadenceStep } from '../../app/(app)/builder/cadences/actions';

const DEFAULT_STEPS: CadenceStep[] = [
  { day: 1, channel: 'email', subject: 'Intro & quick question', body: 'Hi {{lead.full_name}}, thanks for reaching out!' },
  { day: 3, channel: 'whatsapp', subject: 'Quick WhatsApp check-in', body: 'Hi {{lead.full_name}}, did you get a chance to review our note?' },
  { day: 5, channel: 'call_task', subject: 'Discovery call follow-up', body: 'Call lead to confirm timeline and budget.' },
];

export function CadenceStudio({
  existing,
}: {
  existing: { id: string; name: string; description: string | null; stop_on_stage_change: boolean; steps: CadenceStep[]; enabled: boolean }[];
}) {
  const router = useRouter();
  const [name, setName] = useState('Inbound Lead 5-Day Cadence');
  const [stopOnStage, setStopOnStage] = useState(true);
  const [steps, setSteps] = useState<CadenceStep[]>(DEFAULT_STEPS);
  const [aiPrompt, setAiPrompt] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function addStep() {
    const lastDay = steps[steps.length - 1]?.day ?? 0;
    setSteps((prev) => [...prev, { day: lastDay + 2, channel: 'call_task', subject: 'Follow-up touchpoint', body: '' }]);
  }

  function handleAiDraft() {
    if (!aiPrompt.trim()) return;
    const lower = aiPrompt.toLowerCase();
    const daysMatch = aiPrompt.match(/(\d+)\s*day/i);
    const totalDays = daysMatch ? Math.min(30, Math.max(3, Number(daysMatch[1]))) : 7;
    const drafted: CadenceStep[] = [
      { day: 1, channel: 'email', subject: 'Day 1: Welcome & value overview', body: `Personalized intro based on: ${aiPrompt.slice(0, 80)}` },
      { day: Math.max(2, Math.round(totalDays * 0.4)), channel: lower.includes('whatsapp') ? 'whatsapp' : 'call_task', subject: 'Mid-sequence check-in', body: 'Follow up with key benefits.' },
      { day: totalDays, channel: 'call_task', subject: 'Final follow-up call', body: 'Confirm interest or close loop.' },
    ];
    setName(`AI Cadence (${totalDays}-Day Sequence)`);
    setSteps(drafted);
    setMsg('AI drafted your multi-step cadence. Edit any step and click Save & Activate.');
  }

  function handleSave(enabled: boolean) {
    setMsg(null);
    startTransition(async () => {
      const res = await saveCadenceAction({ id: null, name, stopOnStageChange: stopOnStage, steps, enabled });
      if (!res.ok) { setMsg(res.error); return; }
      setMsg(enabled ? 'Cadence saved and activated!' : 'Cadence saved as draft.');
      router.refresh();
    });
  }

  return (
    <div className="stack">
      <div className="card stack">
        <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
          <input value={name} onChange={(e) => setName(e.target.value)} style={{ fontWeight: 600, fontSize: 16, minWidth: 260 }} />
          <div className="row" style={{ gap: 8 }}>
            <button type="button" className="btn" onClick={addStep}>+ Add Step</button>
            <button type="button" className="btn" disabled={isPending} onClick={() => handleSave(false)}>Save draft</button>
            <button type="button" className="btn primary" disabled={isPending} onClick={() => handleSave(true)}>Save & Activate</button>
          </div>
        </div>

        <label className="row" style={{ gap: 8 }}>
          <input type="checkbox" checked={stopOnStage} onChange={(e) => setStopOnStage(e.target.checked)} />
          Auto-unenroll lead when stage changes
        </label>

        {/* AI Cadence Generator */}
        <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
          <input
            value={aiPrompt}
            onChange={(e) => setAiPrompt(e.target.value)}
            placeholder="✨ Describe a cadence (e.g. 7 day WhatsApp + call follow-up for new leads)…"
            style={{ flex: 1, minWidth: 240 }}
          />
          <button type="button" className="btn" onClick={handleAiDraft}>✨ AI Draft Cadence</button>
        </div>

        {msg && <div className="notice" role="status">{msg}</div>}

        <div className="stack" style={{ gap: 10 }}>
          {steps.map((st, idx) => (
            <div key={idx} className="row" style={{ gap: 8, flexWrap: 'wrap', alignItems: 'center', border: '1px solid var(--border, #d8dee6)', borderRadius: 8, padding: 10 }}>
              <label className="row" style={{ gap: 4 }}>
                Day
                <input
                  type="number"
                  min={1}
                  max={90}
                  value={st.day}
                  onChange={(e) => setSteps((p) => p.map((x, i) => (i === idx ? { ...x, day: Number(e.target.value) || 1 } : x)))}
                  style={{ width: 60 }}
                />
              </label>
              <select
                value={st.channel}
                onChange={(e) => setSteps((p) => p.map((x, i) => (i === idx ? { ...x, channel: e.target.value as CadenceStep['channel'] } : x)))}
              >
                <option value="email">Email</option>
                <option value="whatsapp">WhatsApp</option>
                <option value="call_task">Call Task</option>
                <option value="sms">SMS</option>
              </select>
              <input
                value={st.subject}
                onChange={(e) => setSteps((p) => p.map((x, i) => (i === idx ? { ...x, subject: e.target.value } : x)))}
                style={{ flex: 1, minWidth: 200 }}
              />
              {steps.length > 1 && (
                <button type="button" className="btn" style={{ padding: '4px 8px', fontSize: 12 }} onClick={() => setSteps((p) => p.filter((_, i) => i !== idx))}>
                  Remove
                </button>
              )}
            </div>
          ))}
        </div>
      </div>

      {existing.length > 0 && (
        <div className="card stack">
          <h2 style={{ margin: 0, fontSize: 16 }}>Saved Cadences ({existing.length})</h2>
          {existing.map((c) => (
            <div key={c.id} className="row" style={{ justifyContent: 'space-between', alignItems: 'center', padding: '6px 0', borderBottom: '1px solid var(--border, #e5e7eb)' }}>
              <div>
                <strong>{c.name}</strong>
                <div className="muted" style={{ fontSize: 12 }}>{c.steps.length} steps · {c.stop_on_stage_change ? 'Stops on stage change' : 'Runs to completion'}</div>
              </div>
              <span className={`badge ${c.enabled ? 'done' : ''}`}>{c.enabled ? 'Active' : 'Draft'}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
