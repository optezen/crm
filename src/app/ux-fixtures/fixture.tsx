import { AppShell } from '../../components/ux/AppShell';
import type { ReactNode } from 'react';
async function noSignOut() { 'use server'; }
export const GROUPS = [{ title: '', links: [{ label: 'Home', href: '/ux-fixtures/home' }] }, { title: 'Sales', links: [{ label: 'Leads', href: '/work/leads' }] }, { title: 'Activities', links: [{ label: 'Follow-ups', href: '/tasks' }, { label: 'Appointments', href: '/work/appointments' }] }];
export function Frame({ children }: { children: ReactNode }) {
  return <AppShell businessName="Fixture Co (test data)" groups={GROUPS} settings={[]} create={[{ label: 'Lead', href: '/work/leads/new', icon: 'lead' }, { label: 'Vehicles record', href: '/work/vehicles/new', icon: 'table' }]} user={{ name: 'Test User', role: 'Employee' }} unread={2} items={[{ label: 'Home', href: '/ux-fixtures/home' }]} signOut={noSignOut} ai={null}>{children}</AppShell>;
}
