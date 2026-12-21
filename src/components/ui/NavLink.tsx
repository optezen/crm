'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Icon, type IconName } from './Icon';

// Destination to icon, longest match first. Custom modules fall through to the table icon.
const ICONS: [string, IconName][] = [
  ['/work/leads', 'lead'], ['/work/contacts', 'contact'], ['/work/accounts', 'account'], ['/work/deals', 'deal'], ['/work/appointments', 'calendar'], ['/work/inventory', 'box'], ['/work/billing', 'receipt'],
  ['/tasks', 'check'], ['/dashboards', 'chart'], ['/reports', 'report'], ['/notifications', 'bell'], ['/account', 'lead'], ['/search', 'search'],
  ['/builder/home', 'overview'], ['/builder/forms', 'form'], ['/builder/pipeline', 'pipeline'], ['/builder/blueprints', 'blueprint'], ['/builder/schedules', 'clock'], ['/builder/cadences', 'sequence'], ['/builder/connections', 'link'], ['/builder/operations', 'pulse'], ['/builder', 'table'],
  ['/automations', 'bolt'], ['/team/roles', 'shield'], ['/team', 'team'], ['/settings/ai', 'assistant'],
];
export const iconFor = (href: string): IconName => (href === '/work' || href.endsWith('/home') && !href.startsWith('/builder') ? 'home' : ICONS.find(([p]) => href.startsWith(p))?.[1] ?? 'table');

// Parent routes whose children have their own sidebar entries: match exactly so only one item lights up.
const EXACT = new Set(['/work', '/builder', '/team']);

export function NavLink({ href, icon, className, children }: { href: string; icon?: IconName; className?: string; children: React.ReactNode }) {
  const path = usePathname();
  const current = !className && (EXACT.has(href) ? path === href : (path === href || (path.startsWith(`${href}/`) && !(href === '/work/leads' && path.startsWith('/work/leads/queue')))));
  return <Link href={href} className={className} aria-current={current ? 'page' : undefined}><Icon name={icon ?? iconFor(href)} className="ni" /><span className="nl">{children}</span></Link>;
}
