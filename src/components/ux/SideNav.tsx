'use client';
import { usePathname } from 'next/navigation';
import { NavLink } from '../ui/NavLink';

export type NavGroup = { title: string; links: { label: string; href: string }[] };
const inSettings = (path: string) => /^\/(builder|automations|team|settings)(\/|$)/.test(path);

/** Day-to-day navigation, or the settings navigation while a settings screen is open. Only one of the two is ever on screen. */
export function SideNav({ id, label, groups, settings }: { id: string; label: string; groups: NavGroup[]; settings: NavGroup[] }) {
  const setup = settings.length > 0 && inSettings(usePathname());
  return <nav className="nav" aria-label={label} id={id}>
    {setup && <div className="navgroup"><NavLink href="/work" icon="back" className="back">Back to CRM</NavLink></div>}
    {(setup ? settings : groups).map(g => <div key={g.title || 'top'} className="navgroup">{g.title && <span className="gt">{g.title}</span>}{g.links.map(l => <NavLink key={l.href} href={l.href}>{l.label}</NavLink>)}</div>)}
  </nav>;
}
