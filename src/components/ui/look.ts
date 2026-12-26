// Which picture and colour each area has. Plain data with no 'use client', because server pages and the client menu both read it.
import type { IconName, Tone } from './Icon';

// Destination to icon, longest match first. Custom modules fall through to the table icon.
const ICONS: [string, IconName][] = [
  ['/work/leads/queue', 'phone'], ['/work/calls', 'phone'], ['/work/leads', 'lead'], ['/work/contacts', 'contact'], ['/work/accounts', 'account'], ['/work/deals', 'deal'], ['/work/appointments', 'calendar'], ['/work/inventory', 'box'], ['/work/billing', 'receipt'],
  ['/tasks', 'check'], ['/dashboards', 'chart'], ['/reports', 'report'], ['/notifications', 'bell'], ['/account', 'lead'], ['/search', 'search'],
  ['/onboarding', 'assistant'], ['/builder/home', 'overview'], ['/builder/business', 'star'], ['/builder/lead-fields', 'lead'], ['/builder/forms', 'form'], ['/builder/pipeline', 'pipeline'], ['/builder/blueprints', 'blueprint'], ['/builder/schedules', 'clock'], ['/builder/cadences', 'sequence'], ['/builder/connections', 'link'], ['/builder/operations', 'pulse'], ['/builder', 'table'],
  ['/automations', 'bolt'], ['/team/roles', 'shield'], ['/team', 'team'], ['/settings/ai', 'assistant'],
];
export const iconFor = (href: string): IconName => (href === '/work' || href.endsWith('/home') && !href.startsWith('/builder') ? 'home' : ICONS.find(([p]) => href.startsWith(p))?.[1] ?? 'table');

// The shade of blue people learn to look for. Settings screens reuse the same six.
const TONES: [string, Tone][] = [
  ['/work/leads/queue', 'cyan'], ['/work/leads', 'sky'], ['/tasks', 'navy'], ['/work/appointments', 'aqua'], ['/work/contacts', 'steel'], ['/work/deals', 'blue'], ['/work/accounts', 'cyan'], ['/work/calls', 'navy'], ['/work/inventory', 'steel'], ['/work/billing', 'aqua'],
  ['/dashboards', 'cyan'], ['/reports', 'sky'], ['/notifications', 'steel'], ['/search', 'cyan'], ['/account', 'aqua'],
  ['/builder/home', 'blue'], ['/builder/business', 'cyan'], ['/onboarding', 'aqua'], ['/builder/lead-fields', 'sky'], ['/builder/forms', 'steel'], ['/builder/pipeline', 'navy'], ['/automations', 'blue'], ['/builder/blueprints', 'cyan'], ['/builder/schedules', 'aqua'], ['/builder/cadences', 'navy'],
  ['/team/roles', 'steel'], ['/team', 'sky'], ['/builder/connections', 'cyan'], ['/builder/api', 'steel'], ['/builder/operations', 'navy'], ['/settings/ai', 'aqua'], ['/builder', 'sky'],
];
const OWN: Tone[] = ['cyan', 'aqua', 'steel', 'navy', 'sky']; // the customer's own lists: a steady colour from the name
export const toneFor = (href: string): Tone => (href === '/work' || (href.endsWith('/home') && !href.startsWith('/builder')) ? 'blue' : TONES.find(([p]) => href.startsWith(p))?.[1] ?? OWN[[...href].reduce((n, c) => n + c.charCodeAt(0), 0) % OWN.length]!);
