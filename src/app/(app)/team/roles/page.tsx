import { notFound } from 'next/navigation';
import { getWorkspaceState } from '../../../../lib/workspace/service';
import { canBuild } from '../../../../lib/workspace/resolve';
import { supabaseServer } from '../../../../lib/supabase/server';
import { RolesManager, type DirRow, type RoleRow } from '../../../../components/RolesManager';
import { Notice } from '../../../../components/ui/Notice';
import { PageHeader } from '../../../../components/ui/PageHeader';

export default async function Roles() {
  const s = await getWorkspaceState(); if (s.status !== 'ready') notFound();
  if (!canBuild(s.role)) return <Notice title="Roles are limited to owners and admins">Ask an owner or admin to change roles, branches or permissions.</Notice>;
  const db = await supabaseServer(), org = s.organizationId;
  const [roles, dir, br, loc] = await Promise.all([db.from('custom_roles').select('id, name, base_role, permissions, scopes, location_restricted').eq('organization_id', org).order('name'), db.rpc('team_directory', { p_org: org }),
    db.from('branches').select('id, name, active').eq('organization_id', org).order('name'), db.from('inventory_locations').select('id, name, branch_id').eq('organization_id', org).order('name')]);
  const customModules = s.config.modules.filter(m => m.status === 'active' && !['overview', 'leads'].includes(m.key) && s.config.objects.some(o => o.key === m.key)).map(m => ({ key: m.key, label: m.label }));
  return <div className="stack">
    <PageHeader title="Roles" description="Choose what each role can see and do. Rules apply everywhere, including reports and exports." />
    <RolesManager roles={(roles.data ?? []) as RoleRow[]} directory={((dir.data as DirRow[] | null) ?? [])} branches={br.data ?? []} locations={loc.data ?? []} customModules={customModules} isOwner={s.role === 'owner'} selfId={s.userId} />
  </div>;
}
