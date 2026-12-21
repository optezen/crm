import { NextResponse } from 'next/server';
import { getWorkspaceState } from '../../../../lib/workspace/service';
import { supabaseServer } from '../../../../lib/supabase/server';

function csvCell(v: unknown): string {
  const s = v == null ? '' : String(v);
  // Neutralize CSV formula injection (=, +, -, @)
  const safe = /^[=+\-@]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
}

export async function GET(_req: Request, { params }: { params: Promise<{ module: string }> }) {
  const { module } = await params;
  const s = await getWorkspaceState();
  if (s.status !== 'ready') return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });

  const sb = await supabaseServer();
  let headers: string[] = [];
  let rows: Record<string, unknown>[] = [];

  if (module === 'contacts') {
    headers = ['full_name', 'phone', 'email', 'created_at'];
    const { data } = await sb.from('contacts').select('full_name, phone, email, created_at').eq('organization_id', s.organizationId).order('created_at', { ascending: false }).limit(2000);
    rows = (data ?? []) as Record<string, unknown>[];
  } else if (module === 'accounts') {
    headers = ['name', 'industry', 'website', 'phone', 'created_at'];
    const { data } = await sb.from('accounts').select('name, industry, website, phone, created_at').eq('organization_id', s.organizationId).order('created_at', { ascending: false }).limit(2000);
    rows = (data ?? []) as Record<string, unknown>[];
  } else if (module === 'deals') {
    headers = ['title', 'amount', 'currency', 'stage', 'win_probability', 'expected_close_date', 'created_at'];
    const { data } = await sb.from('deals').select('title, amount, currency, stage, win_probability, expected_close_date, created_at').eq('organization_id', s.organizationId).order('created_at', { ascending: false }).limit(2000);
    rows = (data ?? []) as Record<string, unknown>[];
  } else if (module === 'calls') {
    headers = ['phone_number', 'direction', 'outcome', 'duration_sec', 'notes', 'called_at'];
    const { data } = await sb.from('crm_calls').select('phone_number, direction, outcome, duration_sec, notes, called_at').eq('organization_id', s.organizationId).order('called_at', { ascending: false }).limit(2000);
    rows = (data ?? []) as Record<string, unknown>[];
  } else {
    return NextResponse.json({ error: 'Unsupported export module.' }, { status: 400 });
  }

  const lines = [headers.join(','), ...rows.map((r) => headers.map((h) => csvCell(r[h])).join(','))];
  return new NextResponse(lines.join('\r\n'), {
    headers: {
      'content-type': 'text/csv; charset=utf-8',
      'content-disposition': `attachment; filename="optezen-${module}.csv"`,
      'cache-control': 'no-store',
    },
  });
}
