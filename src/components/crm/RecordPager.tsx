'use client';
import Link from 'next/link';
import { useEffect, useState, type ReactNode } from 'react';
import { readTrail, trailAround, type TrailModule } from '../../lib/crm/record-trail';
import { Icon } from '../ui/Icon';

/** Back to the list, and the records before and after this one. They follow the list you came from, filters and order included; opened any other way, they follow the newest ones. */
export function RecordPager({ module, id, prevId, nextId, children }: { module: TrailModule; id: string; prevId?: string | null; nextId?: string | null; children: ReactNode }) {
  const [trail, setTrail] = useState<ReturnType<typeof trailAround>>(null);
  useEffect(() => { setTrail(trailAround(readTrail(module), id)); }, [module, id]);
  const one = module === 'leads' ? 'lead' : 'contact';
  const prev = trail ? trail.prevId : prevId, next = trail ? trail.nextId : nextId;
  const step = (to: string | null | undefined, label: string, icon: 'back' | 'next') => to
    ? <Link className="btn quiet icon-only sm" href={`/work/${module}/${to}`} aria-label={label} title={label}><Icon name={icon} size={16} /></Link>
    : <span className="btn quiet icon-only sm" aria-hidden="true" data-off=""><Icon name={icon} size={16} /></span>;
  return <><Link className="btn quiet icon-only sm ld-back" href={trail?.back ?? `/work/${module}`} aria-label={`Back to ${module}`} title={`Back to ${module}`}><Icon name="arrowleft" size={18} /></Link>
    {children}
    <span className="ld-step">{step(prev, `Previous ${one}`, 'back')}{step(next, `Next ${one}`, 'next')}</span></>;
}
