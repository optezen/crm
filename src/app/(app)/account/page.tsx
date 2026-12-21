import { getWorkspaceState } from '../../../lib/workspace/service';
import { supabaseServer } from '../../../lib/supabase/server';
import { memberNames, notificationPrefs } from '../../../lib/ux/service';
import { Card } from '../../../components/ui/Card';
import { PrefsForm, ProfileForm } from '../../../components/ux/PrefsForm';
import { PageHeader } from '../../../components/ui/PageHeader';

import { switchWorkspace } from '../actions';

export default async function Account({ searchParams }: { searchParams: Promise<{ switch?: string }> }) {
  const failed = (await searchParams).switch === 'failed';
  const s = await getWorkspaceState(); if (s.status !== 'ready') return null; const db = await supabaseServer();
  const [{ data: { user } }, names, prefs, memberships] = await Promise.all([db.auth.getUser(), memberNames(db, s.organizationId), notificationPrefs(db, s.organizationId),
    db.from('organization_members').select('organization_id, role, organizations(name)').eq('user_id', s.userId)
  ]);
  const choices = (memberships.data ?? []).map(row => {
    const org = Array.isArray(row.organizations) ? row.organizations[0] : row.organizations;
    return { id: row.organization_id, name: org?.name ?? row.organization_id, role: row.role };
  });
  return <div className="stack narrow">
    <PageHeader title="Account" description={`${s.role[0]!.toUpperCase()}${s.role.slice(1)} of ${s.config.businessName}`} />
    <Card title="Workspace" description={s.config.businessName}>
      {failed && <p role="alert">Could not switch workspaces. Check your membership and the published configuration.</p>}
      {memberships.error ? <p role="alert">Could not load your workspace list.</p> : choices.length > 1 ?
        <form action={switchWorkspace} className="stack">
          <label className="field">Choose a workspace
            <select className="input" name="organizationId" defaultValue={s.organizationId}>
              {choices.map(c => <option key={c.id} value={c.id}>{c.name} · {c.role} {c.id === s.organizationId ? '(current)' : ''}</option>)}
            </select>
          </label>
          <p className="muted">This changes the workspace across tabs on this site. Save your work first and reload other tabs before editing.</p>
          <div><button className="btn">Switch workspace</button></div>
        </form> : <p className="muted">This is your only workspace on this site.</p>}
    </Card>
    <Card title="Profile"><ProfileForm name={names[s.userId] ?? ''} email={user?.email ?? ''} /></Card>
    <Card title="Notifications" description="Choose which in-app notifications you receive."><PrefsForm prefs={prefs} /></Card>
  </div>;
}
