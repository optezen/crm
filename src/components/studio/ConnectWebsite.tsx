'use client';
import { useState } from 'react';
import Link from 'next/link';
import { CopyButton } from '../ui/CopyButton';
import { SNIPPETS, developerBrief, snippet, type SnippetId } from '../../lib/integrations/snippets';

export type TestResult = { ok: true; message: string; leadId?: string } | { ok: false; error: string };
/** Steps 2 and 3 of connecting a website: give the key to the site, then prove an enquiry arrives. */
export function WebsiteKey({ url, apiKey, onTest, onNewKey, busy }: { url: string; apiKey?: string; onTest: (key: string) => Promise<TestResult>; onNewKey: () => void; busy?: boolean }) {
  const [tab, setTab] = useState<SnippetId>('wordpress');
  const [testing, setTesting] = useState(false), [result, setResult] = useState<TestResult>();
  const code = snippet(tab, url, apiKey ?? 'PASTE_YOUR_API_KEY');
  const test = async () => { if (!apiKey) return; setTesting(true); setResult(undefined); try { setResult(await onTest(apiKey)); } catch { setResult({ ok: false, error: 'The test could not be sent. Check your internet and try again.' }); } setTesting(false); };
  return <div className="stack web-key">
    {apiKey ? <div className="notice" role="status"><strong>Your API key</strong>
      <span className="web-copy"><code>{apiKey}</code><CopyButton value={apiKey} label="API key" /></span>
      <span className="small muted">Copy it now. For safety it is shown only this once.</span></div>
      : <div className="web-lost"><p className="muted small">Your API key is hidden for safety. If you no longer have it, create a new one; the old key then stops working.</p><button type="button" className="btn" disabled={busy} onClick={onNewKey}>Create new key</button></div>}
    <div><h3 className="web-h">Add it to the website</h3>
      <p className="muted small">One key works for every form on the website.</p>
      {apiKey && <div className="web-copy web-dev"><span><strong>Someone else runs the website?</strong><small className="muted">Copy one message with the key and all steps, and send it to them.</small></span><CopyButton value={developerBrief(url, apiKey)} label="message for the website developer" /></div>}
      <div className="tabs" role="group" aria-label="Website type">{SNIPPETS.map(s => <button key={s.id} type="button" aria-current={tab === s.id || undefined} onClick={() => setTab(s.id)}>{s.label}</button>)}</div>
      <p className="small web-where">{SNIPPETS.find(s => s.id === tab)!.where}</p>
      <div className="web-code"><CopyButton value={code} label="code" /><pre tabIndex={0} aria-label="Website code">{code}</pre></div>
      <div className="field"><span className="small muted">Address that receives the enquiries</span><span className="web-copy"><code>{url}</code><CopyButton value={url} label="address" /></span></div>
    </div>
    <div><h3 className="web-h">Check that it works</h3>
      {apiKey ? <><p className="muted small">Sends one test enquiry with your key. It creates a lead called “Test enquiry” that you can delete.</p>
        <button type="button" className="btn primary" disabled={testing} onClick={test}>{testing ? 'Sending…' : 'Send test enquiry'}</button></>
        : <p className="muted small">Submit a form on your website. The enquiry appears in Leads within a few seconds.</p>}
      {result && (result.ok ? <p className="ok" role="status">{result.message} {result.leadId && <Link href={`/work/leads/${result.leadId}`}>Open the lead</Link>}</p> : <p className="err" role="alert">{result.error}</p>)}
    </div>
  </div>;
}
