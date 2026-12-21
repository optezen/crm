import type { ReactNode } from 'react';
import Link from 'next/link';
import { Icon } from './Icon';
import { PageTile } from './NavLink';

/** The same header on every screen: where you came from, what this is, and what you can do here. */
export function PageHeader({ title, description, back, badge, actions }: { title: ReactNode; description?: ReactNode; back?: { href: string; label: string }; badge?: ReactNode; actions?: ReactNode }) {
  return <header className="phead"><div className="phead-id">
    {back && <Link className="crumb" href={back.href}><Icon name="back" size={16} />{back.label}</Link>}
    <div className="phead-title">{!back && <PageTile />}<h1>{title}</h1>{badge}</div>
    {description && <p>{description}</p>}</div>
    {actions && <div className="phead-actions">{actions}</div>}</header>;
}
