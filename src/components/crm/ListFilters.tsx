'use client';
import { createContext, useContext, useEffect, useRef, useState, useTransition, type ChangeEvent, type ReactNode } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Icon } from '../ui/Icon';
import { FilterBox, FindFilter } from './FilterBox';

/** One folding section of the panel. `pick` is a short list of choices, `select` a long one. */
export type FilterGroup =
  | { kind: 'pick' | 'select'; name: string; title: string; value: string; options: [string, string][] }
  | { kind: 'text'; name: string; title: string; value: string; placeholder?: string }
  | { kind: 'dates'; title: string; from: string; to: string; a: string; b: string };

type Ctx = { shown: boolean; toggle: () => void; n: number; q: string; formId: string; formKey: string; panelId: string; placeholder: string; what: string };
const FilterCtx = createContext<Ctx | null>(null);
const active = (g: FilterGroup) => (g.kind === 'dates' ? (g.a ? 1 : 0) + (g.b ? 1 : 0) : g.value ? 1 : 0);

/** The Filters button and search box that sit in the list's toolbar. The search box belongs to the filter form, so a search keeps the chosen filters. */
export function ListFilterTools() {
  const c = useContext(FilterCtx); if (!c) return null;
  return <>
    <button type="button" className={`btn sm${c.shown ? ' on' : ''}`} onClick={c.toggle} aria-expanded={c.shown} aria-controls={c.panelId}><Icon name="filter" size={15} />Filters{c.n > 0 && <span className="count">{c.n}</span>}</button>
    <span className="lt-search"><Icon name="search" size={15} /><input key={c.formKey} form={c.formId} name="q" type="search" className="input" defaultValue={c.q} placeholder={c.placeholder} aria-label={`Search ${c.what}`} /></span>
  </>;
}

/** Filter panel to the left of a list. Choosing filters at once; typed boxes filter on Enter or Apply. `startClosed` lists use the full width until someone opens the panel. `boxed` gives it the lead list's look: a box to tick for each filter, and a search for finding one. */
export function ListFilters({ what, path, q, placeholder, groups, keep, clearHref, startClosed, boxed, children }: {
  what: string; path: string; q: string; placeholder: string; groups: FilterGroup[]; keep: Record<string, string>; clearHref: string; startClosed?: boolean; boxed?: boolean; children: ReactNode;
}) {
  const router = useRouter(); const form = useRef<HTMLFormElement>(null); const [pending, start] = useTransition();
  const n = groups.reduce((t, g) => t + active(g), 0), store = `${what}-filters`, formId = `${what}-filter-form`, panelId = `${what}-filters`;
  const [open, setOpen] = useState<'auto' | 'open' | 'closed'>(startClosed && n === 0 ? 'closed' : 'auto');
  const [narrow, setNarrow] = useState(false); const [find, setFind] = useState('');
  useEffect(() => { const m = matchMedia('(max-width: 860px)'); setNarrow(m.matches); const on = () => setNarrow(m.matches); m.addEventListener('change', on); return () => m.removeEventListener('change', on); }, []);
  useEffect(() => { try { const v = localStorage.getItem(store); if ((v === 'closed' || v === 'open') && matchMedia('(min-width: 861px)').matches) setOpen(v); } catch {} }, [store]);
  const shown = open === 'open' || (open === 'auto' && !narrow);
  const toggle = () => { const small = matchMedia('(max-width: 860px)').matches; const next = open === 'open' || (open === 'auto' && !small) ? 'closed' : 'open'; setOpen(next); if (!small) try { localStorage.setItem(store, next); } catch {} };
  const apply = () => { const f = form.current; if (!f) return; const u = new URLSearchParams(); for (const [k, v] of new FormData(f)) { const s = String(v).trim(); if (s) u.append(k, s); } const s = u.toString(); start(() => router.push(s ? `${path}?${s}` : path)); };
  const onChange = (e: ChangeEvent<HTMLFormElement>) => { const t = e.target as unknown as HTMLElement; if (!(t instanceof HTMLInputElement && ['search', 'text', 'date'].includes(t.type))) apply(); };
  const key = JSON.stringify([q, groups, keep]);

  const body = (g: FilterGroup) => {
    if (g.kind === 'dates') return <div className="lf-dates"><label>From<input className="input" type="date" name={g.from} defaultValue={g.a} /></label><label>To<input className="input" type="date" name={g.to} defaultValue={g.b} /></label></div>;
    if (g.kind === 'text') return <input className="input" type="text" name={g.name} aria-label={g.title} defaultValue={g.value} maxLength={80} placeholder={g.placeholder} />;
    if (g.kind === 'select') return <select className="input" name={g.name} aria-label={g.title} defaultValue={g.value}>{g.options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>;
    return <fieldset><legend className="sr-only">{g.title}</legend>{g.options.map(([v, l]) => <label key={v} className="chk"><input type="radio" name={g.name} value={v} defaultChecked={g.value === v} />{l}</label>)}</fieldset>;
  };

  return <FilterCtx.Provider value={{ shown, toggle, n, q, formId, formKey: key, panelId, placeholder, what }}>
    <div className="lt-wrap" data-filters={open}>
      <aside className="lt-filters" id={panelId} aria-label="Filters">
        <form id={formId} key={key} ref={form} method="get" action={path} role="search" aria-label={`Filter ${what}`} aria-busy={pending} onSubmit={e => { e.preventDefault(); apply(); }} onChange={onChange}>
          <div className="lf-head"><h2>Filter {what} by</h2>{n > 0 && <Link className="small" href={clearHref}>Clear all</Link>}</div>
          {Object.entries(keep).map(([k, v]) => v && <input key={k} type="hidden" name={k} value={v} />)}
          {boxed ? <><FindFilter value={find} onChange={setFind} /><div className="lf-scroll">{groups.map(g => <FilterBox key={g.title} title={g.title} active={active(g)} find={find} onClear={apply}>{body(g)}</FilterBox>)}</div></> : groups.map((g, i) => <details key={g.title} className="lf-group" open={i < 2 || active(g) > 0}>
            <summary><span>{g.title}</span>{active(g) > 0 && <span className="count">{active(g)}</span>}<Icon name="down" size={14} /></summary><div className="lf-opts">{body(g)}</div></details>)}
          <div className="lf-foot"><button type="submit" className="btn primary sm" disabled={pending}>{pending ? 'Filtering' : 'Apply'}</button></div>
        </form>
      </aside>
      <div className="lt-main">{children}</div>
    </div>
  </FilterCtx.Provider>;
}
