'use client';
import Link from 'next/link';
import { useEffect, useState, type ReactNode } from 'react';
import { readLeadTrail, trailAround } from '../../lib/crm/lead-trail';
import { Icon } from '../ui/Icon';

/** Back to the list, and the leads before and after this one. They follow the list you came from, filters and order included; opened any other way, they follow the newest leads. */
export function LeadPager({ id, prevId, nextId, children }: { id: string; prevId?: string | null; nextId?: string | null; children: ReactNode }) {
  const [trail, setTrail] = useState<ReturnType<typeof trailAround>>(null);
  useEffect(() => { setTrail(trailAround(readLeadTrail(), id)); }, [id]);
  const prev = trail ? trail.prevId : prevId, next = trail ? trail.nextId : nextId;
  const step = (to: string | null | undefined, label: string, icon: 'back' | 'next') => to
    ? <Link className="btn quiet icon-only sm" href={`/work/leads/${to}`} aria-label={label} title={label}><Icon name={icon} size={16} /></Link>
    : <span className="btn quiet icon-only sm" aria-hidden="true" data-off=""><Icon name={icon} size={16} /></span>;
  return <><Link className="btn quiet icon-only sm ld-back" href={trail?.back ?? '/work/leads'} aria-label="Back to leads" title="Back to leads"><Icon name="arrowleft" size={18} /></Link>
    {children}
    <span className="ld-step">{step(prev, 'Previous lead', 'back')}{step(next, 'Next lead', 'next')}</span></>;
}
