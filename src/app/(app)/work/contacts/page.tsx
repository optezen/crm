import Link from 'next/link';
import { getWorkspaceState } from '../../../../lib/workspace/service';
import { supabaseServer } from '../../../../lib/supabase/server';
import { Icon } from '../../../../components/ui/Icon';
import { Notice } from '../../../../components/ui/Notice';
import { PageHeader } from '../../../../components/ui/PageHeader';

export default async function ContactsPage() {
  const s = await getWorkspaceState(); if (s.status !== 'ready') return null;
  const sb = await supabaseServer();
  // This security-invoker view checks contact permissions before returning phone/email.
  // Reading those columns directly from contacts is intentionally forbidden by column grants.
  const { data, error } = await sb.from('crm_lead_list')
    .select('id, organization_id, contact_id, full_name, phone, email, created_at, contact_hidden')
    .eq('organization_id', s.organizationId).order('created_at', { ascending: false }).limit(500);
  const byContact = new Map<string, NonNullable<typeof data>[number]>();
  for (const row of data ?? []) if (!byContact.has(row.contact_id)) byContact.set(row.contact_id, row);
  const contacts = [...byContact.values()].sort((a, b) => a.full_name.localeCompare(b.full_name));
  const hidden = <span className="muted">Hidden by your role</span>, none = <span className="muted">-</span>;

  return <div className="stack">
    <PageHeader title="Contacts" badge={!error && <span className="muted">{contacts.length} {contacts.length === 1 ? 'person' : 'people'}</span>} actions={<Link href="/work/leads/new" className="btn primary">New lead</Link>} />
    {error ? <Notice title="Contacts could not be loaded">Refresh the page. If this continues, check your workspace access.</Notice>
      : contacts.length === 0 ? <div className="card empty-state"><strong>No contacts yet</strong><p>A contact is created for every lead you add.</p><Link href="/work/leads/new" className="btn primary">New lead</Link></div>
        : <div className="table-wrap" role="region" aria-label="Contacts" tabIndex={0}><table className="lt-table">
          <thead><tr><th scope="col">Name</th><th scope="col">Phone</th><th scope="col">Email</th><th scope="col"><span className="sr-only">Actions</span></th></tr></thead>
          <tbody>{contacts.map(c => <tr key={c.contact_id}>
            <td><Link className="lt-name" href={`/work/leads/${c.id}`}>{c.full_name}</Link></td>
            <td className="num">{c.contact_hidden ? hidden : c.phone || none}</td>
            <td>{c.contact_hidden ? hidden : c.email ? <a href={`mailto:${c.email}`}>{c.email}</a> : none}</td>
            <td><span className="lt-act" style={{ justifyContent: 'flex-end', width: '100%' }}>{!c.contact_hidden && c.phone && <>
              <a className="ic" href={`tel:${c.phone}`} aria-label={`Call ${c.full_name}`} title="Call"><Icon name="phone" size={15} /></a>
              <a className="ic" href={`https://wa.me/${c.phone.replace(/\D/g, '')}`} target="_blank" rel="noopener noreferrer" aria-label={`WhatsApp ${c.full_name}`} title="WhatsApp"><Icon name="message" size={15} /></a></>}</span></td>
          </tr>)}</tbody></table></div>}
  </div>;
}
