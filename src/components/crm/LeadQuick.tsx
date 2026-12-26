'use client';
import { useState } from 'react';
import { Icon } from '../ui/Icon';
import { BookConsultation } from './Consult';

/** The things people do most on a lead, in one row. Note and task jump to their own box on this page, ready to type in. */
export function LeadQuick({ leadId, email, canBook }: { leadId: string; email?: string | null; canBook: boolean }) {
  const [hidden, setHidden] = useState('');
  const go = (id: string, what: string) => {
    const box = document.getElementById(id);
    if (!box) return setHidden(`${what} is hidden on your page. Turn it back on in the page layout.`);
    setHidden(''); box.closest('details')?.setAttribute('open', '');
    box.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    box.focus({ preventScroll: true });
  };
  return <div className="ld-quick" role="group" aria-label="Quick actions">
    <button type="button" className="btn" onClick={() => go('note', 'The note box')}><Icon name="pencil" size={16} />Add note</button>
    <button type="button" className="btn" onClick={() => go('title', 'The task box')}><Icon name="check" size={16} />Add task</button>
    {canBook && <BookConsultation leadId={leadId} />}
    {email && <a className="btn" href={`mailto:${email}`}><Icon name="mail" size={16} />Email</a>}
    {hidden && <p className="muted small" role="status">{hidden}</p>}
  </div>;
}
