import type { ReactNode } from 'react';
import { NavLink } from '../ui/NavLink';
import { SideToggle } from '../ui/SideToggle';
import { CommandSearch, type CommandItem } from '../ui/CommandSearch';

export type NavGroup = { title: string; links: { label: string; href: string }[] };
/** The page frame: skip link, sidebar (desktop), menu bar + bottom tabs (phones), search and slots. Presentational only, so the real layout and the browser-test fixtures render the same markup. */
export function AppShell({ businessName, groups, planned, unread, items, signOut, ai, children }: { businessName: string; groups: NavGroup[]; planned: string[]; unread: number; items: CommandItem[]; signOut: () => Promise<void>; ai: ReactNode; children: ReactNode }) {
  const available = new Set(groups.flatMap(group => group.links.map(link => link.href)));
  const nav = (id: string, label: string) => <nav className="nav" aria-label={label} id={id}>{groups.map(g => g.title === 'Customize workspace'
    ? <details key={g.title} className="navgroup" style={{ marginTop: 4 }}><summary className="eyebrow" style={{ cursor: 'pointer', listStyle: 'none', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}><span>{g.title}</span><span>▾</span></summary><div style={{ display: 'flex', flexDirection: 'column', gap: 2, paddingLeft: 4 }}>{g.links.map(l => <NavLink key={l.href} href={l.href}>{l.label}</NavLink>)}</div></details>
    : <div key={g.title} className="navgroup"><span className="eyebrow">{g.title}</span>{g.links.map(l => <NavLink key={l.href} href={l.href}>{l.label}</NavLink>)}</div>)}
    {planned.length > 0 && <div className="navgroup"><span className="eyebrow">Coming later</span>{planned.map(m => <span key={m} className="planned">{m}<span className="tag">Planned</span></span>)}</div>}</nav>;
  return <div className="shell zcrm">
    <a className="skip" href="#main">Skip to content</a>
    <aside className="side"><div className="brandrow"><div className="brand">{businessName}<small>Optezen</small></div><SideToggle /></div>{nav('nav-side', 'Workspace')}<form action={signOut} style={{ marginTop: 'auto' }}><button className="btn" style={{ width: '100%' }}>Sign out</button></form></aside>
    <header className="mbar"><span className="brand">{businessName}</span>
      <details className="mmenu"><summary aria-label="Open menu">Menu</summary><div className="mmenu-body">{nav('nav-mobile', 'Workspace menu')}<form action={signOut}><button className="btn" style={{ width: '100%' }}>Sign out</button></form></div></details></header>
    <main className="main" id="main" tabIndex={-1}>
      <div className="topbar"><form action="/search" method="get" role="search" className="searchbox"><label className="sr-only" htmlFor="gs">Search</label><input id="gs" name="q" type="search" className="input" placeholder="Search leads, tasks, invoices…" minLength={2} maxLength={80} /></form>
        <div className="topbar-actions">
          <details style={{ position: 'relative' }}>
            <summary className="btn primary topbar-btn" style={{ listStyle: 'none', cursor: 'pointer' }}>+ Quick Create</summary>
            <div className="card stack" style={{ position: 'absolute', right: 0, top: 'calc(100% + 6px)', minWidth: 190, zIndex: 50, padding: 8, gap: 4 }}>
              {available.has('/work/leads') && <a className="btn" style={{ textAlign: 'left' }} href="/work/leads/new">+ New Lead</a>}
              <a className="btn" style={{ textAlign: 'left' }} href="/work/deals">+ New Deal</a>
              <a className="btn" style={{ textAlign: 'left' }} href="/work/accounts">+ New Account</a>
              {available.has('/builder/blueprints') && <a className="btn" style={{ textAlign: 'left' }} href="/builder/blueprints/new">+ New Blueprint</a>}
              {available.has('/builder/schedules') && <a className="btn" style={{ textAlign: 'left' }} href="/builder/schedules/new">+ New Schedule</a>}
            </div>
          </details>
          {ai}<CommandSearch items={items} />
        </div></div>
      {children}</main>
    <nav className="tabbar" aria-label="Quick navigation"><a href="/work">Home</a><a href="/tasks">Follow-ups</a><a href="/search">Search</a><a href="/notifications">Alerts{unread > 0 ? ` (${unread})` : ''}</a></nav>
  </div>;
}
