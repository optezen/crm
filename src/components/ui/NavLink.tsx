'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Tile, type IconName, type Tone } from './Icon';
import { iconFor, toneFor } from './look';

// Parent routes whose children have their own sidebar entries: match exactly so only one item lights up.
const EXACT = new Set(['/work', '/builder', '/team']);

export function NavLink({ href, icon, tone, className, count, children }: { href: string; icon?: IconName; tone?: Tone; className?: string; count?: number; children: React.ReactNode }) {
  const path = usePathname();
  const current = !className && (EXACT.has(href) ? path === href : (path === href || (path.startsWith(`${href}/`) && !(href === '/work/leads' && path.startsWith('/work/leads/queue')))));
  return <Link href={href} className={className} aria-current={current ? 'page' : undefined}><Tile icon={icon ?? iconFor(href)} tone={tone ?? toneFor(href)} size="sm" className="ni" /><span className="nl">{children}</span>{!!count && <span className="nc">{count > 99 ? '99+' : count}</span>}</Link>;
}

/** The coloured picture beside a page title, the same one the menu uses for that page. */
export function PageTile() { const path = usePathname(); return <Tile icon={iconFor(path)} tone={toneFor(path)} />; }
