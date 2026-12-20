'use client';
import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Card } from '../../../../components/ui/Card';
import { LocalTime } from '../../../../components/ui/LocalTime';
import { CopyButton } from '../../../../components/ui/CopyButton';
import { PaymentsConnection } from '../../../../components/studio/PaymentsConnection';
import { activatePaymentsAction, createPaymentsConnectionAction, savePaymentsSecretAction } from './payments-actions';
import { CRM_TARGETS, PROVIDER_INFO, STATUS_LABEL, TARGET_LABEL, type ConnectionRow, type CrmTarget } from '../../../../lib/integrations/types';
import { META_PERMISSIONS } from '../../../../lib/integrations/env';
import type { HubData } from '../../../../lib/integrations/service';
import { createFormConnectionAction, disconnectAction, loadObservedFieldsAction, rotateSecretAction, saveMappingsAction, saveWhatsAppAction, setAllowQueryKeyAction, selectMetaPageAction, setRateLimitAction, type HubResult } from './actions';

type Msg = { ok: boolean; text: string } | undefined;
const badge = (s: ConnectionRow['status'] | 'not_connected') => `badge ${s === 'connected' ? 'ok' : s === 'error' || s === 'expired' ? 'late' : ''}`;
const Status = ({ s }: { s: ConnectionRow['status'] }) => <span className={badge(s)}>{STATUS_LABEL[s]}</span>;
function useRun() {
  const router = useRouter(); const [pending, start] = useTransition(); const [msg, setMsg] = useState<Msg>();
  const run = <T extends object>(fn: () => Promise<HubResult<T>>, after?: (r: Extract<HubResult<T>, { ok: true }>) => void) => start(async () => { const r = await fn(); setMsg({ ok: r.ok, text: r.ok ? r.message : r.error }); if (r.ok) after?.(r as Extract<HubResult<T>, { ok: true }>); router.refresh(); });
  return { run, pending, msg, Msg: () => msg ? <p role={msg.ok ? 'status' : 'alert'} className={msg.ok ? 'ok' : 'err'}>{msg.text}</p> : null };
}
const Health = ({ c, counts }: { c: ConnectionRow; counts?: { received: number; created: number; rejected: number } }) => <div className="muted small">
  {c.lastEventAt ? <>Last received <LocalTime iso={c.lastEventAt} />. </> : 'Nothing received yet. '}{counts && `Last 24 hours: ${counts.received} received, ${counts.created} leads, ${counts.rejected} rejected.`}
  {c.lastError && <div className="err">Last problem: {c.lastError}</div>}</div>;

function Snippets({ url, secret, urlKeyAllowed }: { url: string; secret?: string; urlKeyAllowed: boolean }) {
  const k = secret ?? '<YOUR_SECRET>';
  return <div className="stack" style={{ gap: 8 }}>
    {urlKeyAllowed && <p role="alert" className="err"><strong>The secret is allowed in the URL.</strong> It can appear in server logs. Keep the URL private and replace the secret regularly.</p>}
    <details><summary>WordPress</summary><ol><li>Add <code>OPTIZEN_FORM_URL</code> (<code>{url}</code>) and <code>OPTIZEN_FORM_SECRET</code> to <code>wp-config.php</code>; the secret never goes in a page or in browser code.</li><li>Post from the server with <code>wp_remote_post</code>, header <code>Authorization: Bearer {k}</code> and an <code>Idempotency-Key</code> per entry. Ready-to-paste code for each form plugin, with retries, is in docs/WEBSITE_FORMS.md.</li><li>Test with the curl example below, then submit the real form once.</li></ol></details>
    <details><summary>Elementor Pro</summary><ol><li><strong>Recommended:</strong> a small <code>elementor_pro/forms/new_record</code> hook sends the submission from the server with the header credential (code in docs/WEBSITE_FORMS.md). Name your field ids <code>name</code>, <code>email</code>, <code>phone</code>, <code>message</code> to map automatically.</li><li><strong>Webhook action (no code):</strong> it cannot set headers. Enable “Allow the credential in the URL” below, then use <code>{url}?key={k}</code>. {urlKeyAllowed ? 'Currently ENABLED for this connection.' : 'Currently disabled: URL credentials are refused.'}</li></ol></details>
    <details><summary>Next.js</summary><pre>{`// Server-side only: never put the secret in browser code.
await fetch("${url}", {
  method: "POST",
  headers: { "Authorization": "Bearer ${k}", "Content-Type": "application/json", "Idempotency-Key": submissionId },
  body: JSON.stringify({ name, email, phone, message, utm_source, utm_campaign, page_url }),
});`}</pre></details>
    <details><summary>Any server (curl)</summary><pre>{`curl -X POST "${url}" \\
  -H "Authorization: Bearer ${k}" -H "Content-Type: application/json" -H "Idempotency-Key: order-1001" \\
  -d '{"name":"Asha Rao","email":"asha@example.com","phone":"+919845012345","message":"Interested","utm_source":"google"}'`}</pre></details>
    <p className="muted">Send the same <code>Idempotency-Key</code> when retrying so the lead is never created twice. Responses: 201 created, 200 duplicate, 422 rejected (no phone or email), 401 bad credential, 429 rate limited.</p>
  </div>;
}

function Mapping({ c, mapped }: { c: ConnectionRow; mapped: { external_field: string; target: string }[] }) {
  const { run, pending, Msg } = useRun();
  const [rows, setRows] = useState(mapped.map(m => ({ ...m })));
  const [fields, setFields] = useState<string[]>();
  const [nf, setNf] = useState('');
  const known = new Set(rows.map(r => r.external_field));
  return <details onToggle={e => { if ((e.currentTarget as HTMLDetailsElement).open && !fields) loadObservedFieldsAction(c.id).then(setFields); }}>
    <summary>Field mapping{rows.length > 0 ? ` (${rows.length})` : ''}</summary>
    <div className="stack" style={{ marginTop: 8 }}>
      <p className="muted">Common names such as name, email and phone are matched for you. Other fields go into the lead summary.{fields?.length ? ` Seen recently: ${fields.join(', ')}.` : ''}</p>
      {rows.map((r, i) => <div className="inline" key={i}>
        <div className="field"><input className="input" list={`f-${c.id}`} aria-label={`Form field ${i + 1}`} value={r.external_field} maxLength={80} onChange={e => setRows(rows.map((x, j) => (j === i ? { ...x, external_field: e.target.value } : x)))} /></div>
        <select className="input" aria-label={`CRM field for ${r.external_field}`} value={r.target} onChange={e => setRows(rows.map((x, j) => (j === i ? { ...x, target: e.target.value } : x)))}>{CRM_TARGETS.map(t => <option key={t} value={t}>{TARGET_LABEL[t as CrmTarget]}</option>)}</select>
        <button type="button" className="btn" onClick={() => setRows(rows.filter((_, j) => j !== i))}>Remove</button></div>)}
      <datalist id={`f-${c.id}`}>{(fields ?? []).filter(f => !known.has(f)).map(f => <option key={f} value={f} />)}</datalist>
      <div className="inline"><div className="field"><input className="input" aria-label="New form field name" placeholder="Form field name" value={nf} list={`f-${c.id}`} maxLength={80} onChange={e => setNf(e.target.value)} /></div>
        <button type="button" className="btn" disabled={!nf.trim() || known.has(nf.trim()) || rows.length >= 60} onClick={() => { setRows([...rows, { external_field: nf.trim(), target: 'phone' }]); setNf(''); }}>Add mapping</button></div>
      <div><button type="button" className="btn primary" disabled={pending || rows.some(r => !r.external_field.trim())} onClick={() => run(() => saveMappingsAction(c.id, rows))}>Save mapping</button></div><Msg />
    </div></details>;
}

function FormConnection({ c, data, siteUrl, reveal, onReveal }: { c: ConnectionRow; data: HubData; siteUrl: string; reveal?: { secret: string }; onReveal: (s: string) => void }) {
  const { run, pending, Msg } = useRun(); const url = `${siteUrl}/api/webhooks/forms/${c.publicId}`; const [limit, setLimit] = useState(String(c.config.rate_limit_per_min ?? 60));
  const events = data.events.filter(e => e.connectionId === c.id).slice(0, 5), errors = data.errors.filter(e => e.connectionId === c.id).slice(0, 3);
  return <div className="stack" style={{ borderTop: '1px solid var(--line)', paddingTop: 16, gap: 12 }}>
    <div className="row"><h3>{c.name}</h3><Status s={c.status} /></div>
    <Health c={c} counts={data.counts[c.id]} />
    {c.status === 'not_connected' ? <p className="muted">Disconnected. Rotate the secret to enable it again.</p> : <>
      <div className="field"><label htmlFor={`url-${c.id}`}>Webhook URL</label><div className="row"><input id={`url-${c.id}`} className="input" style={{ flex: 1, minWidth: 0 }} readOnly value={url} onFocus={e => e.currentTarget.select()} /><CopyButton value={url} label="webhook URL" /></div></div>
      {reveal ? <div className="notice" role="status"><strong>Your secret (shown once)</strong><span className="row"><code style={{ wordBreak: 'break-all' }}>{reveal.secret}</code><CopyButton value={reveal.secret} label="secret" /></span><span className="muted">Save it in your site’s settings now.</span></div> : <p className="muted">Lost the secret? Create a new one. The old one stops working at once.</p>}
      {c.status === 'setup_required' && <p className="muted">This changes to Connected after the first submission.</p>}
      <Snippets url={url} secret={reveal?.secret} urlKeyAllowed={c.config.allow_query_key === true} />
      <label className="row" style={{ gap: 6 }}><input type="checkbox" checked={c.config.allow_query_key === true} disabled={pending} onChange={e => run(() => setAllowQueryKeyAction(c.id, e.target.checked))} /> Allow the secret in the URL (less secure)</label>
      <Mapping key={JSON.stringify(data.mappings[c.id] ?? [])} c={c} mapped={data.mappings[c.id] ?? []} />
      <div className="inline"><div className="field"><label htmlFor={`rl-${c.id}`}>Limit per minute</label><input id={`rl-${c.id}`} className="input" type="number" min={1} max={600} value={limit} onChange={e => setLimit(e.target.value)} /></div>
        <button type="button" className="btn" disabled={pending} onClick={() => run(() => setRateLimitAction(c.id, Number(limit)))}>Save</button></div>
    </>}
    {events.length > 0 && <details><summary>Recent submissions</summary><ul className="list">{events.map(e => <li key={e.id}><div className="row"><LocalTime iso={e.receivedAt} /><span className="badge">{e.status}</span>{e.leadId && <a href={`/work/leads/${e.leadId}`}>Open lead</a>}</div>{e.lastError && <span className="err">{e.lastError}</span>}</li>)}</ul></details>}
    {errors.length > 0 && <details><summary>Errors ({errors.length})</summary><ul className="list">{errors.map(e => <li key={e.id}>{e.message} <span className="muted small"><LocalTime iso={e.createdAt} /></span></li>)}</ul></details>}
    <div className="row">
      <button type="button" className="btn" disabled={pending} onClick={() => { if (confirm('Create a new secret? The current one stops working immediately.')) run(() => rotateSecretAction(c.id), r => onReveal(r.secret)); }}>New secret</button>
      {c.status !== 'not_connected' && <button type="button" className="btn" disabled={pending} onClick={() => { if (confirm('Disconnect this form? New submissions will be refused. Existing leads are kept.')) run(() => disconnectAction(c.id)); }}>Disconnect</button>}</div>
    <Msg />
  </div>;
}

function WebsiteForms({ data, siteUrl }: { data: HubData; siteUrl: string }) {
  const { run, pending, Msg } = useRun(); const [name, setName] = useState('Website contact form'); const [reveal, setReveal] = useState<Record<string, string>>({});
  const forms = data.connections.filter(c => c.provider === 'website_forms');
  return <Card title="Website forms" description={PROVIDER_INFO.website_forms.blurb}>
    <div className="stack">
      {forms.map(c => <FormConnection key={c.id} c={c} data={data} siteUrl={siteUrl} reveal={reveal[c.id] ? { secret: reveal[c.id]! } : undefined} onReveal={s => setReveal({ ...reveal, [c.id]: s })} />)}
      <div className="inline" style={{ borderTop: forms.length ? '1px solid var(--line)' : undefined, paddingTop: forms.length ? 12 : 0 }}>
        <div className="field"><label htmlFor="newform">Connect a form</label><input id="newform" className="input" value={name} maxLength={80} onChange={e => setName(e.target.value)} /></div>
        <button type="button" className="btn primary" disabled={pending || !name.trim()} onClick={() => run(() => createFormConnectionAction(name), r => setReveal({ ...reveal, [r.id]: r.secret }))}>Create</button></div>
      <Msg />
    </div></Card>;
}

function MetaCard({ data, missing }: { data: HubData; missing: string[] }) {
  const { run, pending, Msg } = useRun(); const c = data.connections.find(x => x.provider === 'meta_lead_ads'); const pages = data.assets.filter(a => a.connectionId === c?.id && a.kind === 'page');
  return <Card title="Meta lead ads" description={PROVIDER_INFO.meta_lead_ads.blurb}>
    <div className="stack">
      <div className="row"><Status s={c?.status ?? 'not_connected'} />{c && <Health c={c} counts={data.counts[c.id]} />}</div>
      {missing.length > 0 ? <p className="muted">Not available yet. Set {missing.join(', ')} on the server first.</p>
        : <div><a className="btn primary" href="/api/integrations/meta/start">{c ? 'Reconnect Facebook' : 'Connect Facebook'}</a></div>}
      <details><summary>What you need from Meta</summary><ul><li>A Meta app with the Lead Ads / Webhooks products, Business Verification, and App Review for: {META_PERMISSIONS.join(', ')}.</li><li>Webhook callback URL: <code>{'<site>'}/api/webhooks/meta</code>, field <code>leadgen</code>, using your verify token.</li><li>The person connecting must administer the Facebook Page and have access to its lead forms.</li><li>Until the app is approved, only app roles (admins/developers/testers) can authorize it.</li></ul></details>
      {pages.length > 0 && <div className="stack" style={{ gap: 6 }}><strong>Pages</strong>{pages.map(p => <div className="row" key={p.id}><span>{p.name ?? p.externalId}</span>{p.selected ? <span className="badge">Receiving leads</span> : null}
        <button type="button" className="btn" disabled={pending || missing.length > 0} onClick={() => run(() => selectMetaPageAction(c!.id, p.id, !p.selected))}>{p.selected ? 'Stop' : 'Receive leads'}</button></div>)}</div>}
      {c && c.status !== 'not_connected' && <div><button type="button" className="btn" disabled={pending} onClick={() => { if (confirm('Disconnect Meta? Credentials are deleted and Pages stop sending leads.')) run(() => disconnectAction(c.id)); }}>Disconnect</button></div>}
      <Msg />
    </div></Card>;
}

function WhatsAppCard({ data, missing }: { data: HubData; missing: string[] }) {
  const { run, pending, Msg } = useRun(); const c = data.connections.find(x => x.provider === 'whatsapp'); const cfg = (c?.config ?? {}) as Record<string, string>;
  const [f, setF] = useState({ provider: cfg.provider ?? 'meta_cloud', accessToken: '', phoneNumberId: cfg.phone_number_id ?? '', apiKey: '', templateName: cfg.template_name ?? '', templateLanguage: cfg.template_language ?? 'en', defaultCountryCode: cfg.default_country_code ?? '', confirm: false });
  return <Card title="WhatsApp" description={PROVIDER_INFO.whatsapp.blurb}>
    <div className="stack">
      <div className="row"><Status s={c?.status ?? 'not_connected'} />{c && <Health c={c} />}</div>
      {missing.length > 0 ? <p className="muted">Not available yet. Set {missing.join(', ')} on the server first.</p> : <>
        <div className="form-grid">
          <div className="field"><label htmlFor="wa-p">Provider</label><select id="wa-p" className="input" value={f.provider} onChange={e => setF({ ...f, provider: e.target.value })}><option value="meta_cloud">Meta WhatsApp Cloud API</option><option value="interakt">Interakt</option></select></div>
          {f.provider === 'meta_cloud' ? <>
            <div className="field"><label htmlFor="wa-pn">Phone number id</label><input id="wa-pn" className="input" value={f.phoneNumberId} onChange={e => setF({ ...f, phoneNumberId: e.target.value })} /></div>
            <div className="field"><label htmlFor="wa-t">Permanent access token</label><input id="wa-t" className="input" type="password" autoComplete="off" value={f.accessToken} onChange={e => setF({ ...f, accessToken: e.target.value })} /></div></>
            : <div className="field"><label htmlFor="wa-k">Interakt API key</label><input id="wa-k" className="input" type="password" autoComplete="off" value={f.apiKey} onChange={e => setF({ ...f, apiKey: e.target.value })} /></div>}
          <div className="field"><label htmlFor="wa-tn">Approved template name</label><input id="wa-tn" className="input" placeholder="lead_welcome" value={f.templateName} onChange={e => setF({ ...f, templateName: e.target.value })} /></div>
          <div className="field"><label htmlFor="wa-tl">Template language</label><input id="wa-tl" className="input" placeholder="en or en_US" value={f.templateLanguage} onChange={e => setF({ ...f, templateLanguage: e.target.value })} /></div>
          <div className="field"><label htmlFor="wa-cc">Default country code (optional)</label><input id="wa-cc" className="input" placeholder="91" value={f.defaultCountryCode} onChange={e => setF({ ...f, defaultCountryCode: e.target.value })} /></div></div>
        {f.provider === 'interakt' && <label className="row" style={{ gap: 6 }}><input type="checkbox" checked={f.confirm} onChange={e => setF({ ...f, confirm: e.target.checked })} /> I have checked that this key is correct</label>}
        <div><button type="button" className="btn primary" disabled={pending} onClick={() => run(() => saveWhatsAppAction({ provider: f.provider, accessToken: f.accessToken, phoneNumberId: f.phoneNumberId, apiKey: f.apiKey, templateName: f.templateName, templateLanguage: f.templateLanguage, defaultCountryCode: f.defaultCountryCode, confirmUnverified: f.confirm }), () => setF({ ...f, accessToken: '', apiKey: '' }))}>{f.provider === 'meta_cloud' ? 'Save and verify' : 'Save'}</button>
          {c && c.status !== 'not_connected' && <> <button type="button" className="btn" disabled={pending} onClick={() => { if (confirm('Disconnect WhatsApp? Credentials are deleted; queued messages wait until it is connected again.')) run(() => disconnectAction(c.id)); }}>Disconnect</button></>}</div></>}
      <p className="muted">Messages use your approved template. The message text fills its first variable ({'{{1}}'}).</p><Msg />
    </div></Card>;
}

export function ConnectionsHub({ data, siteUrl, metaMissing, whatsappMissing, paymentsMissing, paymentsSecretSaved, initial }: { initial?: string; data: HubData; siteUrl: string; metaMissing: string[]; whatsappMissing: string[]; paymentsMissing: string[]; paymentsSecretSaved: boolean }) {
  const of = (provider: string) => data.connections.filter(c => c.provider === provider); const state = (provider: string): ConnectionRow['status'] => { const l = of(provider).map(c => c.status); return (['connected', 'error', 'expired', 'setup_required'] as const).find(x => l.includes(x)) ?? 'not_connected'; };
  const list: [string, string][] = [['website_forms', 'Website forms'], ['meta_lead_ads', 'Meta lead ads'], ['whatsapp', 'WhatsApp'], ['payments', 'Razorpay payments']];
  const [open, setOpen] = useState(initial && list.some(([k]) => k === initial) ? initial : 'website_forms');
  return <div className="reports">
    <nav className="sublist" aria-label="Connections"><div>{list.map(([k, label]) => <button key={k} type="button" aria-current={open === k ? 'page' : undefined} onClick={() => setOpen(k)}><span>{label}</span><small>{STATUS_LABEL[state(k)]}</small></button>)}</div></nav>
    <div className="stack">
      {open === 'website_forms' && <WebsiteForms data={data} siteUrl={siteUrl} />}
      {open === 'meta_lead_ads' && <MetaCard data={data} missing={metaMissing} />}
      {open === 'whatsapp' && <WhatsAppCard data={data} missing={whatsappMissing} />}
      {open === 'payments' && <PaymentsConnection connection={data.connections.find(c => c.provider === 'payments') ?? null} siteUrl={siteUrl} secretSaved={paymentsSecretSaved} missing={paymentsMissing}
        actions={{ create: createPaymentsConnectionAction, saveSecret: savePaymentsSecretAction, activate: activatePaymentsAction, disconnect: disconnectAction }} />}
      {data.errors.length > 0 && <Card title="Recent errors"><ul className="list">{data.errors.map(e => <li key={e.id}><div>{e.message}</div><div className="muted small">{e.source.replace(/_/g, ' ')}, <LocalTime iso={e.createdAt} /></div></li>)}</ul></Card>}
    </div>
  </div>;
}
