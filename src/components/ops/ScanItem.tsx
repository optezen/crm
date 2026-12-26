'use client';
import { useState } from 'react';
import { Dialog } from '../ui/Dialog';
import { Icon } from '../ui/Icon';
import { useCodeCamera } from './useCodeCamera';

/** Scan items onto a bill one after another. The camera starts again by itself after each one. */
export function ScanItem({ items, onItem, disabled }: { items: { id: string; name: string; sku?: string }[]; onItem: (id: string) => void; disabled?: boolean }) {
  const [open, setOpen] = useState(false), [code, setCode] = useState(''), [last, setLast] = useState<{ ok: boolean; text: string } | null>(null);
  const take = (raw: string) => { const q = raw.trim().toLowerCase(), hit = items.find(i => i.sku?.toLowerCase() === q); setCode(''); if (hit) onItem(hit.id); setLast(hit ? { ok: true, text: `Added ${hit.name}.` } : { ok: false, text: `No item has the code “${raw.trim()}”.` }); return !!hit; };
  const cam = useCodeCamera(open, raw => { take(raw); setTimeout(() => { if (document.querySelector('dialog[open] .scan-item')) void cam.start(); }, 900); });
  return <><button type="button" className="btn" disabled={disabled} onClick={() => { setOpen(true); setLast(null); }}><Icon name="scan" size={16} />Scan item</button>
    <Dialog open={open} onClose={() => setOpen(false)} label="Scan items onto this bill"><div className="dlg-head"><h2>Scan items</h2><button type="button" className="btn quiet icon-only" aria-label="Close" onClick={() => setOpen(false)}><Icon name="close" /></button></div>
      <div className="stack scan-item" style={{ gap: 14 }}><div className="row between"><span className="muted small">Each scan adds one. Scan again for two.</span><button type="button" className="btn sm" onClick={cam.active ? cam.stop : cam.start}>{cam.active ? 'Stop camera' : 'Use camera'}</button></div>
        {cam.active && <div className="scan-cam"><video ref={cam.video} muted playsInline /><i aria-hidden="true" /></div>}{cam.status && <p className="muted small">{cam.status}</p>}
        <div className="field"><label htmlFor="scan-item-code">Code or SKU</label><input id="scan-item-code" className="input" autoFocus value={code} placeholder="Scan or type, then press Enter" onChange={e => setCode(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); if (code.trim()) take(code); } }} /></div>
        {last && <p className={last.ok ? 'ok' : 'err'} role="status">{last.text}</p>}<div className="row"><button type="button" className="btn primary" onClick={() => setOpen(false)}>Done</button></div></div></Dialog></>;
}
