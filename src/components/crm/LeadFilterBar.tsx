'use client';
import { createContext, useContext, useEffect, useRef, useState, useTransition, type ReactNode } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Icon } from '../ui/Icon';
import { LEAD_SOURCES, SOURCE_LABEL, type LeadListParams } from '../../lib/crm/types';
import { leadFilterCount } from '../../lib/crm/validate';

type MemberOption = { userId: string; email: string };
type Props = { params: LeadListParams; members: MemberOption[]; currentUserId: string; timeZone: string; stages: string[]; counts: Record<string, number> | null; children: ReactNode };
type Ctx = { shown: boolean; toggle: () => void; n: number; q: string; formKey: string };
const FilterCtx = createContext<Ctx | null>(null);
const FORM = 'lead-filter-form';

/** The Filters button and search box for the top of the list. They belong to the filter form, so a search keeps the ticked filters. */
export function FilterTools() {
  const c = useContext(FilterCtx); if (!c) return null;
  return <>
    <button type="button" className={`btn sm${c.shown ? ' on' : ''}`} onClick={c.toggle} aria-expanded={c.shown} aria-controls="lead-filters"><Icon name="filter" size={15} />Filters{c.n > 0 && <span className="count">{c.n}</span>}</button>
    <span className="lt-search"><Icon name="search" size={15} /><input key={c.formKey} form={FORM} name="q" type="search" className="input" defaultValue={c.q} placeholder="Search name, phone or email" aria-label="Search leads" /></span>
  </>;
}

/** The lead list with a filter panel on its left, like a classic CRM. Ticking a box filters at once; typed boxes filter on Enter or Apply.
 * The panel can be hidden (remembered in this browser); on a phone it starts hidden and opens from the Filters button. */
export function LeadFilterBar({ params, members, currentUserId, timeZone, stages, counts, children }: Props) {
  const router = useRouter(); const form = useRef<HTMLFormElement>(null); const [pending, start] = useTransition();
  const [open, setOpen] = useState<'auto' | 'open' | 'closed'>('auto');
  const [narrow, setNarrow] = useState(false); useEffect(() => { const m = matchMedia('(max-width: 860px)'); setNarrow(m.matches); const on = () => setNarrow(m.matches); m.addEventListener('change', on); return () => m.removeEventListener('change', on); }, []);
  const shown = open === 'open' || (open === 'auto' && !narrow);
  useEffect(() => { try { const v = localStorage.getItem('lead-filters'); if (v === 'closed' && matchMedia('(min-width: 861px)').matches) setOpen('closed'); } catch {} }, []);
  const toggle = () => { const small = matchMedia('(max-width: 860px)').matches; const next = open === 'open' || (open === 'auto' && !small) ? 'closed' : 'open'; setOpen(next); if (!small) try { localStorage.setItem('lead-filters', next); } catch {} };
  const apply = () => { const f = form.current; if (!f) return; const u = new URLSearchParams(); for (const [k, v] of new FormData(f)) { const s = String(v).trim(); if (s) u.append(k, s); } const q = u.toString(); start(() => router.push(q ? `/work/leads?${q}` : '/work/leads')); };
  const auto = { onChange: (e: React.ChangeEvent<HTMLElement>) => { if (!(e.target instanceof HTMLInputElement && ['search', 'text', 'date'].includes(e.target.type))) apply(); } };
  const n = leadFilterCount(params), chosenStages = params.stages?.length ? params.stages : params.stage ? [params.stage] : [], chosenSources = params.sources?.length ? params.sources : params.source ? [params.source] : [];
  const [find, setFind] = useState('');
  /** One filter: a box to tick that opens its choices. Unticking it clears those choices, and refreshes the list if it was filtering. */
  const group = (title: string, active: number, body: ReactNode) => <details className="lf-group" open={active > 0} hidden={!` ${title.toLowerCase()}`.includes(` ${find.trim().toLowerCase()}`) /* from the start of a word, so "tag" does not find Stage */}>
    <summary onClick={e => { const d = e.currentTarget.parentElement as HTMLDetailsElement; if (!d.open) return; for (const f of d.querySelectorAll<HTMLInputElement | HTMLSelectElement>('input,select')) { if (f instanceof HTMLInputElement && ['checkbox', 'radio'].includes(f.type)) f.checked = false; else f.value = ''; } if (active > 0) { e.preventDefault(); apply(); } }}>
      <span className="lf-box" aria-hidden="true"><Icon name="tick" size={12} /></span><span className="lf-name">{title}</span>{active > 1 && <span className="count">{active}</span>}</summary><div className="lf-opts">{body}</div></details>;
  const radios = (name: string, title: string, value: string | null | undefined, options: [string, string][]) => group(title, value ? 1 : 0,
    <fieldset><legend className="sr-only">{title}</legend>{options.map(([v, l]) => <label key={v} className="chk"><input type="radio" name={name} value={v} defaultChecked={(value ?? '') === v} />{l}</label>)}</fieldset>);
  const range = (title: string, from: string, to: string, a?: string | null, b?: string | null) => group(title, (a ? 1 : 0) + (b ? 1 : 0), <div className="lf-dates">
    <label>From<input className="input" type="date" name={from} defaultValue={a ?? ''} /></label><label>To<input className="input" type="date" name={to} defaultValue={b ?? ''} /></label></div>);
  const key = JSON.stringify(params);

  return <FilterCtx.Provider value={{ shown, toggle, n, q: params.q ?? '', formKey: key }}>
    <div className="lt-wrap" data-filters={open}>
      <aside className="lt-filters" id="lead-filters" aria-label="Filters">
        <form id={FORM} key={key} ref={form} method="get" action="/work/leads" role="search" aria-label="Filter leads" aria-busy={pending} onSubmit={e => { e.preventDefault(); apply(); }} {...auto}>
          <div className="lf-head"><h2>Filter leads by</h2>{n > 0 && <Link className="small" href={`/work/leads${params.q ? `?q=${encodeURIComponent(params.q)}` : ''}`}>Clear all</Link>}</div>
          {params.sort && params.sort !== 'created' && <input type="hidden" name="sort" value={params.sort} />}{params.dir === 'asc' && <input type="hidden" name="dir" value="asc" />}
          <div className="lf-find lt-search"><Icon name="search" size={15} /><input type="search" className="input" placeholder="Find a filter" aria-label="Find a filter" value={find} onChange={e => setFind(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') e.preventDefault(); }} /></div>
          <div className="lf-scroll">
          <h3>Work on the lead</h3>
          {radios('todo', 'Next to-do', params.todo, [['', 'Any time'], ['late', 'Late'], ['today', 'Today'], ['upcoming', 'Coming up']])}
          {radios('followup', 'Has a to-do', params.followup, [['', 'Any'], ['open', 'Yes'], ['none', 'No']])}
          {radios('calls', 'Calls', params.calls, [['', 'Any'], ['never', 'Never called'], ['called', 'Called at least once']])}
          {radios('converted', 'Became a deal', params.converted, [['', 'Any'], ['yes', 'Yes'], ['no', 'No']])}
          {range('Last changed', 'updatedFrom', 'updatedTo', params.updatedFrom, params.updatedTo)}
          <h3>Filter by fields</h3>
          {group('Stage', chosenStages.length, <fieldset><legend className="sr-only">Stage</legend>{stages.map(s => <label key={s} className="chk"><input type="checkbox" name="stage" value={s} defaultChecked={chosenStages.includes(s)} /><span className="grow">{s}</span>{counts && <span className="num">{counts[s] ?? 0}</span>}</label>)}</fieldset>)}
          {group('Source', chosenSources.length, <fieldset><legend className="sr-only">Source</legend>{LEAD_SOURCES.map(s => <label key={s} className="chk"><input type="checkbox" name="source" value={s} defaultChecked={chosenSources.includes(s)} />{SOURCE_LABEL[s]}</label>)}</fieldset>)}
          {group('Owner', params.assignee ? 1 : 0, <><label className="sr-only" htmlFor="lf-owner">Owner</label><select id="lf-owner" name="assignee" className="input" defaultValue={params.assignee ?? ''}>
            <option value="">Anyone</option><option value="me">Me</option><option value="unassigned">Nobody yet</option>{members.filter(m => m.userId !== currentUserId).map(m => <option key={m.userId} value={m.userId}>{m.email}</option>)}</select></>)}
          {radios('phone', 'Phone number', params.phone, [['', 'Any'], ['present', 'Has one'], ['missing', 'None']])}
          {radios('email', 'Email', params.email, [['', 'Any'], ['present', 'Has one'], ['missing', 'None']])}
          {group('Tag', params.tag ? 1 : 0, <><label className="sr-only" htmlFor="lf-tag">Tag</label><input id="lf-tag" className="input" type="text" name="tag" defaultValue={params.tag ?? ''} maxLength={30} placeholder="For example VIP" /></>)}
          {group('Campaign or ad', params.campaign ? 1 : 0, <><label className="sr-only" htmlFor="lf-camp">Campaign or ad</label><input id="lf-camp" className="input" type="text" name="campaign" defaultValue={params.campaign ?? ''} maxLength={80} placeholder="Part of the name" /></>)}
          {range('Date added', 'createdFrom', 'createdTo', params.createdFrom, params.createdTo)}
          </div>
          <div className="lf-foot"><button type="submit" className="btn primary sm" disabled={pending}>{pending ? 'Filtering' : 'Apply'}</button><span className="hint">Dates in {timeZone}</span></div>
        </form>
      </aside>
      <div className="lt-main">{children}</div>
    </div>
  </FilterCtx.Provider>;
}
