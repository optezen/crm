'use client';
import Script from 'next/script';
import { useEffect, useRef, useState } from 'react';
import { signupEvent } from '../../../../../lib/integrations/signup';
import { finishSignup } from '../actions';

type SDK = {
  init(options: object): void;
  login(callback: (result: { authResponse?: { code?: string } }) => void, options: object): void;
};
const sdk = () => (window as Window & { FB?: SDK }).FB;

export default function SignupWizard({ appId, configId, version, org }: {
  appId: string; configId: string; version: string; org: string;
}) {
  const [step, setStep] = useState(1);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [details, setDetails] = useState({ template: '', language: 'en', country: '', pin: '' });
  const cleanup = useRef<(() => void) | null>(null);
  useEffect(() => () => cleanup.current?.(), []);

  function connect() {
    const fb = sdk();
    if (!fb || cleanup.current) return;
    setBusy(true);
    setError('');
    let code = '', phone = '', account = '';
    let active = true;
    const timer = window.setTimeout(() => stop('Signup timed out. Please try again.'), 600000);
    function clear() {
      active = false;
      window.clearTimeout(timer);
      window.removeEventListener('message', receive);
      cleanup.current = null;
    }
    function stop(message: string) {
      if (!active) return;
      clear();
      setBusy(false);
      setError(message);
    }
    async function complete() {
      if (!active || !code || !phone || !account) return;
      clear();
      try {
        const result = await finishSignup(org, { ...details, code, phone, account });
        if (result.ok) {
          setDetails({ ...details, pin: '' });
          setStep(3);
        } else setError(result.error);
      } catch { setError('Unable to confirm setup. Check Connections before retrying.'); }
      finally { setBusy(false); }
    }
    function receive(event: MessageEvent) {
      const result = signupEvent(event.origin, event.data);
      if (!result) return;
      if (result.error !== undefined) return stop(result.error);
      phone = result.phone;
      account = result.account;
      void complete();
    }
    cleanup.current = clear;
    window.addEventListener('message', receive);
    try {
      fb.login(result => {
        code = result.authResponse?.code ?? '';
        if (!code) return stop('Meta authorization cancelled. You can try again.');
        void complete();
      }, {
        config_id: configId, response_type: 'code', override_default_response_type: true,
        extras: { version: 'v5', features: [{ name: 'whatsapp_business_app_onboarding', enabled: false }] }
      });
    } catch { stop('Could not open Meta. Allow popups and retry.'); }
  }

  return <section className="card stack">
    <span className="eyebrow">Step {step} of 3</span>
    {step === 1 && <form className="stack" onSubmit={e => { e.preventDefault(); setError(''); setStep(2); }}>
      <h2>Choose a message template</h2>
      <p>Use an approved template with one body variable {'{{1}}'} for the automation message. Use a plain text header or no header, and no buttons.</p>
      <label className="field">Template name<input required className="input" pattern="[a-z0-9_]{1,100}" placeholder="lead_welcome" value={details.template} onChange={e => setDetails({ ...details, template: e.target.value })} /></label>
      <label className="field">Language code<input required className="input" pattern="[a-z]{2}(_[A-Z]{2})?" placeholder="en_US" value={details.language} onChange={e => setDetails({ ...details, language: e.target.value })} /></label>
      <label className="field">Default country code (optional)<input className="input" inputMode="numeric" pattern="[0-9]{1,3}" placeholder="91" value={details.country} onChange={e => setDetails({ ...details, country: e.target.value })} /></label>
      <label className="field">Six-digit two-step verification PIN for registration<input className="input" type="password" required autoComplete="off" inputMode="numeric" pattern="[0-9]{6}" value={details.pin} onChange={e => setDetails({ ...details, pin: e.target.value })} /></label>
      <p className="muted">Keep the PIN safe. We use it only if registration is required. Never enter an SMS verification code here.</p>
      <button className="btn primary">Continue to Meta</button>
    </form>}
    {step === 2 && <>
      <Script src="https://connect.facebook.net/en_US/sdk.js" onReady={() => {
        const fb = sdk();
        if (!fb) return setError('Meta did not load. Reload to retry.');
        fb.init({ appId, version, xfbml: false, autoLogAppEvents: false });
        setReady(true);
      }} onError={() => setError('Meta did not load. Check content blockers and reload.')} />
      <h2>Authorize one Cloud API number</h2>
      <p>Choose the account that owns {details.template} ({details.language}). This registers the number if needed, subscribes the app to account events and replaces any existing WhatsApp connection. Queued automations can resume immediately.</p>
      <div className="row">
        <button className="btn" disabled={busy} onClick={() => { setError(''); setStep(1); }}>Back</button>
        <button className="btn primary" disabled={busy || !ready} onClick={connect}>{busy ? 'Waiting for Meta…' : 'Authorize and connect'}</button>
        {busy && <a href="/builder/connections">Return to Connections</a>}
      </div>
    </>}
    {step === 3 && <><h2>Number verified</h2><p>Check delivery with a consenting test contact before enabling customer workflows.</p><a href="/builder/connections">View connection</a></>}
    {error && <p role="alert" className="err">{error}</p>}
  </section>;
}
