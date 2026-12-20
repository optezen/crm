import { getWorkspaceState } from '../../../lib/workspace/service';
import { supabaseServer } from '../../../lib/supabase/server';
import { memberNames, notificationPrefs } from '../../../lib/ux/service';
import { Card } from '../../../components/ui/Card';
import { PrefsForm, ProfileForm } from '../../../components/ux/PrefsForm';
import { PageHeader } from '../../../components/ui/PageHeader';

export default async function Account() {
  const s = await getWorkspaceState(); if (s.status !== 'ready') return null; const db = await supabaseServer();
  const [{ data: { user } }, names, prefs] = await Promise.all([db.auth.getUser(), memberNames(db, s.organizationId), notificationPrefs(db, s.organizationId)]);
  return <div className="stack narrow">
    <PageHeader title="Account" description={`${s.role[0]!.toUpperCase()}${s.role.slice(1)} of ${s.config.businessName}`} />
    <Card title="Profile"><ProfileForm name={names[s.userId] ?? ''} email={user?.email ?? ''} /></Card>
    <Card title="Notifications" description="Choose which in-app notifications you receive."><PrefsForm prefs={prefs} /></Card>
  </div>;
}
