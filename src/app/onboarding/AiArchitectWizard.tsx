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

import { PRESET_PARAGRAPHS } from '../../../config/architect-examples';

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
              placeholder="Describe your business, how you receive enquiries, your sales stages and what your team needs to track."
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
