'use client';
// Lead board. Moving a card calls the same server function as the lead page (crm_set_stage), so the database validates the stage, the caller's right to edit the
// lead and the stage's transition requirements. The card is only moved on screen after the server accepts it.
import { useState, useTransition } from 'react';
import Link from 'next/link';
import { totalByCurrency } from '../../lib/crm/money';
import { COLOR_HEX } from '../../lib/builder/pipeline';
import { Avatar } from '../ui/Avatar';
import { Icon } from '../ui/Icon';
import { isBookingStage } from '../../lib/crm/consult';
import { ConsultDialog } from '../crm/Consult';
import type { StageSettings } from '../../lib/workspace/types';

export type BoardCard = { id: string; stage: string; title: string; meta: string; summary: string | null; href: string;
  /** Extra facts the lead board shows. Custom lists leave them out. */
  owner?: string; tag?: string; amount?: { amount: number; currency: string }; due?: { text: string; tone: 'late' | 'today' | 'plain' } };
// Stages without a colour of their own go from light to dark blue, so the board reads left to right. White text is readable on all of them.
const RAMP = ['#6a7069', '#55806d', '#3f7a60', '#2b6a4e', '#1c5c42', '#134733'];
const shade = (i: number, n: number) => RAMP[n < 2 ? 0 : Math.round((i / (n - 1)) * (RAMP.length - 1))]!;
/** Generic board: columns are values of one field. `move` is a server action that decides (validates, authorizes) and may refuse; a card only moves on screen after it accepts. */
export function KanbanBoard({ stages, settings = {}, cards: initial, totals = {}, move: moveFn, noun = 'lead', addHref }: { stages: string[]; settings?: Record<string, StageSettings>; cards: BoardCard[]; totals?: Record<string, number>; move: (id: string, stage: string) => Promise<{ ok: true } | { ok: false; error: string }>; noun?: string; addHref?: string }) {
  const [leads, setLeads] = useState(initial); const [pending, start] = useTransition(); const [msg, setMsg] = useState<{ ok: boolean; text: string }>();
  const [q, setQ] = useState(''), [owner, setOwner] = useState('');
  const owners = [...new Set(leads.flatMap(l => l.owner ? [l.owner] : []))].sort();
  const shown = leads.filter(l => (!owner || l.owner === owner) && (!q.trim() || `${l.title} ${l.summary ?? ''}`.toLowerCase().includes(q.trim().toLowerCase())));
  const narrowed = !!owner || !!q.trim();
  const [over, setOver] = useState<string | null>(null), [drag, setDrag] = useState<string | null>(null);
  const [ask, setAsk] = useState<string | null>(null);
  const move = (id: string, stage: string) => { const cur = leads.find(l => l.id === id); if (!cur || cur.stage === stage) return;
    start(async () => { const r = await moveFn(id, stage); if (!r.ok) { setMsg({ ok: false, text: `${cur.title}: ${r.error}` }); return; } setLeads(ls => ls.map(l => (l.id === id ? { ...l, stage } : l))); setMsg({ ok: true, text: `${cur.title} moved to ${stage}.` }); if (noun === 'lead' && isBookingStage(stage)) setAsk(id); }); };
  return <div className="stack" style={{ gap: 10 }}>
    <div className="kb-bar"><div className="lt-search"><Icon name="search" size={16} /><input type="search" className="input" aria-label={`Find a ${noun} on this board`} placeholder={`Find a ${noun}`} value={q} onChange={e => setQ(e.target.value)} /></div>
      {owners.length > 1 && <select className="input" aria-label="Show one person's cards" value={owner} onChange={e => setOwner(e.target.value)}><option value="">Everyone</option>{owners.map(o => <option key={o}>{o}</option>)}</select>}
      <span className="muted small kb-tip">Drag a card to move it, or use the list on the card.</span></div>
    <div role="status" aria-live="polite">{msg && <p className={msg.ok ? 'ok' : 'err'}>{msg.text}</p>}</div>
    <div className="kanban kb">{stages.map((st, i) => { const col = shown.filter(l => l.stage === st); const set = settings[st] ?? {}; const money = col.flatMap(l => l.amount ? [l.amount] : []); return <section key={st} className={`kanban-col${over === st ? ' over' : ''}`} style={{ ['--stage' as string]: set.color && set.color !== 'gray' ? `color-mix(in srgb, ${COLOR_HEX[set.color]} 72%, #000)` : shade(i, stages.length) }} aria-label={`${st}, ${col.length} ${noun}(s)`}
      onDragOver={e => { e.preventDefault(); setOver(st); }} onDragLeave={() => setOver(o => (o === st ? null : o))} onDrop={e => { e.preventDefault(); setOver(null); if (drag) move(drag, st); setDrag(null); }}>
      <header className="kb-head"><strong>{st}</strong><span>{narrowed ? col.length : totals[st] ?? col.length}</span>{money.length > 0 && <small>{totalByCurrency(money, m => m.amount)}</small>}</header>
      {addHref && <Link className="kb-add" href={`${addHref}?stage=${encodeURIComponent(st)}`} aria-label={`Add ${noun} to ${st}`}><Icon name="plus" size={14} />Add {noun}</Link>}
      {(set.requires_assignee || set.requires_summary) && <span className="muted small">Needs {[set.requires_assignee && 'an assignee', set.requires_summary && 'a summary'].filter(Boolean).join(' and ')}</span>}
      {col.map(l => <div key={l.id} className="kanban-card" draggable onDragStart={e => { setDrag(l.id); e.dataTransfer.setData('text/plain', l.id); e.dataTransfer.effectAllowed = 'move'; }} onDragEnd={() => { setDrag(null); setOver(null); }}>
        <div className="kb-top"><Link href={l.href}>{l.title}</Link><Avatar name={l.title} size="sm" /></div>
        {l.summary && <span className="kb-sum">{l.summary.length > 90 ? `${l.summary.slice(0, 90)}…` : l.summary}</span>}
        {(l.amount || l.tag) && <div className="row between">{l.amount && <strong className="num">{totalByCurrency([l.amount], m => m.amount)}</strong>}{l.tag && <span className="badge">{l.tag}</span>}</div>}
        {(l.due || l.meta) && <div className="kb-foot">{l.due && <span className={`due ${l.due.tone}`}><Icon name="clock" size={13} />{l.due.text}</span>}{l.meta && <span className="muted">{l.meta}</span>}</div>}
        <label className="sr-only" htmlFor={`mv-${l.id}`}>Move {l.title} to</label>
        <select id={`mv-${l.id}`} className="input" value={l.stage} disabled={pending} onChange={e => move(l.id, e.target.value)}>{stages.map(s => <option key={s}>{s}</option>)}</select>
      </div>)}
      {col.length === 0 && <span className="muted small">No {noun}s</span>}
      {!narrowed && (totals[st] ?? 0) > col.length && <span className="muted small">Showing the latest {col.length} of {totals[st]}. Open the list to see all.</span>}
    </section>; })}</div>
    {noun === 'lead' && <ConsultDialog leadId={ask ?? ''} open={ask !== null} onClose={() => setAsk(null)} allowLater />}
  </div>;
}
