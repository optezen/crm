'use client';

import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from 'react';
import Link from 'next/link';
import type { AiWorkspacePlan } from '../api/onboarding/ai-architect/route';
import { applyAiPlanToCurrentOrgAction, launchAiWorkspaceAction } from './launch-ai-action';
import { describeAutomation } from '../../lib/automation/validate';
import {
  CHECKLIST_ITEMS,
  extractLocally,
  highlightTranscript,
  type ChecklistKey,
  type LiveExtraction,
} from '../../lib/onboarding/live-extract';
import styles from './voice-onboarding.module.css';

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
  const [step, setStep] = useState<2 | 3>(2);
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

  // Refs for Web Speech API + Web Audio waveform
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
      setVoiceError('Live voice recognition is not supported in this browser. Switched to typing mode.');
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
      rec.lang = speechLang;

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
          setVoiceError('Microphone access was blocked. Allow microphone permission or click "Type instead".');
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
  }, [speechLang, startAudioMeter, stopListening]);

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
        return;
      }
      const nextPlan = data.plan as AiWorkspacePlan;
      setPlan(nextPlan);
      setPlanSource(data.source ?? null);
      setEnabledWorkflows((nextPlan.automations ?? []).map(() => true));
      setStep(3);
    } catch {
      setError('Could not reach the server. Please try again.');
    } finally {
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
        const res = await launchAiWorkspaceAction({ plan: filteredPlan, paragraph: fullText });
        if (res && !res.ok) setError(res.error);
      }
    });
  }

  const wordCount = fullText.trim() ? fullText.trim().split(/\s+/).length : 0;
  const activePrompt = extraction.missingPrompt;

  return (
    <div className={styles.shell}>
      {/* LEFT FOREST-GREEN SIDEBAR */}
      <aside className={styles.sidebar}>
        <div className={styles.brand}>
          <span className={styles.brandMark} aria-hidden="true">O</span>
          <span>Optezen</span>
        </div>

        <ol className={styles.steps}>
          <li className={`${styles.step} ${styles.stepDone}`}>
            <span className={styles.stepBadge} aria-hidden="true">✓</span>
            <div>
              <div className={styles.stepTitle}>Account created</div>
              <div className={styles.stepSub}>Signed in as {userLabel}</div>
            </div>
          </li>
          <li className={`${styles.step} ${step === 2 ? styles.stepActive : styles.stepDone}`}>
            <span className={styles.stepBadge} aria-hidden="true">{step === 3 ? '✓' : '2'}</span>
            <div>
              <div className={styles.stepTitle}>Bolo, apne business ke baare mein</div>
              <div className={styles.stepSub}>Just talk. No forms, no question list.</div>
            </div>
          </li>
          <li className={`${styles.step} ${step === 3 ? styles.stepActive : ''}`}>
            <span className={styles.stepBadge} aria-hidden="true">3</span>
            <div>
              <div className={styles.stepTitle}>AI builds, you check</div>
              <div className={styles.stepSub}>Change anything later, by voice</div>
            </div>
          </li>
        </ol>

        {/* Live AI Extraction Card */}
        <section className={styles.liveCard} aria-live="polite">
          <div className={styles.liveHead}>
            <span className={styles.liveTitle}>AI is building as you speak</span>
            <span className={styles.liveBadge}>
              <span className={styles.liveDot} />
              {extracting ? 'Updating' : 'Live'}
            </span>
          </div>

          <div className={styles.liveSection}>
            <div className={styles.liveLabel}>Stages</div>
            <div className={styles.pillWrap}>
              {extraction.stages.length > 0 ? (
                extraction.stages.map((st, idx) => (
                  <span key={st} style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    <span className={styles.stagePill}>{st}</span>
                    {idx < extraction.stages.length - 1 && <span className={styles.stageArrow}>→</span>}
                  </span>
                ))
              ) : (
                <span className={styles.waitingPill}>Listening for your steps…</span>
              )}
            </div>
          </div>

          <div className={styles.liveSection}>
            <div className={styles.liveLabel}>Leads come from</div>
            <div className={styles.pillWrap}>
              {extraction.leadSources.length > 0 ? (
                extraction.leadSources.map((src) => (
                  <span key={src} className={styles.darkPill}>{src}</span>
                ))
              ) : (
                <span className={styles.waitingPill}>Instagram, WhatsApp, walk-ins…</span>
              )}
            </div>
          </div>

          <div className={styles.liveSection}>
            <div className={styles.liveLabel}>Team &amp; assignment</div>
            <div className={styles.pillWrap}>
              {extraction.teamAssignment.length > 0 ? (
                extraction.teamAssignment.map((t) => (
                  <span key={t} className={styles.darkPill}>{t}</span>
                ))
              ) : (
                <span className={styles.waitingPill}>Who handles leads…</span>
              )}
            </div>
          </div>

          <div className={styles.liveSection}>
            <div className={styles.liveLabel}>Follow-ups</div>
            <div className={styles.pillWrap}>
              {extraction.followUps.length > 0 ? (
                extraction.followUps.map((f) => (
                  <span key={f} className={styles.darkPill}>⚡ {f}</span>
                ))
              ) : (
                <span className={styles.waitingPill}>Reminders &amp; WhatsApp rules…</span>
              )}
            </div>
          </div>

          <div className={styles.liveSection}>
            <div className={styles.liveLabel}>Billing &amp; stock</div>
            <div className={styles.pillWrap}>
              {extraction.billingPayment ? (
                <span className={styles.darkPill}>{extraction.billingPayment}</span>
              ) : (
                <span className={styles.waitingPill}>Listening for payment…</span>
              )}
              {extraction.inventoryItems.map((item) => (
                <span key={item} className={styles.accentPill}>+ {item}</span>
              ))}
            </div>
          </div>
        </section>

        <div className={styles.privacy}>
          <span aria-hidden="true">🛡️</span>
          <span>Nothing goes live until you say yes. Your recording is used only to set up your CRM.</span>
        </div>
      </aside>

      {/* RIGHT MAIN WORKSPACE */}
      <main className={styles.main}>
        <div className={styles.topBar}>
          {step === 3 ? (
            <button type="button" className={styles.backBtn} onClick={() => setStep(2)}>
              ← Back
            </button>
          ) : previewOrgName ? (
            <Link href="/work" className={styles.backBtn}>
              ← Back to {previewOrgName}
            </Link>
          ) : (
            <span className={styles.backBtn} style={{ cursor: 'default', opacity: 0.7 }}>
              Mandatory setup
            </span>
          )}

          <div className={styles.progressWrap}>
            <span>Step {step} of 3</span>
            <div className={styles.progressTrack} aria-hidden="true">
              <div className={styles.progressFill} style={{ width: step === 2 ? '66%' : '100%' }} />
            </div>
          </div>
        </div>

        {blocked && <div className={styles.errorBox}>{blocked}</div>}

        {step === 2 ? (
          <>
            <header className={styles.hero}>
              <h1>Just talk. AI sets up your whole CRM.</h1>
              <p>
                Explain your business the way you would to a new staff member, in Hindi, English or both.
                One or two minutes is enough. AI fills in the rest and only asks about what you missed.
              </p>
            </header>

            <section className={styles.studioCard}>
              {/* Left Voice Panel */}
              <div className={styles.voicePane}>
                <div className={`${styles.listenStatus} ${listening ? styles.listenStatusActive : ''}`}>
                  <span className={styles.recDot} />
                  {listening
                    ? `Listening · ${formatTimer(elapsed)}`
                    : elapsed > 0
                      ? `Paused · ${formatTimer(elapsed)}`
                      : 'Ready to listen'}
                </div>

                <div className={styles.micWrap}>
                  <div className={`${styles.micHalo} ${listening ? styles.micHaloActive : ''}`} />
                  <button
                    type="button"
                    className={styles.micBtn}
                    onClick={toggleMic}
                    aria-label={listening ? 'Pause listening' : 'Start speaking'}
                  >
                    <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <rect x="9" y="2" width="6" height="12" rx="3" />
                      <path d="M5 10a7 7 0 0 0 14 0" />
                      <line x1="12" y1="19" x2="12" y2="22" />
                    </svg>
                  </button>
                </div>

                <div className={styles.waveform} aria-hidden="true">
                  {bars.map((h, i) => (
                    <span key={i} className={styles.waveBar} style={{ height: `${h}px` }} />
                  ))}
                </div>

                <div className={styles.voiceControls}>
                  <button
                    type="button"
                    className={styles.ctrlBtn}
                    onClick={toggleMic}
                    title={listening ? 'Pause' : 'Resume'}
                    aria-label={listening ? 'Pause' : 'Resume'}
                  >
                    {listening ? '❚❚' : '▶'}
                  </button>
                  <button
                    type="button"
                    className={styles.ctrlBtn}
                    onClick={handleReset}
                    title="Clear and start over"
                    aria-label="Clear and start over"
                  >
                    ↺
                  </button>
                  <button
                    type="button"
                    className={styles.ctrlBtn}
                    onClick={() => {
                      if (inputMode === 'voice') {
                        stopListening();
                        setInputMode('type');
                      } else {
                        setInputMode('voice');
                      }
                    }}
                    title={inputMode === 'voice' ? 'Switch to typing' : 'Switch to voice'}
                    aria-label={inputMode === 'voice' ? 'Switch to typing' : 'Switch to voice'}
                  >
                    ⌨
                  </button>
                </div>

                <div className={styles.langToggle} role="group" aria-label="Speech language">
                  <button
                    type="button"
                    className={`${styles.langBtn} ${speechLang === 'en-IN' ? styles.langBtnActive : ''}`}
                    onClick={() => setSpeechLang('en-IN')}
                  >
                    EN / Hinglish
                  </button>
                  <button
                    type="button"
                    className={`${styles.langBtn} ${speechLang === 'hi-IN' ? styles.langBtnActive : ''}`}
                    onClick={() => setSpeechLang('hi-IN')}
                  >
                    हिंदी
                  </button>
                </div>

                <p className={styles.voiceHint}>
                  {listening
                    ? 'Tap the mic to pause. Speak naturally, AI will wait.'
                    : 'Tap the mic and explain your business in your own words.'}
                </p>
              </div>

              {/* Right Transcript & AI Follow-up Panel */}
              <div className={styles.transcriptPane}>
                <div className={styles.transcriptHead}>
                  <span className={styles.transcriptEyebrow}>What you said</span>
                  <span className={styles.highlightLegend}>
                    <span className={styles.legendSample}>Highlighted</span> = AI picked it up
                  </span>
                </div>

                <div className={styles.transcriptBody}>
                  {voiceError && <div className={styles.errorBox}>{voiceError}</div>}

                  {inputMode === 'type' ? (
                    <>
                      <textarea
                        className={styles.typeArea}
                        value={transcript}
                        onChange={(e) => setTranscript(e.target.value)}
                        placeholder="Explain your business in Hindi, English or both — where leads come from, who handles them, your steps, follow-ups, how you take payment, and what you sell…"
                        rows={6}
                      />
                      {transcript.trim() && extraction.highlights.length > 0 && (
                        <div className={styles.highlightPreview}>
                          {segments.map((seg, i) =>
                            seg.highlighted ? (
                              <mark key={i} className={styles.highlight}>{seg.text}</mark>
                            ) : (
                              <span key={i}>{seg.text}</span>
                            ),
                          )}
                        </div>
                      )}
                    </>
                  ) : fullText ? (
                    <div className={styles.transcriptText}>
                      “
                      {segments.map((seg, i) =>
                        seg.highlighted ? (
                          <mark key={i} className={styles.highlight}>{seg.text}</mark>
                        ) : (
                          <span key={i}>{seg.text}</span>
                        ),
                      )}
                      {interim && <span className={styles.interim}> {interim}</span>}
                      ”
                    </div>
                  ) : (
                    <div className={styles.emptyTranscript}>
                      Tap the green microphone on the left and start talking — or click <strong>Type instead</strong> below.
                      <br />
                      <br />
                      For example: tell us your business name, where enquiries come from (Instagram, WhatsApp, walk-ins), who handles them, your stages, follow-ups, and how you take payments.
                    </div>
                  )}
                </div>

                {/* Dark-Green AI Follow-up Banner */}
                <div className={styles.aiPrompt}>
                  <div className={styles.aiPromptLeft}>
                    <span className={styles.aiSpark} aria-hidden="true">✦</span>
                    <div>
                      <div className={styles.aiQuestion}>
                        {activePrompt
                          ? `“${activePrompt.question}”`
                          : wordCount >= 10
                            ? '“Everything looks covered! Click Done, build my CRM whenever you are ready.”'
                            : '“Start by telling me what your business does and how enquiries reach you.”'}
                      </div>
                      <div className={styles.aiSub}>
                        AI asks out loud, only for what is missing. Just answer.
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    className={styles.speakBtn}
                    onClick={() => setSpeakAloud((v) => !v)}
                    aria-pressed={speakAloud}
                  >
                    {speakAloud ? '🔊 Voice on' : '🔇 Voice off'}
                  </button>
                </div>
              </div>
            </section>

            {/* Checklist Strip */}
            <section className={styles.checklistWrap}>
              <div className={styles.checklistLabel}>
                AI is listening for these, you don&apos;t need to follow an order
              </div>
              <div className={styles.checklist}>
                {CHECKLIST_ITEMS.map((item) => {
                  const isCovered = extraction.covered[item.key];
                  const isMissingFocus = activePrompt?.key === item.key && !isCovered;
                  const cls = isCovered
                    ? styles.checkCovered
                    : isMissingFocus
                      ? styles.checkMissing
                      : item.optional
                        ? styles.checkOptional
                        : '';
                  return (
                    <button
                      key={item.key}
                      type="button"
                      className={`${styles.checkPill} ${cls}`}
                      onClick={() => setFocusTopic(item.key)}
                    >
                      <span aria-hidden="true">
                        {isCovered ? '●' : isMissingFocus ? '○' : '◌'}
                      </span>
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </section>

            {error && <div className={styles.errorBox} role="alert">{error}</div>}

            {/* Bottom Action Bar */}
            <footer className={styles.footerBar}>
              <div className={styles.feeBadge}>
                <span className={styles.rupeeIcon} aria-hidden="true">₹</span>
                <div>
                  <div className={styles.feeTitle}>Setup fee: ₹0. No consultant.</div>
                  <div className={styles.feeSub}>Other CRMs charge ₹50,000+ to set this up.</div>
                </div>
              </div>

              <div className={styles.footerActions}>
                <button
                  type="button"
                  className={styles.secondaryBtn}
                  onClick={() => {
                    if (inputMode === 'voice') {
                      stopListening();
                      setInputMode('type');
                    } else {
                      setInputMode('voice');
                    }
                  }}
                >
                  {inputMode === 'voice' ? '⌨ Type instead' : '🎙 Talk instead'}
                </button>
                <button
                  type="button"
                  className={styles.primaryBtn}
                  onClick={handleBuildCrm}
                  disabled={building || wordCount < 5}
                >
                  <span aria-hidden="true">✦</span>
                  {building ? 'Building your CRM…' : 'Done, build my CRM →'}
                </button>
              </div>
            </footer>
          </>
        ) : plan ? (
          /* STEP 3: AI BUILDS, YOU CHECK */
          <>
            <header className={styles.hero}>
              <h1>Your CRM is ready to check.</h1>
              <p>{plan.summary}</p>
            </header>

            <div className={styles.reviewGrid}>
              {/* Business Name */}
              <section className={styles.reviewCard}>
                <div className={styles.reviewCardTitle}>
                  <span>1. Company name</span>
                  <span style={{ fontSize: 12, fontWeight: 500, color: '#64756c' }}>
                    {planSource === 'gemini' ? 'Designed by AI' : 'Smart setup'}
                  </span>
                </div>
                <input
                  className={styles.nameInput}
                  value={plan.businessName}
                  onChange={(e) => setPlan({ ...plan, businessName: e.target.value })}
                  placeholder="Enter your business name"
                  aria-label="Business name"
                />
              </section>

              {/* Pipeline Stages */}
              <section className={styles.reviewCard}>
                <div className={styles.reviewCardTitle}>
                  <span>2. Lead &amp; customer stages ({plan.pipelineStages.length})</span>
                </div>
                <div className={styles.stageEditor}>
                  {plan.pipelineStages.map((st, idx) => (
                    <span key={st} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                      <span className={styles.stageTag}>
                        {idx + 1}. {st}
                        {plan.pipelineStages.length > 2 && (
                          <button
                            type="button"
                            className={styles.stageRemove}
                            onClick={() => removeStage(st)}
                            aria-label={`Remove ${st}`}
                          >
                            ×
                          </button>
                        )}
                      </span>
                      {idx < plan.pipelineStages.length - 1 && <span style={{ color: '#94a39b' }}>→</span>}
                    </span>
                  ))}
                </div>
                <div className={styles.stageAddRow}>
                  <input
                    className={styles.nameInput}
                    style={{ minHeight: 36, fontSize: 13.5 }}
                    value={newStage}
                    onChange={(e) => setNewStage(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        addStage();
                      }
                    }}
                    placeholder="Add another stage…"
                  />
                  <button type="button" className={styles.secondaryBtn} onClick={addStage}>
                    + Add
                  </button>
                </div>
              </section>

              {/* Operations Modules */}
              <section className={styles.reviewCard}>
                <div className={styles.reviewCardTitle}>
                  <span>3. Built-in operations modules</span>
                </div>
                <div className={styles.opsGrid}>
                  <button
                    type="button"
                    className={`${styles.opsToggle} ${plan.operations?.appointments?.enabled ? styles.opsToggleOn : ''}`}
                    onClick={() => toggleOperation('appointments')}
                  >
                    <span>{plan.operations?.appointments?.enabled ? '✅' : '⬜'}</span>
                    <div>
                      <div style={{ fontWeight: 700, fontSize: 13.5 }}>Appointments</div>
                      <div style={{ fontSize: 12, color: '#5d6d65' }}>Consultations, visits &amp; booking calendar</div>
                    </div>
                  </button>
                  <button
                    type="button"
                    className={`${styles.opsToggle} ${plan.operations?.billing?.enabled ? styles.opsToggleOn : ''}`}
                    onClick={() => toggleOperation('billing')}
                  >
                    <span>{plan.operations?.billing?.enabled ? '✅' : '⬜'}</span>
                    <div>
                      <div style={{ fontWeight: 700, fontSize: 13.5 }}>Billing &amp; Invoicing</div>
                      <div style={{ fontSize: 12, color: '#5d6d65' }}>INR invoices, advances, payments &amp; GST</div>
                    </div>
                  </button>
                  <button
                    type="button"
                    className={`${styles.opsToggle} ${plan.operations?.inventory?.enabled ? styles.opsToggleOn : ''}`}
                    onClick={() => toggleOperation('inventory')}
                  >
                    <span>{plan.operations?.inventory?.enabled ? '✅' : '⬜'}</span>
                    <div>
                      <div style={{ fontWeight: 700, fontSize: 13.5 }}>Stock &amp; Inventory</div>
                      <div style={{ fontSize: 12, color: '#5d6d65' }}>Products, counter items &amp; stock levels</div>
                    </div>
                  </button>
                </div>
              </section>

              {/* Custom Lists */}
              {plan.customModules.length > 0 && (
                <section className={styles.reviewCard}>
                  <div className={styles.reviewCardTitle}>
                    <span>4. Custom lists created for your business ({plan.customModules.length})</span>
                  </div>
                  <div style={{ display: 'grid', gap: 10 }}>
                    {plan.customModules.map((m) => (
                      <div key={m.key} className={styles.workflowItem}>
                        <div>
                          <div style={{ fontWeight: 700, fontSize: 14 }}>{m.label}</div>
                          <div style={{ fontSize: 12.5, color: '#5d6d65', marginTop: 2 }}>
                            Fields: {m.fields.map((f) => f.label).join(', ')}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {/* Automations */}
              {plan.automations.length > 0 && (
                <section className={styles.reviewCard}>
                  <div className={styles.reviewCardTitle}>
                    <span>5. Automated follow-ups &amp; rules ({plan.automations.length})</span>
                  </div>
                  <div style={{ display: 'grid', gap: 10 }}>
                    {plan.automations.map((wf, idx) => (
                      <label key={idx} className={styles.workflowItem} style={{ cursor: 'pointer' }}>
                        <input
                          type="checkbox"
                          checked={enabledWorkflows[idx] !== false}
                          onChange={(e) => {
                            const next = [...enabledWorkflows];
                            next[idx] = e.target.checked;
                            setEnabledWorkflows(next);
                          }}
                        />
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontWeight: 700, fontSize: 14 }}>{wf.name}</div>
                          <div style={{ fontSize: 12.5, color: '#5d6d65', marginTop: 2 }}>{wf.description}</div>
                          <div style={{ fontSize: 12, color: '#395246', marginTop: 4 }}>
                            {describeAutomation(wf.definition).join(' · ')}
                          </div>
                        </div>
                      </label>
                    ))}
                  </div>
                </section>
              )}
            </div>

            {error && <div className={styles.errorBox} role="alert">{error}</div>}
            {applyResult && (
              <div className={styles.noticeBox}>
                Added {applyResult.workflowsCreated} automation(s)
                {applyResult.blueprintCreated ? ' and 1 Process Blueprint' : ''} to {previewOrgName}.{' '}
                <Link href="/work">Go to your CRM →</Link>
              </div>
            )}

            <footer className={styles.footerBar}>
              <button type="button" className={styles.secondaryBtn} onClick={() => setStep(2)}>
                ← Back to edit what I said
              </button>
              <button
                type="button"
                className={styles.primaryBtn}
                onClick={handleLaunchCrm}
                disabled={launching || (!previewOrgName && Boolean(blocked))}
              >
                <span aria-hidden="true">✦</span>
                {launching
                  ? 'Setting up your entire CRM…'
                  : previewOrgName
                    ? `Apply to ${previewOrgName} →`
                    : 'Looks good, launch my CRM →'}
              </button>
            </footer>
          </>
        ) : null}
      </main>
    </div>
  );
}
