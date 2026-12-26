import { AppShell } from '../../components/ux/AppShell';
import type { ReactNode } from 'react';
async function noSignOut() { 'use server'; }
export const GROUPS = [{ title: '', links: [{ label: 'Home', href: '/ux-fixtures/home' }, { label: 'To-do', href: '/tasks', count: 3 }, { label: 'Call list', href: '/work/leads/queue' }, { label: 'Reports', href: '/reports' }] }, { title: 'Your CRM', links: [{ label: 'Leads', href: '/work/leads' }, { label: 'Appointments', href: '/work/appointments' }, { label: 'Contacts', href: '/work/contacts' }, { label: 'Deals', href: '/work/deals' }] }, { title: 'Money and stock', links: [{ label: 'Bills', href: '/work/billing' }, { label: 'Stock', href: '/work/inventory' }] }, { title: 'Your lists', links: [{ label: 'Vehicles', href: '/work/vehicles' }] }, { title: '', more: true, links: [{ label: 'Dashboards', href: '/dashboards' }] }];
export function Frame({ children }: { children: ReactNode }) {
  return <AppShell businessName="Fixture Co (test data)" groups={GROUPS} settings={[]} create={[{ label: 'Lead', href: '/work/leads/new', icon: 'lead' }, { label: 'Vehicles record', href: '/work/vehicles/new', icon: 'table' }]} user={{ name: 'Test User', role: 'Employee' }} unread={2} items={[{ label: 'Home', href: '/ux-fixtures/home' }]} signOut={noSignOut} ai={null}>{children}</AppShell>;
}
