'use client';

import { useActionState, useEffect, useRef, useState } from 'react';
import { startDashboard } from './start';
import styles from './prompt.module.css';
import { presets } from '../../lib/workspace/presets';
import type { Preset } from '../../lib/workspace/types';

const LIMIT = 1000;

const starterFor = (p: Preset) =>
  `We are a ${p.name.toLowerCase()} business: ${p.summary.toLowerCase()}. A customer usually goes ${p.pipeline.join(' → ')}. We want to keep track of ${p.records.map(r => r.label.toLowerCase()).join(', ')}, and get reminders so no enquiry is missed.`;

/** Starting points come only from config/presets.json; "Something else" is always offered. */
const INDUSTRIES = [
  ...presets.map(p => ({ key: p.key, label: p.name, sub: p.summary, starter: starterFor(p) })),
  { key: 'other', label: 'Something else', sub: 'Tell us in your words', starter: '' },
];

const EXAMPLES = [
  'We sell car spare parts. We need quotes, GST bills and stock that updates when we sell.',
  'Hamari kapdon ki dukaan hai. Customer WhatsApp pe rate poochte hain, phir bill banta hai.',
  'We are a dental practice with 2 doctors. Leads come from Facebook ads and we sell treatment plans.',
];

const MAKES = ['Lead stages for how you sell', 'Fields that fit your customers', 'Reminders and follow-ups', 'Bills, quotes and stock', 'A home screen for today'];

const STEPS = ['Reading your business', 'Making your stages', 'Picking fields', 'Writing reminders', 'Setting up bills and stock', 'Making your home screen'];

type Recognition = { lang: string; interimResults: boolean; continuous: boolean; start(): void; stop(): void; onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null; onend: (() => void) | null; onerror: (() => void) | null };

function speechCtor(): (new () => Recognition) | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

const Icon = ({ d, size = 18 }: { d: string; size?: number }) => <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>;
const SPARK = 'M12 3l1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8zM19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z';
const MIC = 'M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM19 11a7 7 0 0 1-14 0M12 18v3';
const CHECK = 'M5 12.5l4.5 4.5L19 7.5';

export function BusinessPrompt({ blocked }: { blocked?: string }) {
  const [text, setText] = useState('');
  const [industry, setIndustry] = useState<string | null>(null);
  const [error, action, pending] = useActionState(startDashboard, '');
  const [canTalk, setCanTalk] = useState(false);
  const [listening, setListening] = useState(false);
  const [step, setStep] = useState(0);
  const rec = useRef<Recognition | null>(null);
  const area = useRef<HTMLTextAreaElement>(null);

  useEffect(() => { setCanTalk(Boolean(speechCtor())); return () => rec.current?.stop(); }, []);
  useEffect(() => {
    if (!pending) { setStep(0); return; }
    const t = setInterval(() => setStep(s => Math.min(s + 1, STEPS.length - 1)), 2600);
    return () => clearInterval(t);
  }, [pending]);

  const fill = (value: string) => { setText(value.slice(0, LIMIT)); area.current?.focus(); };

  const chooseIndustry = (key: string) => {
    setIndustry(key);
    const starter = INDUSTRIES.find(i => i.key === key)?.starter ?? '';
    if (starter && (!text.trim() || INDUSTRIES.some(i => i.starter === text))) fill(starter);
    else area.current?.focus();
  };

  const toggleTalk = () => {
    if (listening) { rec.current?.stop(); return; }
    const Ctor = speechCtor(); if (!Ctor) return;
    const r = new Ctor(); r.lang = 'en-IN'; r.interimResults = false; r.continuous = true;
    const before = text.trim();
    let heard = '';
    r.onresult = e => {
      heard = Array.from(e.results).map(res => res[0]?.transcript ?? '').join(' ').trim();
      setText([before, heard].filter(Boolean).join(' ').slice(0, LIMIT));
    };
    r.onend = () => { setListening(false); rec.current = null; };
    r.onerror = () => { setListening(false); rec.current = null; };
    rec.current = r; setListening(true); r.start();
  };

  const status = blocked || error || (pending
    ? 'Building your CRM. This usually takes under a minute.'
    : 'Leave out private customer details. You can change everything later.');

  return <div className={styles.page}>
    <header className={styles.top}>
      <span className={styles.brand}><span className={styles.mark}><Icon d={SPARK} size={17} /></span>Optezen</span>
      <ol className={styles.steps} aria-label="Setup steps">
        <li className={styles.done}><span><Icon d={CHECK} size={13} /></span>Account</li>
        <li className={styles.now} aria-current="step"><span>2</span>Your business</li>
        <li><span>3</span>Ready to use</li>
      </ol>
    </header>

    <main className={styles.main}>
      <form action={action} className={styles.card} aria-busy={pending}>
        <span className={styles.badge}><Icon d={SPARK} size={14} />Set up by AI</span>
        <h1><label htmlFor="business">Tell us about your business</label></h1>
        <p id="hint" className={styles.lead}>Say or type it like you would tell a friend. What you sell, who buys, and what you want to keep track of. AI builds your CRM from this.</p>

        <fieldset className={styles.industries} disabled={pending}>
          <legend>What kind of business?</legend>
          {INDUSTRIES.map(i => <button type="button" key={i.key} aria-pressed={industry === i.key} onClick={() => chooseIndustry(i.key)}>
            <strong>{i.label}</strong><small>{i.sub}</small>
          </button>)}
        </fieldset>

        <div className={styles.box}>
          <textarea ref={area} id="business" name="description" aria-describedby="hint" rows={6} required
            placeholder="We sell furniture. People enquire on Instagram, visit the showroom, get a quote, then order…"
            maxLength={LIMIT} value={text} readOnly={pending} onChange={event => setText(event.target.value)} />
          <div className={styles.boxBar}>
            {canTalk
              ? <button type="button" className={listening ? styles.micOn : styles.mic} onClick={toggleTalk} disabled={pending} aria-pressed={listening}>
                  <Icon d={MIC} size={17} />{listening ? 'Listening… tap to stop' : 'Tap to talk'}
                </button>
              : <span />}
            <span className={styles.count}>{text.length} / 1,000</span>
          </div>
        </div>

        <div className={styles.actions}>
          <p className={styles.note} role="status">{status}</p>
          <button className={styles.go} disabled={pending || !!blocked || !text.trim()}>
            <Icon d={SPARK} size={17} />
            {pending ? 'Building your CRM…' : 'Create my dashboard'}
          </button>
        </div>
      </form>

      <aside className={styles.side} aria-label={pending ? 'Progress' : 'Help'}>
        {pending
          ? <section className={styles.panel}>
              <h2>Building your CRM</h2>
              <div className={styles.bar}><span style={{ width: `${Math.round(((step + 0.5) / STEPS.length) * 100)}%` }} /></div>
              <ol className={styles.progress}>
                {STEPS.map((s, n) => <li key={s} className={n < step ? styles.pDone : n === step ? styles.pNow : undefined}>
                  <span aria-hidden="true">{n < step ? <Icon d={CHECK} size={13} /> : null}</span>{s}
                </li>)}
              </ol>
            </section>
          : <>
              <section className={styles.panel}>
                <h2>Need an idea? Tap one</h2>
                <div className={styles.examples}>
                  {EXAMPLES.map(e => <button type="button" key={e} onClick={() => fill(e)}>“{e}”</button>)}
                </div>
              </section>
              <section className={styles.panel}>
                <h2>What AI will make for you</h2>
                <ul className={styles.makes}>
                  {MAKES.map(m => <li key={m}><span aria-hidden="true"><Icon d={CHECK} size={13} /></span>{m}</li>)}
                </ul>
              </section>
            </>}
      </aside>
    </main>
  </div>;
}
