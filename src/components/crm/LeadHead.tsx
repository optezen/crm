import Link from 'next/link';
import type { ReactNode } from 'react';
import { Icon } from '../ui/Icon';
import { Menu } from '../ui/Menu';

/** The one-line header of the lead list and the lead board: the view on the left; how to look at leads, the main button and everything else on the right. */
export function LeadHead({ view, picker, meta, exportHref, manager }: { view: 'list' | 'board'; picker?: ReactNode; meta?: string; exportHref?: string; manager?: boolean }) {
  return <header className="zl-head">
    <h1 className={picker ? 'sr-only' : undefined}>Leads</h1>{picker}{meta && <span className="muted">{meta}</span>}
    <div className="zl-do">
      <div className="seg" role="group" aria-label="Lead view">
        <Link href="/work/leads" aria-label="List" title="List" aria-current={view === 'list' ? 'page' : undefined}><Icon name="table" size={16} /></Link>
        <Link href="/work/leads/board" aria-label="Board" title="Board" aria-current={view === 'board' ? 'page' : undefined}><Icon name="pipeline" size={16} /></Link>
      </div>
      <Link className="btn primary" href="/work/leads/new">Create lead</Link>
      <Menu buttonClass="btn" summary={<>Actions<Icon name="down" size={14} /></>}>
        <Link href="/work/leads/import"><Icon name="upload" />Import leads</Link>
        {/* a plain link: the export is a file download, not a page */}
        {exportHref && <a href={exportHref}><Icon name="download" />Export these leads</a>}
        {manager && <Link href="/builder/connections"><Icon name="link" />Connect website</Link>}
        <Link href="/work/leads/queue"><Icon name="phone" />Open call list</Link>
      </Menu>
    </div>
  </header>;
}
