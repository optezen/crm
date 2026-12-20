import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { anonClient, supabaseReady } from '../../../lib/integrations/anon';
import { HostedForm } from './HostedForm';

export const dynamic = 'force-dynamic';
// A public page for one business's lead form. Never indexed: it is meant to be linked or embedded, not found through search.
export const metadata: Metadata = { title: 'Contact us', robots: { index: false, follow: false } };

export default async function Page({ params }: { params: Promise<{ publicId: string }> }) {
  const { publicId } = await params;
  if (!supabaseReady() || !/^[a-z0-9]{16}$/.test(publicId)) notFound();
  const { data } = await anonClient().rpc('integration_public_form_info', { p_public_id: publicId });
  const info = data as { enabled?: boolean; business?: string } | null;
  const siteKey = process.env.TURNSTILE_SITE_KEY, ready = Boolean(siteKey && process.env.TURNSTILE_SECRET_KEY && process.env.INTEGRATION_GATEWAY_SECRET && process.env.NEXT_PUBLIC_SITE_URL);
  if (!info?.enabled || !ready) notFound(); // off, disconnected, unknown id or platform not configured: all look the same
  return <main style={{ maxWidth: 480, margin: '0 auto', padding: 16 }}><HostedForm publicId={publicId} business={info.business ?? ''} siteKey={siteKey!} /></main>;
}
