'use client';
import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Card } from '../../../../components/ui/Card';
import { LocalTime } from '../../../../components/ui/LocalTime';
import { CopyButton } from '../../../../components/ui/CopyButton';
import { WebsiteKey } from '../../../../components/studio/ConnectWebsite';
import { PaymentsConnection } from '../../../../components/studio/PaymentsConnection';
import { activatePaymentsAction, createPaymentsConnectionAction, savePaymentsSecretAction } from './payments-actions';
import { CRM_TARGETS, PROVIDER_INFO, STATUS_LABEL, TARGET_LABEL, type ConnectionRow, type CrmTarget } from '../../../../lib/integrations/types';
import { META_PERMISSIONS } from '../../../../lib/integrations/env';
import type { HubData } from '../../../../lib/integrations/service';
import { createFormConnectionAction, disconnectAction, loadObservedFieldsAction, rotateSecretAction, saveMappingsAction, saveWhatsAppAction, setAllowQueryKeyAction, setHostedFormAction, selectMetaPageAction, setRateLimitAction, testFormAction, type HubResult } from './actions';

type Msg = { ok: boolean; text: string } | undefined;
const badge = (s: ConnectionRow['status'] | 'not_connected') => `badge ${s === 'connected' ? '' : s === 'error' || s === 'expired' ? 'late' : 'done'}`;
const Status = ({ s }: { s: ConnectionRow['status'] }) => <span className={badge(s)}>{STATUS_LABEL[s]}</span>;
function useRun() {
  const router = useRouter(); const [pending, start] = useTransition(); const [msg, setMsg] = useState<Msg>();
  const run = <T extends object>(fn: () => Promise<HubResult<T>>, after?: (r: Extract<HubResult<T>, { ok: true }>) => void) => start(async () => { const r = await fn(); setMsg({ ok: r.ok, text: r.ok ? r.message : r.error }); if (r.ok) after?.(r as Extract<HubResult<T>, { ok: true }>); router.refresh(); });
  return { run, pending, msg, Msg: () => msg ? <p role={msg.ok ? 'status' : 'alert'} className={msg.ok ? 'ok' : 'err'}>{msg.text}</p> : null };
}
const Health = ({ c, counts }: { c: ConnectionRow; counts?: { received: number; created: number; rejected: number } }) => <div className="muted" style={{ fontSize: 13 }}>
  Last event: {c.lastEventAt ? <LocalTime iso={c.lastEventAt} /> : 'none yet'}, last sync: {c.lastSyncAt ? <LocalTime iso={c.lastSyncAt} /> : 'n/a'}{counts && `. Last 24 hours: ${counts.received} received, ${counts.created} leads, ${counts.rejected} rejected`}
  {c.lastError && <div className="err">Last problem: {c.lastError}</div>}</div>;
const Contract = ({ id, extra }: { id: 'google_ads' | 'telephony'; extra: string }) => <Card title={PROVIDER_INFO[id].label} description={PROVIDER_INFO[id].blurb}>
  <div className="stack"><span className="badge done">Not connected</span><p className="muted">{extra} There is nothing to connect yet: no setup is offered here until a real adapter exists. The adapter contract is documented in docs/INTEGRATIONS.md.</p></div></Card>;

function Mapping({ c, mapped }: { c: ConnectionRow; mapped: { external_field: string; target: string }[] }) {
  const { run, pending, Msg } = useRun();
  const [rows, setRows] = useState(mapped.map(m => ({ ...m })));
  const [fields, setFields] = useState<string[]>();
  const [nf, setNf] = useState('');
  const known = new Set(rows.map(r => r.external_field));
  return <details onToggle={e => { if ((e.currentTarget as HTMLDetailsElement).open && !fields) loadObservedFieldsAction(c.id).then(setFields); }}>
    <summary>Field mapping ({rows.length} custom)</summary>
    <div className="stack" style={{ marginTop: 8 }}>
      <p className="muted">Common names (name, email, phone, message, utm_*) are recognized automatically. Add a mapping to override one or to teach Optezen your own field names. Fields with no mapping are kept in the lead summary, never dropped.{fields?.length ? ` Fields seen in recent submissions: ${fields.join(', ')}.` : ' Fields seen in submissions will be suggested here.'}</p>
      {rows.map((r, i) => <div className="inline" key={i}>
        <div className="field"><input className="input" list={`f-${c.id}`} aria-label={`Form field ${i + 1}`} value={r.external_field} maxLength={80} onChange={e => setRows(rows.map((x, j) => (j === i ? { ...x, external_field: e.target.value } : x)))} /></div>
        <span className="muted">goes to</span>
        <select className="input" aria-label={`CRM field for ${r.external_field}`} value={r.target} onChange={e => setRows(rows.map((x, j) => (j === i ? { ...x, target: e.target.value } : x)))}>{CRM_TARGETS.map(t => <option key={t} value={t}>{TARGET_LABEL[t as CrmTarget]}</option>)}</select>
        <button type="button" className="btn" onClick={() => setRows(rows.filter((_, j) => j !== i))}>Remove</button></div>)}
      <datalist id={`f-${c.id}`}>{(fields ?? []).filter(f => !known.has(f)).map(f => <option key={f} value={f} />)}</datalist>
      <div className="inline"><div className="field"><input className="input" aria-label="New form field name" placeholder="Form field name, e.g. contact_no" value={nf} list={`f-${c.id}`} maxLength={80} onChange={e => setNf(e.target.value)} /></div>
        <button type="button" className="btn" disabled={!nf.trim() || known.has(nf.trim()) || rows.length >= 60} onClick={() => { setRows([...rows, { external_field: nf.trim(), target: 'phone' }]); setNf(''); }}>Add mapping</button></div>
      <div><button type="button" className="btn primary" disabled={pending || rows.some(r => !r.external_field.trim())} onClick={() => run(() => saveMappingsAction(c.id, rows))}>Save mapping</button></div><Msg />
    </div></details>;
}

function HostedFormPanel({ c, siteUrl, missing }: { c: ConnectionRow; siteUrl: string; missing: string[] }) {
  const { run, pending, Msg } = useRun(); const on = c.config.hosted_form === true; const link = `${siteUrl}/f/${c.publicId}`;
  const embed = `<iframe src="${link}" title="Contact form" width="100%" height="560" style="border:0;max-width:480px" loading="lazy"></iframe>`;
  return <div className="stack" style={{ border: '1px solid var(--line)', borderRadius: 8, padding: 12 }}>
    <strong>Hosted form (no code)</strong>
    <p className="muted">A ready-made contact form you can share as a link or paste into any website (Wix, Shopify, WordPress...). Visitors need no login. Spam is blocked with a security check, a hidden trap field and rate limits.</p>
    {missing.length > 0 && <p role="alert" className="err">Not available yet: the platform operator must set {missing.join(', ')}. See docs/WEBSITE_FORMS.md.</p>}
    <label className="row" style={{ gap: 6 }}><input type="checkbox" checked={on} disabled={pending || (!on && missing.length > 0)} onChange={e => run(() => setHostedFormAction(c.id, e.target.checked))} /> Turn on the hosted form</label>
    {on && missing.length === 0 && <>
      <div className="field"><label htmlFor={`hf-${c.id}`}>Link to share</label><div className="row"><input id={`hf-${c.id}`} className="input" style={{ flex: 1, minWidth: 0 }} readOnly value={link} onFocus={e => e.currentTarget.select()} /><CopyButton value={link} label="form link" /></div></div>
      <div className="field"><label htmlFor={`hfe-${c.id}`}>Embed code (paste into your page)</label><div className="row"><input id={`hfe-${c.id}`} className="input" style={{ flex: 1, minWidth: 0 }} readOnly value={embed} onFocus={e => e.currentTarget.select()} /><CopyButton value={embed} label="embed code" /></div></div>
      <a target="_blank" rel="noopener noreferrer" href={link}>Open form in a new tab</a>
      <p className="muted">Leads from this form appear in Leads like any other. Turning it off, or disconnecting this connection, makes the link stop working immediately.</p></>}
    <Msg />
  </div>;
}

function FormConnection({ c, data, siteUrl, hostedMissing, reveal, onReveal }: { c: ConnectionRow; data: HubData; siteUrl: string; hostedMissing: string[]; reveal?: string; onReveal: (s: string) => void }) {
  const { run, pending, Msg } = useRun(); const url = `${siteUrl}/api/webhooks/forms/${c.publicId}`; const [limit, setLimit] = useState(String(c.config.rate_limit_per_min ?? 60));
  const events = data.events.filter(e => e.connectionId === c.id).slice(0, 5), errors = data.errors.filter(e => e.connectionId === c.id).slice(0, 3), off = c.status === 'not_connected';
  const newKey = () => { if (off || confirm('Create a new API key? The current one stops working immediately.')) run(() => rotateSecretAction(c.id), r => onReveal(r.secret)); };
  const label = off ? 'Off' : c.status === 'connected' ? 'Receiving enquiries' : c.status === 'setup_required' ? 'Waiting for the first enquiry' : STATUS_LABEL[c.status];
  return <section className="web-site stack" aria-label={c.name}>
    <div className="row"><h3 className="web-name">{c.name}</h3><span className={badge(c.status)}>{label}</span></div>
    {off ? <div className="row"><p className="muted">Turned off. Create a new key to use it again.</p><button type="button" className="btn" disabled={pending} onClick={newKey}>Create new key</button></div>
      : <WebsiteKey url={url} apiKey={reveal} busy={pending} onNewKey={newKey} onTest={key => testFormAction(c.id, key)} />}
    {events.length > 0 && <details><summary>Recent enquiries</summary><ul>{events.map(e => <li key={e.id}><LocalTime iso={e.receivedAt} />, {e.status}{e.leadId && <>, <a href={`/work/leads/${e.leadId}`}>open lead</a></>}{e.lastError && <span className="err">, {e.lastError}</span>}</li>)}</ul></details>}
    {errors.length > 0 && <details><summary>Problems ({errors.length})</summary><ul>{errors.map(e => <li key={e.id}><LocalTime iso={e.createdAt} />, {e.code}: {e.message}</li>)}</ul></details>}
    {!off && <details><summary>Advanced settings</summary><div className="stack" style={{ marginTop: 12 }}>
      <Health c={c} counts={data.counts[c.id]} />
      <Mapping key={JSON.stringify(data.mappings[c.id] ?? [])} c={c} mapped={data.mappings[c.id] ?? []} />
      <HostedFormPanel c={c} siteUrl={siteUrl} missing={hostedMissing} />
      <div className="inline"><div className="field"><label htmlFor={`rl-${c.id}`}>Most enquiries accepted per minute</label><input id={`rl-${c.id}`} className="input" type="number" min={1} max={600} value={limit} onChange={e => setLimit(e.target.value)} /></div>
        <button type="button" className="btn" disabled={pending} onClick={() => run(() => setRateLimitAction(c.id, Number(limit)))}>Save</button></div>
      <label className="row" style={{ gap: 6 }}><input type="checkbox" checked={c.config.allow_query_key === true} disabled={pending} onChange={e => run(() => setAllowQueryKeyAction(c.id, e.target.checked))} /> Allow the key in the web address (less secure)</label>
      <p className="muted small">Only for tools that cannot send a header, used as <code>{url}?key=YOUR_KEY</code>. The key can then appear in server logs.</p>
      <div className="row"><button type="button" className="btn" disabled={pending} onClick={newKey}>Create new key</button><button type="button" className="btn" disabled={pending} onClick={() => { if (confirm('Turn off this website? New enquiries will be refused. Existing leads are kept.')) run(() => disconnectAction(c.id)); }}>Turn off</button></div>
    </div></details>}
    <Msg />
  </section>;
}

function WebsiteForms({ data, siteUrl, hostedMissing }: { data: HubData; siteUrl: string; hostedMissing: string[] }) {
  const { run, pending, Msg } = useRun(); const [name, setName] = useState('My website'); const [reveal, setReveal] = useState<Record<string, string>>({});
  const forms = data.connections.filter(c => c.provider === 'website_forms');
  return <Card title="Connect your website" description="Every enquiry form on your website goes straight into Leads. Create one API key, add it to the website, done.">
    <div className="stack">
      {forms.map(c => <FormConnection key={c.id} c={c} data={data} siteUrl={siteUrl} hostedMissing={hostedMissing} reveal={reveal[c.id]} onReveal={s => setReveal(r => ({ ...r, [c.id]: s }))} />)}
      <form className="imp-link web-new" onSubmit={e => { e.preventDefault(); if (name.trim()) run(() => createFormConnectionAction(name), r => setReveal(x => ({ ...x, [r.id]: r.secret }))); }}>
        <div className="field"><label htmlFor="newform">{forms.length ? 'Add another website' : 'Website name'}</label><input id="newform" className="input" value={name} maxLength={80} onChange={e => setName(e.target.value)} /></div>
        <button className={`btn${forms.length ? '' : ' primary'}`} disabled={pending || !name.trim()}>{pending ? 'Creating…' : 'Create API key'}</button></form>
      <Msg />
    </div></Card>;
}

function MetaCard({ data, missing }: { data: HubData; missing: string[] }) {
  const { run, pending, Msg } = useRun(); const c = data.connections.find(x => x.provider === 'meta_lead_ads'); const pages = data.assets.filter(a => a.connectionId === c?.id && a.kind === 'page');
  return <Card title="Meta Lead Ads" description={PROVIDER_INFO.meta_lead_ads.blurb}>
    <div className="stack">
      <div className="row"><Status s={c?.status ?? 'not_connected'} />{c && <Health c={c} counts={data.counts[c.id]} />}</div>
      {missing.length > 0 ? <p className="muted"><strong>Setup required on this deployment:</strong> set {missing.join(', ')}. Connecting is disabled until then, so nothing here can pretend to work.</p>
        : <div><a className="btn primary" href="/api/integrations/meta/start">{c ? 'Reconnect Facebook' : 'Connect Facebook'}</a></div>}
      <details><summary>Meta requirements</summary><ul><li>A Meta app with the Lead Ads / Webhooks products, Business Verification, and App Review for: {META_PERMISSIONS.join(', ')}.</li><li>Webhook callback URL: <code>{'<site>'}/api/webhooks/meta</code>, field <code>leadgen</code>, using your verify token.</li><li>The person connecting must administer the Facebook Page and have access to its lead forms.</li><li>Until the app is approved, only app roles (admins/developers/testers) can authorize it.</li></ul></details>
      {pages.length > 0 && <div className="stack" style={{ gap: 6 }}><strong>Pages</strong>{pages.map(p => <div className="row" key={p.id}><span>{p.name ?? p.externalId}</span>{p.selected ? <span className="badge">Receiving leads</span> : null}
        <button type="button" className="btn" disabled={pending || missing.length > 0} onClick={() => run(() => selectMetaPageAction(c!.id, p.id, !p.selected))}>{p.selected ? 'Stop' : 'Receive leads'}</button></div>)}</div>}
      {c && c.status !== 'not_connected' && <div><button type="button" className="btn" disabled={pending} onClick={() => { if (confirm('Disconnect Meta? Credentials are deleted and Pages stop sending leads.')) run(() => disconnectAction(c.id)); }}>Disconnect</button></div>}
      <p className="muted">Not yet verified against a real Meta app. “Connected” appears only after Meta accepts the Page subscription.</p><Msg />
    </div></Card>;
}

function WhatsAppCard({ data, missing, signupEnabled }: { signupEnabled: boolean; data: HubData; missing: string[] }) {
  const { run, pending, Msg } = useRun(); const c = data.connections.find(x => x.provider === 'whatsapp'); const cfg = (c?.config ?? {}) as Record<string, string>;
  const [f, setF] = useState({ provider: cfg.provider ?? 'meta_cloud', accessToken: '', phoneNumberId: cfg.phone_number_id ?? '', apiKey: '', templateName: cfg.template_name ?? '', templateLanguage: cfg.template_language ?? 'en', defaultCountryCode: cfg.default_country_code ?? '', confirm: false });
  return <Card title="WhatsApp" description={PROVIDER_INFO.whatsapp.blurb}>
    <div className="stack">
      <div className="row"><Status s={c?.status ?? 'not_connected'} />{c && <Health c={c} />}</div>
      {missing.length > 0 ? <p className="muted"><strong>Setup required on this deployment:</strong> set {missing.join(', ')}. Saving credentials is disabled until then.</p> : <>
        {signupEnabled && <div><a className="btn primary" href="/builder/connections/whatsapp">Connect with Meta</a> <span className="muted">Or enter credentials below.</span></div>}
        <div className="form-grid">
          <div className="field"><label htmlFor="wa-p">Provider</label><select id="wa-p" className="input" value={f.provider} onChange={e => setF({ ...f, provider: e.target.value })}><option value="meta_cloud">Meta WhatsApp Cloud API</option><option value="interakt">Interakt</option></select></div>
          {f.provider === 'meta_cloud' ? <>
            <div className="field"><label htmlFor="wa-pn">Phone number id</label><input id="wa-pn" className="input" value={f.phoneNumberId} onChange={e => setF({ ...f, phoneNumberId: e.target.value })} /></div>
            <div className="field"><label htmlFor="wa-t">Permanent access token (stored encrypted; re-enter to change)</label><input id="wa-t" className="input" type="password" autoComplete="off" value={f.accessToken} onChange={e => setF({ ...f, accessToken: e.target.value })} /></div></>
            : <div className="field"><label htmlFor="wa-k">Interakt API key</label><input id="wa-k" className="input" type="password" autoComplete="off" value={f.apiKey} onChange={e => setF({ ...f, apiKey: e.target.value })} /></div>}
          <div className="field"><label htmlFor="wa-tn">Approved template name</label><input id="wa-tn" className="input" placeholder="lead_welcome" value={f.templateName} onChange={e => setF({ ...f, templateName: e.target.value })} /></div>
          <div className="field"><label htmlFor="wa-tl">Template language</label><input id="wa-tl" className="input" placeholder="en or en_US" value={f.templateLanguage} onChange={e => setF({ ...f, templateLanguage: e.target.value })} /></div>
          <div className="field"><label htmlFor="wa-cc">Default country code (optional)</label><input id="wa-cc" className="input" placeholder="91" value={f.defaultCountryCode} onChange={e => setF({ ...f, defaultCountryCode: e.target.value })} /></div></div>
        {f.provider === 'interakt' && <label className="row" style={{ gap: 6 }}><input type="checkbox" checked={f.confirm} onChange={e => setF({ ...f, confirm: e.target.checked })} /> I confirm this key is correct (Interakt keys cannot be verified without sending a message)</label>}
        <div><button type="button" className="btn primary" disabled={pending} onClick={() => run(() => saveWhatsAppAction({ provider: f.provider, accessToken: f.accessToken, phoneNumberId: f.phoneNumberId, apiKey: f.apiKey, templateName: f.templateName, templateLanguage: f.templateLanguage, defaultCountryCode: f.defaultCountryCode, confirmUnverified: f.confirm }), () => setF({ ...f, accessToken: '', apiKey: '' }))}>{f.provider === 'meta_cloud' ? 'Save and verify' : 'Save'}</button>
          {c && c.status !== 'not_connected' && <> <button type="button" className="btn" disabled={pending} onClick={() => { if (confirm('Disconnect WhatsApp? Credentials are deleted; queued messages wait until it is connected again.')) run(() => disconnectAction(c.id)); }}>Disconnect</button></>}</div></>}
      <p className="muted">Automations with “Request an external message” (WhatsApp) are sent only while this is Connected, only with your approved template, and the message text becomes the template’s first variable ({'{{1}}'}). Without a connection, requests stay queued and nothing is sent. Not yet verified against a live account.</p><Msg />
    </div></Card>;
}

export function ConnectionsHub({ signupEnabled, data, siteUrl, hostedMissing, metaMissing, whatsappMissing, paymentsMissing, paymentsSecretSaved }: { signupEnabled: boolean; data: HubData; siteUrl: string; hostedMissing: string[]; metaMissing: string[]; whatsappMissing: string[]; paymentsMissing: string[]; paymentsSecretSaved: boolean }) {
  const [guide, setGuide] = useState('');
  const form = data.connections.find(c => c.provider === 'website_forms' && c.config.hosted_form === true);
  const guides = [
    { id: 'website_forms', title: 'Website forms', missing: hostedMissing, steps: [
      'Name your website and create a connection. Keep the webhook secret private.',
      'Turn on Hosted form, then open the link and submit a unique test email.',
      'Find the email in Leads. Copy the link or embed code into your website.'
    ] },
    { id: 'meta_lead_ads', title: 'Meta Lead Ads', missing: metaMissing, steps: [
      'Sign in with an account that manages your Facebook Page and its lead forms.',
      'Choose Receive leads next to each Page you want to connect.',
      'Submit a test lead in Meta and confirm the email appears in Leads.'
    ] },
    { id: 'whatsapp', title: 'WhatsApp', missing: whatsappMissing, steps: [
      signupEnabled ? 'Choose Connect with Meta for guided signup, or use manual credentials.' : 'Select a provider and enter the credentials for your business number.',
      'Choose an approved template and language. Review queued messages before connecting.',
      'Use a consenting test contact and confirm delivery before enabling customer workflows.'
    ] },
    { id: 'payments', title: 'Razorpay', missing: paymentsMissing, steps: [
      'Create a payments connection and copy its webhook URL into Razorpay test mode.',
      'Save the same webhook secret on both sides and send a test payment for an issued invoice.',
      'Check for a signed event below before activating payments.'
    ] }
  ];
  const selected = guides.find(g => g.id === guide);
  const connected = data.connections.find(c => c.provider === guide && c.status === 'connected');
  return <div className="stack">
    <Card title="Set up a connection" description="Choose a service for step-by-step instructions.">
      <div className="stack">
        <div className="row" style={{ flexWrap: 'wrap' }}>
          {[{ id: '', title: 'All services' }, ...guides].map(g => <button key={g.id} type="button" aria-pressed={guide === g.id}
            className={guide === g.id ? 'btn primary' : 'btn'} onClick={() => setGuide(g.id)}>{g.title}</button>)}
        </div>
        {selected && <div aria-live="polite">
          <strong>{selected.title} setup</strong>
          {selected.missing.length > 0 && <p className="err">Ask your platform administrator to enable {guide === 'website_forms' ? 'hosted forms' : selected.title} before continuing.</p>}
          <ol>{selected.steps.map(step => <li key={step}>{step}</li>)}</ol>
          {guide === 'website_forms' && form && !selected.missing.length && <p>Hosted form enabled for {form.name}. Leads created in the last 24 hours across this connection: {data.counts[form.id]?.created ?? 0}.</p>}
          {guide !== 'website_forms' && connected && <div>Connected <Health c={connected} counts={data.counts[connected.id]} /></div>}
        </div>}
      </div>
    </Card>
    <div hidden={!!guide && guide !== 'website_forms'}><WebsiteForms data={data} siteUrl={siteUrl} hostedMissing={hostedMissing} /></div>
    <div hidden={!!guide && guide !== 'meta_lead_ads'}><MetaCard data={data} missing={metaMissing} /></div>
    <div hidden={!!guide && guide !== 'whatsapp'}><WhatsAppCard signupEnabled={signupEnabled} data={data} missing={whatsappMissing} /></div>
    {!guide && <Contract id="google_ads" extra="Planned adapter: Google Ads lead form extensions via offline OAuth." />}
    {!guide && <Contract id="telephony" extra="Planned adapter: call events (answered, missed, recording link) from a telephony provider." />}
    <div hidden={!!guide && guide !== 'payments'}><PaymentsConnection connection={data.connections.find(c => c.provider === 'payments') ?? null} siteUrl={siteUrl} secretSaved={paymentsSecretSaved} missing={paymentsMissing}
      actions={{ create: createPaymentsConnectionAction, saveSecret: savePaymentsSecretAction, activate: activatePaymentsAction, disconnect: disconnectAction }} /></div>
    {data.errors.length > 0 && <Card title="Recent errors" description="Across all connections."><ul>{data.errors.map(e => <li key={e.id}><LocalTime iso={e.createdAt} />, {e.source}, {e.code}: {e.message}</li>)}</ul></Card>}
  </div>;
}
