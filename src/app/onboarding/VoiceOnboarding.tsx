'use client';

import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from 'react';
import Link from 'next/link';
import type { AiWorkspacePlan } from '../api/onboarding/ai-architect/route';
import { fieldSetFor } from '../../lib/crm/lead-details';
import { applyAiPlanToCurrentOrgAction, launchAiWorkspaceAction } from './launch-ai-action';
import { describeAutomation } from '../../lib/automation/validate';
import {
  CHECKLIST_ITEMS,
  extractLocally,
  highlightTranscript,
  type ChecklistKey,
  type LiveExtraction,
} from '../../lib/onboarding/live-extract';
import { Icon } from '../../components/ui/Icon';
import { Notice } from '../../components/ui/Notice';

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: {
    length: number;
    [i: number]: {
      isFinal: boolean;
      [j: number]: { transcript: string };
    };
  };
}

interface SpeechRecognitionLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: ((ev: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

function getSpeechRecognitionCtor(): (new () => SpeechRecognitionLike) | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: new () => SpeechRecognitionLike;
    webkitSpeechRecognition?: new () => SpeechRecognitionLike;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

function formatTimer(secs: number): string {
  const m = Math.floor(secs / 60);
  const s = secs % 60;
  return `${m}:${s < 10 ? '0' : ''}${s}`;
}

const OPERATIONS = [
  { key: 'appointments', label: 'Appointments', note: 'Visits and a booking calendar' },
  { key: 'billing', label: 'Bills', note: 'Bills in rupees, advances, payments and GST' },
  { key: 'inventory', label: 'Stock', note: 'Products and how many are left' },
] as const;
const BAR_COUNT = 24;
const IDLE_BARS = [6, 10, 8, 14, 10, 18, 12, 16, 8, 14, 20, 12, 16, 10, 18, 12, 14, 8, 16, 10, 12, 8, 10, 6];

export function VoiceOnboarding({
  userLabel,
  blocked,
  previewOrgName,
}: {
  userLabel: string;
  blocked?: string;
  previewOrgName?: string;
}) {
  const [step, setStep] = useState<2 | 3 | 4>(2);
  const [buildPhase, setBuildPhase] = useState(0);
  const [inputMode, setInputMode] = useState<'voice' | 'type'>('voice');
  const [speechLang, setSpeechLang] = useState<'en-IN' | 'hi-IN'>('en-IN');

  // Voice & transcript state
  const [listening, setListening] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [transcript, setTranscript] = useState('');
  const [interim, setInterim] = useState('');
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [bars, setBars] = useState<number[]>(IDLE_BARS);
  const [focusTopic, setFocusTopic] = useState<ChecklistKey | undefined>(undefined);
  const [speakAloud, setSpeakAloud] = useState(false);

  // Live extraction state
  const [aiExtraction, setAiExtraction] = useState<LiveExtraction | null>(null);
  const [extracting, setExtracting] = useState(false);

  // Step 3 CRM Plan state
  const [plan, setPlan] = useState<AiWorkspacePlan | null>(null);
  const [planSource, setPlanSource] = useState<string | null>(null);
  const [building, setBuilding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [newStage, setNewStage] = useState('');
  const [enabledWorkflows, setEnabledWorkflows] = useState<boolean[]>([]);
  const [applyResult, setApplyResult] = useState<{
    blueprintCreated: boolean;
    workflowsCreated: number;
    warnings: string[];
  } | null>(null);
  const [launching, startLaunch] = useTransition();
  const [skipFields, setSkipFields] = useState(false);

  // Refs for Web Speech API + Web Audio waveform
  const langRef = useRef<'en-IN' | 'hi-IN'>('en-IN'); // the running recogniser restarts itself, so it must read the latest choice
  const recRef = useRef<SpeechRecognitionLike | null>(null);
  const wantListeningRef = useRef(false);
  const streamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const lastSpokenRef = useRef<string>('');

  const fullText = useMemo(
    () => [transcript.trim(), interim.trim()].filter(Boolean).join(' '),
    [transcript, interim],
  );

  // Instant local extraction combined with debounced Gemini extraction
  const localExtraction = useMemo(
    () => extractLocally(fullText, focusTopic),
    [fullText, focusTopic],
  );

  const extraction: LiveExtraction = useMemo(() => {
    if (!aiExtraction || !fullText.trim()) return localExtraction;
    // Merge so instant local typing/speech is never lost while Gemini catches up
    const mergedStages = aiExtraction.stages.length > 0 ? aiExtraction.stages : localExtraction.stages;
    const mergedSources = aiExtraction.leadSources.length > 0 ? aiExtraction.leadSources : localExtraction.leadSources;
    const mergedTeam = aiExtraction.teamAssignment.length > 0 ? aiExtraction.teamAssignment : localExtraction.teamAssignment;
    const mergedFollowUps = aiExtraction.followUps.length > 0 ? aiExtraction.followUps : localExtraction.followUps;
    const mergedBilling = aiExtraction.billingPayment ?? localExtraction.billingPayment;
    const mergedInv = aiExtraction.inventoryItems.length > 0 ? aiExtraction.inventoryItems : localExtraction.inventoryItems;
    const mergedOff = aiExtraction.offerings.length > 0 ? aiExtraction.offerings : localExtraction.offerings;
    const mergedReports = aiExtraction.reports.length > 0 ? aiExtraction.reports : localExtraction.reports;
    return {
      businessName: aiExtraction.businessName || localExtraction.businessName,
      stages: mergedStages,
      leadSources: mergedSources,
      teamAssignment: mergedTeam,
      followUps: mergedFollowUps,
      billingPayment: mergedBilling,
      inventoryItems: mergedInv,
      offerings: mergedOff,
      reports: mergedReports,
      highlights: [...new Set([...aiExtraction.highlights, ...localExtraction.highlights])],
      covered: {
        leadSources: mergedSources.length > 0,
        teamAssignment: mergedTeam.length > 0,
        stages: mergedStages.length >= 2,
        followUps: mergedFollowUps.length > 0,
        billingPayment: Boolean(mergedBilling),
        offeringsAndStock: mergedInv.length > 0 || mergedOff.length > 0,
        reports: mergedReports.length > 0,
      },
      missingPrompt: aiExtraction.missingPrompt ?? localExtraction.missingPrompt,
      operationsHints: {
        appointments: aiExtraction.operationsHints.appointments || localExtraction.operationsHints.appointments,
        billing: aiExtraction.operationsHints.billing || localExtraction.operationsHints.billing,
        inventory: aiExtraction.operationsHints.inventory || localExtraction.operationsHints.inventory,
      },
    };
  }, [aiExtraction, localExtraction, fullText]);

  const segments = useMemo(
    () => highlightTranscript(transcript, extraction.highlights),
    [transcript, extraction.highlights],
  );

  // Debounced live AI extraction call
  useEffect(() => {
    const trimmed = transcript.trim();
    if (trimmed.split(/\s+/).filter(Boolean).length < 5) {
      setAiExtraction(null);
      return;
    }
    const controller = new AbortController();
    const t = setTimeout(async () => {
      setExtracting(true);
      try {
        const res = await fetch('/api/onboarding/live-extract', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({ transcript: trimmed, focusTopic }),
        });
        if (res.ok) {
          const data = (await res.json()) as { extraction?: LiveExtraction };
          if (data.extraction) setAiExtraction(data.extraction);
        }
      } catch {
        // Keep local extraction silently
      } finally {
        setExtracting(false);
      }
    }, 1100);
    return () => {
      clearTimeout(t);
      controller.abort();
    };
  }, [transcript, focusTopic]);

  // Optional speech synthesis for AI's missing-info follow-up question
  useEffect(() => {
    const q = extraction.missingPrompt?.question;
    if (!speakAloud || !q || q === lastSpokenRef.current || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    lastSpokenRef.current = q;
    try {
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(q);
      u.lang = speechLang;
      u.rate = 1.02;
      window.speechSynthesis.speak(u);
    } catch {
      // ignore speech synthesis errors
    }
  }, [extraction.missingPrompt?.question, speakAloud, speechLang]);

  const stopAudioMeter = useCallback(() => {
    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    rafRef.current = null;
    if (timerRef.current) clearInterval(timerRef.current);
    timerRef.current = null;
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    setBars(IDLE_BARS);
  }, []);

  const stopListening = useCallback(() => {
    wantListeningRef.current = false;
    setListening(false);
    try {
      recRef.current?.stop();
    } catch {
      // already stopped
    }
    recRef.current = null;
    setInterim('');
    stopAudioMeter();
  }, [stopAudioMeter]);

  useEffect(() => () => stopListening(), [stopListening]);

  const startAudioMeter = useCallback(async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!wantListeningRef.current) { stream.getTracks().forEach((t) => t.stop()); return; } // paused while the permission question was open
      streamRef.current = stream;
      const ctx = new AudioContext();
      audioCtxRef.current = ctx;
      const src = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 64;
      src.connect(analyser);
      const data = new Uint8Array(analyser.frequencyBinCount);

      const tick = () => {
        if (!wantListeningRef.current) return;
        analyser.getByteFrequencyData(data);
        const next: number[] = [];
        for (let i = 0; i < BAR_COUNT; i++) {
          const val = data[i % data.length] ?? 0;
          next.push(Math.max(5, Math.min(28, Math.round((val / 255) * 28))));
        }
        setBars(next);
        rafRef.current = requestAnimationFrame(tick);
      };
      rafRef.current = requestAnimationFrame(tick);
    } catch {
      // Waveform falls back to gentle pulse if mic stream is shared/unavailable
    }
  }, []);

  const startListening = useCallback(() => {
    setVoiceError(null);
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setVoiceError('This browser cannot turn speech into text, so you can type instead.');
      setInputMode('type');
      return;
    }

    wantListeningRef.current = true;
    setListening(true);
    setInputMode('voice');
    void startAudioMeter();

    if (timerRef.current) clearInterval(timerRef.current);
    timerRef.current = setInterval(() => setElapsed((s) => s + 1), 1000);

    const spawn = () => {
      if (!wantListeningRef.current) return;
      const rec = new Ctor();
      rec.continuous = true;
      rec.interimResults = true;
      rec.lang = langRef.current;

      rec.onresult = (ev) => {
        let finalChunk = '';
        let interimChunk = '';
        for (let i = ev.resultIndex; i < ev.results.length; i++) {
          const r = ev.results[i];
          const text = r?.[0]?.transcript ?? '';
          if (r?.isFinal) finalChunk += text;
          else interimChunk += text;
        }
        if (finalChunk.trim()) {
          setTranscript((prev) => (prev ? `${prev.trim()} ${finalChunk.trim()}` : finalChunk.trim()));
        }
        setInterim(interimChunk.trim());
      };

      rec.onerror = (ev) => {
        if (ev.error === 'not-allowed' || ev.error === 'service-not-allowed') {
          setVoiceError('Microphone access was blocked. Allow it in your browser, or press Type instead.');
          stopListening();
        } else if (ev.error === 'network') {
          setVoiceError('Your browser could not reach its speech service. Check your internet, or press Type instead.');
          stopListening();
        } else if (ev.error === 'audio-capture') {
          setVoiceError('No microphone detected. You can type your business details instead.');
          stopListening();
        }
      };

      rec.onend = () => {
        if (wantListeningRef.current) {
          // Auto-restart continuous session so the user can pause and think naturally
          setTimeout(() => spawn(), 120);
        }
      };

      recRef.current = rec;
      try {
        rec.start();
      } catch {
        stopListening();
      }
    };

    spawn();
  }, [startAudioMeter, stopListening]);

  function changeLang(lang: 'en-IN' | 'hi-IN') {
    langRef.current = lang;
    setSpeechLang(lang);
    try { recRef.current?.stop(); } catch { /* not running */ } // while listening, it starts again by itself in the new language
  }

  function toggleMic() {
    if (listening) stopListening();
    else startListening();
  }

  function handleReset() {
    stopListening();
    setTranscript('');
    setInterim('');
    setElapsed(0);
    setAiExtraction(null);
    setFocusTopic(undefined);
    setVoiceError(null);
    setError(null);
  }

  async function handleBuildCrm() {
    stopListening();
    setError(null);
    const bodyText = fullText.trim();
    const words = bodyText.split(/\s+/).filter(Boolean).length;
    if (words < 5) {
      setError('Tell us a little more about your business first (at least 5 words).');
      return;
    }

    setBuilding(true);
    setBuildPhase(0);
    setStep(3);
    const phaseTimer = setInterval(() => {
      setBuildPhase((p) => (p < 4 ? p + 1 : p));
    }, 650);
    try {
      const res = await fetch('/api/onboarding/ai-architect', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          businessName: previewOrgName || extraction.businessName || '',
          paragraph: bodyText,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data?.plan) {
        setError(data?.error || 'Could not build your CRM plan. Please try again.');
        setStep(2);
        return;
      }
      const nextPlan = data.plan as AiWorkspacePlan;
      setPlan(nextPlan);
      setPlanSource(data.source ?? null);
      setEnabledWorkflows((nextPlan.automations ?? []).map(() => true));
      setBuildPhase(5);
      await new Promise((r) => setTimeout(r, 450));
      setStep(4);
    } catch {
      setError('Could not reach the server. Please try again.');
      setStep(2);
    } finally {
      clearInterval(phaseTimer);
      setBuilding(false);
    }
  }

  function toggleOperation(key: 'appointments' | 'billing' | 'inventory') {
    if (!plan) return;
    const cur = plan.operations ?? {};
    const isOn = Boolean(cur[key]?.enabled);
    const nextOps = { ...cur };
    if (isOn) {
      delete nextOps[key];
    } else if (key === 'appointments') {
      nextOps.appointments = { enabled: true, timezone: 'Asia/Kolkata', enforce_working_hours: false };
    } else if (key === 'billing') {
      nextOps.billing = {
        enabled: true,
        currency: 'INR',
        invoice_prefix: 'INV',
        default_due_days: 7,
        taxes: [{ key: 'gst', name: 'GST', rate: '18' }],
      };
    } else if (key === 'inventory') {
      nextOps.inventory = { enabled: true, allow_negative_stock: false };
    }
    setPlan({ ...plan, operations: nextOps });
  }

  function addStage() {
    if (!plan) return;
    const clean = newStage.trim();
    if (!clean || plan.pipelineStages.includes(clean) || plan.pipelineStages.length >= 12) return;
    setPlan({ ...plan, pipelineStages: [...plan.pipelineStages, clean] });
    setNewStage('');
  }

  function removeStage(stage: string) {
    if (!plan || plan.pipelineStages.length <= 2) return;
    setPlan({ ...plan, pipelineStages: plan.pipelineStages.filter((s) => s !== stage) });
  }

  /** Ready-made lead fields that fit this business. Only for a new one: an existing business adds them in Settings. */
  const fieldSet = plan && !previewOrgName ? fieldSetFor(`${plan.businessName} ${fullText}`) : undefined;

  function handleLaunchCrm() {
    if (!plan) return;
    setError(null);
    setApplyResult(null);
    const filteredPlan: AiWorkspacePlan = {
      ...plan,
      businessName: plan.businessName.trim() || 'My Business',
      automations: (plan.automations ?? []).filter((_, idx) => enabledWorkflows[idx] !== false),
    };
    startLaunch(async () => {
      if (previewOrgName) {
        const res = await applyAiPlanToCurrentOrgAction({ plan: filteredPlan });
        if (!res.ok) setError(res.error);
        else setApplyResult(res);
      } else {
        const res = await launchAiWorkspaceAction({ plan: filteredPlan, paragraph: fullText, leadFieldSet: fieldSet && !skipFields ? fieldSet.key : undefined });
        if (res && !res.ok) setError(res.error);
      }
    });
  }

  const wordCount = fullText.trim() ? fullText.trim().split(/\s+/).length : 0;
  const activePrompt = extraction.missingPrompt;
  const spoken = segments.map((seg, i) => (seg.highlighted ? <mark key={i}>{seg.text}</mark> : <span key={i}>{seg.text}</span>));
  const switchMode = () => {
    if (inputMode === 'voice') stopListening();
    setInputMode(inputMode === 'voice' ? 'type' : 'voice');
  };
  const pills = (items: string[], waiting: string) =>
    items.length > 0 ? items.map((t) => <li key={t}>{t}</li>) : <li className="wait">{waiting}</li>;
  const steps = [
    { title: 'Sign up', sub: `Signed in as ${userLabel}` },
    { title: 'Just talk, AI listens', sub: 'Bolo, apne business ke baare mein' },
    { title: 'AI builds your CRM', sub: 'Stages, lists, rules & automations' },
    { title: 'Review & go live', sub: 'Change anything later, by voice' },
  ];
  const BUILD_ITEMS = [
    'Designing your lead pipeline stages & Blueprint rules',
    'Creating custom lists & fields for your business',
    'Wiring automated WhatsApp & call follow-up rules',
    'Configuring Appointments, Bills & Stock modules',
    'Building your starter KPI & funnel dashboard',
  ];

  return (
    <div className="vo">
      <aside className="vo-side">
        <div className="auth-brand"><span className="mark" aria-hidden="true"><Icon name="sparkle" size={17} /></span>Optezen</div>

        <ol className="vo-steps">
          {steps.map((s, i) => (
            <li key={s.title} className={i + 1 < step ? 'past' : i + 1 === step ? 'now' : undefined} aria-current={i + 1 === step ? 'step' : undefined}>
              <span className="vo-num">{i + 1 < step ? <Icon name="tick" size={14} /> : i + 1}</span>
              <span><strong>{s.title}</strong><small>{s.sub}</small></span>
            </li>
          ))}
        </ol>

        <section className="vo-live" aria-label="What AI has understood">
          <header><strong>AI is building as you speak</strong><small>{extracting ? 'Updating' : 'Live'}</small></header>
          <h2>Stages</h2>
          <ol className="vo-pills steps">{pills(extraction.stages, 'Waiting for your steps')}</ol>
          <h2>Leads come from</h2>
          <ul className="vo-pills">{pills(extraction.leadSources, 'Instagram, WhatsApp, walk-ins')}</ul>
          <h2>Team</h2>
          <ul className="vo-pills">{pills(extraction.teamAssignment, 'Who handles leads')}</ul>
          <h2>Follow-ups</h2>
          <ul className="vo-pills">{pills(extraction.followUps, 'Reminders and WhatsApp')}</ul>
          <h2>Bills and stock</h2>
          <ul className="vo-pills">{pills([...(extraction.billingPayment ? [extraction.billingPayment] : []), ...extraction.inventoryItems], 'How you take payment')}</ul>
        </section>

        <p className="vo-safe"><Icon name="shield" size={17} /><span>Nothing goes live until you say yes. Your browser turns your voice into text, and Chrome uses Google for this. Optezen does not keep the recording.</span></p>
      </aside>

      <main className="vo-main">
        <div className="row between vo-top">
          {step === 4 ? (
            <button type="button" className="btn quiet sm" onClick={() => setStep(2)}><Icon name="back" size={16} />Back</button>
          ) : previewOrgName ? (
            <Link href="/work" className="btn quiet sm"><Icon name="back" size={16} />Back to {previewOrgName}</Link>
          ) : (
            <span />
          )}
          <span className="vo-prog">Step {step} of 4<span aria-hidden="true"><i style={{ width: step === 2 ? '50%' : step === 3 ? '75%' : '100%' }} /></span></span>
        </div>

        {blocked && <p className="vo-err" role="status">{blocked}</p>}

        {step === 3 ? (
          <section className="card stack" aria-live="polite">
            <header className="vo-head">
              <h1>AI is building your CRM…</h1>
              <p className="muted">Turning what you said into live stages, custom lists, follow-up rules, and dashboards.</p>
            </header>
            <ul className="plain stack" style={{ gap: 12 }}>
              {BUILD_ITEMS.map((label, idx) => {
                const done = buildPhase > idx;
                const active = buildPhase === idx;
                return (
                  <li key={label} className={`vo-build${done ? ' done' : active ? ' now' : ''}`}>
                    <Icon name={done ? 'tick' : active ? 'sparkle' : 'clock'} size={17} />
                    <span>{label}</span>
                  </li>
                );
              })}
            </ul>
          </section>
        ) : step === 2 ? (
          <>
            <header className="vo-hero">
              <h1>Just talk. AI sets up your whole CRM.</h1>
              <p>Explain your business the way you would to a new staff member, in Hindi, English or both. One or two minutes is enough. AI fills in the rest and only asks about what you missed.</p>
            </header>

            <section className="vo-card" aria-label="Tell us about your business">
              <div className="vo-voice">
                <span className={`vo-status${listening ? ' on' : ''}`}><i />{listening ? `Listening, ${formatTimer(elapsed)}` : elapsed > 0 ? `Paused, ${formatTimer(elapsed)}` : 'Ready to listen'}</span>
                <button type="button" className={`vo-mic${listening ? ' on' : ''}`} onClick={toggleMic} aria-label={listening ? 'Pause listening' : 'Start speaking'}><Icon name="mic" size={36} /></button>
                <div className="vo-wave" aria-hidden="true">{bars.map((h, i) => <i key={i} style={{ height: h }} />)}</div>
                <div className="row vo-ctl">
                  <button type="button" className="btn icon-only" onClick={toggleMic} title={listening ? 'Pause' : 'Talk'} aria-label={listening ? 'Pause' : 'Talk'}><Icon name={listening ? 'pause' : 'play'} size={17} /></button>
                  <button type="button" className="btn icon-only" onClick={handleReset} title="Clear and start again" aria-label="Clear and start again"><Icon name="undo" size={17} /></button>
                  <button type="button" className="btn icon-only" onClick={switchMode} title={inputMode === 'voice' ? 'Switch to typing' : 'Switch to talking'} aria-label={inputMode === 'voice' ? 'Switch to typing' : 'Switch to talking'}><Icon name={inputMode === 'voice' ? 'keyboard' : 'mic'} size={17} /></button>
                </div>
                <div className="vo-lang" role="group" aria-label="Language you speak">
                  <button type="button" aria-pressed={speechLang === 'en-IN'} onClick={() => changeLang('en-IN')}>English, Hinglish</button>
                  <button type="button" aria-pressed={speechLang === 'hi-IN'} onClick={() => changeLang('hi-IN')} lang="hi">हिंदी</button>
                </div>
                <p className="muted small">{listening ? 'Tap the mic to pause. Speak naturally, AI will wait.' : 'Tap the mic and explain your business in your own words.'}</p>
              </div>

              <div className="vo-text">
                <div className="row between"><h2>What you said</h2><small className="muted">Highlighted means AI picked it up</small></div>
                {voiceError && <p className="vo-err" role="alert">{voiceError}</p>}
                <div className="vo-said">
                  {inputMode === 'type' ? (
                    <>
                      <textarea className="input" value={transcript} onChange={(e) => setTranscript(e.target.value)} aria-label="Describe your business" rows={6}
                        placeholder="Where leads come from, who handles them, your steps, follow-ups, how you take payment and what you sell. Hindi, English or both." />
                      {transcript.trim() && extraction.highlights.length > 0 && <p className="vo-again">{spoken}</p>}
                    </>
                  ) : fullText ? (
                    <p>{spoken}{interim && <span className="muted"> {interim}</span>}</p>
                  ) : (
                    <p className="muted">Tap the microphone and start talking, or press Type instead. For example, say your business name, where enquiries come from, who handles them, your steps and how you take payment.</p>
                  )}
                </div>
                <div className="vo-ask">
                  <span className="mark" aria-hidden="true"><Icon name="sparkle" size={16} /></span>
                  <div><strong role="status">{activePrompt ? activePrompt.question : wordCount >= 10 ? 'That covers everything. Press Done when you are ready.' : 'Start with what your business does and how enquiries reach you.'}</strong>
                    <small>{speakAloud ? 'AI asks out loud, only for what is missing. Just answer.' : 'AI asks only for what is missing. Just answer.'}</small></div>
                  <button type="button" onClick={() => setSpeakAloud((v) => !v)} aria-pressed={speakAloud}><Icon name={speakAloud ? 'volume' : 'mute'} size={16} />Read aloud</button>
                </div>
              </div>
            </section>

            <section className="vo-checks" aria-label="What AI listens for">
              <h2>AI is listening for these, in any order</h2>
              <div className="row">
                {CHECKLIST_ITEMS.map((item) => {
                  const heard = extraction.covered[item.key], asking = activePrompt?.key === item.key && !heard;
                  return <button key={item.key} type="button" className={heard ? 'done' : asking ? 'asking' : item.optional ? 'extra' : undefined} onClick={() => setFocusTopic(item.key)}>
                    <span className="tickbox">{heard && <Icon name="tick" size={13} />}</span>{item.label}{heard ? <span className="sr-only"> (heard)</span> : asking && <span className="sr-only"> (still needed)</span>}</button>;
                })}
              </div>
            </section>

            {error && <p className="vo-err" role="alert">{error}</p>}

            <footer className="vo-foot">
              <div className="vo-fee"><span aria-hidden="true">₹</span><div><strong>Setup fee: ₹0. No consultant.</strong><small>Other CRMs charge <s>₹50,000+</s> to set this up.</small></div></div>
              <button type="button" className="btn quiet" onClick={switchMode}><Icon name={inputMode === 'voice' ? 'keyboard' : 'mic'} />{inputMode === 'voice' ? 'Type instead' : 'Talk instead'}</button>
              <button type="button" className="btn primary big" onClick={handleBuildCrm} disabled={building || wordCount < 5}><Icon name="sparkle" />{building ? 'Building your CRM' : 'Done, build my CRM'}<Icon name="forward" /></button>
            </footer>
          </>
        ) : plan ? (
          <>
            <header className="vo-hero"><h1>Your CRM is ready to check.</h1><p>{plan.summary}</p></header>

            <section className="card"><div className="row between"><h2>Business name</h2><small className="muted">{planSource === 'gemini' ? 'Suggested by AI' : 'Suggested from your words'}</small></div>
              <input className="input vo-name" value={plan.businessName} onChange={(e) => setPlan({ ...plan, businessName: e.target.value })} aria-label="Business name" /></section>

            <section className="card"><h2>Stages ({plan.pipelineStages.length})</h2>
              <ol className="vo-stages">{plan.pipelineStages.map((st) => (
                <li key={st}>{st}{plan.pipelineStages.length > 2 && <button type="button" onClick={() => removeStage(st)} aria-label={`Remove ${st}`}><Icon name="close" size={14} /></button>}</li>
              ))}</ol>
              <div className="row vo-add"><input className="input" value={newStage} onChange={(e) => setNewStage(e.target.value)} aria-label="New stage" placeholder="Add another stage" maxLength={40}
                onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addStage(); } }} /><button type="button" className="btn" onClick={addStage}><Icon name="plus" size={16} />Add</button></div></section>

            <section className="card"><h2>What you want to use</h2>
              <div className="vo-ops">{OPERATIONS.map((o) => { const on = Boolean(plan.operations?.[o.key]?.enabled); return (
                <button key={o.key} type="button" aria-pressed={on} className={on ? 'done' : undefined} onClick={() => toggleOperation(o.key)}><span className="tickbox">{on && <Icon name="tick" size={13} />}</span><span><strong>{o.label}</strong><small>{o.note}</small></span></button>); })}</div></section>

            {plan.customModules.length > 0 && <section className="card"><h2>Your own lists ({plan.customModules.length})</h2>
              <ul className="vo-list">{plan.customModules.map((m) => <li key={m.key}><span><strong>{m.label}</strong><small>{m.fields.map((f) => f.label).join(', ')}</small></span></li>)}</ul></section>}

            {fieldSet && <section className="card"><h2>Your lead form</h2>
              <ul className="vo-list"><li><label><input type="checkbox" checked={!skipFields} onChange={(e) => setSkipFields(!e.target.checked)} />
                <span><strong>{fieldSet.title}</strong><small>{fieldSet.fields.length} extra fields: {fieldSet.summary}. You can change them later.</small></span></label></li></ul></section>}

            {plan.automations.length > 0 && <section className="card"><h2>Automatic follow-ups ({plan.automations.length})</h2>
              <ul className="vo-list">{plan.automations.map((wf, idx) => <li key={idx}><label>
                <input type="checkbox" checked={enabledWorkflows[idx] !== false} onChange={(e) => { const next = [...enabledWorkflows]; next[idx] = e.target.checked; setEnabledWorkflows(next); }} />
                <span><strong>{wf.name}</strong><small>{wf.description}</small></span></label><details><summary>See the steps</summary><ul>{describeAutomation(wf.definition).map((line, n) => <li key={n}>{line}</li>)}</ul></details></li>)}</ul></section>}

            {error && <p className="vo-err" role="alert">{error}</p>}
            {applyResult && <Notice title={`Added to ${previewOrgName}`}>{applyResult.workflowsCreated} {applyResult.workflowsCreated === 1 ? 'automation' : 'automations'}{applyResult.blueprintCreated ? ' and 1 blueprint' : ''}. <Link href="/work">Go to your CRM</Link></Notice>}

            <footer className="vo-foot">
              <button type="button" className="btn quiet" onClick={() => setStep(2)}><Icon name="back" size={16} />Change what I said</button>
              <button type="button" className="btn primary big" onClick={handleLaunchCrm} disabled={launching || (!previewOrgName && Boolean(blocked))}><Icon name="sparkle" />{launching ? 'Setting up your CRM' : previewOrgName ? `Apply to ${previewOrgName}` : 'Looks good, launch my CRM'}<Icon name="forward" /></button>
            </footer>
          </>
        ) : null}
      </main>
    </div>
  );
}
