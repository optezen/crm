import Link from 'next/link';
import type { ReactNode } from 'react';
import { CommandSearch, type CommandItem } from '../ui/CommandSearch';
import { Icon, type IconName } from '../ui/Icon';
import { Menu } from '../ui/Menu';
import { NavLink } from '../ui/NavLink';
import { SideToggle } from '../ui/SideToggle';
import { ThemeToggle } from '../ui/ThemeToggle';
import { SideNav, type NavGroup } from './SideNav';

export type { NavGroup };
export type ShellProps = { businessName: string; groups: NavGroup[]; settings: NavGroup[]; create: { label: string; href: string; icon: IconName }[]; unread: number; items: CommandItem[]; user: { name: string; role: string }; signOut: () => Promise<void>; ai: ReactNode; children: ReactNode };

/** The application frame: skip link, sidebar (desktop), top bar, and a menu plus bottom tabs on phones. Presentational only, so the real layout and the browser-test fixtures render the same markup. */
export function AppShell({ businessName, groups, settings, create, unread, items, user, signOut, ai, children }: ShellProps) {
  const initial = (businessName.trim()[0] ?? 'O').toUpperCase();
  const brand = <Link className="brand" href="/work" title={businessName}><span className="mark" aria-hidden="true">{initial}</span><span className="bn">{businessName}</span></Link>;
  const dot = unread > 0 && <span className="dot" aria-hidden="true" data-count={unread > 99 ? '99+' : unread} />;
  const alerts = `Notifications${unread > 0 ? ` (${unread} unread)` : ''}`;
  return <div className="shell">
    <a className="skip" href="#main">Skip to content</a>
    <aside className="side">
      <div className="brandrow">{brand}</div>
      <SideNav id="nav-side" label="Workspace" groups={groups} settings={settings} />
      <div className="side-foot">{settings.length > 0 && <div className="nav"><NavLink href="/builder/home" icon="settings">Settings</NavLink></div>}<SideToggle /></div>
    </aside>
    <div className="page">
      <header className="topbar">
        <div className="mbar">
          <Menu label="Open menu" align="left" buttonClass="btn quiet icon-only" summary={<Icon name="menu" size={20} />}>
            <SideNav id="nav-mobile" label="Workspace menu" groups={groups} settings={settings} />
            {settings.length > 0 && <div className="nav"><hr /><NavLink href="/builder/home" icon="settings">Settings</NavLink></div>}
          </Menu>{brand}</div>
        <form action="/search" method="get" role="search" className="searchbox"><Icon name="search" size={16} /><label className="sr-only" htmlFor="gs">Search</label><input id="gs" name="q" type="search" className="input" placeholder="Search leads, tasks and invoices" minLength={2} maxLength={80} /></form>
        <div className="topbar-actions">
          {create.length > 0 && <Menu label="Create" summary={<><Icon name="plus" size={16} /><span className="lbl">Create</span></>}>{create.map(c => <Link key={c.href} href={c.href}><Icon name={c.icon} size={16} />{c.label}</Link>)}</Menu>}
          {ai}
          <Link className="btn quiet icon-only has-dot hide-sm" href="/notifications" aria-label={alerts} title={alerts}><Icon name="bell" />{dot}</Link>
          <Menu label="Your account" buttonClass="btn quiet icon-only" summary={<span className="avatar" aria-hidden="true">{(user.name[0] ?? 'U').toUpperCase()}</span>}>
            <div className="menu-head"><strong>{user.name}</strong>{user.role}</div><hr />
            <Link href="/account"><Icon name="lead" />Account</Link>
            <ThemeToggle /><hr />
            <form action={signOut}><button><Icon name="signout" />Sign out</button></form>
          </Menu>
        </div>
      </header>
      <main className="main" id="main" tabIndex={-1}>{children}</main>
    </div>
    <CommandSearch items={items} />
    <nav className="tabbar" aria-label="Quick navigation">
      <Link href="/work"><Icon name="home" size={20} />Home</Link><Link href="/tasks"><Icon name="check" size={20} />Follow-ups</Link><Link href="/search"><Icon name="search" size={20} />Search</Link><Link href="/notifications" aria-label={alerts.replace('Notifications', 'Alerts')}><Icon name="bell" size={20} />Alerts{dot}</Link>
    </nav>
  </div>;
}
