'use client';
import { usePathname } from 'next/navigation';
import { Icon, Tile } from '../ui/Icon';
import { NavLink } from '../ui/NavLink';

/** `more` groups are tucked behind one "More" button, so the menu only shows what people use every day. */
export type NavGroup = { title: string; more?: boolean; links: { label: string; href: string; count?: number }[] };
const inSettings = (path: string) => /^\/(builder|automations|team|settings)(\/|$)/.test(path);

/** Day-to-day navigation, or the settings navigation while a settings screen is open. Only one of the two is ever on screen. */
export function SideNav({ id, label, groups, settings }: { id: string; label: string; groups: NavGroup[]; settings: NavGroup[] }) {
  const path = usePathname(), setup = settings.length > 0 && inSettings(path);
  const list = setup ? settings : groups, more = list.filter(g => g.more);
  const inMore = more.some(g => g.links.some(l => path === l.href || path.startsWith(`${l.href}/`)));
  const group = (g: NavGroup) => <div key={g.title || 'top'} className="navgroup">{g.title && <span className="gt">{g.title}</span>}{g.links.map(l => <NavLink key={l.href} href={l.href} count={l.count}>{l.label}</NavLink>)}</div>;
  return <nav className="nav" aria-label={label} id={id}>
    {setup && <div className="navgroup"><NavLink href="/work" icon="back" tone="plain" className="back">Back to CRM</NavLink></div>}
    {list.filter(g => !g.more).map(group)}
    {more.length > 0 && <details className="navmore" open={inMore} key={inMore ? 'in' : 'out'}><summary><Tile icon="more" tone="plain" size="sm" className="ni" /><span className="nl">More</span><Icon name="down" className="chev" /></summary>{more.map(group)}</details>}
  </nav>;
}
