'use client';

import { useState, useTransition } from 'react';
import Link from 'next/link';
import type { AiWorkspacePlan } from '../api/onboarding/ai-architect/route';
import { applyAiPlanToCurrentOrgAction, launchAiWorkspaceAction } from './launch-ai-action';
import { describeAutomation } from '../../lib/automation/validate';
import { Card } from '../../components/ui/Card';
import { Field } from '../../components/ui/Field';
import { Notice } from '../../components/ui/Notice';
import { Wizard } from './Wizard';

const PRESET_PARAGRAPHS: { label: string; name: string; text: string }[] = [
  {
    label: 'High-Volume Health Clinic',
    name: 'LivingPlus Health Clinic',
    text: 'We run a multi-city weight loss, gut health, and metabolic wellness clinic. Our 5 sales reps handle 6,000+ monthly leads from Meta Ads, WhatsApp inquiries, referrals, and walk-ins. When a lead arrives, it should be assigned round-robin and move through Call Attempt 1, Call Attempt 2, Call Attempt 3, Connected, Consultation Booked, Treatment Plan, Won, or Lost. Once a lead reaches Connected, wait 2 days and send a WhatsApp check-in with a follow-up call task. We also want to track patient treatment plans, consultation dates, and rep call performance.',
  },
  {
    label: 'Luxury Salon & Spa',
    name: 'Aura Salon & Spa',
    text: 'We operate a premium salon and wellness spa with 2 locations. Clients inquire through Instagram ads, WhatsApp, phone calls, and walk-ins for haircuts, facials, bridal packages, and annual spa memberships. Every new inquiry should be contacted within 2 hours, move from New Inquiry to Connected, Appointment Booked, Visited, and Package Member. After a client visits, wait 2 days and send a WhatsApp feedback and membership offer. We want to track bookings, assigned stylists, and package revenue.',
  },
  {
    label: 'Real Estate Brokerage',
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

  if (mode === 'manual') {
    return (
      <div className="stack">
        <div style={{ maxWidth: 680, margin: '16px auto 0', width: '100%', padding: '0 24px' }}>
          <button type="button" className="btn quiet" onClick={() => setMode('ai')}>
            ← Back to 700-Word AI Business Architect
          </button>
        </div>
        <Wizard blocked={blocked} aiAvailable={aiAvailable} />
      </div>
    );
  }

  const words = paragraph.trim() ? paragraph.trim().split(/\s+/).length : 0;
  const overLimit = words > 700;

  async function generateArchitecture() {
    setError(null);
    setApplyResult(null);
    if (!businessName.trim()) return setError('Enter your business or organization name.');
    if (words < 10) return setError('Write at least 10 words describing how your business and sales team operate.');
    if (overLimit) return setError('Please trim your description to 700 words or fewer.');

    setGenerating(true);
    try {
      const res = await fetch('/api/onboarding/ai-architect', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ businessName: businessName.trim(), paragraph: paragraph.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data?.error || 'Could not generate workspace architecture.');
        return;
      }
      setPlan(data.plan);
      setPlanSource(data.source);
    } catch {
      setError('Network error while contacting the AI Architect. Please try again.');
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

  return (
    <div className="setup stack" style={{ maxWidth: 820 }}>
      <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
        <div className="auth-brand">
          <span className="mark" aria-hidden="true">O</span>
          Optezen CRM
        </div>
        <div className="row" style={{ gap: 8 }}>
          {previewOrgName && (
            <Link href="/work" className="btn quiet">
              ← Back to {previewOrgName}
            </Link>
          )}
          {!previewOrgName && (
            <button type="button" className="btn quiet" onClick={() => setMode('manual')}>
              Manual setup
            </button>
          )}
        </div>
      </div>

      <div>
        <span className="eyebrow">AI Business Architect · Zero-Touch Setup</span>
        <h1>Describe your business, and Optezen builds your entire CRM</h1>
        <p className="muted">
          Write up to 700 words about your business, lead sources, sales stages, and follow-up rules. Before you even start,
          Optezen will generate and activate your <strong>Lead Pipeline</strong>, <strong>Custom Modules</strong>,{' '}
          <strong>Process Blueprint</strong>, and <strong>Automated Workflows</strong>.
        </p>
      </div>

      {blocked && !previewOrgName && <Notice title="Sign in required">{blocked}</Notice>}

      <Card title="1. Tell us about your business" description="Or pick an industry example below to see how it works.">
        <div className="stack" style={{ gap: 14 }}>
          <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
            {PRESET_PARAGRAPHS.map((p) => (
              <button
                key={p.label}
                type="button"
                className="btn sm"
                onClick={() => {
                  if (!previewOrgName) setBusinessName(p.name);
                  setParagraph(p.text);
                  setError(null);
                }}
              >
                Use example: {p.label}
              </button>
            ))}
          </div>

          <Field
            id="biz-name"
            label="Organization / business name"
            value={businessName}
            onChange={(e) => setBusinessName(e.target.value)}
            placeholder="e.g. Shakthi Enterprise"
          />

          <div className="field">
            <div className="row" style={{ justifyContent: 'space-between', alignItems: 'baseline' }}>
              <label htmlFor="biz-desc">How does your business & sales team work?</label>
              <span className={overLimit ? 'err' : 'muted'} style={{ fontSize: 12 }}>
                {words} / 700 words
              </span>
            </div>
            <textarea
              id="biz-desc"
              className="input"
              rows={7}
              value={paragraph}
              onChange={(e) => setParagraph(e.target.value)}
              placeholder="Example: We run a clinic with 5 sales reps handling Meta leads, walk-ins, and referrals. Leads go through Call Attempt 1, Call Attempt 2, Call Attempt 3, Connected, Consultation Booked, Won, or Lost. When connected, wait 2 days and send a WhatsApp follow-up..."
            />
          </div>

          {error && <Notice title="Could not continue">{error}</Notice>}

          <div className="row" style={{ gap: 10, alignItems: 'center' }}>
            <button
              type="button"
              className="btn primary"
              onClick={generateArchitecture}
              disabled={generating || overLimit}
            >
              {generating ? 'Designing your CRM, Blueprint & Workflows…' : plan ? 'Regenerate CRM Architecture' : 'Generate My CRM Architecture'}
            </button>
            <span className="muted" style={{ fontSize: 12 }}>
              Builds Pipeline, Modules, Blueprint & Workflows automatically before you start.
            </span>
          </div>
        </div>
      </Card>

      {plan && (
        <div className="stack" style={{ gap: 16 }}>
          <Card
            title={`2. Ready to Launch: ${plan.businessName}`}
            description={plan.summary}
            action={
              <span className="badge ok">
                {planSource === 'gemini' ? 'Generated by Gemini AI' : 'Smart Architect'}
              </span>
            }
          >
            <div className="stack" style={{ gap: 18 }}>
              <div>
                <h3>Lead Pipeline ({plan.pipelineStages.length} stages)</h3>
                <div className="chips" style={{ marginTop: 8 }}>
                  {plan.pipelineStages.map((st, idx) => (
                    <span key={st} className="chip">
                      {idx + 1}. {st}
                    </span>
                  ))}
                </div>
              </div>

              <div>
                <h3>Live Process Blueprint ({plan.blueprint.transitions.length} transitions · {(plan.blueprint.slas ?? []).length} SLAs)</h3>
                <ul style={{ margin: '8px 0 0', paddingLeft: 20 }}>
                  {plan.blueprint.transitions.map((t) => (
                    <li key={t.id} style={{ marginBottom: 4 }}>
                      <strong>{t.name}</strong> ({t.common ? 'Any stage' : t.from} → {t.to})
                      {t.during?.require_note ? ' · Requires note' : ''}
                      {t.during?.checklist?.length ? ` · ${t.during.checklist.length} checklist items` : ''}
                      {t.after?.create_task ? ` · Auto-task: "${t.after.create_task.title}"` : ''}
                    </li>
                  ))}
                </ul>
              </div>

              <div>
                <h3>Pre-Built Automated Workflows ({plan.automations.length} live rules)</h3>
                <div className="stack" style={{ gap: 10, marginTop: 8 }}>
                  {plan.automations.map((wf, idx) => (
                    <div key={idx} className="card" style={{ padding: 12 }}>
                      <strong>{wf.name}</strong>
                      <p className="muted" style={{ margin: '4px 0 6px', fontSize: 13 }}>{wf.description}</p>
                      <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13 }}>
                        {describeAutomation(wf.definition).map((line, li) => (
                          <li key={li}>{line}</li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              </div>

              {plan.customModules.length > 0 && (
                <div>
                  <h3>Custom Modules ({plan.customModules.length})</h3>
                  <ul style={{ margin: '8px 0 0', paddingLeft: 20 }}>
                    {plan.customModules.map((m) => (
                      <li key={m.key}>
                        <strong>{m.label}</strong>: {m.fields.map((f) => f.label).join(', ')}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {plan.recommendedDashboards.length > 0 && (
                <div>
                  <h3>Dashboards & Metrics</h3>
                  <ul style={{ margin: '8px 0 0', paddingLeft: 20 }}>
                    {plan.recommendedDashboards.map((d) => (
                      <li key={d.name}>
                        <strong>{d.name}</strong>: {d.metrics.join(' · ')}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </Card>

          {applyResult && (
            <Notice title="Architecture installed into your workspace">
              Created {applyResult.blueprintCreated ? '1 live Process Blueprint' : '0 blueprints'} and{' '}
              <strong>{applyResult.workflowsCreated} live Automated Workflow(s)</strong>.{' '}
              <Link href="/automations">View Automations</Link> ·{' '}
              <Link href="/builder/blueprints">Open Blueprints</Link>
              {applyResult.warnings.length > 0 ? ` (${applyResult.warnings.join('; ')})` : ''}
            </Notice>
          )}

          <div className="row" style={{ gap: 10, alignItems: 'center' }}>
            <button
              type="button"
              className="btn primary"
              onClick={handleLaunch}
              disabled={launching || (!previewOrgName && Boolean(blocked))}
            >
              {launching
                ? 'Building & activating Blueprint + Workflows…'
                : previewOrgName
                  ? `Install Blueprint & ${plan.automations.length} Workflows into ${previewOrgName}`
                  : `Build & Launch ${plan.businessName} CRM`}
            </button>
            <span className="muted" style={{ fontSize: 12 }}>
              Everything is created and enabled automatically — you can customize any stage, blueprint, or workflow later in Settings.
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
