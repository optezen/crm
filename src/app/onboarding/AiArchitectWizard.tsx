'use client';

import { useState, useTransition } from 'react';
import type { AiWorkspacePlan } from '../api/onboarding/ai-architect/route';
import { launchAiWorkspaceAction } from './launch-ai-action';

const EXAMPLES = [
  {
    label: '🏥 Health Clinic',
    name: 'VitalCare Health Clinic',
    text: 'We run a multi-specialty health and dental clinic with 12 doctors and a 4-person front desk team. Patients inquire via website forms, WhatsApp, and Instagram ads. Our front desk qualifies each inquiry, books a consultation, collects medical history and treatment interest, then hands off to the doctor for a treatment plan. We need strict follow-ups if a patient misses a consultation, manager approval on high-value treatment packages, and a 24-hour SLA on new inquiries so no patient waits.',
  },
  {
    label: '💆 Luxury Salon & Spa',
    name: 'Aura Salon & Spa',
    text: 'We operate a luxury salon and wellness spa offering haircuts, facials, bridal packages, and monthly spa memberships. Leads come from Instagram, walk-ins, and website booking forms. Receptionists assign leads to stylists, confirm appointments via WhatsApp, track package values, and follow up 3 days after visits to convert guests into monthly members.',
  },
  {
    label: '🚀 B2B Sales Agency',
    name: 'Apex Growth Partners',
    text: 'We are a B2B digital marketing agency with 8 sales reps and 2 sales managers. Inbound leads arrive from our website and LinkedIn ads. Reps must qualify budget and decision maker before booking a demo, send a tailored proposal, get manager approval for discounts over 15%, and convert won leads into client projects with automated follow-up tasks.',
  },
  {
    label: '🏢 Real Estate',
    name: 'Skyline Properties',
    text: 'We are a residential real estate brokerage selling luxury apartments and villas. Buyers inquire from Meta Lead Ads and property portals. Agents qualify budget and preferred location, schedule site visits, log visit feedback, negotiate offers, and close deals. We need automated 24h escalation if a new buyer lead is not contacted.',
  },
];

export function AiArchitectWizard({ canSave }: { canSave: boolean }) {
  const [businessName, setBusinessName] = useState('');
  const [paragraph, setParagraph] = useState('');
  const [plan, setPlan] = useState<AiWorkspacePlan | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isLaunching, startLaunch] = useTransition();

  const wordCount = paragraph.trim() ? paragraph.trim().split(/\s+/).length : 0;
  const overLimit = wordCount > 700;

  async function handleGenerate() {
    setError(null);
    if (businessName.trim().length < 2) { setError('Please enter your organization name.'); return; }
    if (wordCount < 10) { setError('Write at least a short paragraph describing your business.'); return; }
    if (overLimit) { setError('Please keep your description within 700 words.'); return; }
    setLoading(true);
    try {
      const res = await fetch('/api/onboarding/ai-architect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ businessName: businessName.trim(), paragraph: paragraph.trim() }),
      });
      const json = await res.json();
      if (!res.ok || !json.plan) setError(json.error || 'Could not design workspace.');
      else setPlan(json.plan);
    } catch {
      setError('Failed to reach Optezen AI Architect.');
    } finally {
      setLoading(false);
    }
  }

  function handleLaunch() {
    if (!plan) return;
    setError(null);
    startLaunch(async () => {
      const res = await launchAiWorkspaceAction({ plan, paragraph });
      if (res && !res.ok) setError(res.error);
    });
  }

  return (
    <div style={{ minHeight: '100vh', background: 'linear-gradient(135deg, #0f172a 0%, #1e293b 45%, #0f172a 100%)', padding: '40px 20px', color: '#f8fafc' }}>
      <div style={{ maxWidth: 980, margin: '0 auto' }} className="stack">
        {/* Hero Header */}
        <div style={{ textAlign: 'center', marginBottom: 8 }}>
          <span style={{ display: 'inline-block', padding: '6px 14px', borderRadius: 999, background: 'rgba(59,130,246,0.18)', border: '1px solid rgba(96,165,250,0.35)', color: '#93c5fd', fontSize: 12, fontWeight: 700, letterSpacing: '0.06em', textTransform: 'uppercase' }}>
            ✨ Optezen AI Workspace Architect
          </span>
          <h1 style={{ fontSize: 38, fontWeight: 800, margin: '14px 0 10px', letterSpacing: '-0.03em', color: '#ffffff' }}>
            Describe your business. Get your entire CRM in 10 seconds.
          </h1>
          <p style={{ color: '#94a3b8', fontSize: 16, maxWidth: 680, margin: '0 auto' }}>
            Tell Optezen what your business does, how your team works, and what you expect — AI automatically builds your Lead Pipeline, Custom Modules, Process Blueprint, Automations, and Dashboards.
          </p>
        </div>

        {/* Input Card */}
        <div style={{ background: 'rgba(255,255,255,0.05)', backdropFilter: 'blur(12px)', border: '1px solid rgba(255,255,255,0.12)', borderRadius: 18, padding: 28 }} className="stack">
          <div className="row" style={{ gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <span style={{ fontSize: 12, color: '#94a3b8', fontWeight: 600 }}>TRY AN EXAMPLE:</span>
            {EXAMPLES.map((ex) => (
              <button
                key={ex.label}
                type="button"
                onClick={() => { setBusinessName(ex.name); setParagraph(ex.text); setPlan(null); }}
                style={{ padding: '6px 12px', borderRadius: 999, background: 'rgba(255,255,255,0.08)', border: '1px solid rgba(255,255,255,0.16)', color: '#e2e8f0', fontSize: 12, fontWeight: 600, cursor: 'pointer' }}
              >
                {ex.label}
              </button>
            ))}
          </div>

          <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <span style={{ fontSize: 13, fontWeight: 600, color: '#cbd5e1' }}>Organization Name</span>
            <input
              value={businessName}
              onChange={(e) => setBusinessName(e.target.value)}
              placeholder="e.g. VitalCare Health Clinic"
              style={{ padding: '12px 14px', borderRadius: 10, border: '1px solid rgba(255,255,255,0.18)', background: 'rgba(15,23,42,0.7)', color: '#fff', fontSize: 15 }}
            />
          </label>

          <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: 13, fontWeight: 600, color: '#cbd5e1' }}>Tell Optezen about your business, sales team & CRM workflow (up to 700 words)</span>
              <span style={{ fontSize: 12, fontWeight: 700, color: overLimit ? '#f87171' : '#60a5fa' }}>{wordCount} / 700 words</span>
            </div>
            <textarea
              rows={6}
              value={paragraph}
              onChange={(e) => setParagraph(e.target.value)}
              placeholder="Explain what your business does, where leads come from, how your team qualifies and closes them, what custom records you track (e.g. patients, treatments, bookings), and what automations or approvals you need..."
              style={{ padding: '14px', borderRadius: 12, border: '1px solid rgba(255,255,255,0.18)', background: 'rgba(15,23,42,0.7)', color: '#fff', fontSize: 14, lineHeight: 1.6, resize: 'vertical' }}
            />
          </label>

          {error && (
            <div style={{ padding: '10px 14px', borderRadius: 10, background: 'rgba(239,68,68,0.15)', border: '1px solid rgba(248,113,113,0.4)', color: '#fecaca', fontSize: 13 }}>
              {error}
            </div>
          )}

          <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
            <span style={{ fontSize: 12, color: '#94a3b8' }}>Everything AI designs is previewed below before anything is created.</span>
            <button
              type="button"
              disabled={loading || overLimit}
              onClick={handleGenerate}
              style={{
                padding: '12px 24px',
                borderRadius: 12,
                border: 'none',
                background: 'linear-gradient(90deg, #2563eb, #7c3aed)',
                color: '#fff',
                fontWeight: 700,
                fontSize: 15,
                cursor: loading ? 'wait' : 'pointer',
                boxShadow: '0 8px 24px rgba(37,99,235,0.35)',
              }}
            >
              {loading ? '✨ Designing your entire CRM…' : '✨ Design My Optezen CRM'}
            </button>
          </div>
        </div>

        {/* AI Generated Architecture Preview */}
        {plan && (
          <div style={{ background: '#ffffff', color: '#0f172a', borderRadius: 18, padding: 28, boxShadow: '0 20px 50px rgba(0,0,0,0.35)' }} className="stack">
            <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
              <div>
                <span className="badge" style={{ background: '#dbeafe', color: '#1d4ed8' }}>AI-Architected CRM Plan</span>
                <h2 style={{ margin: '6px 0 4px', fontSize: 24 }}>{plan.businessName}</h2>
                <p className="muted" style={{ margin: 0 }}>{plan.summary}</p>
              </div>
              {canSave ? (
                <button
                  type="button"
                  disabled={isLaunching}
                  onClick={handleLaunch}
                  style={{
                    padding: '14px 26px',
                    borderRadius: 12,
                    border: 'none',
                    background: 'linear-gradient(90deg, #16a34a, #059669)',
                    color: '#fff',
                    fontWeight: 700,
                    fontSize: 15,
                    cursor: isLaunching ? 'wait' : 'pointer',
                    boxShadow: '0 8px 20px rgba(22,163,74,0.3)',
                  }}
                >
                  {isLaunching ? 'Launching Workspace…' : '🚀 Launch My Optezen CRM'}
                </button>
              ) : (
                <a href="/login?next=/onboarding" className="btn primary">Sign in to Launch CRM</a>
              )}
            </div>

            {/* Pipeline Stages */}
            <div style={{ background: '#f8fafc', borderRadius: 12, padding: 16, border: '1px solid #e2e8f0' }}>
              <div style={{ fontSize: 11, fontWeight: 700, color: '#64748b', textTransform: 'uppercase', marginBottom: 10 }}>1. Tailored Lead Pipeline & Live Process Blueprint</div>
              <div className="row" style={{ gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                {plan.pipelineStages.map((st, i) => (
                  <span key={st} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                    <span style={{ padding: '6px 12px', borderRadius: 999, background: '#fff', border: '1.5px solid #cbd5e1', fontWeight: 600, fontSize: 13 }}>{st}</span>
                    {i < plan.pipelineStages.length - 1 && <span style={{ color: '#94a3b8' }}>→</span>}
                  </span>
                ))}
              </div>
              <div className="muted" style={{ fontSize: 12, marginTop: 8 }}>
                Includes {plan.blueprint.transitions.length} guided transitions & {plan.blueprint.slas?.length ?? 0} SLA escalation(s) — auto-published on launch.
              </div>
            </div>

            {/* 2-Column Grid: Custom Modules + Automations/Dashboards */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 16 }}>
              <div style={{ background: '#f8fafc', borderRadius: 12, padding: 16, border: '1px solid #e2e8f0' }} className="stack">
                <div style={{ fontSize: 11, fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>2. Custom Modules & Fields</div>
                {plan.customModules.map((m) => (
                  <div key={m.key} style={{ background: '#fff', borderRadius: 8, padding: 10, border: '1px solid #e2e8f0' }}>
                    <strong>{m.label}</strong>
                    <div className="muted" style={{ fontSize: 12, marginTop: 4 }}>
                      {m.fields.map((f) => f.label).join(' · ')}
                    </div>
                  </div>
                ))}
              </div>

              <div style={{ background: '#f8fafc', borderRadius: 12, padding: 16, border: '1px solid #e2e8f0' }} className="stack">
                <div style={{ fontSize: 11, fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>3. Recommended Automations & Dashboards</div>
                {plan.recommendedAutomations.map((a, i) => (
                  <div key={i} style={{ background: '#fff', borderRadius: 8, padding: 10, border: '1px solid #e2e8f0' }}>
                    <strong style={{ fontSize: 13 }}>⚡ {a.name}</strong>
                    <div className="muted" style={{ fontSize: 12 }}>{a.description}</div>
                  </div>
                ))}
                {plan.recommendedDashboards.map((d, i) => (
                  <div key={i} style={{ background: '#fff', borderRadius: 8, padding: 10, border: '1px solid #e2e8f0' }}>
                    <strong style={{ fontSize: 13 }}>📊 {d.name}</strong>
                    <div className="muted" style={{ fontSize: 12 }}>{d.metrics.join(' · ')}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
