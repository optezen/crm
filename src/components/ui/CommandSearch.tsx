'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Dialog } from './Dialog';
export type CommandItem = { label: string; href: string };
/** Keyboard page switcher (Ctrl or Cmd + K). It has no button: the sidebar is the visible way to get around. */
export function CommandSearch({ items }: { items: CommandItem[] }) {
  const [open, setOpen] = useState(false); const [q, setQ] = useState(''); const router = useRouter();
  useEffect(() => { const k = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && e.key === 'k') { e.preventDefault(); setOpen(o => !o); } }; addEventListener('keydown', k); return () => removeEventListener('keydown', k); }, []);
  const uniqueItems = [...new Map(items.map(item => [item.href, item])).values()];
  const hits = uniqueItems.filter(i => i.label.toLowerCase().includes(q.toLowerCase()));
  const go = (href: string) => { setOpen(false); setQ(''); router.push(href); };
  return <Dialog open={open} onClose={() => setOpen(false)} label="Go to a page">
      <label className="sr-only" htmlFor="cmd-q">Go to a page</label>
      <input id="cmd-q" className="input" autoFocus placeholder="Go to a page" value={q} onChange={e => setQ(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && hits[0]) go(hits[0].href); }} />
      <ul className="results">{hits.map(h => <li key={h.href}><a href={h.href} onClick={e => { e.preventDefault(); go(h.href); }}>{h.label}</a></li>)}</ul>
      {hits.length === 0 && <p className="muted">No matches.</p>}
    </Dialog>;
}
