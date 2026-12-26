'use client';
import type { ReactNode } from 'react';
import { Icon } from '../ui/Icon';

/** One filter in a panel: a box to tick that opens its choices. Unticking it clears those choices, and refreshes the list if it was filtering. */
export function FilterBox({ title, active, find, onClear, children }: { title: string; active: number; find: string; onClear: () => void; children: ReactNode }) {
  return <details className="lf-group" open={active > 0} hidden={!` ${title.toLowerCase()}`.includes(` ${find.trim().toLowerCase()}`) /* from the start of a word, so "tag" does not find Stage */}>
    <summary onClick={e => { const d = e.currentTarget.parentElement as HTMLDetailsElement; if (!d.open) return; for (const f of d.querySelectorAll<HTMLInputElement | HTMLSelectElement>('input,select')) { if (f instanceof HTMLInputElement && ['checkbox', 'radio'].includes(f.type)) f.checked = false; else f.value = ''; } if (active > 0) { e.preventDefault(); onClear(); } }}>
      <span className="lf-box" aria-hidden="true"><Icon name="tick" size={12} /></span><span className="lf-name">{title}</span>{active > 1 && <span className="count">{active}</span>}</summary><div className="lf-opts">{children}</div></details>;
}
/** Narrows a long panel to the filters whose name matches. */
export function FindFilter({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return <div className="lf-find lt-search"><Icon name="search" size={15} /><input type="search" className="input" placeholder="Find a filter" aria-label="Find a filter" value={value} onChange={e => onChange(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') e.preventDefault(); }} /></div>;
}
