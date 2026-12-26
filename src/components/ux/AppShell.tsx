import Link from 'next/link';
import type { ReactNode } from 'react';
import { CommandSearch, type CommandItem } from '../ui/CommandSearch';
import { BrandMark } from '../ui/BrandMark';
import { Icon, Tile, type IconName } from '../ui/Icon';
import { Menu } from '../ui/Menu';
import { NavLink } from '../ui/NavLink';
import { toneFor } from '../ui/look';
import { SideToggle } from '../ui/SideToggle';
import { ThemeToggle } from '../ui/ThemeToggle';
import { SideNav, type NavGroup } from './SideNav';

export type { NavGroup };
export type ShellProps = { businessName: string; logo?: string; groups: NavGroup[]; settings: NavGroup[]; create: { label: string; href: string; icon: IconName }[]; unread: number; items: CommandItem[]; user: { name: string; role: string }; signOut: () => Promise<void>; ai: ReactNode; children: ReactNode };

/** The application frame: skip link, sidebar (desktop), top bar, and a menu plus bottom tabs on phones. Presentational only, so the real layout and the browser-test fixtures render the same markup. */
export function AppShell({ businessName, logo, groups, settings, create, unread, items, user, signOut, ai, children }: ShellProps) {
  const brand = <Link className="brand" href="/work" title={businessName}><BrandMark name={businessName} logo={logo} /><span className="bn">{businessName}</span></Link>;
  const workspace = <div className="ws"><BrandMark name={businessName} logo={logo} /><span><strong title={businessName}>{businessName}</strong><small>{user.role}</small></span></div>;
  const dot = unread > 0 && <span className="dot" aria-hidden="true" data-count={unread > 99 ? '99+' : unread} />;
  const alerts = `Notifications${unread > 0 ? ` (${unread} unread)` : ''}`;
  return <div className="shell">
    <a className="skip" href="#main">Skip to content</a>
    <aside className="side">
      <div className="brandrow">{brand}</div>
      <SideNav id="nav-side" label="Workspace" groups={groups} settings={settings} />
      <div className="side-foot">{settings.length > 0 && <div className="nav"><NavLink href="/builder/home" icon="settings" tone="plain">Settings</NavLink></div>}<SideToggle /><small className="by">Powered by <b>Optezen</b></small></div>
    </aside>
    <div className="page">
      <header className="topbar">
        <div className="mbar">
          <Menu label="Open menu" align="left" buttonClass="btn quiet icon-only" summary={<Icon name="menu" size={20} />}>
            {workspace}
            <SideNav id="nav-mobile" label="Workspace menu" groups={groups} settings={settings} />
            {settings.length > 0 && <div className="nav"><hr /><NavLink href="/builder/home" icon="settings" tone="plain">Settings</NavLink></div>}
          </Menu>{brand}</div>
        <form action="/search" method="get" role="search" className="searchbox"><Icon name="search" size={19} /><label className="sr-only" htmlFor="gs">Search</label><input id="gs" name="q" type="search" className="input" placeholder="Find people, bills or to-dos" minLength={2} maxLength={80} /></form>
        <div className="topbar-actions">
          {create.length > 0 && <Menu label="Add" buttonClass="btn dark" summary={<><Icon name="plus" /><span className="lbl">Add</span></>}>{create.map(c => <Link key={c.href} href={c.href}><Tile icon={c.icon} tone={toneFor(c.href)} size="sm" />{c.label}</Link>)}</Menu>}
          {ai}
          <Link className="btn quiet icon-only has-dot hide-sm" href="/notifications" aria-label={alerts} title={alerts}><Icon name="bell" size={22} />{dot}</Link>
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
      <Link href="/work"><Icon name="home" size={24} />Home</Link><Link href="/tasks"><Icon name="check" size={24} />To-do</Link><Link href="/search"><Icon name="search" size={24} />Search</Link><Link href="/notifications" aria-label={alerts.replace('Notifications', 'Alerts')}><Icon name="bell" size={24} />Alerts{dot}</Link>
    </nav>
  </div>;
}
