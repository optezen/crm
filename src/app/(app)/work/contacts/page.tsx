import Link from 'next/link';
import { getWorkspaceState } from '../../../../lib/workspace/service';
import { supabaseServer } from '../../../../lib/supabase/server';
import { Card } from '../../../../components/ui/Card';

export default async function ContactsPage() {
  const s = await getWorkspaceState();
  if (s.status !== 'ready') return null;
  const sb = await supabaseServer();
  const { data } = await sb
    .from('contacts')
    .select('id, full_name, phone, email, created_at')
    .eq('organization_id', s.organizationId)
    .order('created_at', { ascending: false })
    .limit(100);

  const contacts = (data ?? []) as { id: string; full_name: string; phone: string | null; email: string | null; created_at: string }[];

  return (
    <div className="stack">
      <div className="top">
        <div>
          <span className="eyebrow">Work Mode · Directory</span>
          <h1>Contacts ({contacts.length})</h1>
          <p className="muted">People directory deduplicated across leads and deals. Click to call, WhatsApp, or email in one click.</p>
        </div>
        <Link href="/work/leads/new" className="btn primary">+ New Lead / Contact</Link>
      </div>

      {contacts.length === 0 ? (
        <Card title="No contacts yet" description="Contacts are automatically created and deduplicated whenever you add a lead.">
          <Link href="/work/leads/new" className="btn primary">Add your first lead</Link>
        </Card>
      ) : (
        <div className="card" style={{ padding: 0, overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr style={{ textAlign: 'left', borderBottom: '1px solid var(--line, #e2e8f0)' }}>
                <th style={{ padding: '10px 14px' }}>Name</th>
                <th style={{ padding: '10px 14px' }}>Phone</th>
                <th style={{ padding: '10px 14px' }}>Email</th>
                <th style={{ padding: '10px 14px' }}>Quick Actions</th>
              </tr>
            </thead>
            <tbody>
              {contacts.map((c) => {
                const wa = c.phone ? `https://wa.me/${c.phone.replace(/\D/g, '')}` : null;
                return (
                  <tr key={c.id} style={{ borderBottom: '1px solid var(--line, #f1f5f9)' }}>
                    <td style={{ padding: '10px 14px', fontWeight: 600 }}>{c.full_name}</td>
                    <td style={{ padding: '10px 14px' }}>{c.phone || '—'}</td>
                    <td style={{ padding: '10px 14px' }}>{c.email || '—'}</td>
                    <td style={{ padding: '10px 14px' }}>
                      <div className="row" style={{ gap: 6 }}>
                        {c.phone && <a className="btn" style={{ padding: '4px 8px', fontSize: 12 }} href={`tel:${c.phone}`}>Call</a>}
                        {wa && <a className="btn" style={{ padding: '4px 8px', fontSize: 12 }} href={wa} target="_blank" rel="noopener noreferrer">WhatsApp</a>}
                        {c.email && <a className="btn" style={{ padding: '4px 8px', fontSize: 12 }} href={`mailto:${c.email}`}>Email</a>}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
