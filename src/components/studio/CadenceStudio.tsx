'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Card } from '../ui/Card';
import { saveCadenceAction, type CadenceStep } from '../../app/(app)/builder/cadences/actions';

const DEFAULT_STEPS: CadenceStep[] = [
  { day: 1, channel: 'email', subject: 'Introduction', body: 'Hi {{lead.full_name}}, thanks for reaching out!' },
  { day: 3, channel: 'whatsapp', subject: 'Check in', body: 'Hi {{lead.full_name}}, did you get a chance to review our note?' },
  { day: 5, channel: 'call_task', subject: 'Discovery call', body: 'Call lead to confirm timeline and budget.' },
];

export function CadenceStudio({
  existing,
}: {
  existing: { id: string; name: string; description: string | null; stop_on_stage_change: boolean; steps: CadenceStep[]; enabled: boolean }[];
}) {
  const router = useRouter();
  const [name, setName] = useState('New lead follow-up');
  const [stopOnStage, setStopOnStage] = useState(true);
  const [steps, setSteps] = useState<CadenceStep[]>(DEFAULT_STEPS);
  const [msg, setMsg] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function addStep() {
    const lastDay = steps[steps.length - 1]?.day ?? 0;
    setSteps((prev) => [...prev, { day: lastDay + 2, channel: 'call_task', subject: 'Follow up', body: '' }]);
  }

  /** Fill the steps from a ready-made sequence spread over the chosen number of days. */
  function applyTemplate(days: number) {
    setSteps([
      { day: 1, channel: 'email', subject: 'Introduction', body: 'Hi {{lead.full_name}}, thanks for getting in touch.' },
      { day: Math.max(2, Math.round(days * 0.4)), channel: 'whatsapp', subject: 'Check in', body: 'Hi {{lead.full_name}}, do you have any questions?' },
      { day: days, channel: 'call_task', subject: 'Final call', body: 'Confirm interest or close the lead.' },
    ]);
    setName(`${days}-day follow-up`);
  }

  function handleSave(enabled: boolean) {
    setMsg(null);
    startTransition(async () => {
      const res = await saveCadenceAction({ id: null, name, stopOnStageChange: stopOnStage, steps, enabled });
      if (!res.ok) { setMsg(res.error); return; }
      setMsg(enabled ? 'Saved and activated.' : 'Saved as a draft.');
      router.refresh();
    });
  }

  const set = (idx: number, patch: Partial<CadenceStep>) => setSteps(p => p.map((x, i) => (i === idx ? { ...x, ...patch } : x)));
  return <div className="stack">
    {existing.length > 0 && <Card title="Saved cadences">{existing.map(c => <div key={c.id} className="listrow"><div><strong>{c.name}</strong><div className="muted small">{c.steps.length} {c.steps.length === 1 ? 'step' : 'steps'}, {c.stop_on_stage_change ? 'stops when the stage changes' : 'runs to the end'}</div></div><span className={`badge ${c.enabled ? 'ok' : ''}`}>{c.enabled ? 'Active' : 'Draft'}</span></div>)}</Card>}
    <Card title="New cadence" action={<div className="row"><button type="button" className="btn" disabled={isPending} onClick={() => handleSave(false)}>Save for later</button><button type="button" className="btn primary" disabled={isPending} onClick={() => handleSave(true)}>Save and turn on</button></div>}>
      <div className="form-grid">
        <div className="field"><label htmlFor="cad-name">Name</label><input id="cad-name" className="input" value={name} onChange={e => setName(e.target.value)} /></div>
        <div className="field"><label htmlFor="cad-tpl">Start from an example</label><select id="cad-tpl" className="input" defaultValue="" onChange={e => { if (e.target.value) applyTemplate(Number(e.target.value)); }}><option value="">Choose one</option>{[7, 14, 30].map(d => <option key={d} value={d}>{d}-day follow-up</option>)}</select></div></div>
      <label className="row" style={{ marginTop: 10 }}><input type="checkbox" checked={stopOnStage} onChange={e => setStopOnStage(e.target.checked)} /> Stop when the lead changes stage</label>
      {msg && <p role="status">{msg}</p>}
      <div className="table-wrap" role="region" aria-label="Steps" tabIndex={0}><table><thead><tr><th scope="col" style={{ width: 90 }}>Day</th><th scope="col" style={{ width: 160 }}>How</th><th scope="col">What to say or do</th><th scope="col"><span className="sr-only">Remove</span></th></tr></thead>
        <tbody>{steps.map((st, idx) => <tr key={idx}>
          <td><input className="input" type="number" min={1} max={90} aria-label={`Step ${idx + 1} day`} value={st.day} onChange={e => set(idx, { day: Number(e.target.value) || 1 })} /></td>
          <td><select className="input" aria-label={`Step ${idx + 1} channel`} value={st.channel} onChange={e => set(idx, { channel: e.target.value as CadenceStep['channel'] })}><option value="email">Email</option><option value="whatsapp">WhatsApp</option><option value="call_task">Phone call</option><option value="sms">SMS</option></select></td>
          <td><input className="input" style={{ minWidth: 200 }} aria-label={`Step ${idx + 1} subject`} value={st.subject} onChange={e => set(idx, { subject: e.target.value })} /></td>
          <td className="right"><button type="button" className="btn quiet sm" disabled={steps.length <= 1} onClick={() => setSteps(p => p.filter((_, i) => i !== idx))}>Remove</button></td></tr>)}</tbody></table></div>
      <div><button type="button" className="btn" onClick={addStep}>Add step</button></div>
    </Card>
  </div>;
}
