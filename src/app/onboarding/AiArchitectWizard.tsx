'use client';

import { useState, useTransition } from 'react';
import Link from 'next/link';
import type { AiWorkspacePlan } from '../api/onboarding/ai-architect/route';
import { applyAiPlanToCurrentOrgAction, launchAiWorkspaceAction } from './launch-ai-action';
import { describeAutomation } from '../../lib/automation/validate';
import { Card } from '../../components/ui/Card';
import { Field } from '../../components/ui/Field';
import { Notice } from '../../components/ui/Notice';
import { Icon } from '../../components/ui/Icon';
import { Wizard } from './Wizard';

const PRESET_PARAGRAPHS: { label: string; name: string; text: string }[] = [
  {
    label: 'Clinic',
    name: 'LivingPlus Health Clinic',
    text: 'We run a multi-city weight loss, gut health, and metabolic wellness clinic. Our 5 sales reps handle 6,000+ monthly leads from Meta Ads, WhatsApp inquiries, referrals, and walk-ins. When a lead arrives, it should be assigned round-robin and move through Call Attempt 1, Call Attempt 2, Call Attempt 3, Connected, Consultation Booked, Treatment Plan, Won, or Lost. Once a lead reaches Connected, wait 2 days and send a WhatsApp check-in with a follow-up call task. We also want to track patient treatment plans, consultation dates, and rep call performance.',
  },
  {
    label: 'Salon',
    name: 'Aura Salon & Spa',
    text: 'We operate a premium salon and wellness spa with 2 locations. Clients inquire through Instagram ads, WhatsApp, phone calls, and walk-ins for haircuts, facials, bridal packages, and annual spa memberships. Every new inquiry should be contacted within 2 hours, move from New Inquiry to Connected, Appointment Booked, Visited, and Package Member. After a client visits, wait 2 days and send a WhatsApp feedback and membership offer. We want to track bookings, assigned stylists, and package revenue.',
  },
  {
    label: 'Property',
    name: 'Skyline Realty Group',
    text: 'We are a residential real estate brokerage selling 2 BHK, 3 BHK, and luxury villas. Leads come from Facebook ads, property portals, and broker referrals. Our calling team qualifies budget and location over Call Attempt 1, Call Attempt 2, Connected, Site Visit Scheduled, Site Visited, Negotiation, Won, and Lost. Every site visit requires a mandatory summary note and automatically schedules a follow-up call 1 day later. Managers should be alerted if any new lead sits untouched for 4 hours.',
  },
];

export function AiArchitectWizard({
  blocked,
  aiAvailable,
  previewOrgName,
}: {
  blocked?: string;
  aiAvailable: boolean;
  previewOrgName?: string;
}) {
  const [mode, setMode] = useState<'ai' | 'manual'>('ai');
  const [businessName, setBusinessName] = useState(previewOrgName ?? '');
  const [paragraph, setParagraph] = useState('');
  const [plan, setPlan] = useState<AiWorkspacePlan | null>(null);
  const [planSource, setPlanSource] = useState<string | null>(null);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [applyResult, setApplyResult] = useState<{ blueprintCreated: boolean; workflowsCreated: number; warnings: string[] } | null>(null);
  const [launching, startLaunch] = useTransition();

  if (mode === 'manual') return <div className="stack">
    <div className="setup-back"><button type="button" className="btn quiet" onClick={() => setMode('ai')}><Icon name="back" />Let AI set it up</button></div>
    <Wizard blocked={blocked} aiAvailable={aiAvailable} /></div>;

  const words = paragraph.trim() ? paragraph.trim().split(/\s+/).length : 0;
  const overLimit = words > 700;

  async function generateArchitecture() {
    setError(null);
    setApplyResult(null);
    if (!businessName.trim()) return setError('Type the name of your business.');
    if (words < 10) return setError('Tell us a little more. Write at least 10 words.');
    if (overLimit) return setError('That is too long. Keep it under 700 words.');

    setGenerating(true);
    try {
      const res = await fetch('/api/onboarding/ai-architect', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ businessName: businessName.trim(), paragraph: paragraph.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data?.error || 'That did not work. Please try again.');
        return;
      }
      setPlan(data.plan);
      setPlanSource(data.source);
    } catch {
      setError('We could not reach the server. Please try again.');
    } finally {
      setGenerating(false);
    }
  }

  function handleLaunch() {
    if (!plan) return;
    setError(null);
    setApplyResult(null);
    startLaunch(async () => {
      if (previewOrgName) {
        const res = await applyAiPlanToCurrentOrgAction({ plan });
        if (!res.ok) setError(res.error);
        else setApplyResult(res);
      } else {
        const res = await launchAiWorkspaceAction({ plan, paragraph });
        if (res && !res.ok) setError(res.error);
      }
    });
  }

  const setup = Boolean(previewOrgName);
  return <div className="setup wide stack">
    <div className="row between"><div className="auth-brand"><span className="mark" aria-hidden="true">O</span>Optezen CRM</div>
      {setup ? <Link href="/work" className="btn quiet"><Icon name="back" />Back to {previewOrgName}</Link> : <button type="button" className="btn quiet" onClick={() => setMode('manual')}>Set up by hand</button>}</div>
    <div><h1>Tell us about your business</h1><p className="muted">Write it the way you would tell a friend. We suggest a setup, and you check it before anything is made.</p></div>
    {blocked && !setup && <Notice title="Please sign in first">{blocked}</Notice>}

    <Card title="Your business"><div className="stack">
      <Field id="biz-name" label="What is it called?" value={businessName} onChange={e => setBusinessName(e.target.value)} />
      <div className="field"><label htmlFor="biz-desc">What do you do, and how do people become customers?</label>
        <textarea id="biz-desc" className="input" rows={6} value={paragraph} aria-describedby="biz-count" onChange={e => setParagraph(e.target.value)} placeholder="We run a dental clinic. People find us on Facebook. We call them, book a visit, and remind them the day before." />
        <span id="biz-count" className={overLimit ? 'err' : 'hint'}>{words} of 700 words</span></div>
      <div className="row"><span className="muted">Try an example:</span>{PRESET_PARAGRAPHS.map(p => <button key={p.label} type="button" className="btn sm" onClick={() => { if (!setup) setBusinessName(p.name); setParagraph(p.text); setError(null); }}>{p.label}</button>)}</div>
      {error && <p className="err" role="alert">{error}</p>}
      <div><button type="button" className={`btn big${plan ? '' : ' primary'}`} onClick={generateArchitecture} disabled={generating || overLimit}>{generating ? 'Thinking…' : plan ? 'Suggest again' : 'Suggest a setup'}</button></div>
    </div></Card>

    {plan && <>
      <Card title="Here is our suggestion" description={plan.summary}><div className="stack">
        <div><h3>The steps a lead goes through</h3><ol className="chips" style={{ listStyle: 'none', padding: 0, margin: '10px 0 0' }}>{plan.pipelineStages.map((st, i) => <li key={st} className="chip">{i + 1}. {st}</li>)}</ol></div>
        {plan.automations.length > 0 && <div><h3>Jobs done for you</h3><ul className="list">{plan.automations.map((wf, i) => <li key={i}><strong>{wf.name}</strong><p className="muted">{wf.description}</p>
          <details><summary>See the steps</summary><ul>{describeAutomation(wf.definition).map((line, n) => <li key={n}>{line}</li>)}</ul></details></li>)}</ul></div>}
        {plan.blueprint.transitions.length > 0 && <details><summary>Rules for moving a lead ({plan.blueprint.transitions.length})</summary><ul>{plan.blueprint.transitions.map(t => <li key={t.id}><strong>{t.name}</strong>: from {t.common ? 'any stage' : t.from} to {t.to}{t.during?.require_note ? ', needs a note' : ''}{t.during?.checklist?.length ? `, ${t.during.checklist.length} things to tick off` : ''}{t.after?.create_task ? `, then adds the to-do “${t.after.create_task.title}”` : ''}</li>)}</ul></details>}
        {plan.customModules.length > 0 && <div><h3>Your own lists</h3><ul className="list">{plan.customModules.map(m => <li key={m.key}><strong>{m.label}</strong><p className="muted">{m.fields.map(f => f.label).join(', ')}</p></li>)}</ul></div>}
        {plan.recommendedDashboards.length > 0 && <details><summary>Charts you may want ({plan.recommendedDashboards.length})</summary><ul>{plan.recommendedDashboards.map(d => <li key={d.name}><strong>{d.name}</strong>: {d.metrics.join(', ')}</li>)}</ul></details>}
        <p className="muted small">{planSource === 'gemini' ? 'Suggested by AI (Gemini). Please check it.' : 'Suggested from your words, without AI. Please check it.'}</p>
      </div></Card>
      {applyResult && <Notice title="Added to your workspace">{applyResult.workflowsCreated} {applyResult.workflowsCreated === 1 ? 'automation' : 'automations'}{applyResult.blueprintCreated ? ' and 1 blueprint' : ''} added and turned on. <Link href="/automations">See automations</Link> or <Link href="/builder/blueprints">see blueprints</Link>.{applyResult.warnings.length > 0 && ` ${applyResult.warnings.join('. ')}`}</Notice>}
      <div className="stack" style={{ gap: 10 }}><div><button type="button" className="btn primary big" onClick={handleLaunch} disabled={launching || (!setup && Boolean(blocked))}>{launching ? 'Setting it up…' : setup ? `Add this to ${previewOrgName}` : 'Looks good, set it up'}</button></div>
        <p className="muted">{setup ? 'The automations and the blueprint are turned on straight away.' : 'Everything is turned on straight away.'} You can change or pause any of it later.</p></div>
    </>}
  </div>;
}
