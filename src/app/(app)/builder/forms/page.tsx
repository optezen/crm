import { getWorkspaceState } from '../../../../lib/workspace/service';
import { canBuild } from '../../../../lib/workspace/resolve';
import { draftMeta, loadDraft } from '../../../../lib/workspace/builder';
import { supabaseServer } from '../../../../lib/supabase/server';
import { ensureCore } from '../../../../lib/workspace/schema';
import { Notice } from '../../../../components/ui/Notice';
import { FormStudio } from '../../../../components/studio/FormStudio';
import { PageHeader } from '../../../../components/ui/PageHeader';

export default async function FormsStudio() {
  const s = await getWorkspaceState(); if (s.status !== 'ready') return null;
  if (!canBuild(s.role)) return <Notice title="Settings are limited to owners and admins">Ask an owner or admin to change the workspace.</Notice>;
  const db = await supabaseServer();
  const [draft, meta] = await Promise.all([loadDraft(db, s.organizationId), draftMeta(db, s.organizationId)]);
  if (!meta.ok) return <Notice title="Forms could not be loaded">{meta.error}</Notice>;
  const published = ensureCore(s.config), draftCfg = draft.ok && draft.value ? ensureCore(draft.value) : null;
  return <div className="stack">
    <PageHeader title="Forms" description="Arrange the fields on each record. Existing records do not change." />
    <FormStudio key={`${meta.value.token}:${meta.value.published}`} published={published} draft={draftCfg} token={meta.value.token} publishedRev={meta.value.published}
      proposalNote={draftCfg ? 'You are editing a saved draft.' : null} />
  </div>;
}
