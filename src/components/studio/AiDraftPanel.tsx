'use client';
// Describe an automation to Optezen AI. The model only ever PROPOSES: the proposal opens in this editor, unsaved, for changes and a normal save/publish (see docs/BUILDER_STUDIO.md).
import { useRef, useState } from 'react';
import Link from 'next/link';
import { Icon } from '../ui/Icon';
import { readTurn } from '../../lib/ai/clientStream';
import type { ProposalView } from '../../app/(app)/assistant/actions';

const EXAMPLES = ['When a website lead arrives, assign it in rotation and create a call task for tomorrow', 'When a task is completed, notify the lead’s assignee', 'If a lead has no assignee after the first day, remind the team'];

export function AiDraftPanel({ available, dirty, onClose }: { available: boolean; dirty: boolean; onClose: () => void }) {
  const [text, setText] = useState(''); const [busy, setBusy] = useState(false); const [err, setErr] = useState<string | null>(null);
  const [out, setOut] = useState<{ text: string; proposals: ProposalView[] } | null>(null); const abort = useRef<AbortController | null>(null);
  async function send() {
    const message = text.trim(); if (!message || busy) return; setBusy(true); setErr(null); setOut(null);
    const ac = new AbortController(); abort.current = ac;
    try {
      const res = await fetch('/api/ai/stream', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ conversationId: null, message: `Create an automation: ${message}`, requestId: crypto.randomUUID() }), signal: ac.signal });
      if (!(res.headers.get('content-type') ?? '').includes('text/event-stream')) { const b = await res.json().catch(() => null) as { error?: { message: string } } | null; setErr(b?.error?.message ?? 'The assistant is not available right now.'); return; }
      const t = await readTurn(res, () => {});
      if (t.error) setErr(t.error.message); else setOut({ text: t.text, proposals: (t.cards.proposals as ProposalView[]).filter(p => p.kind === 'workflow') });
    } catch (e) { setErr((e as Error).name === 'AbortError' ? 'Cancelled. Nothing was changed.' : 'Could not reach the assistant. Check your connection and try again.'); }
    finally { setBusy(false); abort.current = null; }
  }
  return <>
    <div className="ed-head"><h2>Ask AI</h2><button type="button" className="btn quiet icon-only" aria-label="Close" onClick={onClose}><Icon name="close" /></button></div>
    {!available ? <p className="notice" role="note"><strong>The assistant is not set up.</strong> You can still add the steps yourself.</p> : <>
      <p className="muted">Say what you want in your own words. You can change it before you save.</p>
      <div className="field"><label htmlFor="ai-text">What should this automation do?</label><textarea id="ai-text" className="input" rows={4} maxLength={1500} value={text} onChange={e => setText(e.target.value)} placeholder="When a website lead arrives, give it to the next salesperson and remind them to call tomorrow." /></div>
      <div className="row"><button type="button" className="btn primary" disabled={busy || !text.trim()} onClick={send}>{busy ? 'Working…' : 'Make it for me'}</button>{busy && <button type="button" className="btn" onClick={() => abort.current?.abort()}>Cancel</button>}</div>
      {!out && !busy && <div className="stack" style={{ gap: 6 }}><span className="muted small">Examples</span>{EXAMPLES.map(x => <button key={x} type="button" className="btn ai-example" onClick={() => setText(x)}>{x}</button>)}</div>}
      <div aria-live="polite" className="stack" style={{ gap: 10 }}>
        {err && <p className="err" role="alert">{err}</p>}
        {out && <>
          {out.text && <p>{out.text}</p>}
          {out.proposals.length === 0 && <p className="muted">That did not work out. Say what starts it and what should happen.</p>}
          {out.proposals.map(p => { const pay = p.payload as { summary?: string; preview?: unknown }; const lines = Array.isArray(pay.preview) ? (pay.preview as unknown[]).filter((x): x is string => typeof x === 'string') : [];
            return <div key={p.id} className="proposal" role="group" aria-label={`Proposed automation: ${p.title}`}><strong>{p.title}</strong>{pay.summary && <p className="muted">{pay.summary}</p>}{lines.length > 0 && <ul>{lines.map(l => <li key={l}>{l}</li>)}</ul>}
              {dirty && <p className="notice" role="note">Opening this replaces the steps you have now. Save first if you want to keep them.</p>}
              <Link className="btn primary" href={`/automations/new?proposal=${p.id}`}>Open it</Link></div>; })}
        </>}
      </div></>}
  </>;
}
