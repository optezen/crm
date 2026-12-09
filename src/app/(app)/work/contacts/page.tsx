import Link from 'next/link';
import { getWorkspaceState } from '../../../../lib/workspace/service';
import { supabaseServer } from '../../../../lib/supabase/server';
import { Card } from '../../../../components/ui/Card';

export default async function ContactsPage() {
  const s = await getWorkspaceState();
  if (s.status !== 'ready') return null;
  const sb = await supabaseServer();
  // This security-invoker view checks contact permissions before returning phone/email.
  // Reading those columns directly from contacts is intentionally forbidden by column grants.
  const { data, error } = await sb.from('crm_lead_list')
    .select('id, organization_id, contact_id, full_name, phone, email, created_at, contact_hidden')
    .eq('organization_id', s.organizationId).order('created_at', { ascending: false }).limit(500);

  const byContact = new Map<string, NonNullable<typeof data>[number]>();
  for (const row of data ?? []) if (!byContact.has(row.contact_id)) byContact.set(row.contact_id, row);
  const contacts = [...byContact.values()];

  return <div className="stack">
    <div className="top"><div>
      <span className="eyebrow">Work Mode · Directory</span>
      <h1>Contacts ({error ? '—' : contacts.length})</h1>
      <p className="muted">People connected to leads you can access. Details follow your workspace contact permissions.</p>
    </div><Link href="/work/leads/new" className="btn primary">+ New Lead / Contact</Link></div>

    {error ? <Card title="Contacts could not be loaded"><p className="err" role="alert">Refresh the page. If this continues, check your workspace access.</p></Card>
      : contacts.length === 0 ? <Card title="No contacts yet" description="Contacts are created when you add a lead. Create a lead to start your directory.">
        <Link href="/work/leads/new" className="btn primary">Add your first lead</Link>
      </Card> : <div className="card" style={{ padding: 0, overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead><tr style={{ textAlign: 'left', borderBottom: '1px solid var(--line, #e2e8f0)' }}>
            <th style={{ padding: '10px 14px' }}>Name</th><th style={{ padding: '10px 14px' }}>Phone</th>
            <th style={{ padding: '10px 14px' }}>Email</th><th style={{ padding: '10px 14px' }}>Quick Actions</th>
          </tr></thead>
          <tbody>{contacts.map(c => {
            const wa = !c.contact_hidden && c.phone ? `https://wa.me/${c.phone.replace(/\D/g, '')}` : null;
            return <tr key={c.contact_id} style={{ borderBottom: '1px solid var(--line, #f1f5f9)' }}>
              <td style={{ padding: '10px 14px', fontWeight: 600 }}><Link href={`/work/leads/${c.id}`}>{c.full_name}</Link></td>
              <td style={{ padding: '10px 14px' }}>{c.contact_hidden ? 'Hidden by your role' : c.phone || '—'}</td>
              <td style={{ padding: '10px 14px' }}>{c.contact_hidden ? 'Hidden by your role' : c.email || '—'}</td>
              <td style={{ padding: '10px 14px' }}><div className="row" style={{ gap: 6 }}>
                {!c.contact_hidden && c.phone && <a className="btn" style={{ padding: '4px 8px', fontSize: 12 }} href={`tel:${c.phone}`}>Call</a>}
                {wa && <a className="btn" style={{ padding: '4px 8px', fontSize: 12 }} href={wa} target="_blank" rel="noopener noreferrer">WhatsApp</a>}
                {!c.contact_hidden && c.email && <a className="btn" style={{ padding: '4px 8px', fontSize: 12 }} href={`mailto:${c.email}`}>Email</a>}
              </div></td>
            </tr>;
          })}</tbody>
        </table>
      </div>}
  </div>;
}
