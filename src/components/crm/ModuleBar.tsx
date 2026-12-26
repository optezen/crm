import Link from 'next/link';
import type { ReactNode } from 'react';
import { Icon } from '../ui/Icon';
import { PageHeader } from '../ui/PageHeader';

/** Header shared by the lead list and the lead board, with the switch between the two. */
export function ModuleBar({ title, meta, view, actions }: { title: string; meta?: string; view?: 'list' | 'board'; actions?: ReactNode }) {
  return <PageHeader title={title} badge={meta && <span className="muted">{meta}</span>} actions={<>
    {view && <div className="seg" role="group" aria-label="Lead view">
      <Link href="/work/leads" aria-current={view === 'list' ? 'page' : undefined}><Icon name="table" size={15} />List</Link>
      <Link href="/work/leads/board" aria-current={view === 'board' ? 'page' : undefined}><Icon name="pipeline" size={15} />Board</Link>
    </div>}{actions}</>} />;
}
