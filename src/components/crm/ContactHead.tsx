import Link from 'next/link';
import type { ReactNode } from 'react';
import { Icon } from '../ui/Icon';
import { Menu } from '../ui/Menu';

/** The one-line header of the contact list, the same shape as the lead list's. */
export function ContactHead({ picker, exportHref }: { picker: ReactNode; exportHref?: string }) {
  return <header className="zl-head"><h1 className="sr-only">Contacts</h1>{picker}
    <div className="zl-do">
      <Link className="btn primary" href="/work/contacts/new">Create contact</Link>
      <Menu buttonClass="btn" summary={<>Actions<Icon name="down" size={14} /></>}>
        {/* a plain link: the export is a file download, not a page */}
        {exportHref && <a href={exportHref}><Icon name="download" />Export these contacts</a>}
        <Link href="/work/accounts"><Icon name="account" />Open accounts</Link>
        <Link href="/work/leads/import"><Icon name="upload" />Import leads and contacts</Link>
      </Menu>
    </div></header>;
}
