import { getWorkspaceState } from '../../../../lib/workspace/service';
import { canBuild } from '../../../../lib/workspace/resolve';
import { CLIENT_DOMAIN, logoUrl, SHOWN_DOMAIN } from '../../../../lib/workspace/brand';
import { ActionForm } from '../../../../components/ui/ActionForm';
import { Card } from '../../../../components/ui/Card';
import { CopyButton } from '../../../../components/ui/CopyButton';
import { Field } from '../../../../components/ui/Field';
import { Notice } from '../../../../components/ui/Notice';
import { PageHeader } from '../../../../components/ui/PageHeader';
import { LogoPicker } from '../../../../components/LogoPicker';
import { saveBusiness, saveLogo } from './actions';

export const metadata = { title: 'Your business' };

export default async function Business() {
  const s = await getWorkspaceState(); if (s.status !== 'ready') return null;
  if (!canBuild(s.role)) return <Notice title="Settings are limited to owners and admins">Ask an owner or admin to change the business name or logo.</Notice>;
  const slug = s.brand?.slug ?? '', url = `https://${slug}.${SHOWN_DOMAIN}`;
  return <div className="stack form-page">
    <PageHeader title="Your business" description="Your name and logo, everywhere in your CRM." back={{ href: '/builder/home', label: 'Settings' }} />
    <Card title="Logo"><LogoPicker name={s.config.businessName} logo={logoUrl(s.brand)} save={saveLogo} /></Card>
    <Card title="Name and web address"><ActionForm action={saveBusiness} submit="Save">
      <Field id="b-name" name="name" label="Business name" defaultValue={s.config.businessName} required minLength={2} maxLength={80} autoComplete="organization" />
      <div className="field"><label htmlFor="b-slug">Web address</label>
        <div className="addr"><input id="b-slug" name="slug" className="input" defaultValue={slug} required minLength={3} maxLength={40} pattern="[a-z0-9][a-z0-9\-]*[a-z0-9]" title="Small letters, numbers and dashes" autoCapitalize="none" autoCorrect="off" spellCheck={false} aria-describedby="b-slug-hint" /><span>.{SHOWN_DOMAIN}</span></div>
        <span id="b-slug-hint" className="hint">{CLIENT_DOMAIN ? 'Your team signs in here. If you change it, the old address stops working.' : 'Reserved for you. It starts working when the Optezen domain is switched on.'}</span></div>
    </ActionForm>
    {CLIENT_DOMAIN && slug && <div className="row" style={{ gap: 8, marginTop: 12 }}><a href={url}>{url.slice(8)}</a><CopyButton value={url} label="web address" /></div>}
    </Card>
  </div>;
}
