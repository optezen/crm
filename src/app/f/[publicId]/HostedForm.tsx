'use client';
import { useEffect, useRef, useState } from 'react';

type Turnstile = { render: (el: HTMLElement, o: { sitekey: string; callback: (t: string) => void; 'expired-callback': () => void; 'error-callback': () => void }) => string; reset: (id?: string) => void };
declare global { interface Window { turnstile?: Turnstile } }
const newId = () => crypto.randomUUID().replace(/-/g, '');
const UTM = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'gclid', 'fbclid'];

export function HostedForm({ publicId, business, siteKey }: { publicId: string; business: string; siteKey: string }) {
  const box = useRef<HTMLDivElement>(null); const widget = useRef<string>(undefined); const [token, setToken] = useState('');
  const [sid, setSid] = useState(newId); // one id per attempt: a retry or double click can never create two leads
  const [state, setState] = useState<'idle' | 'sending' | 'done'>('idle'); const [error, setError] = useState('');

  useEffect(() => {
    const mount = () => { if (box.current && window.turnstile && !widget.current) widget.current = window.turnstile.render(box.current, { sitekey: siteKey, callback: setToken, 'expired-callback': () => setToken(''), 'error-callback': () => setToken('') }); };
    if (window.turnstile) { mount(); return; }
    const s = document.createElement('script'); s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'; s.async = true; s.onload = mount; document.head.appendChild(s);
  }, [siteKey]);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault(); if (state === 'sending') return;
    const f = new FormData(e.currentTarget); const get = (k: string) => String(f.get(k) ?? '').trim();
    if (!get('email') && !get('phone')) { setError('Please enter a phone number or an email address.'); return; }
    if (!token) { setError('Please complete the security check.'); return; }
    setState('sending'); setError('');
    const q = new URLSearchParams(location.search); const body: Record<string, string> = { name: get('name'), email: get('email'), phone: get('phone'), message: get('message'), company_website: get('company_website'), cf_token: token, submission_id: sid, page_url: document.referrer || location.href };
    for (const k of UTM) { const v = q.get(k); if (v) body[k] = v.slice(0, 200); }
    try {
      const res = await fetch(`/api/public/forms/${publicId}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
      const r = await res.json().catch(() => ({} as { ok?: boolean; error?: string }));
      if (res.ok && r.ok) { setState('done'); return; }
      setError(r.error ?? 'Something went wrong. Please try again.');
    } catch { setError('Could not reach the server. Please check your connection and try again.'); }
    setState('idle'); setToken(''); window.turnstile?.reset(widget.current); // a token works once: get a fresh one; the same submission id is kept for the retry
  }

  if (state === 'done') return <div role="status" style={{ padding: 16, border: '1px solid var(--line)', borderRadius: 8 }}><strong style={{ display: 'block', marginBottom: 4 }}>Thank you{business ? ` for contacting ${business}` : ''}.</strong>We have received your details and will get back to you soon.</div>;
  return <form onSubmit={submit} className="stack" noValidate>
    <h1 style={{ fontSize: 20 }}>{business ? `Contact ${business}` : 'Contact us'}</h1>
    <div className="field"><label htmlFor="hf-name">Your name</label><input id="hf-name" name="name" className="input" autoComplete="name" maxLength={120} /></div>
    <div className="field"><label htmlFor="hf-phone">Phone</label><input id="hf-phone" name="phone" type="tel" className="input" autoComplete="tel" maxLength={40} /></div>
    <div className="field"><label htmlFor="hf-email">Email</label><input id="hf-email" name="email" type="email" className="input" autoComplete="email" maxLength={254} /></div>
    <p className="muted" style={{ margin: 0 }}>Phone or email: at least one is needed so we can reach you.</p>
    <div className="field"><label htmlFor="hf-message">Message</label><textarea id="hf-message" name="message" className="input" rows={4} maxLength={2000} /></div>
    <div aria-hidden="true" style={{ position: 'absolute', left: -10000, width: 1, height: 1, overflow: 'hidden' }}><label>Leave this empty<input name="company_website" tabIndex={-1} autoComplete="off" /></label></div>
    <div ref={box} />
    {error && <p role="alert" className="err">{error}</p>}
    <button type="submit" className="btn primary" disabled={state === 'sending'}>{state === 'sending' ? 'Sending…' : 'Send'}</button>
  </form>;
}
